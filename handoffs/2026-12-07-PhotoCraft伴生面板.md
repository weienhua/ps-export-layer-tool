# 2026-12-07 — PhotoCraft 伴生面板

> 本 session 在 macOS（Darwin arm64 / macOS 26.5.2 / Node v22.23.2 / Electron 45.6.1 / electron-builder 26.18.0）完成。
> 工作区**未提交**。PhotoCraft 0.24.2 已安装；测试进程已停止。

## 完成的工作

- [x] **P0 真实探针**：启动 `PhotoCraft --control 7878 --control-token-file ... --automation-read-root/write-root ...`，验证 challenge auth、`session.inspect` 必须走 `engine.execute`、`layer.copyToDocument`、`image.trim`（含效果）、`image.canvasSize`、`layer.translate`、`app.save`（只允许写根内）、`file.close {save:"discard"}`、中文文件名；确认 `layer.exportAs` / `layer.quickExportAsPng` / `file.export.layersToFiles` 被控制通道拒绝。结果见 `docs/photocraft-probe.md`、探针 `scripts/photocraft-probe.mjs`。
- [x] **宿主抽象**：`src/host/{types,log,cep,photocraft,index}.ts`；`src/bridge.ts` 改为 `HostBridge` 门面；CEP 行为保持；新增 `hostLabel()` 文案。
- [x] **共享纯数学**：`src/jsx/modules/exportMath.ts`；`exportUtils.ts` 改为 re-export；CEP JSX 构建通过。
- [x] **PhotoCraft 核心**：`photocraft/core/` 控制通道客户端（challenge auth/串行队列/超时）、discovery、launcher、service、export-engine、staging、presets、text-layout。
- [x] **导出引擎**：工作文档 + `layer.copyToDocument` + `image.trim` + 图层表面并集 + `image.canvasSize` + `layer.translate` + `app.save`；统一/自由/文字三模式；真实 PhotoCraft 导出通过。
- [x] **Electron 壳**：`photocraft/electron/main.ts` + `preload.ts`；单实例；连接状态；启动按钮；无边框/毛玻璃/主题/贴边/置顶；顶部导航固定；预加载路径注入。
- [x] **UI**：`TitleBar.vue`、`ConnectionBanner.vue`、`SettingsDrawer.vue`（导出进度条已按 CEP 行为移除）；同一套 Vue 组件；`src/index.photocraft.html` 共用 bundle；亮/暗主题变量；D5 预设导入/导出在设置抽屉。
- [x] **预设**：`userData/presets/default.json`，首次种子、原子写、`.bak`、损坏回退、从 CEP 导入/导出。
- [x] **命令**：`build` / `package` / `clean` / `release` 纳入 Photocraft；`build:photocraft`、`package:photocraft`、`dev:photocraft`、`test:photocraft`、`probe:photocraft`、`verify:photocraft-pkg`。
- [x] **macOS 安装包**：electron-builder universal `.app` → zip → 系统域 `.pkg`（`/Applications`，Launchpad 可见）+ 卸载 pkg；未签名（`MACOS_INSTALLER_IDENTITY` 可选）。
- [x] **Windows 配置**：electron-builder NSIS + portable（未在 Windows 实机验证）。
- [x] **测试**：`npm run test:photocraft` 13 项全绿；`npm run verify:photocraft-pkg` 通过；真实 PhotoCraft 三模式导出 + `verify:export` 通过。

## 产物

- `installer/photocraft/PhotoCraft-LayerTool-1.4.0-mac-universal.pkg`（约 215 MB）
- `installer/photocraft/PhotoCraft-LayerTool-1.4.0-mac-universal.zip`
- `installer/photocraft/PhotoCraft-LayerTool-1.4.0-uninstaller.pkg`
- `dist-photocraft/release/mac-universal/PhotoCraft Layer Export.app`

## 已验证

- CEP：`npm run build`、`build:jsx`、三 Tab 代码未改；`npm run verify:export` 对现有导出目录通过。
- PhotoCraft：
  - 文本：`A` / `周` 180px + 投影，统一画布 211×237，PNG 输出，`verify:export` 包围盒正常。
  - 图层：180px 文本 + 60/20 投影，统一画布 296×270，内容 265×240，四边留白 15/15/15/16。
  - 自由：JPG 276×250，文件有效。
  - 真实进程内导出（未保存文档）；临时文档关闭、源文档恢复。
  - 面板 built app 启动、连接、预设 22 项加载、DOM 文案正确（`PhotoCraft` hostLabel）。
  - `pkg` 系统域安装（`installer -dominfo` = LocalSystem）、payload 含 app/app.asar、卸载包无 payload。

## 2026-12-07 22:30 用户反馈修复

- [x] 任务列表已更新（旧 todo 全部完成，不再显示“1 进行中 / 8 待处理”）。
- [x] pkg 安装界面 HTML 增加 `<meta charset="utf-8">`，卸载/安装 welcome 均为 UTF-8；`pkgutil --expand-full` 已验证。
- [x] 置顶按钮改为斜钉子 `📌`。
- [x] pkg 改为系统域 `/Applications`（`installer -dominfo` = `LocalSystem`），Launchpad 可见；postinstall 清理旧 `~/Applications` 副本。
- [x] 删除右上角收起箭头/折叠逻辑（TitleBar/App/main/preload 均已清理）。
- [x] 字体未安装弹窗 Teleport 到 body，居中显示；修复 IPC 参数 Proxy 的 `object could not be cloned`（`cloneArgs` 深拷贝）。
- [x] 隐藏 Photocraft 窗口滚动条（`::-webkit-scrollbar = 0` + `scrollbar-width: none`）。
- [x] 顶部名称/连接状态/设置/置顶固定为 sticky 导航栏；整个标题栏可拖动。
- [x] 移除自建导出进度条/取消 UI（`ExportProgress.vue` 删除），保留 CEP 原有小进度提示。
- 回归：built app UI probe 显示 `pcTop:sticky`、`topAfterScroll:0`、`appBackdrop:none`、`scrollbar:0`、`buttons:2`、`pinText:📌`、状态文字「未受控」；pkg `LocalSystem`；13 项测试通过。
- 最终产物 2026-12-07 22:34 重建（含状态文字、系统域 pkg、UTF-8 welcome）；旧运行中的面板需退出/重启或重新安装。

## 2026-12-07 22:44 卸载问题诊断

- 22:05 的安装来自旧版 pkg，安装目标是用户域（日志 `destination=/Users/lxy`，app 落到 `~/Applications`，收据在 `~/Library/Receipts`）。
- 22:41 的卸载包实际执行成功，并删除了 `~/Applications` 下的 app；但旧收据未清，且用户看到的运行实例是 `dist-photocraft/release/.../PhotoCraft Layer Export.app`（开发构建），卸载器不会删除项目目录。
- 已修：uninstaller 现在删除 `/Applications`、旧 `~/Applications`、`~/Library/Receipts/com.exportlayertool.photocraft.*`，并 `pkgutil --forget` + `lsregister -f /Applications`；installer postinstall 也清理旧用户域收据。
- 新 pkg 为系统域 `/Applications`；需管理员授权。Launchpad 旧图标可用 `killall Dock` 刷新。

## 2026-12-07 22:54 Installer 重定位（卸载/clean 问题根因）

- 根因：`pkgbuild` 默认 `relocatable=true`。22:48 安装时，系统里正在运行同 bundle id/版本的开发构建，Installer 把 `Applications/PhotoCraft Layer Export.app` **relocated 到项目 `dist-photocraft/release/...`**（安装日志有明确 `relocated to`），导致：
  - `/Applications` 没有 app；
  - 项目开发构建被 root 所有，`npm run clean` 报 EACCES。
- 修复：`scripts/build-photocraft.js` 生成 `components.plist`，设置 `BundleIsRelocatable=false`、`BundleIsVersionChecked=true`、`BundleHasStrictIdentifier=true`；preinstall 先 `pkgutil --forget`。22:54 的 pkg 已验证 `relocatable="false"`、`install-location="/"`。
- 旧 root 构建已移到 `.root-owned-release/`（clean 不再碰它）；需用户 `sudo chown`/`sudo rm -rf` 清理。
- 打开方式：重新安装 22:54 pkg 后 `open "/Applications/PhotoCraft Layer Export.app"`；不要从项目 `dist-photocraft/release` 或 `.root-owned-release` 打开。
- 旧 receipt：`pkgutil --forget com.exportlayertool.photocraft`；新 uninstaller 也会清用户 receipt。

## 2026-12-08 11:05 第二轮用户反馈修复

- [x] 顶部 Toast 不再盖导航：App 用 ResizeObserver 把 `.pc-top` 实际高度写入 `--pc-top-height`，Toast top 动态下移。
- [x] 文字导出字体信息不显示：`BatchExportTab` 在 `noDocument` 时不再永久停止轮询；打开 PhotoCraft/选中文本图层后 1s 内自动出现。
- [x] 日期-中文/时间-中文 `nothing to trim to`：根因是 `image.trim` 把内容移到 0,0 后 `resetCanvas(topLeft)` 使隐藏模板逐项漂移，14 项后副本移出画布。复制后、编辑前对**可见副本**执行 `recenterLayer`（隐藏模板 translate 无效）；`image.trim` 空内容时跳过并计入 skipped，不中断整批。
- [x] 底部就绪栏遮挡：Photocraft `.app-body` 增加 48px 底部 padding。
- [x] 调试模式打包：`npm run package:photocraft:debug`（Node wrapper 设置 `DEBUG_PANEL=1`）；webpack `__DEBUG__` 支持该变量。
- [x] 免安装运行：直接 `open "dist-photocraft/release/mac-universal/PhotoCraft Layer Export.app"`；便携 zip 同理。
- 真实 PhotoCraft 回归：22 个预设全部 `measureCharacters` 通过；22 个预设全部 `exportText` 成功，0 skipped；时间/日期中文导出各 14 项。
- 最终 pkg 11:05 重新构建，`verify-photocraft-pkg.sh` 全通过（LocalSystem / 非重定位 / 清理 receipt）。

## 2026-12-08 11:27 DMG / 命令 / Dock 修复

- 新增 `PhotoCraft-LayerTool-1.4.0-mac-universal.dmg`：内含 app + `/Applications` 符号链接，拖拽安装；`hdiutil verify` 与挂载检查通过。DMG 不写 Installer receipt，预设仍在 `~/Library/Application Support/PhotoCraft Layer Export/presets/default.json`，与 pkg/zip 共用。
- `scripts/build-photocraft.js` 现在同时生成 app/zip/dmg/pkg；`SKIP_DMG=1` 可跳过 DMG；沙箱下 hdiutil 失败会跳过并继续 pkg/zip。
- 新增 `npm run build:photocraft:app`：只重建 `dist-photocraft/release/...app`，不生成 zip/pkg/dmg；`npm run build` 不会更新 .app。
- Dock 图标：新增 `app.setActivationPolicy("regular")` + `app.dock.show()`；实测 `lsappinfo ... ApplicationType=Foreground`，图标不再缺失。
- 文档已区分 dev（CEP watch / dev:photocraft）、build（编译不打包 app）、package（全量安装包）。

## 2026-12-08 11:39 DMG 安装后启动崩溃

- 崩溃日志：`dyld: Library not loaded: @rpath/Electron Framework.framework/Electron Framework`，路径指向构建目录下的 `PhotoCraft Layer Export.app`。
- 根因：electron-builder 在 macOS 26 生成的 Electron Framework 等符号链接是**绝对路径**（指向 `dist-photocraft/release/...`）。DMG/zip/pkg 原样保留链接；项目构建目录被移动/删除后，安装到 `/Applications` 的 App 就缺 Electron Framework 而崩溃。
- 修复：`scripts/build-photocraft.js` 新增 `normalizeAppSymlinks()`，在打包前把 App 内部绝对符号链接改为相对链接；同时 `copyDir()` 使用 `verbatimSymlinks: true`（Node `fs.cpSync` 默认会把相对链接解析成指向源目录的绝对链接，这是 DMG/pkg 仍然坏掉的真正原因）。DMG 的 app 与 pkg payload app 都已验证无绝对链接；用 `ditto` 复制到 `/tmp` 启动成功，ApplicationType=Foreground，无新崩溃。
- 旧 `/Applications/PhotoCraft Layer Export.app` 是坏副本，必须用新 dmg/pkg 覆盖；不能只补项目目录。

## 2026-12-08 11:57 Dock 图标消失优化

- 现象：Cmd+W 关闭窗口后 Dock 图标还在；点 Dock 重新打开面板后图标消失；面板可见时再点图标又出现。
- 处理：`ensureDockIcon()` 不再只在 ready 调用；`app.on("activate")`、`window.on("show")`、`window.on("focus")`、`second-instance` 都重新设置 `regular` + `app.dock.show()`，避免重新建窗时被 macOS 当成 UIElement/隐藏。
- 新版 App 重建后需重新安装 DMG/PKG；旧 App 不含此修复。

## 已知问题 / 注意事项

- **未在 Windows 实机验证** NSIS/portable；只能在 CI/windows 上跑 `npm run package`。
- **未签名**：macOS pkg/app 是 adhoc；Gatekeeper 会提示；`MACOS_INSTALLER_IDENTITY` 有值才 productsign，公证未做。
- **最新产物**（2026-12-08 11:56）为 DMG / PKG / ZIP / uninstaller：已修复绝对符号链接、Dock 生命周期、pkg 非重定位、receipt 清理；DMG 已验证自包含，可直接拖入 Applications。
- **截图不可用**：当前沙箱 `screencapture` 被拒绝，无法提供窗口截图；UI 通过 `webContents.executeJavaScript` 文案/状态检查。
- **临时工作文档可见**：`app.save` 只能 active 文档，导出时 Craft 会出现 `_photocraft_export_*`；结束自动关闭。
- **效果边距**：`EFFECT_MARGIN=1024`；超大阴影/描边可能裁切，需要时调整并复测。
- **文字渲染**：以 PhotoCraft 光栅化为准，与 PS 可能有 1px/字距差异；`alignFallback` 已保留。
- **启动测试**：当前沙箱 `ELECTRON_RUN_AS_NODE=1` 会干扰 Electron；运行面板需 `ELECTRON_RUN_AS_NODE= electron ... --no-sandbox`（仅本环境）。
- **面板安装 pkg** 已切到 `/Applications`（Launchpad 可见）；`installer -dominfo`/payload 已断言，但未在干净用户环境双击验证。
- **`.tmp-*` / `.installer-temp` / `dist-photocraft` / `installer` 已 gitignore**；测试进程已停止，临时数据已清理。

## 下一步

1. 干净 macOS 用户环境用新 DMG 拖入 `/Applications`，确认启动、Dock 图标、`Cmd+W` 再点 Dock、预设种子正常。
2. Windows CI（windows-latest）跑 `npm run package`，实机验证 NSIS/portable、单实例、启动 PhotoCraft。
3. 代码审查（`code-review`）：重点看 `service.ts` 状态机、`export-engine.ts` recenter/内容框、`main.ts` Dock/单实例/符号链接打包路径。
4. 提交/发版（`npm run release ...`）；release 会在本地 `npm run package`（mac 出 CEP + PhotoCraft 的 pkg/dmg/zip，Windows 产物由 CI）。
