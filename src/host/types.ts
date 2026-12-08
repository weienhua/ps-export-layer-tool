/**
 * HostBridge - 面板与宿主（Photoshop CEP / PhotoCraft）的统一接口
 *
 * 组件只依赖这个接口；CEP 适配器走 evalScript，PhotoCraft 适配器走 preload IPC。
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

export interface PSResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  noDocument?: boolean;
}

export interface DocumentInfo {
  name: string;
  width: number;
  height: number;
}

export type HostKind = "ps" | "photocraft";

export interface HostBridge {
  importPresets(): Promise<PSResult<{ presets: any[]; mode: "merge" | "replace" }>>;
  exportPresets(content: string): Promise<PSResult<{ path: string }>>;
  readonly kind: HostKind;
  getDocumentInfo(): Promise<PSResult<DocumentInfo>>;
  getDocumentPath(): Promise<PSResult<{ path: string }>>;
  getSelectedLayersInfo(): Promise<PSResult<SelectedLayersInfo>>;
  measureLayers(): Promise<PSResult<MeasureLayersResult>>;
  getTextLayerInfo(): Promise<PSResult<TextLayerInfo>>;
  measureCharacters(config: BatchExportConfig): Promise<PSResult<{ maxWidth: number; maxHeight: number }>>;
  batchExport(config: BatchExportConfig): Promise<PSResult<BatchExportResult>>;
  batchExportLayers(config: BatchExportLayersConfig): Promise<PSResult<BatchExportLayersResult>>;
  freeExport(config: FreeExportConfig): Promise<PSResult<FreeExportResult>>;
  selectFolder(): Promise<PSResult<{ path: string }>>;
  readFile(filePath: string): Promise<PSResult<string>>;
  writeFile(filePath: string, content: string): Promise<PSResult<void>>;
  ensureDirectory(dirPath: string): Promise<PSResult<void>>;
  getExtensionPath(): Promise<PSResult<{ path: string }>>;
}
