# PhotoCraft 伴生面板 — 开发说明

## 架构

```
Vue 面板（同一 bundle）
  → src/bridge.ts（HostBridge 门面）
    → src/host/cep.ts（evalScript）
    → src/host/photocraft.ts（preload IPC）
      → photocraft/electron/main.ts
        → photocraft/core/service.ts
          → control-client.ts（TCP/JSONL/challenge auth）
          → export-engine.ts（工作文档/trim/canvas/translate/app.save）
          → staging.ts（写根内暂存 → 用户目录）
          → discovery/launcher（检测/启动）
```

- `src/index.html` 继续给 CEP；`src/index.photocraft.html` 给 Electron，共用 `bundle.js`。
- `photocraft/core/**` 不 import Electron，可直接在 Node 测试。
- 渲染进程不接触 token/fs/TCP。
- 打包版 Dock 图标由 `ensureDockIcon()` 在 ready / activate / window show / focus / second-instance 时保证 `regular` 激活策略；`Cmd+W` 关闭窗口不退出 App。

## 控制协议

- 地址：`127.0.0.1:<port>`，JSON Lines；首帧 `auth.challenge` → 校验 `serverProof` → `auth {proof}`。
- HMAC-SHA256；label `photocraft-control-v1 server/client`；消息 `<label>\n<clientNonce>\n<serverNonce>`。
- 发现：`agent-connection.json`（`~/Library/Application Support/Photocraft` / `%APPDATA%\Photocraft`）。
- 面板启动：`--control` + token 文件 + automation read/write root；不发布 connection 文件，但面板记住端口/token。
- `engine.execute` 执行 `session.inspect`、`document.inspect`、`layer.list`、`type.info`、`image.trim`、`image.canvasSize`、`layer.copyToDocument` 等；`app.save` / `ui.inspect` 是直接方法。

## 导出流程

1. `file.new` 透明工作文档（尺寸 = 图层表面 + 2×1024 安全边距）。
2. `layer.copyToDocument` 复制目标图层/模板。
3. 文字导出每项复制后对**可见副本** `recenterLayer`：`image.trim` 会把内容移到 0,0，`resetCanvas(topLeft)` 后隐藏模板逐项漂移，长预设（日期/时间中文 14 项）会把副本移出画布；隐藏模板的 `layer.translate` 在 PhotoCraft 中无效。
4. `image.trim` 裁到可见合成（含效果）；空内容（`nothing to trim to`）按 `no-visible-content` 跳过；再取图层表面框并集，避免抗锯齿边缘被裁。
5. 计算分轴画布与锚点；`image.canvasSize` + `layer.translate`。
6. `app.save` 写 `<write root>/jobs/<job>/`。
7. 结束时 `file.close {save:"discard"}`、`document.activate` 恢复源文档；staging 移动到用户目录。

PhotoCraft 控制通道拒绝 `layer.exportAs`、`layer.quickExportAsPng`、`file.export.layersToFiles` 等带环境路径的命令，所以导出必须走工作文档 + `app.save`。

## 纯数学

`src/jsx/modules/exportMath.ts` 同时被 ExtendScript 宿主与 PhotoCraft 主进程使用；`photocraft/core/text-layout.ts` 是 batchExport 分轴布局的 Node 版。改公式时两处一起改，并跑 `test/photocraft`。

## 构建

```bash
npm run build                 # CEP JSX + 面板 + Photocraft 主进程（不生成 .app）
npm run build:photocraft      # 面板 + Photocraft 主进程（不生成 .app）
npm run build:photocraft:app  # 生产面板 + 主进程；macOS 仅 .app，Windows 仅 win-unpacked
npm run dev:photocraft        # watch + Electron（开发面板）
npm run package               # CEP 安装包 + Photocraft app/zip/pkg/dmg（当前 OS）
npm run package:photocraft    # 仅 Photocraft app/zip/pkg/dmg
npm run package:photocraft:nsis # Windows 仅生成 NSIS 安装版
npm run package:photocraft:debug # 带调试面板的 Photocraft 包（覆盖正式产物）
npm run clean                 # dist / dist-photocraft / installer / .zip-temp / .installer-temp
npm run test:photocraft       # 单元/mock
npm run verify:photocraft-pkg # macOS pkg 结构校验
npm run probe:photocraft      # 真实控制通道探针
```

macOS 打包：`electron-builder --mac dir --universal` → `.app` → 规范化内部符号链接（相对路径）→ `ditto` zip → `hdiutil` UDZO DMG（拖入 Applications）→ `pkgbuild`/`productbuild` 系统域 pkg（`BundleIsRelocatable=false`，安装到 `/Applications`，需要管理员授权）；卸载包用 `--nopayload` + postinstall 删除 app，保留 userData。复制 app 时使用 `fs.cpSync(..., { verbatimSymlinks: true })`，否则 Node 会把相对链接解析成构建目录的绝对链接，装到 `/Applications` 后缺 Electron Framework。沙箱环境若 hdiutil 被拒绝会跳过 DMG，可用 `SKIP_DMG=1` 或在普通 Terminal 重跑。

Windows：默认 electron-builder ZIP（完整解压后运行）+ NSIS 安装包。`--app-only` 仅生成 `dist-photocraft/release/win-unpacked`；`--nsis` 仅生成 NSIS 安装包。不再生成单文件自解压 portable。只复制本次目标类型的产物，不把历史便携 EXE 混入构建结果。两种产物均须在工作区外验证，避免 Low 完整性标签影响运行。

调试包脚本通过 `npm_execpath` 使用 Node 执行 npm 的 JavaScript 入口，避免 Windows `spawnSync npm.cmd EINVAL`；参数可透传，例如 `npm run package:photocraft:debug -- --app-only`。

### Windows 命令检查（2026-12-08）

| 命令 | 验证范围 / 运行条件 |
|---|---|
| `build`、`build:jsx`、`build:panel`、`build:photocraft:main` 及生产构建 | 本机编译通过；`build:photocraft` 复用面板和主进程构建 |
| `dev`、`dev:panel`、`dev:jsx` | watch 初次编译通过，测试后关闭 |
| `build:photocraft:app` | Windows 仅生成应用目录，通过 |
| `package:photocraft:debug -- --app-only` | 调试构建及参数透传通过 |
| `package`、`package:cep`、`package:photocraft` | 完整 `package` 流水线通过，涵盖 CEP 和 Windows ZIP；ZIP 解压后的 EXE、app.asar 和预设哈希与构建目录一致 |
| `test:photocraft` | 13 项通过；打包回归另运行 `node --test test/*.test.cjs` |
| `verify:export`、`verify:text-alignment <目录>` | 用仓库 PNG 验证解析入口通过，不代表 PS 真实导出回归通过 |
| `verify:text-alignment -- --run` | 需要 Photoshop 桥接服务；本机未开启，不能完成真实回归 |
| `probe:photocraft` | 需要受控 PhotoCraft 和 token；默认路径使用系统临时目录，支持显式端口和 token 路径 |
| `start:photocraft`、`dev:photocraft` | 本机工作区带 Low 完整性标签，目录内 Electron 默认启动退出 `0x80000003`；相同 ZIP 在工作区外重新解压后默认沙箱启动通过，页面和预设正常。不是 Electron 版本回退能解决的问题；真实宿主导出未验证 |
| `clean` | 在工作区隔离夹具中验证清理目标，未删除真实安装包 |
| `verify:macos-pkg`、`verify:photocraft-pkg` | macOS 专用，Windows 不执行 |
| `release` | 仅审阅；会改版本、提交和推送 Git，不用于本地验收 |

### Windows 启动验证的目录要求

`icacls <exe>` 可检查 `Mandatory Label\Low Mandatory Level`。本机工作区设置使生成的 EXE 继承 Low 标签，影响 Electron 沙箱初始化和 NSIS 对正常 TEMP 的写入；只看 `Get-Acl` 默认输出容易漏掉完整性标签。已用同一 ZIP 做对照：工作区内退出 `0x80000003`，在 `%LOCALAPPDATA%` 下新建目录重新解压后默认启动成功。验证安装包应在工作区外新建目录解压或安装，不应以 `--no-sandbox` 的结果代替正常启动验收，也不应删除开发工具的沙箱 ACL 或更改整个工作区标签。

Windows 打包在项目内创建独立的 `.tmp-photocraft-build-*` 临时目录，结束后清理，避免系统 TEMP 无法供 NSIS 写入临时文件。`scripts/electron-builder-win-env.cjs` 仅在 Windows 打包子进程中预加载，修正 electron-builder 26.18 的 NSIS 调用丢失父进程环境变量的问题，保留 TEMP/TMP 与显式的 `__COMPAT_LAYER`；EXE 资源编辑遇到 `EBUSY` 且发生在 `open` 时，间隔一秒最多重试三次，其他错误直接上报。升级 electron-builder 时运行 `node --test test/windows-builder-env.test.cjs` 和 `npm run package`，确认上游修复后再移除兼容补丁。

两平台调用 electron-builder 均显式 `--publish never`：标签构建时 26.18 会隐式尝试发布并要求 GH_TOKEN；实际发布由 `.github/workflows/release.yml` 的 release job 统一创建 Release 和上传，不应在 build job 重复发布。

2026-12-08 窗口与双格式打包复验：`package:photocraft` 同时生成 ZIP 和 Setup.exe；工作区外 ZIP 启动与 NSIS 隔离安装、安装版启动、卸载均通过。首次两列预设在当前 150% 缩放下通过 DOM 实测；关闭前位置 `(80,100)`、尺寸 `420×700` 和关闭置顶在重启后精确恢复。四角 capturePage 像素 alpha 为 0，原生桌面合成边缘未通过截图确认。17 项 PhotoCraft 测试和 3 项打包脚本测试通过。

窗口尺寸使用 DIP，系统缩放可能有 1 DIP 舍入；创建后再次设置 bounds，防止构造时的边框舍入导致每次重启尺寸增长。Windows 透明无边框窗口不提供最大化按钮，不以原生最大化状态作为其布局依据。

后续调整：默认宽度 368 DIP 与最小宽高 75 DIP 分离，CEP manifest 同步。成品实测默认双列、240 DIP 单列及最小尺寸配置通过（150% DPI 下实际外框约 77×76）。预设标题新增双宿主导入/导出，文件选择经 HostBridge；CEP 对话框等待不受普通调用的 20 秒超时限制。19 项测试覆盖 JSON 双向交换、同名合并、取消、损坏数据及磁盘写入失败；面板 tsc、完整 npm run package 通过。CEP 原生选择/保存对话框仍需在 Photoshop 内人工验证，更新后重启 PS 加载新版宿主脚本。

路径发现扩展到 Windows 独立安装、注册表、运行进程路径和本地磁盘常见目录，昂贵查询缓存 30 秒并限制超时；手动路径在 `photocraft-install.json` 保存，校验有效后优先使用。macOS 手动选择 `.app` 解析到 `Contents/MacOS/PhotoCraft`。21 项测试通过，覆盖 D 盘、非 ArtCraft 目录、持久化和无效文件拒绝。

设置抽屉移除预设和贴边/浮动切换，仅首次启动靠右，后续恢复 bounds。关闭按钮原位于 y=24–52，与底层标题栏 drag 区重叠；设置打开时禁用标题栏拖动并在覆盖层显式 no-drag。Electron 调试回归验证上、下半部输入均触发关闭；手动路径选择/取消的 IPC 和关闭重启后的窗口恢复通过。macOS 共用界面和窗口逻辑，但未在本次 Windows 环境做 macOS 原生运行验证。

## 环境变量

| 变量 | 用途 |
|---|---|
| `PHOTOCRAFT_USER_DATA` | 开发/测试时覆盖 Electron userData |
| `PHOTOCRAFT_CONFIG_DIR` | PhotoCraft 配置目录（discovery 用） |
| `electron_config_cache` | Electron 二进制下载缓存 |
| `ELECTRON_BUILDER_CACHE` | electron-builder 工具缓存 |
| `MACOS_INSTALLER_IDENTITY` | 可选 pkg 签名 |
| `DEBUG_PANEL` | `1` 时生产面板也显示调试开关（`package:photocraft:debug` 自动设置） |
| `SKIP_DMG` | `1` 时跳过 macOS DMG |

## 测试

- `test/photocraft/control-client.test.ts`：challenge auth、engine.execute。
- `test/photocraft/export-math.test.ts`：锚点/钳制/画布/文件名。
- `test/photocraft/text-layout.test.ts`：分轴统一/裁剪/多行回退。
- `test/photocraft/presets.test.ts`：种子/原子写/备份。
- 真实联调：PhotoCraft 0.24.2，`scripts/photocraft-probe.mjs` + 三 Tab fixture；导出尺寸用 `npm run verify:export`。
- 预设回归：22 个内置预设全部 `measureCharacters` + `exportText` 通过，0 skipped（2026-12-08；使用真实控制通道和工作文档）。

## 已知边界

- 临时工作文档可见；`app.save` 只能 active 文档。
- 写入路径受 automation write root 限制，必须 staging + move。
- 大效果超过 1024px 安全边距时可能裁切；需要时调整 `EFFECT_MARGIN` 或用真实 fixture 复测。
- PhotoCraft 版本变化可能改命令；`engine.commands` 未做完整能力门禁（后续可加）。
