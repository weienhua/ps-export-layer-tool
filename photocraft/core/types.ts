/**
 * PhotoCraft 伴生面板主进程侧类型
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
} from "../../src/types";

export interface PsResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  noDocument?: boolean;
}

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "uncontrolled"
  | "not-running"
  | "not-installed"
  | "error";

export interface ConnectionInfo {
  port: number;
  tokenFile: string;
  source: "agent-connection" | "panel-launch" | "saved";
  app?: string;
  pid?: number;
}

export interface DocumentSummary {
  index: number;
  name: string;
  path: string;
  width: number;
  height: number;
  dirty?: boolean;
}

export interface HostState {
  executablePath?: string;
  status: ConnectionStatus;
  message: string;
  version?: string;
  theme?: string;
  themeDark?: boolean;
  port?: number;
  launchedByPanel?: boolean;
  documents?: DocumentSummary[];
  active?: number | null;
  window?: { width: number; height: number };
}

export interface UiWindowInfo {
  width: number;
  height: number;
  pixelsPerPoint?: number;
}

export interface SessionInfo {
  active: number | null;
  documents: Array<{
    index: number;
    name: string;
    path: string | null;
    width: number;
    height: number;
    dirty?: boolean;
  }>;
}

export interface LayerSummary {
  id: number;
  name: string;
  kind: string;
  visible: boolean;
  bounds: [number, number, number, number] | null;
  selected: boolean;
  active: boolean;
  depth?: number;
  parent?: number | null;
}

export interface LayerListResult {
  layers: LayerSummary[];
  activeLayer?: number | null;
}

export interface DocumentInspect {
  name: string;
  width: number;
  height: number;
  mode: string;
  depth: number;
  resolution: number;
  path: string | null;
  activeLayer: number | null;
  selectedLayers: number[];
  layers: LayerNode[];
  history?: string[];
  revision?: number;
}

export interface LayerNode extends LayerSummary {
  opacity: number;
  fill: number;
  blend: string;
  clipped: boolean;
  hasMask: boolean;
  effects?: { enabled: boolean; items: Array<{ kind: string; enabled: boolean }> };
  text?: { text: string; font: string; sizePt: number };
  children?: LayerNode[];
}

export interface ProgressInfo {
  current: number;
  total: number;
  label: string;
}

export interface ExportOutcome<T> {
  result: T;
  files: string[];
  jobDir: string;
}

export type HostMethod =
  | "getDocumentInfo"
  | "getDocumentPath"
  | "getSelectedLayersInfo"
  | "measureLayers"
  | "getTextLayerInfo"
  | "measureCharacters"
  | "batchExport"
  | "batchExportLayers"
  | "freeExport"
  | "selectFolderDialog"
  | "readFile"
  | "writeFile"
  | "ensureDirectory"
  | "getExtensionPath";

export type HostArgs = any[];
export type InvokeResult<T = any> = PsResult<T>;

export type {
  BatchExportConfig,
  BatchExportLayersConfig,
  BatchExportLayersResult,
  BatchExportResult,
  FreeExportConfig,
  FreeExportResult,
  MeasureLayersResult,
  SelectedLayersInfo,
  TextLayerInfo,
};
