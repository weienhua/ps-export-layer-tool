# PhotoCraft 伴生面板

把「PS 图层导出工具」的能力适配到 [PhotoCraft](https://github.com/storytold/photocraft)。PhotoCraft 不支持 CEP/UXP 面板，因此这里是一个独立的伴生窗口：本地 Node 服务 + 浏览器应用窗口（或 Electron 壳），通过 PhotoCraft 的本地控制通道操作当前文档。

## 运行

要求：Node.js 18+，PhotoCraft 0.24.x。

### 方式一：面板直接打开 PSD（最简单）

```bat
start.cmd
```

- 启动本地服务（默认 `http://127.0.0.1:43120/`），并用 Edge/Chrome 的应用窗口打开面板。
- 点「打开 PSD」输入/选择磁盘上的 PSD，导出在 headless 副本中进行，不会修改原文件。
- 这种方式不读取 PhotoCraft 当前窗口的选区。

### 方式二：跟随 PhotoCraft 当前文档（推荐）

```bat
start-photocraft-control.cmd
```

- 以 `--control 7878` 启动 PhotoCraft，并开放自动化读写目录。
- 面板自动检测/跟随当前文档，读取当前选区，**未保存的修改也会参与导出**。
- 导出时会在 PhotoCraft 中短暂创建临时工作文档，完成后自动关闭，不污染源文档。

## 功能

- 文字导出：逐项改字、分轴统一/按内容裁剪、水平/垂直对齐基准、预设系统
- 统一导出：多图层统一画布、9 点锚点、四方向边距、序号命名
- 自由导出：每图层原始尺寸、四方向边距、可编辑文件名、冲突序号
- PhotoCraft 选区同步到面板勾选，支持手动调整
- 多文本层下拉选择、字体信息、字体可用性提示
- 预设持久化到 `%APPDATA%\ps-export-layer-tool-photocraft\presets\default.json`
- 「置顶 / 取消置顶」按钮（Win32 SetWindowPos；Electron 壳用原生 API）

## 架构

```
server.js / main.js       本地 HTTP 服务 / Electron 主进程（共用 host/service.js）
host/session.js           headless `photocraft-cli serve` 会话
host/desktop-client.js    PhotoCraft 桌面控制通道客户端（challenge 认证）
host/desktop-session.js   把控制通道适配成 doc.new/save/close/select 接口
host/exporter.js          图层导出（工作文档 + alpha 裁剪 + 合成）
host/text.js              文字导出（改字、测量、分轴对齐、合成）
host/compositor.js        sharp 画布合成与 alpha 包围盒
assets/default.json       内置预设种子
```

面板 UI 直接复用仓库根目录的 `src/`（Vue 组件、预设、对齐算法），`src/bridge.ts` 根据环境选择 CEP 或 PhotoCraft 桥接。

## 已知限制

- PhotoCraft 没有公开读取图层效果的接口，字体信息里的「效果」一栏为空（渲染本身包含效果）。
- 文字由 PhotoCraft 引擎光栅化，和 Photoshop 可能存在 1px 墨迹差异；短文本已通过 Smooth 映射尽量对齐，长文本仍可能有字距累积差异。
- 未提供安装包；当前通过 `start.cmd` 启动。

## 开发

```bash
npm install
npm run build     # 构建渲染进程到 dist/
npm start         # Electron 壳（需要 Electron 运行时）
node server.js    # 本地 HTTP 服务
```
