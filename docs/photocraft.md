# PhotoCraft 伴生面板使用说明

把「PS 图层导出工具」的三个导出 Tab 带到 PhotoCraft。面板是独立桌面 App，通过 PhotoCraft 官方控制通道操作当前窗口的文档。

## 安装

| 平台 | 安装包 | 便携版 |
|---|---|---|
| macOS | `PhotoCraft-LayerTool-<ver>-mac-universal.pkg`（安装到 `/Applications`，需要管理员授权）或 `.dmg`（拖入 Applications，无需安装器） | `PhotoCraft-LayerTool-<ver>-mac-universal.zip` |
| Windows | NSIS：`PhotoCraft-LayerTool-<ver>-win-x64-Setup.exe` | ZIP：`PhotoCraft-LayerTool-<ver>-win-x64.zip` |

Windows 推荐把 ZIP **完整解压**到可写目录，再打开其中的 `PhotoCraft Layer Export.exe`，不要直接在压缩包内启动或只复制 EXE。ZIP 包不经过 NSIS，也不需要启动时向系统 TEMP 自解压。

**请解压到项目目录之外**，例如桌面的 `PhotoCraft-LayerTool-1.4.0` 文件夹。受 Windows 开发工具沙箱管理的工作区可能带有 `Mandatory Label\Low Mandatory Level`；其中新建的 EXE 会继承低完整性标签，双击后可能无法写入正常 TEMP，或在 Electron 初始化时退出 `0x80000003`。本机已验证：同一份 ZIP 在工作区内解压会失败，在工作区外重新解压可保持默认沙箱正常启动。不要仅移动原解压目录，应从 ZIP 重新解压，以继承新目录的权限；无需关闭沙箱、关闭 Defender 或重置整个工作区权限。

若出现“Windows 已保护你的电脑 / 发布者未知”，这是 SmartScreen 提示：当前包没有 Windows Authenticode 签名。仅在确认文件来自本项目构建时选择“更多信息 → 仍要运行”。正式分发需要配置受信任的代码签名，签名本身也不保证新文件立即获得 SmartScreen 信誉。此提示与上面的启动失败是两个独立问题。

`npm run package` / `npm run package:photocraft` 在 Windows 同时生成 ZIP 便携版和 NSIS 安装版，按需选用。`npm run package:photocraft:nsis` 仅生成安装版；不再生成 NSIS 单文件自解压便携版。安装程序也应复制到工作区外再运行：工作区内的 Low 完整性标签可能使 NSIS 无法写入系统 TEMP，出现 `Error writing temporary file`。构建阶段设置 TEMP 不能改变用户双击时的环境。旧 EXE 不会自动删除，不要把旧文件误认为本次新产物。

未签名时 Gatekeeper / SmartScreen 会提示：macOS 可右键「打开」或 `xattr -dr com.apple.quarantine`；Windows 选择「更多信息 → 仍要运行」。有证书时可通过 `MACOS_INSTALLER_IDENTITY` / 代码签名消除。

同一时间只允许一个面板实例；再次双击会聚焦已打开的面板。

## 启动与连接

1. 双击面板。
2. 面板每 2 秒检测 PhotoCraft：
   - 绿色：已连接，自动读取当前文档/选区。
   - 黄色「已运行，但 AI 代理未开启」：在 PhotoCraft 中打开 `Edit › Preferences › AI Integrations`，开启让 AI 代理使用 Craft 应用；或先保存文档并关闭 PhotoCraft，再通过面板启动。
   - 灰色「未运行」：点「启动 PhotoCraft」，面板会带控制参数启动一个受控实例。
3. 启动按钮只在 PhotoCraft 未运行时出现；已运行但未受控时不会自动杀进程，避免丢失未保存内容。

Windows 启动路径优先采用手动保存的路径，再检查正在运行的 PhotoCraft 进程、注册表 App Paths / 卸载记录，以及当前用户、Program Files、本地磁盘（含 D 盘）的 PhotoCraft / ArtCraft 常见目录。不会递归扫描整个磁盘；任意自定义目录若没有注册记录，点击「选择 PhotoCraft 程序…」选择 `PhotoCraft.exe`。路径存于应用数据目录 `photocraft-install.json`，下次打开继续使用，失效时回退自动检测。macOS 可选择 `PhotoCraft.app`，默认仍检查系统和用户的 Applications 目录。连接已运行实例仍支持读取 `agent-connection.json`，与安装目录无关。

启动参数：

```text
PhotoCraft --control <port> --control-token-file <token>
  --automation-read-root <staging> --automation-write-root <staging>
```

## 安装后怎么打开 / Installer 重定位

- 正常安装后 App 在 `/Applications/PhotoCraft Layer Export.app`，可执行：

  ```bash
  open "/Applications/PhotoCraft Layer Export.app"
  ```

  或从 Launchpad / Spotlight 打开；Spotlight 结果里若同时出现项目目录下的开发构建，选 `/Applications` 那个。
- 历史版本的 pkg 是可重定位的（relocatable），当系统里同时存在/运行同 bundle ID、同版本的开发构建时，Installer 会把 app **重定位到开发构建路径**，导致 `/Applications` 没有 app、开发构建变成 root 所有、`npm run clean` 报 EACCES。现在 packaging 使用 component plist 设置 `BundleIsRelocatable=false`，并在 preinstall 清理旧 receipt；卸载包会清理 `/Applications`、旧 `~/Applications` 和旧 receipt。
- 若已中招：先用 `sudo chown -R "$(id -un):staff" <开发构建目录>` 或 `sudo rm -rf <开发构建目录>` 处理 root 文件，再 `sudo pkgutil --forget com.exportlayertool.photocraft`，然后安装新 pkg。

## macOS DMG 安装

`PhotoCraft-LayerTool-<ver>-mac-universal.dmg` 是便携磁盘映像：打开后把 `PhotoCraft Layer Export.app` 拖到 `Applications` 即可，不需要管理员密码，也不会写 Installer receipt。

DMG 只影响「App 放在哪里」，**不影响预设数据**。预设仍然保存在：

```text
~/Library/Application Support/PhotoCraft Layer Export/presets/default.json
```

安装 pkg、使用 dmg、直接运行 zip 或 release 里的 App，都会读写同一个 userData；卸载/删除 App 也不会自动删预设。DMG 未签名时 Gatekeeper 提示与 pkg 相同。

## 调试模式打包 / 免安装运行

普通调试（不打包）直接用：

```bash
npm run dev:photocraft
```

开发模式 webpack 的 `__DEBUG__` 为 true，面板底部会出现「调试模式」开关和通信日志。

如果要在**打包后的 App** 里测试调试按钮，使用：

```bash
npm run package:photocraft:debug
```

它会设置 `DEBUG_PANEL=1` 后走正常的 `package:photocraft` 流程，产物与正式包同名（会覆盖 `installer/photocraft/` 里的正式包），但 `__DEBUG__` 为 true。

不安装也可以直接运行构建目录里的 App：

```bash
open "dist-photocraft/release/mac-universal/PhotoCraft Layer Export.app"
```

便携 zip 解压后同样直接运行；它使用和安装版相同的 userData/单实例。正式发布前用 `npm run package:photocraft` 重新打普通包。

## DMG 启动崩溃排查

历史 DMG 里的 App 可能包含指向构建目录的**绝对符号链接**（Electron Framework 等）；把项目构建目录移走/删除后，安装版启动会报 `Library not loaded: @rpath/Electron Framework.framework/Electron Framework`。

当前打包脚本会在生成 zip/pkg/dmg 前规范化 App 内部符号链接，并用 `fs.cpSync(..., { verbatimSymlinks: true })` 复制；否则 Node 会把相对链接解析成指向构建目录的绝对链接。已用「复制到 /tmp 再启动」验证。旧安装包/旧 `/Applications/PhotoCraft Layer Export.app` 需要删除后用新 DMG/pkg 重新安装。

## 卸载

**DMG 安装**：退出 App 后，把 `/Applications/PhotoCraft Layer Export.app` 拖到废纸篓即可，不需要卸载 pkg；预设保留。卸载 pkg 仍可用于清理旧 receipt。

**PKG 安装**可使用 `PhotoCraft-LayerTool-<ver>-uninstaller.pkg`：

- 删除 `/Applications/PhotoCraft Layer Export.app`；
- 清理旧版本可能存在的 `~/Applications/PhotoCraft Layer Export.app`；
- 清理旧的用户域 Installer 收据（`~/Library/Receipts/com.exportlayertool.photocraft.*`）并 `pkgutil --forget`；
- 保留 `~/Library/Application Support/PhotoCraft Layer Export` 下的预设；
- **不会删除**项目目录里的开发构建（如 `dist-photocraft/release/...`）——那不是在 Applications 中安装的 App，需要 `npm run clean` 或手动删除。

卸载后如果 Launchpad 仍显示旧图标，执行 `killall Dock` 刷新；安装/卸载 pkg 需要管理员授权。

## 导出

三个 Tab 与 CEP 版一致：

- **统一导出**：选中多个图层 → 统一画布 + 9 点锚点 + 四方向对齐边距 + 序号命名。
- **文字导出**：选中文本图层 → 字体信息、预设、逐项文字、分轴统一/裁剪、水平/垂直基准。
- **自由导出**：选中多个图层 → 各自原始尺寸 + 四方向边距 + 可编辑文件名。

导出期间 PhotoCraft 会短暂出现 `_photocraft_export_*` 临时文档（官方接口只能在 active 文档上 `app.save`），完成后自动关闭，源文档不会被修改。请勿在导出过程中关闭该临时文档。

## 预设

- 存放于应用数据目录：
  - macOS `~/Library/Application Support/PhotoCraft Layer Export/presets/default.json`
  - Windows `%APPDATA%\PhotoCraft Layer Export\presets\default.json`
- 首次启动从内置 22 个预设复制；之后**升级/覆盖安装不会覆盖**。
- 原子写入 + `default.json.bak`；文件损坏时自动回退备份。
- CEP 和 PhotoCraft 的「预设」标题右侧均提供「导出预设」「导入预设」，共用 JSON 数组格式，可以双向交换。CEP 导入合并并覆盖同名预设；PhotoCraft 可选择合并或替换。设置抽屉不再重复提供预设操作。

## 窗口

- 无边框、四角圆角，主题跟随 PhotoCraft 的 `ui.inspect.theme`。Windows 使用透明窗口背景和统一圆角裁切，避免原生 Acrylic 在边角露出白色。
- 首次启动宽度 368 DIP（能显示两列预设），贴主显示器右缘；最小尺寸独立设为 75×75 DIP（约半张预设卡片宽），允许缩到一列。设置中只保留置顶开关，位置直接拖动调整；顶部名称/连接状态/设置/置顶固定为导航栏。
- 关闭后记住位置、大小及置顶状态，存于应用数据目录的 `window-state.json`。移除显示器后会把窗口移回可用屏幕范围；重新打开不会强制覆盖已保存位置。
- 打包版使用常规 App 激活策略：`Cmd+W` 关闭窗口后 Dock 图标保留，点 Dock 图标重新打开窗口后图标仍显示。开发命令 `npm run dev:photocraft` 运行的是 Electron 宿主，Dock 显示 Electron 默认图标，这是开发模式差异。
- 不提供托盘/全局快捷键/开机启动。

## 已知限制

- PhotoCraft 没有面板插件 API，面板无法嵌入 Craft 窗口；这是独立伴生窗口。
- PhotoCraft 渲染文字与 Photoshop 可能有 1px / 字距差异；以 Craft 渲染为准。
- 临时文档必须可见；无法后台隐藏。
- 未签名安装包会有系统安全提示。

## 故障排查

| 现象 | 处理 |
|---|---|
| 一直显示未受控 | 开启 AI Integrations；或关闭 PhotoCraft 后用面板「启动 PhotoCraft」 |
| 导出报「automation path rejected」 | 写根不在面板启动参数内；用面板启动，或把 PhotoCraft 的 automation write root 指向可写目录 |
| 导出空白/缺边 | 检查是否关闭了临时文档；大效果会被安全边距限制，可反馈 fixture |
| 预设没有更新 | 确认写入的是应用数据目录；开发构建不会覆盖 userData |
| macOS 提示未验证开发者 | 右键打开，或 `xattr -dr com.apple.quarantine "/Applications/PhotoCraft Layer Export.app"` |
| Dock 没有图标 / 图标消失 | 确认从 `/Applications` 启动打包版；`lsappinfo info -only ApplicationType "$(lsappinfo find bundleID=com.exportlayertool.photocraft | head -1)"` 应为 `Foreground`；`killall Dock`；旧安装请用最新 DMG/PKG 覆盖 |
