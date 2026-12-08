// Loaded only by the Windows packaging process.
// electron-builder 26.18 passes only __COMPAT_LAYER when running the NSIS
// uninstaller generator. Preserve TEMP/TMP and the Windows system environment.
// Keep this workaround out of node_modules so npm ci does not discard it.
if (process.platform === "win32") {
  const { WineVmManager } = require("app-builder-lib/out/vm/WineVm");
  const original = WineVmManager.prototype.execWine;
  WineVmManager.prototype.execWine = function (args) {
    const options = args.options || {};
    return original.call(this, {
      ...args,
      options: { ...options, env: { ...process.env, ...options.env } },
    });
  };

  // Newly extracted executables can be briefly locked by Windows scanners.
  // Retry only a failed open; never retry a partially completed write.
  const resources = require("app-builder-lib/out/util/resEdit");
  const editResources = resources.editWindowsResources;
  resources.editWindowsResources = async function (options) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await editResources(options);
      } catch (error) {
        if (error.code !== "EBUSY" || error.syscall !== "open" || attempt >= 3) throw error;
        console.log("[photocraft] EXE 暂时被占用，稍后重试资源写入（" + (attempt + 1) + "/3）");
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  };
}
