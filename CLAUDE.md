# PS 图层导出工具 — PS CEP 插件

Photoshop CEP 面板插件，用于快速导出 PS 文档中的图层资源。兼容 PS 2019（v20.0）及以上版本。

## 技术栈

- **面板侧**：Vue 3 SFC + TypeScript → webpack(vue-loader + ts-loader) → ES6 bundle
- **宿主脚本侧**：TypeScript → webpack(ts-loader, target: ES3) → ES3（ExtendScript，PS 进程内执行）
- **宿主运行时增强**：`extendscript-es5-shim`（ES5 API polyfill）/ `cep-shim`（面板侧 CEP 垫片）
- **宿主工具库**：`photoshop-script-api`（vendored in `src/jsx/ps-api/`，Apache 2.0）
- **类型**：`ps-extendscript-types`（宿主）/ 自定义 `cep-panel.d.ts`（面板）
- **CEP 版本**：9.0+，扩展 ID：`com.ps.export.layer.tool`

## 项目结构

```
├── CSXS/manifest.xml          # CEP 清单，宿主版本、面板尺寸、路径配置
├── src/
│   ├── main.ts                # Vue 入口：createApp(App).mount('#app')
│   ├── App.vue                # 根组件：DocInfo + StatusBar + DebugPanel + Toast
│   ├── components/            # Vue SFC 组件
│   │   ├── DocInfo.vue        # 文档信息 + 定时刷新（面板→bridge→hostscript 示例）
│   │   ├── StatusBar.vue      # 底部状态栏
│   │   ├── Toast.vue          # Toast 提示（provide/inject）
│   │   ├── DebugPanel.vue     # 调试面板（通信日志）
│   │   ├── TabBar.vue         # Tab 导航栏
│   │   ├── BatchExportTab.vue # 文字导出 Tab（预设系统 + items 编辑 + 一键导出）
│   │   ├── LayersExportTab.vue # 统一导出 Tab（多图层统一画布 + 锚点对齐）
│   │   ├── FreeExportTab.vue  # 自由导出 Tab（每图层原始尺寸 + 四方向边距）
│   │   ├── ExportPresetList.vue # 预设卡片列表（拖拽排序 + hover 预览）
│   │   ├── SectionCollapsible.vue # 可折叠卡片区域（折叠状态持久化到 localStorage）
│   │   └── AnchorGrid.vue     # 3×3 锚点网格选择器 + 下拉框
│   ├── composables/
│   │   ├── useToast.ts        # Toast composable（inject）
│   │   ├── useExportPreset.ts # 预设 CRUD（文件 + localStorage 双写）
│   │   ├── settings.ts        # 面板设置统一持久化（localStorage）
│   │   └── filenameUtils.ts   # 文件名 sanitize 工具（面板侧，与宿主 exportUtils 一致）
│   ├── types/
│   │   ├── index.ts           # 共享类型：AnchorType, ExportFormat, TextLayerInfo, BatchExportConfig(items代替characters), BatchExportResult, ExportPreset, ExportPresetItem 等
│   │   └── cep-panel.d.ts     # CSInterface 全局类型（最小化声明）
│   ├── bridge.ts              # evalScript 封装，Promise 化通信 + 日志回调
│   ├── index.html             # 精简版 HTML（挂载点 + CSInterface + bundle）
│   └── style.css              # 全局基础样式（reset、CSS 变量、按钮、表单）
│   ├── lib/
│   │   ├── CSInterface.js     # Adobe 官方 CEP 库 v9.4.0，不要修改，构建时原样复制
│   │   └── presets/
│   │       └── default.json   # 内置预设种子数据，构建时复制到 dist/
│   ├── vue-shims.d.ts         # Vue SFC 类型声明
│   └── jsx/
│       ├── hostscript.ts      # 宿主脚本入口（import + $.HostScript 注册）
│       ├── modules/
│       │   ├── types.d.ts     # 共享类型声明（ActionManager API）
│       │   ├── utils.ts       # 通用工具（log、rgbToHex、roundValue）
│       │   ├── document.ts    # 文档/图层基础查询
│       │   ├── fileOps.ts     # 文件系统操作
│       │   ├── batchExport.ts # 批量导出（文本检测 + 字符测量 + 批量导出，全部 raw ActionManager）
│       │   ├── layersExport.ts# 统一画布导出（多图层）
│       │   ├── freeExport.ts  # 自由导出（单 workDoc 复用 + 四方向边距）
│       │   └── exportUtils.ts # 导出通用工具（跨文档复制、画布裁剪、锚点计算、文件名 sanitize）
│       └── ps-api/            # photoshop-script-api 子项目（vendored，ES3 兼容）
├── dist/                      # 构建产物，不要手动编辑
│   ├── index.html / bundle.js # 面板产物（CSS 打包进 bundle.js）
│   ├── lib/
│   │   └── CSInterface.js     # 从 src/lib/ 原样复制
│   └── jsx/hostscript.js      # webpack 构建产物（ES3）
├── doc/
│   ├── Windows.png            # Windows 安装示意图
│   └── csxs.reg/              # Windows 注册表文件（PlayerDebugMode，CSXS 6-11）
├── psdoc/                     # PS 脚本参考文档和 ActionManager 脚本示例
│   ├── references/            # API 文档 + 示例脚本
│   └── *.pdf                  # PS 脚本指南 PDF
├── scripts/
│   ├── install.js             # 自动安装脚本（Node；Windows exe 与开发环境共用）
│   ├── uninstall.js           # 卸载脚本（Node）
│   ├── templates/
│   │   └── macos-pkg/         # macOS 安装包模板（common.sh + pre/postinstall + distribution XML + 界面 HTML）
│   ├── build-installer.js     # 打包脚本（zip + Windows pkg exe + macOS .pkg）
│   ├── verify-export-alignment.js # 导出像素校验（零依赖 PNG 解码，输出画布尺寸/内容包围盒/四周留白）
│   ├── verify-text-alignment.js   # 对齐基准回归环（驱动 PS 跑四组合，比较共有字形落点/内容居中）
│   ├── verify-macos-pkg.sh    # macOS .pkg 校验（结构断言 + 假 HOME 行为演练，不需要 root）
│   └── release.js             # 发布脚本
├── tsconfig.json              # 面板侧：target ES6，jsx: preserve，排除 src/jsx/
├── tsconfig.jsx.json          # 宿主侧：target ES3，types: [ps-extendscript-types]
├── webpack.config.js          # 面板 webpack：vue-loader + ts-loader + css-loader
├── webpack.config.jsx.js      # 宿主 webpack：entry hostscript.ts → hostscript.js
└── package.json               # pnpm / npm
```

## 构建命令

```bash
npm install                # 安装依赖
npm run build              # 完整构建（开发模式，显示调试面板）
npm run build:jsx          # 仅构建宿主脚本（webpack --config webpack.config.jsx.js）
npm run build:panel        # 仅构建面板（开发模式）
npm run dev                # 同时启动面板 + 宿主 watch（concurrently）
npm run dev:panel          # 仅面板 webpack watch（开发模式）
npm run dev:jsx            # 仅宿主 webpack watch（开发模式）
npm run clean              # rimraf dist dist-photocraft installer .zip-temp .installer-temp
npm run package            # 生产构建 + CEP/PhotoCraft 安装包（mac pkg/dmg/zip；Windows ZIP/NSIS）到 installer/
npm run verify:export      # 导出像素校验（对目录/PNG 输出画布尺寸 + 内容包围盒 + 四周留白）
npm run verify:text-alignment  # 对齐基准回归环（--run 跑默认组合、--run --matrix 跑四组合、也可直接分析导出目录）
npm run verify:macos-pkg   # macOS .pkg 校验（结构断言 + 假 HOME 行为演练，不需要 root）
```

### 打包产物

`npm run package` 生成：
- `com.ps.export.layer.tool-vX.X.X.zip` — 跨平台手动安装包
- `com.ps.export.layer.tool-installer.exe` — Windows 自动安装程序
- `com.ps.export.layer.tool-uninstaller.exe` — Windows 卸载程序
- `com.ps.export.layer.tool-installer.pkg` — macOS 自动安装包（Apple 安装器，用户域安装）
- `com.ps.export.layer.tool-uninstaller.pkg` — macOS 卸载包

**Windows**：`pkg` 打包成独立 `.exe`，支持交叉编译（macOS/Linux 上也能生成）。

**macOS**：Apple Installer 安装包（`pkgbuild` + `productbuild`），只在 macOS 上打包：
- **安装包** = payload（`CSXS/`+`dist/`+`doc/`，以家目录相对路径写入 `Library/Application Support/Adobe/CEP/extensions/…`）
  + `preinstall`/`postinstall`。distribution 的 `<domains>` **只开 `enable_currentUserHome`**
  （实测 `installer -dominfo` = `CurrentUserHomeDirectory`），因此装到 `~/Library/…` 且**文件属主是当前用户**
  —— 这是硬约束：面板要写 `dist/lib/presets/default.json`，装到系统域 `/Library` 会因 root 属主失败
- **卸载包** = `pkgbuild --nopayload` + `postinstall`：**`pkg` 的 payload 只能新增/覆盖文件、无法删除文件**，
  删除动作必须由脚本执行，因此 macOS 需要两个包（对应 Windows 的 installer/uninstaller 两个 exe）
- **界面**：用 `<welcome>`（**不是** `<readme>`，readme 会额外带「打印/存储」按钮）+ `<conclusion>`；
  `<options … rootVolumeOnly="true" require-scripts="true" customize="never"/>` 去掉「更改安装位置」入口、
  保证脚本必须执行；Installer 自带的「安装」按钮与步骤名是系统本地化字符串，distribution XML 改不了
- **模板**：`scripts/templates/macos-pkg/`（`common.sh` 由构建脚本**内联**进三个脚本的占位行，
  避免逻辑分叉；渲染必须用函数式 replace，因为 `common.sh` 里有 `$1` 会被当成替换模式）
- **签名**：只有设置 `MACOS_INSTALLER_IDENTITY` 才 `productsign`，默认未签名（Gatekeeper 拦截属预期）
- **易踩的坑**：XML 注释里不能出现连续两个连字符（写 `--nopayload` 会让 productbuild 直接拒绝）；
  `pkgbuild --scripts` 目录里除脚本外不能有其它文件

**安装逻辑等价性（重要）**：macOS `.pkg` 脚本（`scripts/templates/macos-pkg/common.sh`）与原 shell 安装器、
以及 `scripts/install.js` 的 macOS 分支行为一致 ——
复制 `CSXS/`+`dist/`+`doc/`、保留用户预设 `dist/lib/presets/`（preinstall 备份 → postinstall 恢复）、
卸载备份目录 `${EXTENSION_ID}_user_files/presets/` 跨平台互通、符号链接只删链接、开启 CSXS 6-12 调试模式、
root 安装时 `chown` 纠正属主（`defaults` 必须 `sudo -u "$user"`，否则写进 `/var/root`）。
回归用 `npm run verify:macos-pkg`（结构断言 + 假 HOME 行为演练，不需要 root）。
与参考项目 `ps-layer-tool` 的关键差异：**不**在"用户原先无预设"时删除安装包内置的
`dist/lib/presets/default.json`（22 个内置预设）——面板首次加载内置预设依赖该文件。

## 架构：两个隔离的执行上下文

```
面板（Chromium）                          PS 宿主（ExtendScript）
────────────────                          ──────────────────────
src/index.ts                              src/jsx/hostscript.ts
src/bridge.ts                                 ↓ webpack(ts-loader, target: ES3)
    │                                     dist/jsx/hostscript.js
    │  cs.evalScript("fn()")  ──────────→     全局函数（$.HostScript.*）
    │  callback(result)       ←──────────     return string
    ↓
Promise<PSResult<T>>
```

**关键约束**：两侧完全隔离，只能通过字符串传递数据。

## 代码规范

### ExtendScript 兼容性

- **三元运算符**：`src/jsx/hostscript.ts` 中避免使用三元运算符，改用 `if/else`（ExtendScript 兼容性）
- **hasKey 缓存**：`hasKey()` 等方法在 `if-else if` 结构中多次调用时可能产生不可预期的行为。**必须将结果缓存到变量**后再进行条件判断，避免重复调用。示例：
  ```typescript
  // ✗ 错误写法
  if (obj.hasKey(s2t("red"))) { ... }
  else if (obj.hasKey(s2t("redFloat"))) { ... }

  // ✓ 正确写法
  var hasRed = obj.hasKey(s2t("red"));
  var hasRedFloat = obj.hasKey(s2t("redFloat"));
  if (hasRed && !hasRedFloat) { ... }
  else if (!hasRed && hasRedFloat) { ... }
  ```
- **ES3 + shim 能力边界**（`target: ES3` + `extendscript-es5-shim`）：
  - `const`/`let`、箭头函数、模板字符串等语法 → 由 TypeScript 编译降级，可使用
  - 部分 ES5 API（如常见数组/对象辅助方法）→ 由 `extendscript-es5-shim` 在运行时补充，通常可用
  - ExtendScript/Photoshop 宿主限制（DOM 能力、执行环境差异）→ 仍然存在，不会被 shim 消除
  - 对兼容性敏感的逻辑建议优先使用保守写法，并加 `try/catch` 兜底

### CSS 兼容性

- **避免使用 `gap`**：Vue scoped styles + CEP Chromium 环境下兼容性差，改用 `margin` + 兄弟选择器：
  ```css
  .parent > * + * { margin-left: Npx; }
  ```

### Vue 模板兼容性

- 模板中避免使用反引号模板字符串（与 `{{ }}` 冲突），用字符串拼接代替

### 宿主脚本约定

- **ps-api 优先**：宿主脚本中需要 PS 操作时，优先查阅 `src/jsx/ps-api/API.md` 是否已有封装方法（如 `exportToBMP`、`duplicateToDocument`、`History.saveState` 等），这些方法经过验证可直接使用
- **ps-api 导入统一入口**：所有 ps-api 类（`Document`、`Layer`、`Text`、`SolidColor` 等）必须从 `src/jsx/ps-api/src/index.ts` 统一导入，**禁止**从 `src/jsx/ps-api/src/lib/` 子路径单独导入。单独导入会导致 webpack 模块路径解析不一致，引发整个 hostscript 运行时 `EvalScript error`。
- **ps-api Layer.id 是属性不是方法**：`layer.id` 返回数字（属性），不能写 `layer.id()`。`layer.name()`、`layer.bounds()` 等是方法，但 `id`、`index` 是属性。
- **bounds() 必须包含效果**：测量和导出时使用 `layer.bounds()`（含图层效果范围），禁止使用 `boundsNoEffects()`（仅文本内容）。
  ```typescript
  // ✓ 正确写法
  import { Document, Layer, Text, SolidColor } from "../ps-api/src/index";

  // ✗ 错误写法 — 会导致 webpack 模块冲突，hostscript 全部报错
  import { Document } from "../ps-api/src/lib/Document";
  import { Layer } from "../ps-api/src/lib/Layer";
  ```
- **导出禁止使用 exportToWeb**：PS 的 Save for Web 引擎（`exportToWeb` / `exportDocument` + `ExportType.SAVEFORWEB`）存在文本渲染 bug——文本图层边缘的像素会被裁切 1-2px，即使画布有足够透明边距也会发生。**导出 PNG/JPG 必须使用 `Document.saveAs()`（ps-api 已封装，走 PS 主渲染引擎）**，不能使用 `ExportOptionsSaveForWeb`。
  ```typescript
  // ✓ 正确：saveAs 使用 PS 主渲染引擎，导出结果和画布一致
  // @ts-ignore
  workDoc.saveAs(filePath, "PNGFormat", true);
  // @ts-ignore
  workDoc.saveAs(filePath, "JPEG", true);

  // ✗ 错误：exportToWeb 使用 Save for Web 引擎，文本边缘会裁切
  var opts = new ExportOptionsSaveForWeb();
  opts.format = SaveDocumentType.PNG;
  opts.PNG8 = false;
  workDoc.exportToWeb(outputDir, filename, opts);
  ```
- 若 ps-api 无对应方法，再查阅 `psdoc/references/` 中的 ActionManager 脚本示例和 API 文档作为参考
- 仅在两者都无现成方案时才从零编写 ActionManager 代码
- 所有通过 `$.HostScript` 暴露的函数必须是**全局函数**，返回值只能是**字符串**
- 返回值约定：
  - 正常结果 → JSON 字符串
  - `"__OK__"` → 操作成功（无返回值）
  - `"__NO_DOCUMENT__"` → 无打开文档
  - `"__CANCEL__"` → 用户取消操作（如文件夹选择对话框）
  - `"__ERROR__:<msg>"` → 运行时异常

### 颜色值格式处理

在读取 ActionDescriptor 中的颜色值时，需要同时支持整数格式和浮点数格式：

- **整数格式**：`red`/`grain`/`blue`，范围 0-255
- **浮点数格式**：`redFloat`/`greenFloat`/`blueFloat`，范围 0.0-1.0

**处理策略**：优先检查浮点数格式，再检查整数格式。浮点数需要乘以 255 并四舍五入转换为整数。

**示例代码**：
```typescript
// 优先检查浮点数格式（文本图层使用此格式）
if (desc.hasKey(app.stringIDToTypeID("redFloat"))) {
    const r = desc.getDouble(app.stringIDToTypeID("redFloat"));
    const g = desc.getDouble(app.stringIDToTypeID("greenFloat"));
    const b = desc.getDouble(app.stringIDToTypeID("blueFloat"));
    return new SolidColor(
        Math.min(Math.round(r * 255), 255),
        Math.min(Math.round(g * 255), 255),
        Math.min(Math.round(b * 255), 255)
    );
}
// 再检查整数格式（其他图层类型使用此格式）
if (desc.hasKey(app.stringIDToTypeID("red"))) {
    const red = desc.getDouble(app.stringIDToTypeID("red"));
    const green = desc.getDouble(app.stringIDToTypeID("grain"));
    const blue = desc.getDouble(app.stringIDToTypeID("blue"));
    return new SolidColor(red, green, blue);
}
```

**注意事项**：
- 使用 `getDouble()` 读取浮点数，而不是 `getInteger()`
- 浮点数转换后需要限制在 0-255 范围内，使用 `Math.min(Math.round(x * 255), 255)`
- 整数格式的绿色键名为 `grain`（历史遗留问题），而非 `green`
- 文本图层的颜色通常存储在浮点数格式中，若只读取整数格式会导致颜色显示为黑色

### 面板通信约定（src/bridge.ts）

所有 PS 通信必须经过 `PSBridge`，禁止在 Vue 组件中直接调用 `CSInterface`。

```typescript
async getDocumentInfo(): Promise<PSResult<DocumentInfo>> {
  return this.evalScript<DocumentInfo>("$.HostScript.getDocumentInfo()");
}
```

面板侧解析返回值时通过 `parseResult` 统一处理：`__ERROR__:` → error、`__NO_DOCUMENT__` → noDocument、`__OK__` → 空成功、JSON → data、其他 → string data。

**超时保护**：CEP `evalScript` 普通调用为 20 秒；预设文件选择对话框等待用户操作，不受此超时限制。

**调试支持**：通过 `setLogCallback()` 注册回调，可将通信日志实时输出到面板内的调试面板。

### 通用规范

- TS 代码使用 JSDoc + 中文描述，函数、类、接口必须有注释
- Vue 组件使用 `<script setup lang="ts">` 组合式 API，共享类型从 `src/types/index.ts` 导入
- 全局基础样式在 `src/style.css`，组件样式用 `<style scoped>`
- `CSInterface.js` 来自 Adobe CEP-Resources v9.4.0，不要修改，构建时原样复制
- `dist/` 为构建产物，不要手动编辑

## 宿主脚本约定（src/jsx/hostscript.ts + modules/）

宿主脚本采用模块化结构，入口文件 `hostscript.ts` 负责导入和注册，各功能分布在 `modules/` 子目录中：

```
src/jsx/
├── hostscript.ts          # 入口：import + $.HostScript 注册
├── modules/
│   ├── types.d.ts         # 共享类型声明（ActionManager API）
│   ├── utils.ts           # 通用工具（log、rgbToHex、roundValue）
│   ├── document.ts        # 文档/图层基础查询
│   ├── fileOps.ts         # 文件系统操作
│   ├── batchExport.ts     # 批量导出（文本检测 + 字符测量 + 批量导出）
│   ├── layersExport.ts    # 统一画布导出（多图层）
│   ├── freeExport.ts      # 自由导出（单 workDoc 复用 + 四方向边距）
│   └── exportUtils.ts     # 导出通用工具（跨文档复制、画布裁剪、锚点计算、文件名 sanitize）
└── ps-api/                # photoshop-script-api（vendored）
```

已注册的宿主函数：

| 函数 | 所属模块 | 说明 |
|------|---------|------|
| `getDocumentInfo()` | document.ts | 文档名、尺寸 |
| `getDocumentPath()` | document.ts | 文档文件路径（需用 `.fsName` 取字符串） |
| `getTextLayerInfo()` | batchExport.ts | 读取选中文本图层的字体/颜色/样式 |
| `measureCharacters(configJson)` | batchExport.ts | 测量字符宽高，返回 maxWidth/maxHeight |
| `batchExport(configJson)` | batchExport.ts | 文字批量导出（测量 + 导出） |
| `selectPresetFile(save)` | fileOps.ts | 预设 JSON 打开/保存对话框，无需文档 |
| `selectFolderDialog()` | fileOps.ts | 原生文件夹选择对话框 |
| `readFile(path)` | fileOps.ts | 读取文件内容 |
| `writeFile(path, content)` | fileOps.ts | 写入文件内容 |
| `ensureDirectory(path)` | fileOps.ts | 确保目录存在 |
| `getExtensionPath()` | fileOps.ts | 获取扩展目录路径 |
| `getSelectedLayersInfo()` | layersExport.ts | 读取选中图层的名称/类型/尺寸 |
| `measureLayers()` | layersExport.ts | 测量选中图层的最大宽高 |
| `batchExportLayers(configJson)` | layersExport.ts | 统一画布批量导出（多图层，固定尺寸 + 对齐） |
| `freeExport(configJson)` | freeExport.ts | 自由导出（多图层，各自原始尺寸 + 四方向边距） |

**宿主脚本版本戳**：`hostscript.ts` 里 `var HOST_SCRIPT_VERSION = "..."` 同时挂到 `$.HostScriptVersion`，并由 `batchExport` 结果字段 `hostVersion` 回传（面板结果卡片不展示，仅供调试/日志核对）。改动宿主逻辑后**必须同步递增该版本号**，用于区分「代码 bug」与「PS 缓存了旧脚本」。

**对齐基准与定位的关键规则（004）**：
- **按轴选择**：`alignModeX`（水平）/ `alignModeY`（垂直），取值 `layout`（排印框）/ `ink`（墨迹）；缺省 = `ink` / `layout`（混合）。旧字段 `alignMode` 仅读兼容 → 两轴继承
- **水平 layout**：参考宽 = `max(字宽之和, 墨迹宽)`；字宽探测（追加末字符取差）只在「该轴启用 layout + 锚点需要宽度（居中/右侧）」时执行，**水平 ink 时完全跳过**（更快）
- **垂直 layout**：整组共用同一常量位移（参考框 = 组内众数墨迹框，无众数退回并集框），画布高 = 参与项墨迹**并集**高 + 边距 ⇒ 各项基线一致且绝不裁切；垂直 ink 时逐项墨迹居中
- **多行 / 段落文本**：只让**水平**退回墨迹（字宽差值法跨行失真；垂直的墨迹框依然有效），结果字段 `alignFallback` 记录原因
- **未勾选（裁剪）轴**：四种组合下都走原逻辑（`ceil(墨迹) + 延长 + 对齐边距`，贴边），003 逐像素不变
- **`clampAnchorOffset` 只用于防溢出**：统一轴仅在画布装不下内容时才钳制 —— 居中偏移**可以为负**（内容自然位置已在理想位置右侧时），按「偏移」钳制会把内容钉在左边（实测偏右 8~16px）；裁剪轴沿用原样
- **`duplicateLayer` 取副本用 DOM `activeLayer`**，不用 `Layer.getSelectedLayers()`：连续复制时它的 `targetLayersIDs` 会滞后、返回上一个图层
- **`removeLayerById` 必须先按 ID 选中再删**：PS 的 delete 是「目标图层」语义，会忽略 `layerID` 列表；未选中目标时会把当前选中的图层删掉

```typescript
// 在对应模块文件中定义并导出函数（如 modules/document.ts）
export function getDocumentInfo(): string {
  try {
    if (app.documents.length === 0) return "__NO_DOCUMENT__";
    var doc = Document.activeDocument();
    var size = doc.size();
    return JSON.stringify({ name: doc.name(), width: size.width, height: size.height });
  } catch (e) {
    return "__ERROR__:" + e;
  }
}
```

入口文件导入并注册：
```typescript
// hostscript.ts
import { getDocumentInfo } from "./modules/document";

$ = $ || {};
$.HostScript = {
  getDocumentInfo,
};
```

## photoshop-script-api 子项目（src/jsx/ps-api/）

vendored 自 [photoshop-script-api](https://github.com/emptykid/photoshop-script-api) v1.0.4（Apache 2.0）。

提供面向对象的 PS ExtendScript API 封装：
- **核心**：`Application`、`Document`、`Layer`、`Selection`
- **工具**：`MoveTool`、`RulerTool`
- **颜色**：`SolidColor`、`GradientColor`
- **特效**：`FXDropShadow`、`FXColorOverlay`、`FXStroke`、`FXGradientFill`
- **文本**：`Text`（含字体、字号、颜色、对齐等子模块）
- **形状**：`Shape`（含 `Rectangle`、`Ellipse`、`Line` 等子类型）
- **辅助**：`Rect`、`Size`、`Utils`、`Guide`、`History`、`MetaData` 等

## 面板 UI 功能

### Tab 布局

- **TabBar**：三 tab 导航（「统一导出」「文字导出」「自由导出」），选中状态持久化到 `exportLayerTool.settings.v1`
- **统一导出** tab：选中多个图层 → 统一画布尺寸，各自导出（`LayersExportTab`）
- **文字导出** tab：选中文本图层 → 按字符批量导出（`BatchExportTab`，预设系统）
- **自由导出** tab：选中多个图层 → 保留各自原始尺寸 + 四方向边距，独立导出（`FreeExportTab`）

### 文字导出 Tab（BatchExportTab）

选中 PS 文本图层后，通过预设系统 + 可编辑导出项列表，将每个渲染文本导出为统一画布尺寸的 web 素材（PNG/JPG）。

**核心流程**：
1. 轮询检测选中图层 → 自动读取字体/字号/颜色/不透明度/效果/字体可用性
2. 选择预设（22 个内置预设，支持自定义）自动填充导出项列表和配置
3. 逐项编辑：渲染文本 + 文件后缀 + **分轴勾选（宽 / 高）**；以及文件名前缀、画布尺寸、对齐方式、对齐边距（四方向）
4. 点击「开始导出」或开启「应用后自动导出」→ 复制源图层为模板 → 逐字符复制模板层 + 改文字 → 导出
   - 所有文本属性、图层效果、不透明度通过复制自然继承，无需逐项 set

**分轴统一 / 按内容裁剪（`ExportPresetItem.unifyWidth` / `unifyHeight`）**：
每个导出项有「宽」「高」两个独立勾选，两轴可自由组合（全统一 / 只统一宽 / 只统一高 / 全裁剪）：
- **勾选轴（统一）**：画布尺寸取该轴统一值（auto = 该轴参与统一项的最大内容尺寸 + 边距；manual = 用户输入值），
  再走 `calcAnchorOffsetX/Y` 定位；`clampAnchorOffset` **仅在画布装不下内容时**兜底（居中偏移可为负，见下「对齐基准」）
- **未勾选轴（裁剪）**：画布尺寸 = `Math.ceil(bounds轴尺寸) + paddingW/H + 该轴两侧对齐边距`，无多余透明像素
- 两轴的最大值可来自不同项：`maxW` 只统计 `unifyWidth !== false` 的项，`maxH` 只统计 `unifyHeight !== false` 的项
- 某轴无任何项参与统一时该轴画布返回 `0`，该项按内容裁剪；`measureCharacters` 同样分轴统计，保证检测值与导出结果一致
- 画布尺寸逐项变化，宿主按 `ensureCanvasSize` 仅在尺寸变化时 `resizeCanvasWithAnchor`（top-left 锚点）
- 未勾选轴复用 `paddingW`/`paddingH`（画布延长）+ 四方向对齐边距，不新增独立边距配置

**分轴勾选的持久化（重要）**：
- **只有点击「保存为预设」才会写盘**（`handleSavePreset` → `toPresetItems()` 把勾选落成显式 `true`/`false`）
- 勾选本身**不触发任何持久化**：`setItemUnify` 只改当前表单，`useExportPreset.normalize()` 也只在内存补默认值、不回写文件
- 兼容旧数据：`unifyWidth`/`unifyHeight` 缺失一律视为「勾选」。三处兜底 —— 加载时 `normalize()` 补 `true`、应用到表单时 `fillFormFromPreset()` 用 `!== false` 判定、宿主 `isUnifyAxis()` 用 `!== false` 判定
- 因此内置预设与旧预设文件（`default.json` 里没有这两个字段）无需迁移，行为与分轴功能引入前完全一致

**对齐基准（按轴，004）**：
面板「对齐」下方有两个分段开关：**水平基准**、**垂直基准**（两组按钮顺序统一为「排印框｜墨迹」）。缺省 = 水平 `ink` + 垂直 `layout`（混合）。

| 轴 | `排印框`（layout） | `墨迹`（ink） |
|---|---|---|
| 水平 | 按字宽定位：参考宽 = `max(字宽之和, 墨迹宽)` → **等字宽素材的共有字形同 x**（「周一…周日」的 `周`）；内容按字宽居中 | 按各项可见墨迹定位 → **每张内容都居中**，但共有字形 x 会随墨迹宽变化 |
| 垂直 | 整组共用同一常量位移（参考框 = 组内众数墨迹框）→ **各项基线一致**；墨迹高矮不一的项会显得偏心 | 逐项墨迹居中 → 墨迹高矮不一时**基线会错开** |

- **物理限制**：统一画布下「每张可见内容居中」与「共有字形同 x」**不可兼得**（两者同时成立要求逐张画布宽 = `2×共有字形左边距 + 该项墨迹宽`）。要同时做到 → **取消勾选该轴的「宽」**（按内容裁剪）+ 左右对齐边距相等
- **推荐用法**：共享字形的素材（周X / 星期X / 日期-中文）横向可用排印框；单项或字宽各异的素材（数字 / 天干 / 生肖 / 英文周）横向用墨迹最正；纵向要「同一行」就用排印框
- **持久化**：预设字段 `alignModeX` / `alignModeY`；表单设置 localStorage `batchAlignModeX` / `batchAlignModeY`（旧键 `batchAlignMode` 已不再读取）
- **旧数据兼容**（`useExportPreset.normalize()`）：无 `alignModeX/Y` 且无旧 `alignMode` → 混合默认；只有旧 `alignMode` → 两轴继承；随后删掉旧字段、只写分轴字段

**预设系统**：
- 预设卡片列表（底部），支持拖拽排序、hover 预览、自动导出开关
- 预设存储完整配置（items〔含 unifyWidth/unifyHeight〕 + prefix + format + anchor + alignModeX/alignModeY + paddingW/H + paddingTop/Right/Bottom/Left）
- 数据存储：`dist/lib/presets/default.json` + localStorage `exportLayerTool.presets.v1`
- 面板设置统一存储：`exportLayerTool.settings.v1`
- ⚠️ **该 json 同时是「内置预设种子」（`src/lib/presets/default.json`，构建时由 CopyPlugin 复制到 `dist/lib/presets/`）与「面板保存预设的落盘文件」**：`npm run build` / `npm run package` 会用种子**覆盖**面板保存的内容（安装/升级路径不受影响：`scripts/install.js`/`uninstall.js` 与 macOS `.pkg` 的 preinstall/postinstall 都整目录保留并备份恢复 `dist/lib/presets/`）。要彻底分开可把面板写盘目标改为 `dist/lib/presets/user.json`，读取顺序改为 `user.json → default.json → localStorage`（**未实施**）

**子组件**：
- **ExportPresetList**：预设卡片列表（拖拽排序 + hover 预览 + 预览开关；预览含「分轴: N 项裁剪宽，M 项裁剪高」摘要）
- **SectionCollapsible**：可折叠卡片，状态持久化到 localStorage
- **AnchorGrid**：3×3 锚点网格 + 下拉选择器

### 统一导出 Tab（LayersExportTab）

选中多个图层后，每个图层导出为统一画布尺寸的独立图片（PNG/JPG），支持 9 点锚点对齐和四方向对齐边距。

**核心流程**：
1. 轮询检测选中图层 → 显示图层名称/类型/尺寸列表
2. 配置画布尺寸（自动检测 + 边距，或手动指定）、对齐方式、对齐边距（四方向）、序号前缀
3. 点击「开始导出」→ 创建 workDoc → 逐图层复制并归一化位置 → 锚点对齐 + 对齐边距偏移 → 导出

**两层边距**：
- `paddingW`/`paddingH`：画布延长（`finalW = maxW + paddingW`）
- `paddingTop/Right/Bottom/Left`：对齐边距（边缘锚点时图层与画布边缘的额外距离）
- 自动模式画布尺寸 = `maxSize + paddingW/H + padL+R + padT+B`

**与文字导出 Tab 的区别**：操作对象是图层（非文字内容），不解析文本，不支持预设系统。

### 自由导出 Tab（FreeExportTab）

选中多个图层后，每个图层保留原始尺寸独立导出（PNG/JPG），不强制统一画布。

**核心流程**：
1. 轮询检测选中图层（1s 间隔）→ 显示图层名称/类型/尺寸列表
2. 表格中可编辑每图层的导出文件名（默认 = 图层名，空态以图层名占位、导出回退图层名），实时检测命名冲突；面板 ≤450px 时隐藏「类型」列以保留文件名宽度
3. 配置四方向边距（上/右/下/左，默认 2px）、导出格式、输出目录
4. 点击「开始导出」→ 面板侧完成 sanitize + 冲突序号追加 → host 单 workDoc 复用逐图层导出

**与统一导出 Tab 的区别**：每图层独立画布尺寸（layer.bounds + 边距），不做锚点对齐，仅 normalize 后平移 (左边距, 上边距)。

### 其他基础组件

- **DocInfo**：显示当前文档名和尺寸，每 60 秒自动刷新（展示完整通信链示例）
- **StatusBar**：底部状态提示（就绪/成功/错误）
- **Toast**：操作反馈提示框（2s 显示 + 0.3s 淡出动画）
- **DebugPanel**：可收起的调试面板，带通信日志查看器（实时显示 send/receive/error 及耗时）

## 添加新功能的步骤

1. 如需新的共享类型，添加到 `src/types/index.ts`
2. 在 `src/jsx/modules/` 对应模块文件中添加函数（遵守 ES3 + 返回字符串约定 + `export` 导出）
   - 如需新的 ActionManager API，在 `modules/types.d.ts` 中添加声明
   - 导入 ps-api 类时**必须从 `src/jsx/ps-api/src/index.ts` 统一入口导入**，禁止从 `lib/` 子路径单独导入（会导致 webpack 模块冲突，hostscript 全部报 `EvalScript error`）
3. 在 `src/jsx/hostscript.ts` 中导入函数并在 `$.HostScript` 注册
4. `src/bridge.ts` 暴露对应异步方法
5. `src/components/` 创建或修改 Vue 组件（`<script setup lang="ts">`）
6. `npm run build` 重新构建

## 类型声明

| 文件 | 作用域 | 内容 |
|------|--------|------|
| `src/types/cep-panel.d.ts` | 面板侧 | `CSInterface` 类、`HostEnvironment`、`CSEvent` |
| `src/types/index.ts` | 面板侧 + 共享 | `AnchorType`（9 点锚位）、`AlignMode`（`layout` 排印框 / `ink` 墨迹，按轴取值）、`ExportFormat`（png/jpg）、`SizeMode`（auto/manual）、`TextLayerInfo`（字体信息）、`BatchExportConfig`（导出配置，含 `alignModeX`/`alignModeY`）、`BatchExportResult`（导出结果，含 `unifiedWCount`/`unifiedHCount`/`trimmedCount`/`skippedCount`/`skipReason`/`hostVersion`/`alignModeX`/`alignModeY`/`alignFallback`）、`ExportPreset`（含 `alignModeX`/`alignModeY`；旧 `alignMode` 仅读兼容）、`ExportPresetItem`（`text`/`name`/`unifyWidth`/`unifyHeight`）、`LayerInfo`、`BatchExportLayersConfig`、`BatchExportLayersResult`、`FreeExportLayerInfo`、`FreeExportConfig`、`FreeExportResult` |
| `src/jsx/modules/types.d.ts` | 宿主脚本侧 | ActionManager 全局 API（`executeActionGet`、`stringIDToTypeID` 等） |
| `ps-extendscript-types`（npm） | 宿主脚本侧 | PS ExtendScript DOM（`app`、`Document`、`ArtLayer` 等） |

三套类型通过 tsconfig 隔离：`tsconfig.json` 的 `types: []` 不引入任何 npm 类型，`tsconfig.jsx.json` 的 `types: ["ps-extendscript-types"]` 仅作用于 `src/jsx/`。`modules/types.d.ts` 由 TypeScript 自动识别（`.d.ts` 文件无需显式导入）。

## 安装插件到 PS

### macOS — 符号链接（开发推荐）

```bash
ln -s $(pwd) ~/Library/Application\ Support/Adobe/CEP/extensions/com.ps.export.layer.tool
```

### Windows — 目录联接（管理员 PowerShell）

```powershell
New-Item -ItemType Junction -Path "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool" -Target (Get-Location)
```

### 删除链接（仅移除链接，不影响源目录内容）

```bash
# macOS
unlink ~/Library/Application\ Support/Adobe/CEP/extensions/com.ps.export.layer.tool

# Windows（PowerShell，用 cmd /c rmdir 避免误删源目录）
cmd /c rmdir "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool"
```

### 查看链接状态

```bash
# macOS
ls -la ~/Library/Application\ Support/Adobe/CEP/extensions/ | grep export-layer

# Windows（PowerShell）
Get-Item "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool" | Select-Object Attributes, LinkType, Target
```

### 开启 CEP 调试模式

**macOS**：
```bash
defaults write com.adobe.CSXS.9 PlayerDebugMode 1    # PS 2019
defaults write com.adobe.CSXS.10 PlayerDebugMode 1   # PS 2020-2021
defaults write com.adobe.CSXS.11 PlayerDebugMode 1   # PS 2022
defaults write com.adobe.CSXS.12 PlayerDebugMode 1   # PS 2023+
```

**Windows（注册表）**：
```powershell
# CEP 9 (PS 2019)
New-Item -Path "HKCU:\Software\Adobe\CSXS.9" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.9" -Name "PlayerDebugMode" -Value "1" -Type DWord

# CEP 10 (PS 2020-2021)
New-Item -Path "HKCU:\Software\Adobe\CSXS.10" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.10" -Name "PlayerDebugMode" -Value "1" -Type DWord

# CEP 11 (PS 2022)
New-Item -Path "HKCU:\Software\Adobe\CSXS.11" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.11" -Name "PlayerDebugMode" -Value "1" -Type DWord

# CEP 12 (PS 2023+)
New-Item -Path "HKCU:\Software\Adobe\CSXS.12" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.12" -Name "PlayerDebugMode" -Value "1" -Type DWord
```

也可使用 `doc/csxs.reg/` 目录中的注册表文件直接导入。

调试地址：`http://localhost:8088`（Chrome DevTools）

## 常见问题排查

| 现象 | 原因 | 解决 |
|------|------|------|
| `CSInterface is not defined` | `dist/lib/CSInterface.js` 不存在 | 放置 `src/lib/CSInterface.js` 后重新 build |
| `EvalScript error.` | 宿主脚本语法错误或未编译 | 运行 `npm run build:jsx`，检查 `dist/jsx/hostscript.js` |
| 宿主类型报错（找不到 `app`） | ps-extendscript-types 未引入 | 确认 `tsconfig.jsx.json` 中 `types: ["ps-extendscript-types"]` |
| 修改 JSX 后不生效 | PS 缓存旧脚本 | 重启 PS 或重新加载扩展 |
| 面板白屏 | HTML/JS 加载失败 | 打开 `http://localhost:8088` 检查控制台错误 |
| 导出素材裁切 | 1) 禁止使用 `exportToWeb`（Save for Web 引擎文本渲染 bug），须用 `saveAs`（PS 主渲染引擎）；2) duplicate 后须 normalize 图层到 (0,0) + resize 用 top-left 锚点 | 已全部修复 |
| Layer.id 报错 "not callable" | `layer.id` 是属性（数字），不是方法 | 使用 `layer.id` 而非 `layer.id()` |
| 超大字号测量失败 | 工作文档硬编码 2000×2000 | 使用 `calcWorkDocSize(fontSize)` 动态计算 |
| 手动模式导出慢 | 仍执行完整测量流程 | 手动模式跳过 Phase 2，直接进入导出 |
| 边距太小导致裁切 | 默认 `paddingW=2, paddingH=3` | 默认改为 10/10，保存在预设中 |
| 字体缺失导出弹窗 | 导出时 PS 弹出字体管理对话框 | `app.displayDialogs = DialogModes.NO` 全局压制，PS 自动用默认字体替换 |
| 预设文件被覆盖 | `load()` 从 bundle 写入文件 | 不再内置回写，数据仅来自文件 + localStorage |
| 导出结果为纯透明/空白图 | 复制隐藏的模板层得到的副本**也是隐藏的**，而 `saveAs` 只渲染可见图层 | 用 `duplicateLayer()`（内部已 `show()`），并在 `saveAs` 前加可见性兜底：`if (!app.activeDocument.activeLayer.visible) visible = true` |
| 结果与代码不符（改动不生效） | PS 缓存了旧宿主脚本，`dist/jsx/hostscript.js` 未重新加载 | 重启 PS；需要核对时看 `batchExport` 结果里的 `hostVersion` 是否等于 `hostscript.ts` 的 `HOST_SCRIPT_VERSION` |
| 分轴勾选没被保存 | 勾选只改当前表单，**设计上不会自动写盘** | 点「保存为预设」才会持久化；旧预设没有 `unifyWidth`/`unifyHeight` 字段时一律按「勾选」处理 |
| 同一批素材里共有字形（如「周」）落点不一致 | 水平基准 = 墨迹时每张各自居中，共有字形 x 必然随墨迹宽变化 | 把**水平基准**切成「排印框」（等字宽素材共有字形同 x）；默认的混合已经是「横墨迹·竖排印框」 |
| 同一批素材基线不齐（高矮不一的项错行） | 垂直基准 = 墨迹时各项墨迹各自居中 | 把**垂直基准**切成「排印框」（整组常量位移，基线一致） |
| 数字/句点等字形偏右、贴边 | ① 可见墨迹比字宽宽（图层效果 / 负字距）时，排印框按窄盒居中 → 已改为参考宽 `max(字宽, 墨迹宽)`；② `clampAnchorOffset` 把**负的居中偏移**钳到 0、内容钉在左边 → 已改为「统一轴仅在画布装不下内容时才钳制」 | 已修复（真实素材实测：月 11/3→7/7、日 23/5→13/15） |
| 面板保存的预设被构建覆盖 | `npm run build` / `npm run package` 会用 `src/lib/presets/default.json`（种子）覆盖 `dist/lib/presets/`，而面板保存写的也是同一文件 | 安装/升级路径安全（Windows 安装程序与 macOS `.pkg` 脚本都整目录保留并备份恢复）；开发构建会覆盖，可改为 `user.json` 分离（未实施，见「对齐基准」节的说明） |

## 会话交接约定

使用 `/handoff` skill 在 session 结束时自动生成交接文档。文档保存在 `handoffs/` 目录中，结构遵循 `handoffs/TEMPLATE.md`。

每次新 session 开始时，先读取 `handoffs/` 目录下最新的交接文档（按日期排序取最新），了解上次会话的上下文、进行中的工作和下一步计划。

## Agent skills

### Issue tracker

本仓库使用 GitHub Issues 管理 issue。详见 `docs/agents/issue-tracker.md`。

### Triage labels

使用 mattpocock/skills 默认分诊标签词汇。详见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文布局。详见 `docs/agents/domain.md`。

## PhotoCraft 伴生面板

- `src/host/` 提供 `HostBridge`；CEP 与 PhotoCraft 共用 `src/components/**`。
- `photocraft/core/`：`control-client.ts`（认证/队列）、`discovery.ts`、`install-path.ts`（自动发现/手动路径）、`window-state.ts`（窗口边界恢复）、`launcher.ts`、`service.ts`、`export-engine.ts`、`staging.ts`、`presets.ts`、`text-layout.ts`。
- `photocraft/electron/`：`main.ts`、`preload.ts`；窗口无边框/圆角，Windows 透明背景，首次靠右、之后恢复位置大小；单实例。
- `src/index.photocraft.html` 与 CEP 的 `index.html` 共用 `bundle.js`；Craft 路径由 preload 的 `__PHOTOCRAFT_PATHS__` 注入。
- 导出 API：`file.new`、`layer.copyToDocument`、`image.trim`、`image.canvasSize`、`layer.translate`、`app.save`、`file.close {save:"discard"}`、`document.activate`。
- 预设存储 `userData/presets/default.json`；两种面板在预设标题右侧提供导入/导出 JSON，CEP 同名合并，PhotoCraft 可选合并/替换；CEP 路径不变，设置抽屉不重复提供入口。
- 命令：`npm run build`（编译，不生成 .app）、`build:photocraft:app`（只重建 release/.app）、`package:photocraft`（app/zip/dmg/pkg）、`package:photocraft:debug`、`dev:photocraft`、`test:photocraft`、`probe:photocraft`、`verify:photocraft-pkg`。
- Windows 产物：ZIP 便携版 + NSIS 安装版；不再生成自解压 portable EXE。`package:photocraft:nsis` 仅打安装包。
- macOS 产物：pkg 安装到 `/Applications`（需要管理员授权）；dmg 拖入 Applications；zip 便携。DMG/pkg/zip 共用 userData 预设，卸载不删预设。DMG 无 receipt，卸载直接删 App。
- 打包：App 内部符号链接必须相对化并 `cpSync(..., { verbatimSymlinks: true })`，否则 DMG/pkg 安装后缺 Electron Framework；pkg 使用 `BundleIsRelocatable=false`。
- Dock：`ensureDockIcon()` 在 ready / activate / window show / focus / second-instance 保证 `regular` + `app.dock.show()`；`Cmd+W` 不退出 App。
- 文字导出：复制后对可见副本 `recenterLayer`，防止 trim/resetCanvas 漂移；空 trim 跳过。

- 窗口默认宽度 368 DIP（两列预设），最小 75×75 DIP；`userData/window-state.json` 保存位置、大小和置顶，已移除贴边/浮动模式。设置打开时关闭标题栏 drag 区域，覆盖层显式 no-drag，避免关闭按钮上半部失效。
- 安装路径：优先读取 `userData/photocraft-install.json`；Windows 查运行进程、注册表、独立安装/ArtCraft 常见目录及本地盘，查询缓存 30 秒。未找到时可手动选 PhotoCraft.exe；macOS 可选 PhotoCraft.app，解析其 Contents/MacOS/PhotoCraft。
- Windows 本机工作区带 Low 完整性标签，验证产物应复制到工作区外或从 ZIP 在外部重新解压；不要删除工作区安全标签或以关闭沙箱作为修复。构建兼容层见 `scripts/electron-builder-win-env.cjs`，细节见 `docs/photocraft-dev.md`。
