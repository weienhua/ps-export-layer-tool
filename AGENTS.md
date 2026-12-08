# AGENTS.md

## 兼容性

- **Photoshop 版本**: 2019 (v20.0) 及以上
- **CEP 版本**: 9.0+
- **CSInterface.js**: v9.4.0

## 构建命令

```bash
npm run build              # 完整构建（开发模式，显示调试面板）
npm run build:jsx          # 仅编译宿主脚本 (webpack --config webpack.config.jsx.js)
npm run build:panel        # 仅构建面板（开发模式）
npm run dev                # 同时启动面板 + 宿主 watch（concurrently）
npm run dev:panel          # 仅面板 watch 模式
npm run dev:jsx            # 仅宿主 watch 模式
npm run clean              # rimraf dist dist-photocraft installer .zip-temp .installer-temp
npm run package            # 生产构建 + CEP/PhotoCraft 安装包（mac pkg/dmg/zip；Windows ZIP/NSIS）到 installer/
npm run verify:export      # 导出像素校验（画布尺寸 / 内容包围盒 / 四周留白）
npm run verify:text-alignment  # 对齐基准回归环（--run / --run --matrix 四组合 / 直接分析导出目录）
npm run verify:macos-pkg   # macOS .pkg 校验（结构断言 + 假 HOME 行为演练，不需要 root）
```

## 项目架构

**面板(Chromium) 与 PS 宿主(ExtendScript) 完全隔离**，通过 `evalScript` 字符串通信。

- 面板侧: Vue 3 SFC 组件化架构
  - 入口: `src/main.ts` → `src/App.vue`
  - 组件: `src/components/*.vue`（`<script setup lang="ts">`），含 TabBar、BatchExportTab、LayersExportTab、FreeExportTab、ExportPresetList、SectionCollapsible、AnchorGrid 等
  - 组合式函数: `src/composables/useToast.ts`、`useExportPreset.ts`、`settings.ts`
  - 共享类型: `src/types/index.ts`（AnchorType, AlignMode, ExportFormat, SizeMode, TextLayerInfo, BatchExportConfig(items代替characters, 含 alignModeX/alignModeY), BatchExportResult(含 alignModeX/alignModeY/alignFallback), ExportPreset(含 alignModeX/alignModeY), ExportPresetItem〔text/name/unifyWidth/unifyHeight〕）
- 宿主侧: `src/jsx/hostscript.ts` + `src/jsx/modules/` → webpack(ts-loader, target: ES3) → `dist/jsx/hostscript.js`
  - 入口: `src/jsx/hostscript.ts`（import + $.HostScript 注册）
  - 模块: `src/jsx/modules/`（utils、document、fileOps、batchExport、layersExport、freeExport、exportUtils）
  - 共享类型: `src/jsx/modules/types.d.ts`（ActionManager API 声明）
- 宿主工具库: `src/jsx/ps-api/`（photoshop-script-api，vendored），所有类须从 `src/jsx/ps-api/src/index.ts` 统一导入，禁止从 `lib/` 子路径单独导入（会导致 webpack 模块冲突）
- 类型: `src/types/cep-panel.d.ts`（面板）/ `ps-extendscript-types`（宿主）
- 样式: `src/style.css`（全局基础样式）+ 各 `.vue` 组件 `<style scoped>`

## 宿主脚本约定 (关键)

所有函数必须是**全局函数**（挂在 `$.HostScript`），返回值只能是**字符串**：

- 正常 → 返回 JSON 字符串
- 无文档 → `"__NO_DOCUMENT__"`
- 操作成功 → `"__OK__"`
- 用户取消 → `"__CANCEL__"`
- 错误 → `"__ERROR__:<message>"`

```typescript
$.HostScript = {
  getDocumentInfo,      // 文档信息
  getDocumentPath,      // 文档路径（File.fsName）
  getTextLayerInfo,     // 选中文本图层字体/颜色/样式
  measureCharacters,    // 测量字符宽高（items 数组）
  batchExport,          // 文字批量导出（items 数组，name fallback 到 sanitize）
  selectPresetFile,     // 预设 JSON 打开/保存对话框
  selectFolderDialog,   // 文件夹选择对话框
  readFile,             // 读取文件内容
  writeFile,            // 写入文件内容
  ensureDirectory,      // 确保目录存在
  getExtensionPath,     // 获取扩展目录路径
  getSelectedLayersInfo,// 选中图层信息（名称/类型/尺寸）
  measureLayers,        // 测量选中图层最大宽高
  batchExportLayers,    // 统一画布批量导出（多图层）
  freeExport,           // 自由导出（各自原始尺寸 + 四方向边距）
};
```

**宿主脚本版本戳**：`hostscript.ts` 的 `HOST_SCRIPT_VERSION` 同时挂到 `$.HostScriptVersion`，并由 `batchExport` 结果字段 `hostVersion` 回传（面板不展示，仅供调试核对）。**改动宿主逻辑后必须递增该版本号**，用于区分「代码 bug」与「PS 缓存了旧脚本」。

### ES3 兼容性

- `target: ES3` + `extendscript-es5-shim`：语法降级由 TS 编译，ES5 API 由 shim 补充
- **避免三元运算符**：宿主脚本中改用 `if/else`（ExtendScript 兼容性问题）
- **hasKey 缓存**：`hasKey()` 等方法在 `if-else if` 结构中多次调用可能产生不可预期行为，**必须将结果缓存到变量**后再判断：
  ```typescript
  // ✗ 错误
  if (obj.hasKey(s2t("red"))) { ... }
  else if (obj.hasKey(s2t("redFloat"))) { ... }
  // ✓ 正确
  var hasRed = obj.hasKey(s2t("red"));
  var hasRedFloat = obj.hasKey(s2t("redFloat"));
  if (hasRed && !hasRedFloat) { ... }
  else if (!hasRed && hasRedFloat) { ... }
  ```
- 兼容性敏感逻辑优先使用保守写法，加 `try/catch` 兜底

### ps-api 优先

需要 PS 操作时优先查阅 `src/jsx/ps-api/API.md` → 无则查 `psdoc/references/` → 都无才从零编写 ActionManager 代码。

### 宿主脚本关键注意事项

- **Layer.id 是属性不是方法**：`layer.id`（数字），不能写 `layer.id()`
- **bounds() 必须包含效果**：测量和导出时使用 `layer.bounds()`（含图层效果），禁止使用 `boundsNoEffects()`
- **工作文档尺寸动态计算**：使用 `calcWorkDocSize(fontSize)` 替代硬编码 2000×2000，公式 `clamp(round(fontSize*6+200), 2000, 10000)`
- **导出禁止使用 exportToWeb**：Save for Web 引擎存在文本渲染 bug，导出 PNG/JPG 须用 `workDoc.saveAs(filePath, "PNGFormat"/"JPEG", true)`（PS 主渲染引擎）
- **duplicate 后须 normalize 到 (0,0)**：跨文档复制后图层保留源文档绝对坐标，须 `translateLayerBy(-bounds.x, -bounds.y)` 归一化，resize 用 top-left 锚点（`Left`/`Top `）避免坐标系偏移
- **overflow 检查用 if-else if**：避免 bounds 大于画布时 top/bottom（left/right）检查冲突
- **测量用 Math.ceil**：`Math.ceil(bounds.width)` 确保画布尺寸不小于实际需要
- **导出采用复制图层方案**：跨文档复制源图层 → 文档内每字符复制模板 + `textItem.contents` 改文字。所有文本属性、效果、不透明度通过复制自然继承，无需逐项 set
- **复制出的图层必须可见**：模板层是隐藏的，PhotoShop 复制隐藏图层得到的副本**也是隐藏的**，而 `saveAs` 只渲染可见图层（否则导出纯透明空白图）。必须用 `duplicateLayer()`（内部已 `show()`），并在 `saveAs` 前加可见性兜底
- **分轴统一/裁剪判定用 `!== false`**：`ExportPresetItem.unifyWidth`/`unifyHeight` 缺省（undefined）一律视为「参与统一」，保证旧预设行为不变。`maxW` 只统计 `unifyWidth !== false` 的项，`maxH` 只统计 `unifyHeight !== false` 的项（两轴最大值可来自不同项）；未勾选轴画布 = `Math.ceil(bounds) + paddingW/H + 该轴两侧对齐边距`
- **对齐基准按轴（`alignModeX` 水平 / `alignModeY` 垂直）**：`layout`（排印框）/ `ink`（墨迹），缺省 = `ink` / `layout`（混合）。水平 layout 参考宽 = `max(字宽之和, 墨迹宽)`，字宽探测只在「该轴 layout + 锚点需要宽度」时做（水平 ink 时跳过）；垂直 layout 用**整组常量位移**（组内众数墨迹框）+ 并集画布高 → 基线一致且不裁切；**多行/段落文本只让水平退回墨迹**（`alignFallback` 记录原因），垂直不受影响
- **`clampAnchorOffset` 只用于防溢出**：统一轴**仅当画布装不下内容时**才钳制 —— 居中偏移可为负（内容自然位置已在理想位置右侧时），按「偏移」钳制会把内容钉在左边（实测偏右 8~16px）；裁剪轴沿用原样（003 不变）
- **`duplicateLayer` 用 DOM `activeLayer` 解析副本**：不要用 `Layer.getSelectedLayers()`（连续复制时 `targetLayersIDs` 滞后，会返回上一个图层）
- **`removeLayerById` 先按 ID 选中再删**：PS 的 delete 是「目标图层」语义、忽略 `layerID` 列表；未选中目标时会删掉当前选中的图层

## 面板通信约定 (关键)

所有 PS 通信必须经过 `PSBridge`，禁止直接在组件中调用 `CSInterface`。

`parseResult` 自动处理返回值：`__ERROR__:` → 错误、`__NO_DOCUMENT__` → 无文档、`__OK__` → 空成功、`__CANCEL__` → 取消、JSON/其他 → 数据。`evalScript` 普通调用有 20 秒超时保护；预设文件选择对话框等待用户操作，不受此超时限制。

## Vue 组件约定

- 使用 `<script setup lang="ts">` 组合式 API
- 共享类型从 `src/types/index.ts` 导入，不从 `.vue` 文件导出类型
- 组件样式使用 `<style scoped>`，全局基础样式在 `style.css`
- 通过 `provide/inject` 传递 Toast 方法
- 模板中避免使用反引号模板字符串（与 Vue 模板 `{{ }}` 冲突），用字符串拼接代替
- CSS 避免使用 `gap`（CEP Chromium 兼容性差），改用 `margin` + 兄弟选择器：`.parent > * + * { margin-left: Npx; }`

## 添加新功能步骤

1. 如需新的共享类型，添加到 `src/types/index.ts`
2. 在 `src/jsx/modules/` 对应模块文件中添加函数并 `export` 导出 (ES3 兼容)
3. 在 `src/jsx/hostscript.ts` 中导入并在 `$.HostScript` 注册
4. `src/bridge.ts` 暴露异步方法
5. `src/components/` 创建或修改 Vue 组件
6. `npm run build`

## 调试

- 面板: `http://localhost:8088` → Chrome DevTools → console.log
- 宿主: `$.writeln()` → PS 脚本日志
- 面板内: 可收起的调试面板（通信日志实时查看器，含耗时显示）

## 常见问题

| 问题 | 原因 |
|------|------|
| `CSInterface is not defined` | `dist/lib/CSInterface.js` 缺失 |
| `EvalScript error`（所有调用均失败） | ps-api 类从 `lib/` 子路径导入导致 webpack 模块冲突，须统一从 `ps-api/src/index.ts` 导入 |
| JSX 修改不生效 | PS 缓存旧脚本，需重启 PS |
| 文本图层颜色显示为黑色 | ActionDescriptor 中颜色值存储在浮点数格式（`redFloat`/`greenFloat`/`blueFloat`），若只读取整数格式（`red`/`grain`/`blue`）会导致颜色错误 |
| 导出素材裁切 | 1) 禁用 `exportToWeb`（Save for Web 引擎有文本渲染 bug），用 `saveAs`；2) duplicate 后须 normalize 图层到 (0,0) + resize 用 top-left 锚点 |
| Layer.id 报错 "not callable" | `layer.id` 是**属性**（数字），不是方法，使用 `layer.id` 而非 `layer.id()` |
| bounds() vs boundsNoEffects() | 必须使用 `bounds()`（包含图层效果范围），`boundsNoEffects()` 仅测量文本内容不含效果 |
| 字体缺失导出弹窗 | `app.displayDialogs = DialogModes.NO` 压制，PS 自动用默认字体替换 |
| 手动模式仍执行测量 | 手动模式（`sizeMode==="manual"`）已优化跳过 Phase 2 测量，直接进入导出阶段 |
| 边距默认值 | 默认边距 `paddingW=10, paddingH=10`，保存在预设中 |
| 预设文件被覆盖 | `load()` 不再回写 bundle 数据，预设仅来自文件 + localStorage |
| 导出图纯透明/空白 | 复制隐藏模板层得到的副本也是隐藏的，`saveAs` 不渲染隐藏图层；须用 `duplicateLayer()` + saveAs 前可见性兜底 |
| 结果与代码不符 | PS 缓存旧宿主脚本；重启 PS，或核对结果 JSON 里的 `hostVersion` 是否等于 `HOST_SCRIPT_VERSION` |
| 分轴勾选未保存 | 设计如此：勾选只改当前表单，点「保存为预设」才落盘；旧预设缺字段一律按「勾选」处理 |
| 共有字形（如「周」）落点不一致 | 水平基准 = 墨迹时每张各自居中，共有字形 x 会随墨迹宽变化；要共有字形同 x → 水平基准选「排印框」 |
| 基线不齐（高矮不一的项错行） | 垂直基准 = 墨迹时各项墨迹各自居中；要同一行 → 垂直基准选「排印框」（整组常量位移） |
| 字形偏右/贴边（数字、句点等） | `clampAnchorOffset` 把负的居中偏移钳到 0（已修为「统一轴仅在画布装不下内容时才钳制」）；可见墨迹比字宽宽时参考宽取 `max(字宽, 墨迹宽)` |
| 面板保存的预设被构建覆盖 | `npm run build`/`package` 用 `src/lib/presets/default.json`（种子）覆盖 `dist/lib/presets/`，面板保存写的也是该文件（安装/升级路径安全：Windows 安装程序与 macOS `.pkg` 的 pre/postinstall 都整目录保留并备份恢复） |

## 更多信息

详细架构说明见 `CLAUDE.md`。
## PhotoCraft 伴生面板（2026-12）

- 同一套 Vue 面板通过 `src/bridge.ts` 的 `HostBridge` 门面选择宿主：
  - `src/host/cep.ts` → `CSInterface.evalScript` → `$.HostScript`
  - `src/host/photocraft.ts` → preload IPC → `photocraft/electron/main.ts`
- Photocraft 核心在 `photocraft/core/**`（纯 Node/TS，不 import Electron）：控制通道认证/发现/启动、导出引擎、暂存、预设；`install-path.ts` 负责安装路径发现/持久化，`window-state.ts` 负责窗口边界恢复。
- 控制协议：127.0.0.1 JSON Lines；challenge auth（HMAC-SHA256）；`engine.execute` 执行引擎命令；`app.save` 写 automation write root。
- 导出统一走工作文档 + `image.trim` + `image.canvasSize` + `layer.translate` + `app.save`；`image.trim` 的框与副本图层表面框取并集，避免抗锯齿边缘被裁。
- `layer.exportAs` / `layer.quickExportAsPng` / `file.export.layersToFiles` 在控制通道被拒绝（ambient path），不要依赖。
- 预设：`userData/presets/default.json`，首次种子、原子写、`.bak`；预设标题右侧导入/导出 JSON，CEP 与 PhotoCraft 双向兼容（CEP 同名合并，PhotoCraft 可选合并/替换），设置页不再重复提供入口。
- 面板构建：`src/index.html`（CEP）与 `src/index.photocraft.html`（Electron）共用 `bundle.js`。
- 命令：`build` / `package` / `clean` / `release` 均包含 Photocraft；另有 `build:photocraft`、`build:photocraft:app`（只重建 release/.app，不生成安装包）、`package:photocraft`（app/zip/dmg/pkg）、`package:photocraft:debug`、`dev:photocraft`、`test:photocraft`、`probe:photocraft`。
- macOS 打包：electron-builder `--mac dir --universal` → 规范化 App 内部符号链接（相对路径）→ zip / hdiutil DMG → `pkgbuild`/`productbuild` 系统域 pkg；`copyDir` 必须用 `verbatimSymlinks: true`，否则 Node 会把相对链接解析成构建目录的绝对链接，安装后缺 Electron Framework。Windows：ZIP 便携版 + NSIS 安装版；不再生成自解压 portable EXE。`package:photocraft:nsis` 仅打安装包。
- Dock：`ensureDockIcon()` 在 ready / activate / window show / focus / second-instance 重新设置 `regular` + `app.dock.show()`；`Cmd+W` 关闭窗口不退出 App。
- 文字导出：每项复制后对可见副本 `recenterLayer`，防止 `image.trim`/`resetCanvas` 漂移；`nothing to trim to` 按空内容跳过。
- 测试：`npm run test:photocraft` 无需 PhotoCraft；真实联调用 `scripts/photocraft-probe.mjs`。

- 窗口默认宽度 368 DIP（两列预设），最小 75×75 DIP；`userData/window-state.json` 保存位置、大小和置顶，已移除贴边/浮动模式。设置打开时关闭标题栏 drag 区域，覆盖层显式 no-drag，避免关闭按钮上半部失效。
- 安装路径：优先读取 `userData/photocraft-install.json`；Windows 查运行进程、注册表、独立安装/ArtCraft 常见目录及本地盘，查询缓存 30 秒。未找到时可手动选 PhotoCraft.exe；macOS 可选 PhotoCraft.app，解析其 Contents/MacOS/PhotoCraft。
- Windows 本机工作区带 Low 完整性标签，验证产物应复制到工作区外或从 ZIP 在外部重新解压；不要删除工作区安全标签或以关闭沙箱作为修复。构建兼容层见 `scripts/electron-builder-win-env.cjs`，细节见 `docs/photocraft-dev.md`。
