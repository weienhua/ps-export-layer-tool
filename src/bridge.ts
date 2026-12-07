/**
 * bridge.ts - PS 通信桥接层（模板骨架）
 * 提供面板与 Photoshop 宿主脚本通信的 Promise 化封装
 *
 * 新建项目时在此添加业务方法，格式参考 getDocumentInfo 示例
 */

// 调试开关
const DEBUG = (window as any).DEBUG || false;

// 类型导入
import type { TextLayerInfo, BatchExportConfig, BatchExportResult, SelectedLayersInfo, BatchExportLayersConfig, BatchExportLayersResult, MeasureLayersResult, FreeExportConfig, FreeExportResult } from "./types";

/**
 * 通信日志回调类型
 */
export type LogCallback = (type: 'send' | 'receive' | 'error', data: any) => void;
let logCallback: LogCallback | null = null;

/**
 * 设置日志回调
 */
export function setLogCallback(callback: LogCallback | null) {
  logCallback = callback;
}

/**
 * PS 操作结果接口
 */
export interface PSResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  noDocument?: boolean;
}

/**
 * 文档信息接口
 */
export interface DocumentInfo {
  name: string;
  width: number;
  height: number;
}

/**
 * PSBridge - PS 通信类
 * 封装与 Photoshop 宿主脚本的通信逻辑
 */
export class PSBridge {
  private csInterface: CSInterface;

  constructor() {
    this.csInterface = new (window as any).CSInterface();
  }

  /**
   * 执行 ExtendScript 代码
   * @param script 要执行的脚本
   * @returns Promise 包装的结果
   */
  private evalScript<T>(script: string): Promise<PSResult<T>> {
    const startTime = Date.now();
    if (DEBUG) {
      console.log('[Bridge] Sending:', script);
    }
    logCallback?.('send', { script, timestamp: startTime });

    return new Promise((resolve) => {
      var resolved = false;

      // 超时保护：10 秒内没有回调则返回超时错误
      var timeoutId = window.setTimeout(function () {
        if (!resolved) {
          resolved = true;
          var error = 'Host script timeout (no response within 20s)';
          logCallback?.('error', { script, error, duration: 20000, timestamp: Date.now() });
          resolve({ success: false, error: error });
        }
      }, 20000);

      this.csInterface.evalScript(script, function (result: any) {
        if (resolved) return;
        resolved = true;
        window.clearTimeout(timeoutId);

        var duration = Date.now() - startTime;
        if (DEBUG) {
          console.log('[Bridge] Received (' + duration + 'ms):', result);
        }

        // 防御 result 为 undefined/null 的情况
        var safeResult = result === undefined || result === null
          ? '__UNDEFINED__'
          : String(result);
        logCallback?.('receive', { script: script, result: safeResult, duration: duration, timestamp: Date.now() });
        resolve(this.parseResult<T>(safeResult));
      }.bind(this));
    });
  }

  /**
   * 转义单引号字符串
   */
  private escapeForSingleQuotedString(value: string): string {
    return value
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n");
  }

  /**
   * 解析 ExtendScript 返回的结果
   */
  private parseResult<T>(result: string): PSResult<T> {
    // 检查错误前缀
    if (result.startsWith("__ERROR__:")) {
      return {
        success: false,
        error: result.substring(10)
      };
    }

    // 检查无文档状态
    if (result === "__NO_DOCUMENT__") {
      return {
        success: false,
        noDocument: true,
        error: "No document is currently open"
      };
    }

    // 检查取消状态
    if (result === "__CANCEL__") {
      return {
        success: false,
        error: "User cancelled the operation"
      };
    }

    // 检查成功前缀
    if (result === "__OK__") {
      return { success: true };
    }

    // 尝试解析 JSON
    try {
      var data = JSON.parse(result) as T;
      return { success: true, data: data };
    } catch (e) {
      // 非 JSON 结果，作为字符串返回
      return { success: true, data: result as unknown as T };
    }
  }

  // ========== 业务方法 — 在此添加你的 PS 通信方法 ==========

  /**
   * 获取当前文档信息（示例方法，展示完整的 面板→bridge→hostscript 调用链）
   * @returns Promise 封装的结果
   */
  async getDocumentInfo(): Promise<PSResult<DocumentInfo>> {
    return this.evalScript<DocumentInfo>("$.HostScript.getDocumentInfo()");
  }

  /**
   * 获取选中文本图层的字体信息
   * @returns Promise 封装的结果
   */
  async getTextLayerInfo(layerId?: number): Promise<PSResult<TextLayerInfo>> {
    return this.evalScript<TextLayerInfo>("$.HostScript.getTextLayerInfo()");
  }

  /** CEP 版没有文本层列表（PS 选区即当前文本层） */
  async getTextLayersInfo(): Promise<PSResult<{ layers: Array<{ layerId: number; layerName: string; selected?: boolean }>; totalCount: number }>> {
    return { success: true, data: { layers: [], totalCount: 0 } };
  }

  /**
   * 单独检测字符尺寸（仅测量，不导出）
   * @param config 导出配置
   */
  async measureCharacters(config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>> {
    var configJson = JSON.stringify(config);
    return this.evalScript<{ maxWidth: number; maxHeight: number }>(
      "$.HostScript.measureCharacters('" + this.escapeForSingleQuotedString(configJson) + "')"
    );
  }

  /**
   * 获取当前文档的文件路径
   * @returns Promise 封装的结果
   */
  async getDocumentPath(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.getDocumentPath()");
  }

  /**
   * 打开文件夹选择对话框
   * @returns Promise 封装的结果，包含选中的文件夹路径
   */
  async selectFolder(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.selectFolderDialog()");
  }

  /**
   * 读取文件内容
   * @param filePath 文件路径
   */
  async readFile(filePath: string): Promise<PSResult<string>> {
    var safePath = this.escapeForSingleQuotedString(filePath);
    return this.evalScript<string>(
      "$.HostScript.readFile('" + safePath + "')"
    );
  }

  /**
   * 写入文件内容
   * @param filePath 文件路径
   * @param content 文件内容
   */
  async writeFile(filePath: string, content: string): Promise<PSResult<void>> {
    var safePath = this.escapeForSingleQuotedString(filePath);
    var safeContent = this.escapeForSingleQuotedString(content);
    return this.evalScript<void>(
      "$.HostScript.writeFile('" + safePath + "', '" + safeContent + "')"
    );
  }

  /**
   * 确保目录存在
   * @param dirPath 目录路径
   */
  async ensureDirectory(dirPath: string): Promise<PSResult<void>> {
    var safePath = this.escapeForSingleQuotedString(dirPath);
    return this.evalScript<void>(
      "$.HostScript.ensureDirectory('" + safePath + "')"
    );
  }

  /**
   * 获取插件扩展目录路径
   */
  async getExtensionPath(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.getExtensionPath()");
  }

  /**
   * 批量导出文本图层中的每个字符为独立图片
   * @param config 导出配置
   * @returns Promise 封装的结果
   */
  async batchExport(config: BatchExportConfig): Promise<PSResult<BatchExportResult>> {
    var configJson = JSON.stringify(config);
    return this.evalScript<BatchExportResult>(
      "$.HostScript.batchExport('" + this.escapeForSingleQuotedString(configJson) + "')"
    );
  }

  /**
   * 获取当前选中的所有图层信息
   */
  async getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>> {
    return this.evalScript<SelectedLayersInfo>("$.HostScript.getSelectedLayersInfo()");
  }

  /**
   * 多图层批量测量（仅测量尺寸，不导出）
   */
  async measureLayers(layerIds?: number[]): Promise<PSResult<MeasureLayersResult>> {
    return this.evalScript<MeasureLayersResult>("$.HostScript.measureLayers()");
  }

  /**
   * 多图层批量导出
   * @param config 导出配置
   */
  async batchExportLayers(config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>> {
    var configJson = JSON.stringify(config);
    return this.evalScript<BatchExportLayersResult>(
      "$.HostScript.batchExportLayers('" + this.escapeForSingleQuotedString(configJson) + "')"
    );
  }

  /**
   * 自由导出（每图层保留原始尺寸，各自导出）
   * @param config 导出配置
   */
  async freeExport(config: FreeExportConfig): Promise<PSResult<FreeExportResult>> {
    var configJson = JSON.stringify(config);
    return this.evalScript<FreeExportResult>(
      "$.HostScript.freeExport('" + this.escapeForSingleQuotedString(configJson) + "')"
    );
  }
}

/**
 * PhotoCraft 伴生面板桥接：与 PSBridge 同签名，通过 preload 暴露的 IPC 调用主进程。
 * 组件无需感知运行环境，统一从本文件导入 psBridge。
 */
class PhotoCraftBridge {
  private host: any;

  constructor(host: any) {
    this.host = host;
  }

  private invoke<T>(method: string, args?: any[]): Promise<PSResult<T>> {
    const startTime = Date.now();
    const script = "PhotoCraft." + method;
    if (logCallback) logCallback("send", { script: script, args: args || [], timestamp: startTime });
    try {
      return this.host.invoke(method, args || []).then((result: PSResult<T>) => {
        if (logCallback) {
          logCallback("receive", {
            script: script,
            result: JSON.stringify(result),
            duration: Date.now() - startTime,
            timestamp: Date.now(),
          });
        }
        return result;
      }, (err: any) => {
        const message = err && err.message ? err.message : String(err);
        if (logCallback) logCallback("error", { script: script, error: message, duration: Date.now() - startTime, timestamp: Date.now() });
        return { success: false, error: message } as PSResult<T>;
      });
    } catch (e) {
      const message = String(e);
      if (logCallback) logCallback("error", { script: script, error: message, duration: Date.now() - startTime, timestamp: Date.now() });
      return Promise.resolve({ success: false, error: message });
    }
  }

  async getDocumentInfo(): Promise<PSResult<DocumentInfo>> {
    return this.invoke<DocumentInfo>("getDocumentInfo");
  }

  async getTextLayerInfo(layerId?: number): Promise<PSResult<TextLayerInfo>> {
    return this.invoke<TextLayerInfo>("getTextLayerInfo", layerId != null ? [layerId] : []);
  }

  async getTextLayersInfo(): Promise<PSResult<{ layers: Array<{ layerId: number; layerName: string; selected?: boolean }>; totalCount: number }>> {
    return this.invoke<{ layers: Array<{ layerId: number; layerName: string; selected?: boolean }>; totalCount: number }>("getTextLayersInfo");
  }

  async measureCharacters(config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>> {
    return this.invoke<{ maxWidth: number; maxHeight: number }>("measureCharacters", [config]);
  }

  async getDocumentPath(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("getDocumentPath");
  }

  async selectFolder(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("selectFolderDialog");
  }

  async readFile(filePath: string): Promise<PSResult<string>> {
    return this.invoke<string>("readFile", [filePath]);
  }

  async writeFile(filePath: string, content: string): Promise<PSResult<void>> {
    return this.invoke<void>("writeFile", [filePath, content]);
  }

  async ensureDirectory(dirPath: string): Promise<PSResult<void>> {
    return this.invoke<void>("ensureDirectory", [dirPath]);
  }

  async getExtensionPath(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("getExtensionPath");
  }

  async batchExport(config: BatchExportConfig): Promise<PSResult<BatchExportResult>> {
    return this.invoke<BatchExportResult>("batchExport", [config]);
  }

  async getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>> {
    return this.invoke<SelectedLayersInfo>("getSelectedLayersInfo");
  }

  async measureLayers(layerIds?: number[]): Promise<PSResult<MeasureLayersResult>> {
    return this.invoke<MeasureLayersResult>("measureLayers", [layerIds || []]);
  }

  async batchExportLayers(config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>> {
    return this.invoke<BatchExportLayersResult>("batchExportLayers", [config]);
  }

  async freeExport(config: FreeExportConfig): Promise<PSResult<FreeExportResult>> {
    return this.invoke<FreeExportResult>("freeExport", [config]);
  }
}

const electronHost = typeof window !== "undefined" ? (window as any).photocraftHost : null;
const isWebPanel = typeof window !== "undefined" && !electronHost && !(window as any).__adobe_cep__ &&
  window.location.protocol.indexOf("http") === 0;
const webHost = isWebPanel ? {
  isElectron: false,
  invoke: function (method: string, args: any[]) {
    return fetch("/api/invoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: method, args: args || [] }),
    }).then(function (r) { return r.json(); });
  },
  openFile: function (filePath: string) {
    return fetch("/api/openFile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: filePath }),
    }).then(function (r) { return r.json(); });
  },
  getDataPathSync: function () { return (window as any).__PC_DATA_DIR__ || ""; },
  setAlwaysOnTop: function (enabled: boolean) {
    return fetch("/api/topmost", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !!enabled }),
    }).then(function (r) { return r.json(); });
  },
} : null;
if (webHost) (window as any).__pcHttpHost = webHost;

const photoCraftHost = electronHost || webHost;

/**
 * 导出 PSBridge 单例（CEP 环境）、PhotoCraftBridge（Electron）或 HTTP 伴生面板桥接
 */
export const psBridge = (photoCraftHost ? new PhotoCraftBridge(photoCraftHost) : new PSBridge()) as PSBridge;
