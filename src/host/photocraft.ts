/**
 * PhotoCraft 宿主适配器：渲染进程只通过 preload 暴露的 IPC 调用主进程。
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

interface PhotocraftPreloadHost {
  importPresets: HostBridge["importPresets"];
  exportPresets: HostBridge["exportPresets"];
  invoke<T>(method: string, args?: any[]): Promise<PSResult<T>>;
}

function getHost(): PhotocraftPreloadHost {
  const host = (window as any).__PHOTOCRAFT_HOST__;
  if (!host) {
    throw new Error("PhotoCraft host bridge is not available");
  }
  return host as PhotocraftPreloadHost;
}

export class PhotocraftHostBridge implements HostBridge {
  importPresets() { return getHost().importPresets(); }
  exportPresets(content: string) { return getHost().exportPresets(content); }
  readonly kind = "photocraft" as const;

  /**
   * Electron IPC 使用结构化克隆，Vue reactive Proxy 不能被克隆。
   * 在进入 preload 前统一转成纯 JSON 数据（配置/结果都是纯数据）。
   */
  private cloneArgs(args?: any[]): any[] {
    try {
      return JSON.parse(JSON.stringify(args || []));
    } catch (e) {
      return args || [];
    }
  }

  private invoke<T>(method: string, args?: any[]): Promise<PSResult<T>> {
    const startTime = Date.now();
    const script = "PhotoCraft." + method;
    const safeArgs = this.cloneArgs(args);
    logComm("send", { script, args: safeArgs, timestamp: startTime });

    try {
      return getHost().invoke<T>(method, safeArgs).then(
        function (result) {
          logComm("receive", {
            script,
            result: JSON.stringify(result),
            duration: Date.now() - startTime,
            timestamp: Date.now(),
          });
          return result;
        },
        function (err: any) {
          const error = err && err.message ? err.message : String(err);
          logComm("error", { script, error, duration: Date.now() - startTime, timestamp: Date.now() });
          return { success: false, error } as PSResult<T>;
        }
      );
    } catch (e) {
      const error = String(e);
      logComm("error", { script, error, duration: 0, timestamp: Date.now() });
      return Promise.resolve({ success: false, error });
    }
  }

  getDocumentInfo(): Promise<PSResult<DocumentInfo>> {
    return this.invoke<DocumentInfo>("getDocumentInfo");
  }

  getDocumentPath(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("getDocumentPath");
  }

  getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>> {
    return this.invoke<SelectedLayersInfo>("getSelectedLayersInfo");
  }

  measureLayers(): Promise<PSResult<MeasureLayersResult>> {
    return this.invoke<MeasureLayersResult>("measureLayers");
  }

  getTextLayerInfo(): Promise<PSResult<TextLayerInfo>> {
    return this.invoke<TextLayerInfo>("getTextLayerInfo");
  }

  measureCharacters(config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>> {
    return this.invoke<{ maxWidth: number; maxHeight: number }>("measureCharacters", [config]);
  }

  batchExport(config: BatchExportConfig): Promise<PSResult<BatchExportResult>> {
    return this.invoke<BatchExportResult>("batchExport", [config]);
  }

  batchExportLayers(config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>> {
    return this.invoke<BatchExportLayersResult>("batchExportLayers", [config]);
  }

  freeExport(config: FreeExportConfig): Promise<PSResult<FreeExportResult>> {
    return this.invoke<FreeExportResult>("freeExport", [config]);
  }

  selectFolder(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("selectFolderDialog");
  }

  readFile(filePath: string): Promise<PSResult<string>> {
    return this.invoke<string>("readFile", [filePath]);
  }

  writeFile(filePath: string, content: string): Promise<PSResult<void>> {
    return this.invoke<void>("writeFile", [filePath, content]);
  }

  ensureDirectory(dirPath: string): Promise<PSResult<void>> {
    return this.invoke<void>("ensureDirectory", [dirPath]);
  }

  getExtensionPath(): Promise<PSResult<{ path: string }>> {
    return this.invoke<{ path: string }>("getExtensionPath");
  }
}
