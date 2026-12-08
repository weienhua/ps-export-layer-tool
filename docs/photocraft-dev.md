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
npm run build:photocraft:app  # 生产面板 + 主进程 + electron-builder 只生成 release/.app
npm run dev:photocraft        # watch + Electron（开发面板）
npm run package               # CEP 安装包 + Photocraft app/zip/pkg/dmg（当前 OS）
npm run package:photocraft    # 仅 Photocraft app/zip/pkg/dmg
npm run package:photocraft:debug # 带调试面板的 Photocraft 包（覆盖正式产物）
npm run clean                 # dist / dist-photocraft / installer / .zip-temp / .installer-temp
npm run test:photocraft       # 单元/mock
npm run verify:photocraft-pkg # macOS pkg 结构校验
npm run probe:photocraft      # 真实控制通道探针
```

macOS 打包：`electron-builder --mac dir --universal` → `.app` → 规范化内部符号链接（相对路径）→ `ditto` zip → `hdiutil` UDZO DMG（拖入 Applications）→ `pkgbuild`/`productbuild` 系统域 pkg（`BundleIsRelocatable=false`，安装到 `/Applications`，需要管理员授权）；卸载包用 `--nopayload` + postinstall 删除 app，保留 userData。复制 app 时使用 `fs.cpSync(..., { verbatimSymlinks: true })`，否则 Node 会把相对链接解析成构建目录的绝对链接，装到 `/Applications` 后缺 Electron Framework。沙箱环境若 hdiutil 被拒绝会跳过 DMG，可用 `SKIP_DMG=1` 或在普通 Terminal 重跑。

Windows：electron-builder NSIS + portable。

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
