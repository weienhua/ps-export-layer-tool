/**
 * PhotoCraft 伴生面板主进程服务：连接状态、宿主方法、导出编排。
 */

import fs from "node:fs";
import path from "node:path";
import { ControlClient } from "./control-client";
import {
  configDir,
  defaultAgentDir,
  ensureUserDataDirs,
  findInstallPath,
  isPhotoCraftRunning,
  isPidAlive,
  readAgentsEnabled,
  readPublishedConnection,
  readSavedConnection,
  writeSavedConnection,
} from "./discovery";
import { launchControlledPhotoCraft } from "./launcher";
import { PhotocraftExportEngine, ExportCancelledError } from "./export-engine";
import { Staging } from "./staging";
import { readPresetsFile, writePresetsFile } from "./presets";
import type {
  BatchExportConfig,
  BatchExportLayersConfig,
  ConnectionInfo,
  ConnectionStatus,
  FreeExportConfig,
  HostState,
  InvokeResult,
  ProgressInfo,
} from "./types";

export interface ServiceOptions {
  userData: string;
  seedPresetPath?: string | null;
  chooseFolder: () => Promise<string | null>;
  onState?: (state: HostState) => void;
  onProgress?: (progress: ProgressInfo) => void;
}

function noDocument<T>(): InvokeResult<T> {
  return { success: false, noDocument: true, error: "未打开文档，请先在 PhotoCraft 中打开一个文档" };
}

function failure<T>(error: any): InvokeResult<T> {
  const message = String(error && error.message ? error.message : error);
  if (/no document open|no document/i.test(message)) return noDocument<T>();
  if (error instanceof ExportCancelledError) return { success: false, error: "用户取消导出" };
  return { success: false, error: message };
}

export class PhotocraftService {
  readonly userData: string;
  readonly paths: ReturnType<typeof ensureUserDataDirs>;
  private options: ServiceOptions;
  private client: ControlClient | null = null;
  private connection: ConnectionInfo | null = null;
  private writeRoot: string;
  private state: HostState = { status: "disconnected", message: "正在检测 PhotoCraft…" };
  private discoveryTimer: NodeJS.Timeout | null = null;
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;
  private disposed = false;
  private refreshing = false;
  private cancelRequested = false;
  private busy = false;

  constructor(options: ServiceOptions) {
    this.options = options;
    this.userData = options.userData;
    this.paths = ensureUserDataDirs(this.userData);
    this.writeRoot = this.paths.stagingRoot;
  }

  start(): void {
    this.refreshState().catch(() => undefined);
    this.discoveryTimer = setInterval(() => {
      if (this.disposed || this.busy) return;
      if (!this.client || !this.client.isConnected) this.refreshState().catch(() => undefined);
    }, 2000);
    this.keepaliveTimer = setInterval(() => {
      if (this.disposed || !this.client || !this.client.isConnected) return;
      this.client.exec("session.inspect", {}).catch(() => {
        this.markDisconnected("PhotoCraft 连接已断开");
      });
    }, 20000);
  }

  dispose(): void {
    this.disposed = true;
    if (this.discoveryTimer) clearInterval(this.discoveryTimer);
    if (this.keepaliveTimer) clearInterval(this.keepaliveTimer);
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (this.client) this.client.close();
    this.client = null;
  }

  private setState(patch: Partial<HostState>): void {
    this.state = { ...this.state, ...patch };
    this.options.onState?.(this.state);
  }

  private markDisconnected(message: string): void {
    if (this.client) {
      try { this.client.close(); } catch { /* ignore */ }
    }
    this.client = null;
    this.connection = null;
    this.setState({ status: "disconnected", message, documents: [], active: null });
  }

  private async connectWith(info: ConnectionInfo): Promise<void> {
    const client = new ControlClient(info, {
      onClose: () => {
        if (!this.disposed) this.markDisconnected("PhotoCraft 连接已断开，正在重试…");
      },
    });
    await client.connect();
    this.client = client;
    this.connection = info;
    if (info.source === "panel-launch") {
      writeSavedConnection(this.paths.settingsFile, info);
    }
    const ui = await client.request("ui.inspect", {});
    this.writeRoot = await this.resolveWriteRoot(ui);
    this.setState({
      status: "connected",
      message: "PhotoCraft 已连接",
      theme: ui && ui.theme ? String(ui.theme) : undefined,
      themeDark: ui && typeof ui.themeDark === "boolean" ? ui.themeDark : undefined,
      port: info.port,
      launchedByPanel: info.source === "panel-launch",
      window: ui && ui.window ? { width: ui.window.width, height: ui.window.height } : undefined,
      version: info.app,
    });
    await this.refreshConnectedState();
  }

  private async resolveWriteRoot(ui: any): Promise<string> {
    if (this.connection && this.connection.source === "panel-launch") {
      return this.paths.stagingRoot;
    }
    let root = "";
    try {
      const value = await this.client!.exec<any>("prefs.get", { path: "integrations.writeRoot" });
      root = typeof value === "string" ? value : (value && value.value != null ? String(value.value) : "");
    } catch {
      root = "";
    }
    if (!root) root = defaultAgentDir();
    fs.mkdirSync(root, { recursive: true });
    return root;
  }

  private async refreshConnectedState(): Promise<void> {
    if (!this.client || !this.client.isConnected) return;
    const session = await this.client.exec("session.inspect", {});
    const documents = (session && session.documents ? session.documents : []).map((doc: any) => ({
      index: doc.index,
      name: doc.name,
      path: doc.path || "",
      width: doc.width,
      height: doc.height,
      dirty: !!doc.dirty,
    }));
    this.setState({ documents, active: session ? session.active : null });
  }

  async refreshState(): Promise<HostState> {
    if (this.disposed || this.busy) return this.state;
    if (this.client && this.client.isConnected) {
      try {
        await this.refreshConnectedState();
      } catch {
        this.markDisconnected("PhotoCraft 连接已断开，正在重试…");
      }
      return this.state;
    }
    if (this.refreshing) return this.state;
    this.refreshing = true;
    try {
      const published = readPublishedConnection();
      if (published) {
        try {
          this.setState({ status: "connecting", message: "正在连接 PhotoCraft…" });
          await this.connectWith(published);
          return this.state;
        } catch {
          this.markDisconnected("发现 PhotoCraft 连接文件，但认证失败");
        }
      }
      const saved = readSavedConnection(this.paths.settingsFile);
      if (saved) {
        try {
          this.setState({ status: "connecting", message: "正在连接 PhotoCraft…" });
          await this.connectWith(saved);
          return this.state;
        } catch {
          /* 继续判断运行状态 */
        }
      }
      const executablePath = findInstallPath(this.userData);
      this.setState({ executablePath: executablePath || undefined });
      const running = isPhotoCraftRunning();
      if (!executablePath && !running) {
        this.setState({ status: "not-installed", message: "未找到 PhotoCraft，请选择已安装的 PhotoCraft 程序" });
        return this.state;
      }
      if (running) {
        const agents = readAgentsEnabled();
        this.setState({
          status: "uncontrolled",
          message: agents === false
            ? "PhotoCraft 正在运行，但 AI 代理未开启（Edit › Preferences › AI Integrations）"
            : "PhotoCraft 正在运行，但面板尚未获得受控连接",
          documents: [],
          active: null,
        });
      } else {
        this.setState({
          status: "not-running",
          message: "PhotoCraft 未运行",
          documents: [],
          active: null,
        });
      }
    } finally {
      this.refreshing = false;
    }
    return this.state;
  }

  async connect(): Promise<HostState> {
    return this.refreshState();
  }

  async launch(): Promise<HostState> {
    if (this.client && this.client.isConnected) return this.state;
    const running = isPhotoCraftRunning();
    if (running) {
      await this.refreshState();
      return this.state;
    }
    this.setState({ status: "connecting", message: "正在启动 PhotoCraft…" });
    try {
      const launched = await launchControlledPhotoCraft({
        userData: this.userData,
        stagingRoot: this.paths.stagingRoot,
      });
      this.client = launched.client;
      this.connection = launched.connection;
      writeSavedConnection(this.paths.settingsFile, launched.connection);
      const ui = await this.client.request("ui.inspect", {});
      this.writeRoot = this.paths.stagingRoot;
      this.setState({
        status: "connected",
        message: "PhotoCraft 已连接",
        port: launched.connection.port,
        launchedByPanel: true,
        theme: ui && ui.theme ? String(ui.theme) : undefined,
        themeDark: ui && typeof ui.themeDark === "boolean" ? ui.themeDark : undefined,
        window: ui && ui.window ? { width: ui.window.width, height: ui.window.height } : undefined,
        version: launched.connection.app,
      });
      await this.refreshConnectedState();
    } catch (e) {
      this.setState({ status: "error", message: String(e && (e as Error).message ? (e as Error).message : e) });
    }
    return this.state;
  }

  getState(): HostState {
    return this.state;
  }

  getPaths(): { dataDir: string; presetDir: string; presetFile: string } {
    return {
      dataDir: this.userData,
      presetDir: this.paths.presetDir,
      presetFile: this.paths.presetFile,
    };
  }

  cancelExport(): void {
    this.cancelRequested = true;
  }

  private ensureClient(): ControlClient {
    if (!this.client || !this.client.isConnected) {
      throw new Error("PhotoCraft 未连接，请先点击“启动 PhotoCraft”或打开 AI 代理");
    }
    return this.client;
  }

  private exportEngine(): PhotocraftExportEngine {
    return new PhotocraftExportEngine(this.ensureClient(), this.writeRoot, {
      onProgress: (current, total, label) => this.options.onProgress?.({ current, total, label }),
      shouldCancel: () => this.cancelRequested,
    });
  }

  private async runExport<T>(
    config: { outputDir: string },
    run: (staging: Staging) => Promise<{ result: T; files: string[] }>
  ): Promise<InvokeResult<T>> {
    if (this.busy) return { success: false, error: "正在导出，请稍候" };
    if (!config.outputDir) return { success: false, error: "请选择导出目录" };
    this.busy = true;
    this.cancelRequested = false;
    const staging = new Staging(this.writeRoot);
    try {
      const { result } = await run(staging);
      const committed = staging.commit(config.outputDir);
      const fixed = result as any;
      if (fixed && typeof fixed === "object") {
        fixed.outputDir = config.outputDir;
        if (committed.skipped > 0) fixed.skippedCount = (fixed.skippedCount || 0) + committed.skipped;
      }
      return { success: true, data: result };
    } catch (e) {
      staging.cleanup();
      return failure<T>(e);
    } finally {
      this.busy = false;
    }
  }

  async invoke<T = any>(method: string, args: any[] = []): Promise<InvokeResult<T>> {
    try {
      if (method === "getExtensionPath") {
        return { success: true, data: { path: this.userData } as any };
      }
      if (method === "selectFolderDialog") {
        const folder = await this.options.chooseFolder();
        if (!folder) return { success: false, error: "用户取消操作" };
        return { success: true, data: { path: folder } as any };
      }
      if (method === "readFile") {
        const file = String(args[0] || "");
        const isPreset = path.basename(file) === "default.json" && path.basename(path.dirname(file)) === "presets";
        if (!fs.existsSync(file)) {
          if (isPreset && fs.existsSync(file + ".bak")) {
            return { success: true, data: fs.readFileSync(file + ".bak", "utf8") as any };
          }
          return { success: false, error: "文件不存在: " + file };
        }
        const text = fs.readFileSync(file, "utf8");
        if (isPreset) {
          try { JSON.parse(text); } catch {
            if (fs.existsSync(file + ".bak")) {
              const backup = fs.readFileSync(file + ".bak", "utf8");
              try { JSON.parse(backup); return { success: true, data: backup as any }; } catch { /* ignore */ }
            }
          }
        }
        return { success: true, data: text as any };
      }
      if (method === "writeFile") {
        const file = String(args[0] || "");
        const content = String(args[1] == null ? "" : args[1]);
        if (path.basename(file) === "default.json" && path.basename(path.dirname(file)) === "presets") {
          const parsed = JSON.parse(content);
          writePresetsFile(file, parsed);
        } else {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, content, "utf8");
        }
        return { success: true };
      }
      if (method === "ensureDirectory") {
        fs.mkdirSync(String(args[0] || ""), { recursive: true });
        return { success: true };
      }

      const client = this.ensureClient();
      if (method === "getDocumentInfo") {
        const session = await client.exec("session.inspect", {});
        if (!session || !session.documents || !session.documents.length) return noDocument<T>();
        const active = session.active == null ? 0 : session.active;
        const doc = session.documents[active];
        return { success: true, data: { name: doc.name, width: doc.width, height: doc.height } as any };
      }
      if (method === "getDocumentPath") {
        const session = await client.exec("session.inspect", {});
        if (!session || !session.documents || !session.documents.length) return noDocument<T>();
        const active = session.active == null ? 0 : session.active;
        const doc = session.documents[active];
        return { success: true, data: { path: doc.path || "" } as any };
      }
      const engine = this.exportEngine();
      if (method === "getSelectedLayersInfo") {
        const data = await engine.selectedLayersInfo();
        return { success: true, data: data as any };
      }
      if (method === "measureLayers") {
        const data = await engine.measureLayers();
        return { success: true, data: data as any };
      }
      if (method === "getTextLayerInfo") {
        const data = await engine.getTextLayerInfo();
        return { success: true, data: data as any };
      }
      if (method === "measureCharacters") {
        const data = await engine.measureCharacters(args[0] as BatchExportConfig);
        return { success: true, data: data as any };
      }
      if (method === "batchExport") {
        const config = args[0] as BatchExportConfig;
        return this.runExport(config, (staging) => engine.exportText(config, staging)) as Promise<InvokeResult<T>>;
      }
      if (method === "batchExportLayers") {
        const config = args[0] as BatchExportLayersConfig;
        return this.runExport(config, (staging) => engine.exportLayers(config, staging)) as Promise<InvokeResult<T>>;
      }
      if (method === "freeExport") {
        const config = args[0] as FreeExportConfig;
        return this.runExport(config, (staging) => engine.exportFree(config, staging)) as Promise<InvokeResult<T>>;
      }
      return { success: false, error: "不支持的方法: " + method };
    } catch (e) {
      return failure<T>(e);
    }
  }

  /**
   * 主进程读取连接状态里的 write root，用于设置页展示。
   */
  getWriteRoot(): string {
    return this.writeRoot;
  }

  readPresets(): any[] | null {
    return readPresetsFile(this.paths.presetFile);
  }

  getConfigDir(): string {
    return configDir();
  }
}
