/**
 * CEP 宿主适配器：把 PSBridge 的 evalScript 通信保留在旧路径上。
 */

import type {
  BatchExportConfig,
  BatchExportLayersConfig,
  BatchExportLayersResult,
  BatchExportResult,
  FreeExportConfig,
  FreeExportResult,
  MeasureLayersResult,
  SelectedLayersInfo,
  TextLayerInfo,
} from "../types";
import { logComm } from "./log";
import type { DocumentInfo, HostBridge, PSResult } from "./types";

export class CepHostBridge implements HostBridge {
  readonly kind = "ps" as const;
  async importPresets(): ReturnType<HostBridge["importPresets"]> {
    const selected = await this.evalScript<{ path: string }>("$.HostScript.selectPresetFile(false)", true);
    if (!selected.success || !selected.data) return { success: false, error: selected.error };
    const result = await this.readFile(selected.data.path);
    if (!result.success) return { success: false, error: result.error };
    try {
      const presets = typeof result.data === "string" ? JSON.parse(result.data.replace(/^\uFEFF/, "")) : result.data;
      if (!Array.isArray(presets)) throw new Error("预设文件格式无效");
      return { success: true, data: { presets, mode: "merge" } };
    } catch { return { success: false, error: "预设文件格式无效" }; }
  }

  async exportPresets(content: string): ReturnType<HostBridge["exportPresets"]> {
    const selected = await this.evalScript<{ path: string }>("$.HostScript.selectPresetFile(true)", true);
    if (!selected.success || !selected.data) return { success: false, error: selected.error };
    const result = await this.writeFile(selected.data.path, content);
    return { success: result.success, error: result.error, data: selected.data };
  }
  private csInterface: CSInterface;

  constructor() {
    this.csInterface = new (window as any).CSInterface();
  }

  private evalScript<T>(script: string, waitForDialog = false): Promise<PSResult<T>> {
    const startTime = Date.now();
    logComm("send", { script, timestamp: startTime });

    return new Promise((resolve) => {
      let resolved = false;
      const timeoutId = window.setTimeout(function () {
        if (!resolved && !waitForDialog) {
          resolved = true;
          const error = "Host script timeout (no response within 20s)";
          logComm("error", { script, error, duration: 20000, timestamp: Date.now() });
          resolve({ success: false, error });
        }
      }, 20000);

      this.csInterface.evalScript(
        script,
        function (this: CepHostBridge, result: any) {
          if (resolved) return;
          resolved = true;
          window.clearTimeout(timeoutId);

          const duration = Date.now() - startTime;
          const safeResult = result === undefined || result === null ? "__UNDEFINED__" : String(result);
          logComm("receive", { script, result: safeResult, duration, timestamp: Date.now() });
          resolve(this.parseResult<T>(safeResult));
        }.bind(this)
      );
    });
  }

  private escapeForSingleQuotedString(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "\\r").replace(/\n/g, "\\n");
  }

  private parseResult<T>(result: string): PSResult<T> {
    if (result.startsWith("__ERROR__:")) {
      return { success: false, error: result.substring(10) };
    }
    if (result === "__NO_DOCUMENT__") {
      return { success: false, noDocument: true, error: "No document is currently open" };
    }
    if (result === "__CANCEL__") {
      return { success: false, error: "用户取消" };
    }
    if (result === "__OK__") {
      return { success: true };
    }
    try {
      return { success: true, data: JSON.parse(result) as T };
    } catch (e) {
      return { success: true, data: result as unknown as T };
    }
  }

  async getDocumentInfo(): Promise<PSResult<DocumentInfo>> {
    return this.evalScript<DocumentInfo>("$.HostScript.getDocumentInfo()");
  }

  async getTextLayerInfo(): Promise<PSResult<TextLayerInfo>> {
    return this.evalScript<TextLayerInfo>("$.HostScript.getTextLayerInfo()");
  }

  async measureCharacters(config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>> {
    const json = JSON.stringify(config);
    return this.evalScript<{ maxWidth: number; maxHeight: number }>(
      "$.HostScript.measureCharacters('" + this.escapeForSingleQuotedString(json) + "')"
    );
  }

  async getDocumentPath(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.getDocumentPath()");
  }

  async selectFolder(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.selectFolderDialog()");
  }

  async readFile(filePath: string): Promise<PSResult<string>> {
    return this.evalScript<string>("$.HostScript.readFile('" + this.escapeForSingleQuotedString(filePath) + "')");
  }

  async writeFile(filePath: string, content: string): Promise<PSResult<void>> {
    return this.evalScript<void>(
      "$.HostScript.writeFile('" + this.escapeForSingleQuotedString(filePath) + "', '" +
        this.escapeForSingleQuotedString(content) + "')"
    );
  }

  async ensureDirectory(dirPath: string): Promise<PSResult<void>> {
    return this.evalScript<void>("$.HostScript.ensureDirectory('" + this.escapeForSingleQuotedString(dirPath) + "')");
  }

  async getExtensionPath(): Promise<PSResult<{ path: string }>> {
    return this.evalScript<{ path: string }>("$.HostScript.getExtensionPath()");
  }

  async batchExport(config: BatchExportConfig): Promise<PSResult<BatchExportResult>> {
    const json = JSON.stringify(config);
    return this.evalScript<BatchExportResult>(
      "$.HostScript.batchExport('" + this.escapeForSingleQuotedString(json) + "')"
    );
  }

  async getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>> {
    return this.evalScript<SelectedLayersInfo>("$.HostScript.getSelectedLayersInfo()");
  }

  async measureLayers(): Promise<PSResult<MeasureLayersResult>> {
    return this.evalScript<MeasureLayersResult>("$.HostScript.measureLayers()");
  }

  async batchExportLayers(config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>> {
    const json = JSON.stringify(config);
    return this.evalScript<BatchExportLayersResult>(
      "$.HostScript.batchExportLayers('" + this.escapeForSingleQuotedString(json) + "')"
    );
  }

  async freeExport(config: FreeExportConfig): Promise<PSResult<FreeExportResult>> {
    const json = JSON.stringify(config);
    return this.evalScript<FreeExportResult>(
      "$.HostScript.freeExport('" + this.escapeForSingleQuotedString(json) + "')"
    );
  }
}
