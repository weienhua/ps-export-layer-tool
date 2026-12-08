# PS 图层导出工具

Photoshop CEP 面板插件，用于快速导出 PS 文档中的图层资源。基于 [photoshop-script-api](https://github.com/emptykid/photoshop-script-api) 构建，兼容 PS 2019（v20.0）及以上版本。

## PhotoCraft 伴生面板

同一套 Vue 面板也提供 PhotoCraft 版：独立 Electron 桌面 App，通过 PhotoCraft 官方控制通道操作当前文档。三个导出 Tab、预设、对齐算法与 CEP 版一致。

- 自动检测/连接 PhotoCraft（Windows 支持独立安装、注册表和 D 盘等常见位置）；未找到可手动选择并记住程序路径，未运行时可一键启动受控实例。
- macOS 安装包 `pkg`（安装到 `/Applications`，需要管理员授权）/ `.dmg`（拖入 Applications）/ zip 便携；Windows ZIP 便携版 / NSIS 安装版。
- 预设存 userData，支持与 CEP 双向导入/导出 JSON；构建/升级不覆盖。
- 无边框/圆角/主题跟随/置顶窗口；首次靠右，之后记住位置大小，顶部导航固定。
- 使用说明见 [docs/photocraft.md](docs/photocraft.md)，开发说明见 [docs/photocraft-dev.md](docs/photocraft-dev.md)。

```bash
npm run build                 # CEP + 面板 + PhotoCraft 主进程（不生成 .app）
npm run build:photocraft:app  # 只重建 release 里的 .app
npm run package               # CEP 安装包 + PhotoCraft app/zip/pkg/dmg（当前 OS）
npm run package:photocraft    # 仅 PhotoCraft app/zip/pkg/dmg
npm run package:photocraft:debug # 带调试面板的 PhotoCraft 包（会覆盖正式产物）
npm run test:photocraft    # 单元/mock 测试
npm run probe:photocraft   # 真实控制通道探针
npm run verify:photocraft-pkg # macOS pkg 结构校验
```


## 功能特性

### 批量导出

选中 PS 文本图层，将每个字符（如 0-9、冒号）一键导出为统一画布尺寸的 web 素材：

- **字体信息检测**：自动读取选中文本图层的字体、字号、颜色、加粗/斜体、缩放、行距等完整样式
- **逐字符批量导出**：配置任意导出字符集合和文件名前缀，输出为 PNG 或 JPG 格式
- **两种画布模式**：自动检测（以最大字符宽高 + 可配置边距作为画布）或手动指定宽高
- **9 点锚位对齐**：3×3 网格 + 下拉框，支持左上/居中/右下等对齐方式
- **对齐基准按轴可选**：水平/垂直分别选「排印框」（按字宽定位，共有字形同 x / 基线一致）或「墨迹」（按可见像素定位，每张内容各自居中），默认「横墨迹·竖排印框」
- **分轴统一 / 按内容裁剪**：宽、高两个轴可分别选择统一画布或贴合内容
- **图层轮询**：每 1 秒自动检测选中图层变化，切换图层后即时更新
- **导出结果卡片**：显示文件数、检测尺寸、最终画布、输出路径
- **Tab 导航**：双 tab 布局（「图层工具」「批量导出」），选中状态持久化到本地存储

### 基础设施

- **面板 UI**：Vue 3 SFC + TypeScript，暗色主题，可折叠卡片
- **调试面板**：内置通信日志查看器（实时显示 send/receive/error + 耗时）
- **Toast 提示**：操作反馈动画提示
- **自动化脚本**：安装/卸载/打包/发布（Windows 用 `pkg` 生成 exe；macOS 用 Apple Installer `.pkg`）
- **跨平台**：支持 Windows/macOS，兼容 PS 2019 (v20.0) 及以上

## 技术栈

- **面板侧**: Vue 3 SFC + TypeScript + webpack(vue-loader) → ES6
- **宿主侧**: TypeScript + photoshop-script-api + webpack → ES3 (ExtendScript)
- **通信**: CEP `evalScript` 桥接
- **CEP 版本**: 9.0+
- **兼容 Photoshop**: 2019 (v20.0) 及以上

## 项目结构

```
├── CSXS/
│   └── manifest.xml              # CEP 扩展清单
├── src/
│   ├── main.ts                   # Vue 入口
│   ├── App.vue                   # 根组件
│   ├── components/               # Vue SFC 组件
│   │   ├── DocInfo.vue           # 文档信息（通信链示例）
│   │   ├── StatusBar.vue         # 状态栏
│   │   ├── Toast.vue             # Toast 提示
│   │   ├── DebugPanel.vue        # 调试面板
│   │   ├── TabBar.vue            # Tab 导航栏
│   │   ├── BatchExportTab.vue    # 批量导出 Tab
│   │   ├── SectionCollapsible.vue # 可折叠卡片
│   │   └── AnchorGrid.vue        # 锚点网格选择器
│   ├── composables/
│   │   └── useToast.ts           # Toast
│   ├── types/
│   │   ├── index.ts              # 共享类型（AnchorType, TextLayerInfo, BatchExportConfig 等）
│   │   └── cep-panel.d.ts        # CEP 面板类型声明
│   ├── vue-shims.d.ts            # Vue SFC 类型声明
│   ├── jsx/
│   │   ├── hostscript.ts         # 宿主脚本入口
│   │   ├── modules/              # 宿主脚本模块
│   │   │   ├── types.d.ts        # ActionManager 类型
│   │   │   ├── utils.ts          # 工具函数
│   │   │   ├── document.ts       # 文档/图层查询
│   │   │   ├── fileOps.ts        # 文件操作
│   │   │   └── batchExport.ts    # 批量导出（文本检测 + 字符测量 + 批量导出）
│   │   └── ps-api/               # photoshop-script-api（vendored）
│   ├── lib/
│   │   └── CSInterface.js        # Adobe CEP 库（v9.4.0）
│   ├── bridge.ts                 # PS 通信桥接层
│   ├── index.html                # 面板 HTML 模板
│   └── style.css                 # 全局基础样式（暗色主题）
├── doc/
│   ├── Windows.png               # Windows 安装示意图
│   └── csxs.reg/                 # Windows 注册表文件（调试模式）
├── psdoc/                        # PS 脚本参考文档
│   ├── references/               # ActionManager API 文档 + 示例脚本
│   └── *.pdf                     # PS 脚本指南 PDF
├── dist/                         # 构建产物
├── scripts/
│   ├── install.js                # 自动安装脚本（Node；Windows exe 与开发环境共用）
│   ├── uninstall.js              # 卸载脚本（Node）
│   ├── build-installer.js        # 打包脚本（zip + Windows exe + macOS .pkg）
│   ├── templates/macos-pkg/      # macOS 安装包模板（distribution XML + pre/postinstall + 界面 HTML）
│   ├── verify-export-alignment.js # 导出像素校验（画布尺寸 / 内容包围盒 / 四周留白）
│   ├── verify-macos-pkg.sh       # macOS .pkg 结构 + 行为对齐校验
│   └── release.js                # 发布脚本
├── webpack.config.js             # 面板 webpack 配置
├── webpack.config.jsx.js         # 宿主脚本 webpack 配置
└── package.json
```

## 安装

### 方式一：自动安装（推荐）

下载安装程序，运行即可自动完成安装：

- **Windows**: 下载 `com.ps.export.layer.tool-installer.exe`，双击运行
- **macOS**: 下载 `com.ps.export.layer.tool-installer.pkg`，双击运行（Apple 安装器，只需一次系统授权）

安装程序会自动：
1. 复制插件文件（`CSXS/`、`dist/`、`doc/`）到 CEP 扩展目录
2. 保留用户自定义预设（`dist/lib/presets/`），覆盖安装不会丢失
3. 开启调试模式（CSXS 6-12）

> Windows 安装程序还会检测已安装的 Photoshop 版本；macOS 安装包的版本要求写在安装器介绍页（PS 2019+ / CEP 9.0+），检测结果写入安装日志。

> macOS 提示：安装包未签名（无 Apple 开发者证书）。若下载后被 Gatekeeper 拦截（提示"无法验证开发者"），可右键 → 打开，或先执行 `xattr -d com.apple.quarantine <文件名>` 再双击；也可终端执行 `installer -pkg <文件名> -target CurrentUserHomeDirectory`。

**卸载方法**：
- **Windows**: 双击运行 `com.ps.export.layer.tool-uninstaller.exe`
- **macOS**: 双击运行 `com.ps.export.layer.tool-uninstaller.pkg`

卸载时会把用户预设备份到 `com.ps.export.layer.tool_user_files/`，下次安装自动恢复。

> macOS 注意：安装包只装到**当前用户**目录（`~/Library/Application Support/Adobe/CEP/extensions/`）。若该路径是开发用的符号链接，安装时会先移除链接再写入真实文件（源目录不受影响）。

### 方式二：手动安装

#### 1. 构建项目

```bash
npm install
npm run build
```

#### 2. 安装到 Photoshop

**Windows (PowerShell 管理员)**:
```powershell
New-Item -ItemType Junction `
  -Path "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool" `
  -Target (Get-Location)
```

**macOS**:
```bash
ln -s $(pwd) ~/Library/Application\ Support/Adobe/CEP/extensions/com.ps.export.layer.tool
```

**删除链接**（仅移除链接，不影响源目录内容）：

```powershell
# Windows（PowerShell）
cmd /c rmdir "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool"
```
```bash
# macOS
unlink ~/Library/Application\ Support/Adobe/CEP/extensions/com.ps.export.layer.tool
```

**查看链接状态**：

```powershell
# Windows（PowerShell）
Get-Item "$env:APPDATA\Adobe\CEP\extensions\com.ps.export.layer.tool" | Select-Object Attributes, LinkType, Target
```
```bash
# macOS
ls -la ~/Library/Application\ Support/Adobe/CEP/extensions/ | grep export-layer
```

#### 3. 启用调试模式

**Windows (注册表)**:
```powershell
# CEP 9 (PS 2019)
New-Item -Path "HKCU:\Software\Adobe\CSXS.9" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.9" `
  -Name "PlayerDebugMode" -Value "1" -Type DWord

# CEP 10 (PS 2020-2021)
New-Item -Path "HKCU:\Software\Adobe\CSXS.10" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.10" `
  -Name "PlayerDebugMode" -Value "1" -Type DWord

# CEP 11 (PS 2022+)
New-Item -Path "HKCU:\Software\Adobe\CSXS.11" -Force
Set-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.11" `
  -Name "PlayerDebugMode" -Value "1" -Type DWord
```

也可使用 `doc/csxs.reg/` 目录中的注册表文件直接导入。

**macOS**:
```bash
defaults write com.adobe.CSXS.9 PlayerDebugMode 1    # PS 2019
defaults write com.adobe.CSXS.10 PlayerDebugMode 1   # PS 2020-2021
defaults write com.adobe.CSXS.11 PlayerDebugMode 1   # PS 2022+
```

#### 4. 重启 Photoshop

在菜单中找到: **窗口 > 扩展功能 > PS 图层导出工具**

## 调试指南

### 面板侧调试 (Chromium DevTools)

1. **打开调试页面**：在 Chrome 浏览器中访问 `http://localhost:8088`
2. **查看控制台日志**：使用 `console.log` / `console.error`
3. **调试面板代码**：Chrome DevTools 中可看到 `bundle.js`，配合 Source Map 调试原始 TypeScript

### 宿主脚本调试

1. 使用 `$.writeln()` 输出日志（面板内置的调试面板也可查看通信日志）
2. 日志位置: `~/Library/Logs/Adobe/Photoshop/ScriptingListener.log` (macOS)

### 常见问题

| 问题 | 原因 | 解决方案 |
|------|------|----------|
| `CSInterface is not defined` | CSInterface.js 未加载 | 检查 `dist/lib/CSInterface.js` 是否存在 |
| `EvalScript error` | 宿主脚本语法错误 | 检查 `dist/jsx/hostscript.js` 语法 |
| 面板白屏 | HTML/JS 加载失败 | 检查浏览器控制台错误信息 |
| 宿主脚本不生效 | PS 缓存旧脚本 | 重启 Photoshop 或重新加载扩展 |
| 修改代码后不更新 | 未重新构建 | 运行 `npm run build` 后重启 PS |
| macOS 安装包打不开 / 提示"无法验证开发者" | 产物未签名（无 Apple 开发者证书），下载后被 Gatekeeper 拦截 | 右键 → 打开，或 `xattr -d com.apple.quarantine <文件名>` 后双击；也可终端 `installer -pkg <文件名> -target CurrentUserHomeDirectory` |

## 发布新版本

使用 `npm run release` 自动管理版本号：

```bash
npm run release patch   # 1.0.0 → 1.0.1（bug 修复）
npm run release minor   # 1.0.0 → 1.1.0（新功能）
npm run release major   # 1.0.0 → 2.0.0（破坏性变更）
npm run release 1.2.3   # 直接指定版本号
```

命令会自动：
1. 更新 `package.json` 版本号
2. 构建项目并生成安装包（zip + Windows exe + macOS .pkg）
3. 提交代码并创建 git tag
4. 推送到 GitHub（触发 GitHub Actions 发布）

## 开发

### 构建命令

```bash
npm run build              # 完整构建（开发模式，显示调试面板）
npm run build:jsx          # 仅构建宿主脚本
npm run build:panel        # 仅构建面板（开发模式）
npm run build:panel:prod   # 面板生产模式构建
npm run dev                # 同时启动面板 + 宿主 watch
npm run dev:panel          # 仅面板 watch
npm run dev:jsx            # 仅宿主 watch
npm run clean              # 清理 dist 和 installer
npm run package            # 生产模式构建 + 打包发布文件（zip + 安装程序）到 installer/
npm run verify:export      # 导出像素校验（画布尺寸 / 内容包围盒 / 四周留白）
npm run verify:text-alignment  # 文字导出对齐基准回归环
npm run verify:macos-pkg   # macOS .pkg 结构与行为对齐校验（假 HOME 演练，不需要 root）
```

### 打包说明

`npm run package` 会生成以下文件：

| 文件 | 说明 | 平台 |
|------|------|------|
| `com.ps.export.layer.tool-vX.X.X.zip` | 手动安装包 | 跨平台 |
| `com.ps.export.layer.tool-installer.exe` | Windows 自动安装程序 | Windows |
| `com.ps.export.layer.tool-uninstaller.exe` | Windows 卸载程序 | Windows |
| `com.ps.export.layer.tool-installer.pkg` | macOS 自动安装包（Apple 安装器，用户域安装） | macOS |
| `com.ps.export.layer.tool-uninstaller.pkg` | macOS 卸载包 | macOS |

**打包方式**：
- **Windows**：`pkg` 打包成独立 `.exe`，支持交叉编译（在 macOS/Linux 上也能生成）
- **macOS**：Apple Installer 安装包（`pkgbuild` + `productbuild`）——payload 装到当前用户目录 `~/Library/Application Support/Adobe/CEP/extensions/`，`preinstall`/`postinstall` 负责预设备份与恢复、文件属主纠正、开启 CEP 调试模式；卸载包是无 payload 组件（包 payload 只能新增/覆盖文件，删除动作由脚本执行）。双击即装、不需要终端也不需要执行权限；产物未签名（设置 `MACOS_INSTALLER_IDENTITY` 环境变量即可 `productsign`），需在 macOS 上打包

各安装包生成的插件内容与 `.zip` 完全一致（`CSXS/` + `dist/` + `doc/`），均会保留用户自定义预设 `dist/lib/presets/`。

### 添加新功能

1. **宿主脚本** (`src/jsx/modules/`):
   ```typescript
   // 在对应模块文件中添加函数（如 modules/document.ts）
   export function myNewFunction(param: string): string {
     try {
       // PS ExtendScript 逻辑
       return JSON.stringify(result);
     } catch (e) {
       return "__ERROR__:" + e;
     }
   }
   // 在 hostscript.ts 中导入并注册
   import { myNewFunction } from "./modules/document";
   $.HostScript.myNewFunction = myNewFunction;
   ```

2. **桥接层** (`src/bridge.ts`):
   ```typescript
   async myNewFunction(param: string): Promise<PSResult<SomeType>> {
     var safe = this.escapeForSingleQuotedString(param);
     return this.evalScript<SomeType>("$.HostScript.myNewFunction('" + safe + "')");
   }
   ```

3. **Vue 组件** (`src/components/`):
   ```vue
   <script setup lang="ts">
   import { psBridge } from "../bridge";
   var result = await psBridge.myNewFunction('test');
   </script>
   ```

4. 重新构建: `npm run build`

## 许可证

MIT
