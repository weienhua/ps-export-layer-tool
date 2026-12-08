/**
 * 宿主选择：PhotoCraft preload → CEP → 开发环境（无宿主）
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
import { CepHostBridge } from "./cep";
import { PhotocraftHostBridge } from "./photocraft";
import type { DocumentInfo, HostBridge, PSResult } from "./types";

class DevHostBridge implements HostBridge {
  importPresets(): ReturnType<HostBridge["importPresets"]> { return this.fail(); }
  exportPresets(_content: string): ReturnType<HostBridge["exportPresets"]> { return this.fail(); }
  readonly kind = "ps" as const;

  private fail<T>(): Promise<PSResult<T>> {
    return Promise.resolve({
      success: false,
      error: "当前为浏览器预览模式，未连接宿主（请使用 CEP 面板或 PhotoCraft 伴生面板）",
    });
  }

  getDocumentInfo(): Promise<PSResult<DocumentInfo>> { return this.fail(); }
  getDocumentPath(): Promise<PSResult<{ path: string }>> { return this.fail(); }
  getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>> { return this.fail(); }
  measureLayers(): Promise<PSResult<MeasureLayersResult>> { return this.fail(); }
  getTextLayerInfo(): Promise<PSResult<TextLayerInfo>> { return this.fail(); }
  measureCharacters(_config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>> { return this.fail(); }
  batchExport(_config: BatchExportConfig): Promise<PSResult<BatchExportResult>> { return this.fail(); }
  batchExportLayers(_config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>> { return this.fail(); }
  freeExport(_config: FreeExportConfig): Promise<PSResult<FreeExportResult>> { return this.fail(); }
  selectFolder(): Promise<PSResult<{ path: string }>> { return this.fail(); }
  readFile(_path: string): Promise<PSResult<string>> { return this.fail(); }
  writeFile(_path: string, _content: string): Promise<PSResult<void>> { return this.fail(); }
  ensureDirectory(_path: string): Promise<PSResult<void>> { return this.fail(); }
  getExtensionPath(): Promise<PSResult<{ path: string }>> { return this.fail(); }
}

export function createHostBridge(): HostBridge {
  if (typeof window !== "undefined" && (window as any).__PHOTOCRAFT_HOST__) {
    return new PhotocraftHostBridge();
  }
  if (
    typeof window !== "undefined" &&
    typeof (window as any).CSInterface !== "undefined" &&
    (window as any).__adobe_cep__
  ) {
    return new CepHostBridge();
  }
  return new DevHostBridge();
}

export type { DocumentInfo, HostBridge, HostKind, PSResult } from "./types";
export { setLogCallback, type LogCallback } from "./log";
