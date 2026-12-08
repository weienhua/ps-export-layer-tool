/**
 * PhotoCraft preload 暴露给渲染进程的最小 API
 */

interface PhotocraftPaths {
  dataDir: string;
  presetDir: string;
  presetFile: string;
}

interface PhotocraftHostApi {
  invoke<T = any>(method: string, args?: any[]): Promise<any>;
  getState(): Promise<any>;
  getWindowState(): Promise<{ alwaysOnTop: boolean }>;
  connect(force?: boolean): Promise<any>;
  selectProgram(): Promise<any>;
  launch(): Promise<any>;
  pickFolder(): Promise<any>;
  importPresets(): Promise<any>;
  exportPresets(content: string): Promise<any>;
  cancelExport(): Promise<any>;
  setAlwaysOnTop(enabled: boolean): Promise<any>;
  minimize(): void;
  close(): void;
  onState(callback: (state: any) => void): void;
  onProgress(callback: (progress: any) => void): void;
}

interface Window {
  __PHOTOCRAFT_HOST__?: PhotocraftHostApi;
  __PHOTOCRAFT_PATHS__?: PhotocraftPaths;
  __PHOTOCRAFT_PLATFORM__?: string;
  __PHOTOCRAFT_THEME__?: string;
}
