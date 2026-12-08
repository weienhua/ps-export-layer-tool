# 2026-12-08 — Windows 打包与 PhotoCraft 面板完善

## 完成的工作

- [x] 排查 Windows 构建及启动失败：工作区 Low 完整性标签影响 NSIS 临时文件和 Electron 初始化；相同 ZIP 在工作区外重新解压可正常运行。未删除安全标签、未使用 `--no-sandbox` 作为修复。
- [x] 默认 Windows 打包产出 ZIP + NSIS Setup.exe，删除自解压 portable 目标，保留 `package:photocraft:nsis`（仅安装包）。Windows builder 子进程环境继承、独立 TEMP、资源编辑 EBUSY 重试，以及 debug 包 npm 调用已修复。
- [x] 默认窗口宽度 368 DIP（两列预设），最小宽高独立设为 75 DIP，用户可缩为一列；CEP manifest 同步。位置、大小、置顶保存到 window-state.json；移除贴边/浮动选项及相关 IPC，只首次启动靠右。
- [x] Windows 去除 Acrylic，透明背景 + 四角裁切；截图四角 alpha=0。外部已运行但未受控时提示先保存、关闭 PhotoCraft，再通过面板启动。
- [x] CEP / PhotoCraft 预设标题右侧都有导入、导出按钮，共用 JSON 格式；CEP 同名合并，PhotoCraft 可合并/替换。验证格式、取消、写入失败提示。新增 `$.HostScript.selectPresetFile`，宿主版本为 `2026.12.08-预设交换-2`。
- [x] 新增 `photocraft/core/install-path.ts`：优先用户手动路径，再查 Windows 运行进程、App Paths/卸载注册表、独立安装和 ArtCraft 常见目录、本地磁盘；昂贵查询缓存 30 秒、超时 5 秒。任意深层自定义目录不全盘遍历，提供原生选择程序入口；Windows 选 PhotoCraft.exe，macOS 选 PhotoCraft.app。
- [x] 设置页移除预设重复入口，保留置顶和程序选择。关闭按钮 y=24–52 与标题栏拖动区重叠：设置打开时标题栏和覆盖层都 no-drag；修复在全局 style.css 中，Vue scoped 的首次写法未生效，已替换。
- [x] 同步 AGENTS.md、CLAUDE.md、README.md、doc/使用文档.md、docs/photocraft*.md。

## 进行中的工作

- 无后台构建或测试应用需要继续；本轮用户明确要求的修改已完成。
- **尚未提交 Git**。分支 `main`，基准 `d875f15`。大量已修改文件和新增文件均属于本会话工作；不要覆盖、清理或假定已提交。用户未授权 push/release。

## 下一步计划

1. 接收用户对最终 Windows 成品的反馈；若继续修改，先看 `git status`，保留全部现有差异。
2. 在 Photoshop 中实测 CEP 原生 JSON 打开/保存对话框和实际导入；更新 CEP 后先重启 PS。当前做过桥接往返测试，未实测这一原生流程。
3. 在 macOS 重新构建并验证共享界面、手动选择 .app、窗口恢复和 Dock 行为。本轮在 Windows，不能把编译/路径单测当成 macOS 实机通过。
4. 如用户要求发布，再做提交/版本与发布流程；当前版本仍为 1.4.0。

## 关键决策

- **安装包保留 NSIS**：工作区外测试安装、启动、卸载通过，问题不是 NSIS 必须废弃；不再生成重复的自解压便携 EXE。
- **默认宽度不等于最小宽度**：用户明确要求可缩成一列，75×75 是按约 150 DIP 卡片宽的一半设置。150% 缩放下外框可能为 77×76，这是系统舍入。
- **窗口不再有模式**：旧 mode 字段被忽略，已有 bounds 继续恢复；用户拖动/缩放后的状态优先。
- **跨平台共享**：设置 UI、预设操作、窗口恢复同源；安装发现、原生程序选择过滤按 OS 区分。
- **路径不扫描整盘**：自动发现覆盖常见目录与系统记录，未知位置通过手动选择持久保存，选择后不自动启动宿主。

## 验证与产物

- `npm run build`、`npx tsc --noEmit -p tsconfig.json`、完整 `npm run package` 在本会话通过；最后一轮修改重新打了 `package:photocraft` / `node scripts/build-photocraft.js`。
- 最新 `npm run test:photocraft`：21 项通过。新增 install-path、preset-transfer、window-state 测试。另有 3 项 builder 环境/debug 命令回归此前通过。
- 最终 ZIP 在工作区外启动通过：设置层/标题栏 no-drag，关闭按钮上下部分 Electron 输入事件均关闭设置，缺少程序状态显示选择按钮。
- 程序选择 IPC 使用替换对话框返回值的方式验证选择/取消及真实落盘；未自动操作原生文件选择器。
- 窗口恢复曾有一次偏差，读取保存值并固定输入后连续两次恢复 `(80,100), 420×700`、非置顶均一致，未再次复现。不要把这一偶发情况描述成已查明根因。
- 新包：`installer/photocraft/PhotoCraft-LayerTool-1.4.0-win-x64.zip`、同目录 `PhotoCraft-LayerTool-1.4.0-win-x64-Setup.exe`。
- 工作区外交付：`C:/Users/29727/Desktop/PhotoCraft-Windows-1.4.0/`（最终 ZIP、Setup 已按哈希核对）。其中 `CEP/` 是前一轮完成预设功能时的 CEP 包；最后仅 PhotoCraft 设置/发现变更，不应误称 CEP 文件也在最后一轮重新打包。
- 调试日志、CDP 回归助手与测试路径记录位于被忽略的 `.tmp-win-check/`；测试应用使用隔离 PHOTOCRAFT_USER_DATA，未覆盖用户预设。

## 已知问题 / 注意事项

- 未签名包仍可能提示 SmartScreen。不要承诺换 ZIP 就消除签名/信誉提示。
- 本机工作区内 Electron 可能在 JS 前以 `0x80000003` 退出；直接移动已解压文件可能保留 Low 标签，要从 ZIP 在外部新目录解压。不要修改整个工作区 ACL，也不要靠关闭 Electron 沙箱验收。
- Computer Use 曾未获应用访问批准；原生桌面合成的白边未直接截图验证，四角透明与拖动区域验证来自 Electron 截图/调试输入。
- 手动路径：`userData/photocraft-install.json`；窗口：`userData/window-state.json`；预设：`userData/presets/default.json` + `.bak`。Windows userData 为 `%APPDATA%/PhotoCraft Layer Export`，安装版与 ZIP 共用。
- Windows shell 的 npm 在 sandbox PATH 中可能不可用，之前通过批准的 exec 调用系统 npm；工作区外写入/应用启动需要相应执行权限。PowerShell 后续命令成功可能掩盖前一命令失败，检查实际日志与退出码。
- 文档详情直接参考 [使用说明](../docs/photocraft.md)、[开发与验证记录](../docs/photocraft-dev.md)，不重复整份接口说明。

## 建议技能

- `diagnosing-bugs`：出现启动/点击/窗口恢复问题时，先复现再改。
- `karpathy-guidelines`：保持局部修改和明确验证范围。
- `.claude/skills/sync-docs/SKILL.md`：下一轮代码变化后同步文档。
- `.agents/skills/handoff/SKILL.md`：结束时按模板更新交接。
