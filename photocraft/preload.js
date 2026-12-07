const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("photocraftHost", {
  isElectron: true,
  invoke: function (method, args) { return ipcRenderer.invoke("pc:invoke", method, args || []); },
  openFile: function () { return ipcRenderer.invoke("pc:openFile"); },
  setAlwaysOnTop: function (enabled) { return ipcRenderer.invoke("pc:setAlwaysOnTop", enabled); },
  getDataPathSync: function () { return ipcRenderer.sendSync("pc:getDataPathSync"); },
});
