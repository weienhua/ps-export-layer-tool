/**
 * PhotoCraft 图层导出工具 - Electron 主进程
 */

import { app, BrowserWindow, dialog, ipcMain, screen, shell } from "electron";
import path from "node:path";
import fs from "node:fs";
import { PhotocraftService } from "../core/service";
import { ensurePresetFile, findCepPresetPath, parsePresets, writePresetsFile } from "../core/presets";
import type { HostState, ProgressInfo } from "../core/types";

const APP_NAME = "PhotoCraft Layer Export";
app.setName(APP_NAME);

/** 面板是常规 GUI App，保证从 Launchpad、关闭窗口再点 Dock 图标时 Dock 图标始终存在 */
function ensureDockIcon(): void {
  if (process.platform !== "darwin") return;
  try {
    app.setActivationPolicy("regular");
    app.dock.show();
  } catch { /* ignore */ }
}

// 开发/沙箱环境可把 userData 指到可写目录
const USER_DATA_DIR = process.env.PHOTOCRAFT_USER_DATA || "";
if (USER_DATA_DIR) {
  try { fs.mkdirSync(USER_DATA_DIR, { recursive: true }); } catch { /* ignore */ }
  app.setPath("userData", USER_DATA_DIR);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow: BrowserWindow | null = null;
let service: PhotocraftService | null = null;
let windowMode: "dock" | "float" = "dock";
let alwaysOnTop = true;

function presetSeedPath(): string | null {
  const candidates = [
    path.join(process.resourcesPath || "", "presets", "default.json"),
    path.join(app.getAppPath(), "dist", "lib", "presets", "default.json"),
    path.join(app.getAppPath(), "src", "lib", "presets", "default.json"),
  ];
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) return candidate;
    } catch { /* ignore */ }
  }
  return null;
}

function sendState(state: HostState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("photocraft:state", state);
  }
}

function sendProgress(progress: ProgressInfo): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("photocraft:progress", progress);
  }
}

function createService(): PhotocraftService {
  if (service) return service;
  const userData = app.getPath("userData");
  ensurePresetFile(userData, presetSeedPath());
  service = new PhotocraftService({
    userData,
    seedPresetPath: presetSeedPath(),
    chooseFolder: async () => {
      const result = await dialog.showOpenDialog(mainWindow || undefined, {
        title: "选择导出目录",
        properties: ["openDirectory", "createDirectory"],
      });
      if (result.canceled || !result.filePaths.length) return null;
      return result.filePaths[0];
    },
    onState: sendState,
    onProgress: sendProgress,
  });
  service.start();
  return service;
}

function isWindows11(): boolean {
  if (process.platform !== "win32") return false;
  const build = Number((process.getSystemVersion() || "0").split(".")[2] || 0);
  return build >= 22000;
}

function loadWindowState(): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "window-state.json"), "utf8"));
  } catch {
    return {};
  }
}

function saveWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getBounds();
  try {
    fs.writeFileSync(
      path.join(app.getPath("userData"), "window-state.json"),
      JSON.stringify({ mode: windowMode, alwaysOnTop, bounds }, null, 2),
      "utf8"
    );
  } catch { /* ignore */ }
}

function applyDockMode(window: BrowserWindow): void {
  if (windowMode !== "dock") return;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const width = 360;
  window.setBounds({
    x: area.x + area.width - width,
    y: area.y,
    width,
    height: area.height,
  });
}

function createWindow(): void {
  const saved = loadWindowState();
  windowMode = saved.mode === "float" ? "float" : "dock";
  alwaysOnTop = saved.alwaysOnTop !== false;
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const width = 360;
  const savedBounds = windowMode === "float" && saved.bounds ? saved.bounds : null;
  const initialBounds = savedBounds
    ? { x: savedBounds.x, y: savedBounds.y, width: savedBounds.width, height: savedBounds.height }
    : { x: area.x + area.width - width, y: area.y, width, height: area.height };

  mainWindow = new BrowserWindow({
    ...initialBounds,
    minWidth: 320,
    minHeight: 520,
    show: false,
    frame: process.platform === "darwin",
    transparent: process.platform === "darwin" || isWindows11(),
    backgroundColor: process.platform === "darwin" || isWindows11() ? "#00000000" : "#1d1f25",
    hasShadow: true,
    resizable: true,
    movable: true,
    alwaysOnTop,
    fullscreenable: false,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "hidden",
    trafficLightPosition: process.platform === "darwin" ? { x: 12, y: 14 } : undefined,
    vibrancy: process.platform === "darwin" ? "under-window" : undefined,
    visualEffectState: process.platform === "darwin" ? "active" : undefined,
    roundedCorners: true,
    backgroundMaterial: isWindows11() ? "acrylic" : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setAlwaysOnTop(alwaysOnTop, "floating");
  mainWindow.on("show", ensureDockIcon);
  mainWindow.on("focus", ensureDockIcon);
  mainWindow.loadFile(path.join(app.getAppPath(), "dist", "index.photocraft.html"));
  mainWindow.once("ready-to-show", () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.webContents.once("did-finish-load", () => {
    const shot = process.env.PHOTOCRAFT_SCREENSHOT;
    if (shot) {
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.webContents.capturePage().then((image) => {
          try { fs.writeFileSync(shot, image.toPNG()); } catch (e) { console.log("[photocraft-shot-write]", String(e)); }
        }).catch((e) => console.log("[photocraft-shot-error]", String(e)));
      }, 2500);
    }
    if (process.env.PHOTOCRAFT_DUMP_STATE) {
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.webContents.executeJavaScript("JSON.stringify({status: document.querySelector('.conn-title') && document.querySelector('.conn-title').textContent, text: document.body.innerText.slice(0,1200)})")
          .then((value) => console.log("[photocraft-ui]", value))
          .catch((e) => console.log("[photocraft-ui-error]", String(e)));
      }, 2000);
    }
    if (process.env.PHOTOCRAFT_UI_PROBE) {
      setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const script = `(function(){
          const top = document.querySelector('.pc-top');
          const app = document.querySelector('.photocraft-app');
          const before = top ? top.getBoundingClientRect().top : null;
          window.scrollTo(0, 300);
          const after = top ? top.getBoundingClientRect().top : null;
          const titlebar = document.querySelector('.titlebar');
          return JSON.stringify({
            pcTop: top ? getComputedStyle(top).position : null,
            topBeforeScroll: before,
            topAfterScroll: after,
            appBackdrop: app ? getComputedStyle(app).backdropFilter : null,
            titlebarDrag: titlebar ? getComputedStyle(titlebar).webkitAppRegion : null,
            buttons: document.querySelectorAll('.tb-btn').length,
            collapseButtons: document.querySelectorAll('.tb-btn').length - (document.querySelector('.tb-btn.pin') ? 3 : 2),
            scrollbar: window.innerWidth - document.documentElement.clientWidth,
            titlebarTop: titlebar ? titlebar.getBoundingClientRect().top : null,
            pinText: document.querySelector('.tb-btn.pin') && document.querySelector('.tb-btn.pin').textContent
          });
        })()`;
        mainWindow.webContents.executeJavaScript(script)
          .then((value) => console.log("[photocraft-ui-probe]", value))
          .catch((e) => console.log("[photocraft-ui-probe-error]", String(e)));
      }, 2500);
    }
  });
  mainWindow.on("close", saveWindowState);
  mainWindow.on("closed", () => { mainWindow = null; });
  applyDockMode(mainWindow);
  if (process.platform === "darwin") {
    try { mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch { /* ignore */ }
  }
}

function registerIpc(): void {
  ipcMain.handle("photocraft:invoke", async (_event, method: string, args: any[]) => {
    return createService().invoke(method, args || []);
  });
  ipcMain.handle("photocraft:getState", async () => createService().getState());
  ipcMain.handle("photocraft:connect", async () => createService().connect());
  ipcMain.handle("photocraft:launch", async () => createService().launch());
  ipcMain.handle("photocraft:cancelExport", async () => { createService().cancelExport(); return { success: true }; });

  ipcMain.on("photocraft:paths", (event) => {
    event.returnValue = createService().getPaths();
  });

  ipcMain.on("photocraft:window", (_event, action: string, value?: any) => {
    if (!mainWindow) return;
    if (action === "minimize") mainWindow.minimize();
    if (action === "close") mainWindow.close();
    if (action === "alwaysOnTop") {
      alwaysOnTop = !!value;
      mainWindow.setAlwaysOnTop(alwaysOnTop, "floating");
      saveWindowState();
    }
    if (action === "mode") {
      windowMode = value === "float" ? "float" : "dock";
      applyDockMode(mainWindow);
      saveWindowState();
    }
  });

  ipcMain.handle("photocraft:importPresets", async () => {
    const defaultPath = findCepPresetPath() || undefined;
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: "导入 CEP 预设",
      defaultPath,
      properties: ["openFile"],
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePaths.length) return { success: false, error: "用户取消" };
    const source = result.filePaths[0];
    let text = "";
    try { text = fs.readFileSync(source, "utf8"); } catch (e: any) {
      return { success: false, error: "读取预设失败: " + (e && e.message ? e.message : e) };
    }
    const presets = parsePresets(text);
    if (!presets) return { success: false, error: "预设文件格式无效" };
    const choice = await dialog.showMessageBox(mainWindow || undefined, {
      type: "question",
      buttons: ["合并（同名覆盖）", "替换全部", "取消"],
      defaultId: 0,
      cancelId: 2,
      title: "导入预设",
      message: `找到 ${presets.length} 个预设，如何处理？`,
      detail: source,
    });
    if (choice.response === 2) return { success: false, error: "用户取消" };
    return {
      success: true,
      data: {
        presets,
        mode: choice.response === 1 ? "replace" : "merge",
        sourcePath: source,
      },
    };
  });

  ipcMain.handle("photocraft:exportPresets", async (_event, content: string) => {
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: "导出预设",
      defaultPath: "photocraft-presets.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath) return { success: false, error: "用户取消" };
    try {
      writePresetsFile(result.filePath, JSON.parse(content));
      return { success: true, data: { path: result.filePath } };
    } catch (e: any) {
      return { success: false, error: String(e && e.message ? e.message : e) };
    }
  });

  ipcMain.handle("photocraft:revealPath", async (_event, filePath: string) => {
    if (filePath) shell.showItemInFolder(filePath);
    return { success: true };
  });
}

app.on("second-instance", () => {
  ensureDockIcon();
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  ensureDockIcon();
  createService();
  registerIpc();
  createWindow();
  app.on("activate", () => {
    ensureDockIcon();
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (mainWindow) mainWindow.show();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (service) service.dispose();
});
