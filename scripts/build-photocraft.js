#!/usr/bin/env node
/**
 * 构建 PhotoCraft 伴生面板安装包
 *
 * macOS: electron-builder 出 .app → 规范化符号链接 → ditto zip / hdiutil DMG → pkgbuild/productbuild 系统域 .pkg
 * Windows: 默认 ZIP + NSIS；--nsis 仅安装包；--app-only 仅生成目录
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = path.resolve(__dirname, "..");
const VERSION = (process.env.VERSION || require(path.join(ROOT, "package.json")).version).replace(/^v/, "");
const OUT_DIR = path.join(ROOT, "installer", "photocraft");
const BUILDER = path.join(ROOT, "node_modules", "electron-builder", "cli.js");
const APP_ID = "com.exportlayertool.photocraft";
const PRODUCT = "PhotoCraft Layer Export";

function log(message) { console.log("[photocraft] " + message); }

function run(command, args, options = {}) {
  log("$ " + [command].concat(args).join(" "));
  execFileSync(command, args, { cwd: ROOT, stdio: "inherit", ...options });
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  // Node >=16 默认会把相对符号链接解析成指向 src 的绝对路径，导致 App 移动后崩溃；
  // verbatimSymlinks 保留 Electron framework 的相对链接。
  fs.cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
}

function stripAppleDouble(root) {
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      const full = path.join(root, entry.name);
      if (entry.name.startsWith("._")) {
        fs.rmSync(full, { force: true, recursive: true });
      } else if (entry.isDirectory()) {
        stripAppleDouble(full);
      }
    }
  } catch { /* ignore */ }
}

/**
 * electron-builder 在 macOS 26 上可能把 framework 的符号链接写成指向构建目录的绝对路径；
 * 安装/拖到 /Applications 后构建目录不在，Dyld 会报 Electron Framework missing。
 * 把 app 内部所有绝对符号链接改成相对路径，保证 app 自包含。
 */
function normalizeAppSymlinks(root) {
  const rootAbs = path.resolve(root);
  const prefix = rootAbs + path.sep;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        const target = fs.readlinkSync(full);
        if (!path.isAbsolute(target)) continue;
        const resolved = path.resolve(target);
        if (resolved === rootAbs || resolved.startsWith(prefix)) {
          const rel = path.relative(path.dirname(full), resolved);
          fs.unlinkSync(full);
          fs.symlinkSync(rel, full);
          log("symlink " + path.relative(rootAbs, full) + " -> " + rel);
        } else {
          log("警告：外部绝对符号链接 " + full + " -> " + target);
        }
      } else if (entry.isDirectory()) {
        walk(full);
      }
    }
  }
  walk(rootAbs);
}

function findApp(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name.endsWith(".app")) return full;
  }
  return null;
}

function macBuild() {
  const releaseDir = path.join(ROOT, "dist-photocraft", "release");
  fs.rmSync(releaseDir, { recursive: true, force: true });
  run(process.execPath, [BUILDER, "--mac", "dir", "--universal", "--publish", "never", "--config", "electron-builder.photocraft.yml"], {
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: "false",
      electron_config_cache: process.env.electron_config_cache || path.join(os.tmpdir(), "electron-cache"),
      ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE || path.join(os.tmpdir(), "electron-builder-cache"),
    },
  });
  const appDir = path.join(releaseDir, "mac-universal");
  const app = findApp(appDir) || findApp(path.join(releaseDir, "mac"));
  if (!app) throw new Error("electron-builder 未生成 .app");
  stripAppleDouble(app);
  normalizeAppSymlinks(app);

  if (process.argv.includes("--app-only")) {
    log("仅构建 .app（不生成 zip/pkg/dmg）：" + app);
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const zipPath = path.join(OUT_DIR, `PhotoCraft-LayerTool-${VERSION}-mac-universal.zip`);
  run("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", app, zipPath]);

  // 便携 DMG：拖到 Applications 即可，不写 pkg receipt；userData/预设仍在 ~/Library/Application Support
  const dmgPath = path.join(OUT_DIR, `PhotoCraft-LayerTool-${VERSION}-mac-universal.dmg`);
  try { fs.rmSync(dmgPath, { force: true }); } catch { /* ignore */ }
  const dmgTemp = path.join(ROOT, ".installer-temp", "photocraft-dmg");
  fs.rmSync(dmgTemp, { recursive: true, force: true });
  const dmgRoot = path.join(dmgTemp, "root");
  fs.mkdirSync(dmgRoot, { recursive: true });
  copyDir(app, path.join(dmgRoot, `${PRODUCT}.app`));
  stripAppleDouble(path.join(dmgRoot, `${PRODUCT}.app`));
  normalizeAppSymlinks(path.join(dmgRoot, `${PRODUCT}.app`));
  try { fs.symlinkSync("/Applications", path.join(dmgRoot, "Applications")); } catch { /* ignore */ }
  if (process.env.SKIP_DMG === "1") {
    log("SKIP_DMG=1，跳过 DMG");
  } else {
    try {
      run("hdiutil", [
        "create",
        "-volname", PRODUCT,
        "-srcfolder", dmgRoot,
        "-ov",
        "-format", "UDZO",
        "-fs", "HFS+",
        dmgPath,
      ]);
    } catch (e) {
      // 某些沙箱/CI 环境不允许挂载磁盘；DMG 失败不阻塞 pkg/zip
      log("DMG 构建失败，已跳过：" + String(e && e.message ? e.message : e));
      try { fs.rmSync(dmgPath, { force: true }); } catch { /* ignore */ }
    }
  }
  fs.rmSync(dmgTemp, { recursive: true, force: true });

  const temp = path.join(ROOT, ".installer-temp", "photocraft-pkg");
  fs.rmSync(temp, { recursive: true, force: true });
  const payloadRoot = path.join(temp, "root");
  const payloadApp = path.join(payloadRoot, "Applications", `${PRODUCT}.app`);
  copyDir(app, payloadApp);
  stripAppleDouble(payloadApp);
  normalizeAppSymlinks(payloadApp);

  const scripts = path.join(temp, "scripts");
  fs.mkdirSync(scripts, { recursive: true });
  const preinstall = `#!/bin/sh
set -e
# 结束旧面板；清掉旧 receipt，避免 Installer 把新包装到旧构建路径（bundle relocation）
pkill -f "${PRODUCT}.app/Contents/MacOS/${PRODUCT}" >/dev/null 2>&1 || true
pkgutil --forget ${APP_ID} >/dev/null 2>&1 || true
exit 0
`;
  const postinstall = `#!/bin/sh
set -e
APP="/Applications/${PRODUCT}.app"
# 清理旧版本可能装在用户目录的副本/收据，避免 Launchpad 出现两份或 Installer 认为仍已安装
for home in /Users/*; do
  [ -d "\${home}" ] || continue
  rm -rf "\${home}/Applications/${PRODUCT}.app"
  rm -rf "\${home}/Library/Receipts/com.exportlayertool.photocraft.bom"
  rm -f  "\${home}/Library/Receipts/com.exportlayertool.photocraft.plist"
done
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if [ -x "\${LSREGISTER}" ] && [ -d "\${APP}" ]; then
  "\${LSREGISTER}" -f "\${APP}" >/dev/null 2>&1 || true
fi
exit 0
`;
  const uninstallPost = `#!/bin/sh
set -e
rm -rf "/Applications/${PRODUCT}.app"
for home in /Users/*; do
  [ -d "\${home}" ] || continue
  rm -rf "\${home}/Applications/${PRODUCT}.app"
  rm -rf "\${home}/Library/Receipts/com.exportlayertool.photocraft.bom"
  rm -f  "\${home}/Library/Receipts/com.exportlayertool.photocraft.plist"
done
pkgutil --forget com.exportlayertool.photocraft >/dev/null 2>&1 || true
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if [ -x "\${LSREGISTER}" ]; then
  "\${LSREGISTER}" -f /Applications >/dev/null 2>&1 || true
fi
exit 0
`;
  fs.writeFileSync(path.join(scripts, "preinstall"), preinstall, { mode: 0o755 });
  fs.writeFileSync(path.join(scripts, "postinstall"), postinstall, { mode: 0o755 });

  const resources = path.join(temp, "resources");
  fs.mkdirSync(resources, { recursive: true });
  fs.writeFileSync(path.join(resources, "welcome.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h2>PhotoCraft 图层导出工具 ${VERSION}</h2><p>安装到 Applications 文件夹（/Applications），安装后可在 Launchpad 中找到。</p></body></html>`, "utf8");
  fs.writeFileSync(path.join(resources, "conclusion.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h2>安装完成</h2><p>从 Launchpad、Spotlight 或 Applications 启动 PhotoCraft Layer Export。</p></body></html>`, "utf8");

  const componentPlist = path.join(temp, "components.plist");
  fs.writeFileSync(componentPlist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><array><dict>
<key>BundleHasStrictIdentifier</key><true/>
<key>BundleIsRelocatable</key><false/>
<key>BundleIsVersionChecked</key><true/>
<key>BundleOverwriteAction</key><string>upgrade</string>
<key>RootRelativeBundlePath</key><string>Applications/${PRODUCT}.app</string>
</dict></array></plist>
`, "utf8");

  const comp = path.join(temp, "photocraft-comp.pkg");
  run("pkgbuild", [
    "--root", payloadRoot,
    "--component-plist", componentPlist,
    "--identifier", APP_ID,
    "--version", VERSION,
    "--install-location", "/",
    "--scripts", scripts,
    comp,
  ]);

  const distXml = path.join(temp, "distribution.xml");
  fs.writeFileSync(distXml, `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="1">
  <title>PhotoCraft 图层导出工具 ${VERSION}</title>
  <organization>${APP_ID}</organization>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <options customize="never" require-scripts="true" rootVolumeOnly="true" hostArchitectures="x86_64,arm64"/>
  <welcome file="welcome.html" mime-type="text/html"/>
  <conclusion file="conclusion.html" mime-type="text/html"/>
  <choices-outline><line choice="default"><line choice="${APP_ID}"/></line></choices-outline>
  <choice id="default"/>
  <choice id="${APP_ID}" visible="false"><pkg-ref id="${APP_ID}"/></choice>
  <pkg-ref id="${APP_ID}" version="${VERSION}" onConclusion="none">photocraft-comp.pkg</pkg-ref>
</installer-gui-script>
`);
  const pkgPath = path.join(OUT_DIR, `PhotoCraft-LayerTool-${VERSION}-mac-universal.pkg`);
  run("productbuild", ["--distribution", distXml, "--resources", resources, "--package-path", temp, pkgPath]);

  const uninstallScripts = path.join(temp, "uninstall-scripts");
  fs.mkdirSync(uninstallScripts, { recursive: true });
  fs.writeFileSync(path.join(uninstallScripts, "postinstall"), uninstallPost, { mode: 0o755 });
  const uninstallComp = path.join(temp, "uninstall-comp.pkg");
  run("pkgbuild", ["--nopayload", "--identifier", APP_ID + ".uninstaller", "--version", VERSION, "--scripts", uninstallScripts, uninstallComp]);
  const uninstallDist = path.join(temp, "uninstall-distribution.xml");
  fs.writeFileSync(uninstallDist, `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="1">
  <title>卸载 PhotoCraft 图层导出工具</title>
  <organization>${APP_ID}</organization>
  <domains enable_anywhere="false" enable_currentUserHome="false" enable_localSystem="true"/>
  <options customize="never" require-scripts="true" rootVolumeOnly="true" hostArchitectures="x86_64,arm64"/>
  <welcome file="welcome.html" mime-type="text/html"/>
  <choices-outline><line choice="default"><line choice="${APP_ID}.uninstaller"/></line></choices-outline>
  <choice id="default"/>
  <choice id="${APP_ID}.uninstaller" visible="false"><pkg-ref id="${APP_ID}.uninstaller"/></choice>
  <pkg-ref id="${APP_ID}.uninstaller" version="${VERSION}" onConclusion="none">uninstall-comp.pkg</pkg-ref>
</installer-gui-script>
`);
  fs.writeFileSync(path.join(resources, "welcome.html"), `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h2>卸载 PhotoCraft 图层导出工具</h2><p>仅删除 /Applications/PhotoCraft Layer Export.app；用户预设保留。</p></body></html>`, "utf8");
  const uninstallPkg = path.join(OUT_DIR, `PhotoCraft-LayerTool-${VERSION}-uninstaller.pkg`);
  run("productbuild", ["--distribution", uninstallDist, "--resources", resources, "--package-path", temp, uninstallPkg]);

  const identity = process.env.MACOS_INSTALLER_IDENTITY;
  if (identity) {
    for (const file of [pkgPath, uninstallPkg]) {
      const signed = file + ".signed";
      run("productsign", ["--sign", identity, "--timestamp", file, signed]);
      fs.renameSync(signed, file);
    }
  } else {
    log("未设置 MACOS_INSTALLER_IDENTITY，pkg 未签名（Gatekeeper 提示属预期）");
  }

  fs.rmSync(temp, { recursive: true, force: true });
  log("macOS 产物：" + fs.readdirSync(OUT_DIR).join(", "));
}

function winBuild() {
  const appOnly = process.argv.includes("--app-only");
  const nsis = process.argv.includes("--nsis");
  const targets = appOnly ? ["dir"] : (nsis ? ["nsis"] : ["zip", "nsis"]);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // NSIS must be able to create and execute temporary files. A private build
  // directory avoids broken permissions/stale files in the system TEMP folder.
  const buildTemp = fs.mkdtempSync(path.join(ROOT, ".tmp-photocraft-build-"));
  try {
    run(process.execPath, ["--require", path.join(__dirname, "electron-builder-win-env.cjs"),
      BUILDER, "--win", ...targets, "--publish", "never", "--config", "electron-builder.photocraft.yml"], {
      env: {
        ...process.env,
        TEMP: buildTemp,
        TMP: buildTemp,
        CSC_IDENTITY_AUTO_DISCOVERY: "false",
        electron_config_cache: process.env.electron_config_cache || path.join(os.tmpdir(), "electron-cache"),
        ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE || path.join(os.tmpdir(), "electron-builder-cache"),
      },
    });
  } finally {
    // mkdtempSync above creates this exact absolute directory inside ROOT.
    fs.rmSync(buildTemp, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
  }
  const releaseDir = path.join(ROOT, "dist-photocraft", "release");
  if (appOnly) {
    log("仅构建 Windows 应用目录：" + path.join(releaseDir, "win-unpacked"));
    return;
  }
  const copied = [];
  for (const entry of fs.readdirSync(releaseDir)) {
    const expected = nsis ? /-Setup\.exe$/i : /(-Setup\.exe|\.zip)$/i;
    if (entry.startsWith(`PhotoCraft-LayerTool-${VERSION}-win-`) && expected.test(entry)) {
      fs.copyFileSync(path.join(releaseDir, entry), path.join(OUT_DIR, entry));
      copied.push(entry);
    }
  }
  if (!copied.length) throw new Error("未找到本次 Windows 打包产物");
  log("Windows 产物：" + copied.join(", "));
  if (!nsis) {
    log("请将 ZIP 解压到项目目录之外；安装包也请复制到项目目录之外再运行，避免继承工作区 Low 标签。");
  }
}

function main() {
  if (!fs.existsSync(BUILDER)) {
    console.error("缺少 electron-builder，请先 npm install");
    process.exit(1);
  }
  if (process.platform === "darwin") macBuild();
  else if (process.platform === "win32") winBuild();
  else {
    console.error("Photocraft 安装包当前只支持 macOS / Windows");
    process.exit(1);
  }
}

main();
