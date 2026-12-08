/**
 * PhotoCraft preload：只暴露最小 IPC API，不开放 Node。
 */

import { contextBridge, ipcRenderer } from "electron";

const paths = ipcRenderer.sendSync("photocraft:paths") || {};

contextBridge.exposeInMainWorld("__PHOTOCRAFT_PATHS__", paths);
contextBridge.exposeInMainWorld("__PHOTOCRAFT_PLATFORM__", process.platform);
contextBridge.exposeInMainWorld("__PHOTOCRAFT_HOST__", {
  invoke: (method: string, args?: any[]) => ipcRenderer.invoke("photocraft:invoke", method, args || []),
  getState: () => ipcRenderer.invoke("photocraft:getState"),
  getWindowState: () => ipcRenderer.invoke("photocraft:getWindowState"),
  connect: () => ipcRenderer.invoke("photocraft:connect"),
  selectProgram: () => ipcRenderer.invoke("photocraft:selectProgram"),
  launch: () => ipcRenderer.invoke("photocraft:launch"),
  cancelExport: () => ipcRenderer.invoke("photocraft:cancelExport"),
  importPresets: () => ipcRenderer.invoke("photocraft:importPresets"),
  exportPresets: (content: string) => ipcRenderer.invoke("photocraft:exportPresets", content),
  revealPath: (filePath: string) => ipcRenderer.invoke("photocraft:revealPath", filePath),
  setAlwaysOnTop: (enabled: boolean) => ipcRenderer.send("photocraft:window", "alwaysOnTop", enabled),
  minimize: () => ipcRenderer.send("photocraft:window", "minimize"),
  close: () => ipcRenderer.send("photocraft:window", "close"),
  onState: (callback: (state: any) => void) => {
    ipcRenderer.on("photocraft:state", (_event, state) => callback(state));
  },
  onProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on("photocraft:progress", (_event, progress) => callback(progress));
  },
});
