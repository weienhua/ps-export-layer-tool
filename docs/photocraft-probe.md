# PhotoCraft 控制通道探针结果（P0）

- 环境：macOS / PhotoCraft 0.24.2 (bdc42775f, 2026-12-06)
- 启动：`PhotoCraft --control 7878 --control-token-file /tmp/pc-probe/control.token --automation-read-root /tmp/pc-probe --automation-write-root /tmp/pc-probe`
- 时间：2026-12-07
- 探针：`node scripts/photocraft-probe.mjs 7878 /tmp/pc-probe/control.token`

## 结论

| 项 | 结果 |
|---|---|
| challenge auth | 通过（HMAC-SHA256，server/client proof） |
| `session.inspect` | 是引擎命令，必须 `engine.execute`；直接当 method 会报 unknown method |
| `document.inspect` / `layer.list` | 正常；`bounds` 为图层表面内容（不含效果） |
| `type.info` | 返回 shape/transform/lines/bounds/runs；可用于文字布局 |
| `image.trim` | 返回含图层效果的可见包围盒；但图层表面可能比 trim 大 1–9px（抗锯齿），导出需取并集 |
| `layer.copyToDocument` | 正常，返回 `{document,layers,offset}`；目标变 active |
| `image.canvasSize` | `anchor:"topLeft"` + `extensionColor:"transparent"` 正常 |
| `layer.translate` | 正常 |
| `app.save` | 只允许 automation write root 内绝对路径；中文文件名正常；PNG alpha 正常 |
| `file.close {save:"discard"}` | 正常，无保存框 |
| `layer.exportAs` | **被拒绝**：`automation command uses ambient filesystem paths ...` |
| `layer.quickExportAsPng` | **被拒绝**（同上） |
| `file.export.layersToFiles` | **被拒绝**（同上） |
| 工作文档 | 可见；导出结束必须关闭并恢复源文档 |

## 实测尺寸

- 800×600 文本图层 `Ag` 180px + 80px 投影：`image.trim` → 260×248（含效果）
- 复制到 800×600 工作文档 + `at` 居中后 trim → 260×248
- `app.save` 700×500 PNG：23127 bytes，PNG 签名 `89504e470d0a1a0a`
- 工作文档 3 层（空 Layer 1 + 模板 + 副本）保存时 warning：`3 layer(s) flattened...`

## 对实现的影响

1. 导出统一走「工作文档 + `image.trim` + `image.canvasSize` + `layer.translate` + `app.save`」。
2. `image.trim` 后要读取副本图层表面 bounds，与 trim 框取并集；否则抗锯齿边缘被裁。
3. `app.save` 必须写 staging（write root），成功后由主进程移动到用户目录。
4. `file.close` 默认 discard，可安全关闭临时文档。
5. `session.inspect` 一律通过 `engine.execute`。
6. 不存在可直接导出图层的环境路径命令；不要依赖 `layer.exportAs`。
