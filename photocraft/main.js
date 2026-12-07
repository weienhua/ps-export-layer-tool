const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const { createService } = require("./host/service");

let mainWindow = null;
let service = null;

function ensureService() {
  if (!service) {
    service = createService({
      chooseFolder: async function () {
        const res = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory", "createDirectory"] });
        if (res.canceled || !res.filePaths.length) return null;
        return res.filePaths[0];
      },
    });
  }
  return service;
}

ipcMain.handle("pc:invoke", async function (event, method, args) {
  return ensureService().invoke(method, args || []);
});

ipcMain.handle("pc:openFile", async function () {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: "打开 PSD 文档",
    properties: ["openFile"],
    filters: [{ name: "Photoshop 文档", extensions: ["psd", "psb", "pcraft"] }],
  });
  if (res.canceled || !res.filePaths.length) return { success: false, error: "取消" };
  return ensureService().openFile(res.filePaths[0]);
});

ipcMain.on("pc:getDataPathSync", function (event) { event.returnValue = app.getPath("userData"); });

ipcMain.handle("pc:setAlwaysOnTop", function (event, enabled) {
  if (mainWindow) mainWindow.setAlwaysOnTop(!!enabled);
  return { success: true, data: { enabled: !!enabled } };
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 340,
    height: 900,
    minWidth: 260,
    minHeight: 500,
    title: "PS 图层导出工具 - PhotoCraft",
    backgroundColor: "#1f2126",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "dist", "index.html"));
  mainWindow.on("closed", function () { mainWindow = null; });
}

app.whenReady().then(function () {
  ensureService();
  createWindow();
  app.on("activate", function () { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", function () {
  if (service) service.dispose();
  if (process.platform !== "darwin") app.quit();
});
