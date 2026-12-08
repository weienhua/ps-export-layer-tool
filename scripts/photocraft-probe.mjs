#!/usr/bin/env node
/**
 * PhotoCraft 控制通道探针（零依赖）
 *
 * 用法：
 *   node scripts/photocraft-probe.mjs [port] [tokenFile]
 *
 * 默认连接 127.0.0.1:7878，token 位于系统临时目录的 pc-probe/control.token。
 * 只做读操作和临时文档；结束会关闭自己创建的文档，不碰用户文档。
 */
import net from "node:net";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import os from "node:os";

const PORT = Number(process.argv[2] || process.env.PHOTOCRAFT_CONTROL_PORT || 7878);
const OUT_DIR = process.env.PHOTOCRAFT_PROBE_DIR || path.join(os.tmpdir(), "pc-probe");
const TOKEN_FILE = process.argv[3] || process.env.PHOTOCRAFT_CONTROL_TOKEN_FILE || path.join(OUT_DIR, "control.token");

function log(...args) { console.log(...args); }

class ControlClient {
  constructor(port, token) {
    this.port = port;
    this.token = token;
    this.socket = null;
    this.buf = "";
    this.seq = 0;
    this.pending = new Map();
    this.authenticated = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: "127.0.0.1", port: this.port });
      this.socket = socket;
      const fail = (err) => { try { socket.destroy(); } catch {} reject(err); };
      socket.setTimeout(5000);
      socket.once("error", fail);
      socket.once("timeout", () => fail(new Error("连接超时")));
      socket.once("connect", () => {
        socket.setTimeout(0);
        socket.removeListener("error", fail);
        socket.on("data", (chunk) => this.onData(chunk));
        socket.on("error", (err) => this.rejectAll(err));
        socket.on("close", () => this.rejectAll(new Error("连接关闭")));
        this.authenticate().then(resolve, fail);
      });
    });
  }

  onData(chunk) {
    this.buf += chunk.toString("utf8");
    let i;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      const p = this.pending.get(msg.id);
      if (!p) continue;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error(msg.error || "请求失败"));
    }
  }

  raw(method, params, timeoutMs = 65000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error("超时: " + method));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.socket.write(JSON.stringify({ id, method, params: params || {} }) + "\n");
    });
  }

  async authenticate() {
    const clientNonce = crypto.randomBytes(32).toString("hex");
    const challenge = await this.raw("auth.challenge", { clientNonce });
    if (!challenge || !challenge.serverNonce || !challenge.serverProof) throw new Error("challenge 返回不完整");
    const key = Buffer.from(this.token, "utf8");
    const expect = crypto.createHmac("sha256", key)
      .update("photocraft-control-v1 server\n" + clientNonce + "\n" + challenge.serverNonce, "utf8")
      .digest("hex");
    if (expect !== challenge.serverProof) throw new Error("serverProof 校验失败");
    const proof = crypto.createHmac("sha256", key)
      .update("photocraft-control-v1 client\n" + clientNonce + "\n" + challenge.serverNonce, "utf8")
      .digest("hex");
    await this.raw("auth", { proof });
    this.authenticated = true;
  }

  request(method, params, timeoutMs) { return this.raw(method, params, timeoutMs); }
  exec(command, params, timeoutMs) { return this.raw("engine.execute", { command, params: params || {} }, timeoutMs); }

  close() {
    try { this.socket && this.socket.destroy(); } catch {}
    this.socket = null;
  }

  rejectAll(err) {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }
}

const results = {};
async function step(name, fn) {
  try {
    const value = await fn();
    results[name] = { ok: true, value };
    log("OK  ", name, short(value));
    return value;
  } catch (e) {
    results[name] = { ok: false, error: String(e && e.message ? e.message : e) };
    log("FAIL", name, results[name].error);
    return null;
  }
}
function short(v) {
  const s = JSON.stringify(v);
  return s && s.length > 220 ? s.slice(0, 220) + "…" : s;
}
function exists(file) { try { return fs.statSync(file).size; } catch { return 0; } }

if (!fs.existsSync(TOKEN_FILE)) {
  console.error("未找到控制 token：" + TOKEN_FILE + "\n请先启动受控 PhotoCraft，再运行 npm run probe:photocraft -- <端口> <token文件路径>。");
  process.exit(1);
}
const token = fs.readFileSync(TOKEN_FILE, "utf8").trim();
if (!/^[0-9a-f]{64}$/i.test(token)) throw new Error("token 文件不是 64 位 hex: " + TOKEN_FILE);

fs.mkdirSync(OUT_DIR, { recursive: true });
const client = new ControlClient(PORT, token);
await client.connect();
log("已连接 PhotoCraft 控制通道");

const ui = await step("ui.inspect", () => client.request("ui.inspect", {}));
results.theme = ui && ui.theme;
results.window = ui && ui.window;
results.activeDocument = ui && ui.session && ui.session.active;

const commands = await step("engine.commands", () => client.exec("command.list", {}));
if (Array.isArray(commands)) {
  const ids = new Set(commands.map((c) => c.id));
  results.capabilities = {
    total: ids.size,
    copyToDocument: ids.has("layer.copyToDocument"),
    trim: ids.has("image.trim"),
    canvasSize: ids.has("image.canvasSize"),
    typeInfo: ids.has("type.info"),
    typeEdit: ids.has("type.edit"),
    typeCaret: ids.has("type.caret"),
    appSave: true,
    fileClose: ids.has("file.close"),
    layerExportAs: ids.has("layer.exportAs"),
    quickExportPng: ids.has("layer.quickExportAsPng"),
    layersToFiles: ids.has("file.export.layersToFiles"),
    documentActivate: ids.has("document.activate"),
  };
}

const doc = await step("file.new", () => client.exec("file.new", {
  width: 600, height: 400, background: "transparent", name: "probe-source",
}));
const sourceIndex = doc && doc.document;
if (sourceIndex == null) throw new Error("file.new 未返回 document");

const text = await step("type.create", () => client.exec("type.create", {
  x: 80, y: 220, text: "Ag", size: 160, color: "#ffffff",
}));
const textLayer = text && text.layer;

await step("layer.layerStyle.dropShadow", () => client.exec("layer.layerStyle.dropShadow", {
  layer: textLayer, distance: 80, size: 30, opacity: 80, color: "#000000",
}));
results.typeInfo = await step("type.info", () => client.exec("type.info", { layer: textLayer }));
results.layerList = await step("layer.list", () => client.exec("layer.list", { flat: true }));
results.trimSource = await step("image.trim", () => client.exec("image.trim", { basedOn: "transparent" }));
results.docAfterTrim = await step("document.inspect after trim", () => client.exec("document.inspect", {}));

results.layerExportAs = await step("layer.exportAs (write root)", () => client.exec("layer.exportAs", {
  layer: textLayer, path: path.join(OUT_DIR, "layer-export.png"),
}, 30000));
results.layerQuickExport = await step("layer.quickExportAsPng (write root)", () => client.exec("layer.quickExportAsPng", {
  layer: textLayer, path: path.join(OUT_DIR, "layer-quick.png"),
}, 30000));
results.layersToFiles = await step("file.export.layersToFiles (write root)", () => client.exec("file.export.layersToFiles", {
  dir: path.join(OUT_DIR, "layers"), format: "png", visibleOnly: true, trim: true,
}, 30000));
results.filesAfterLayerExport = {
  layerExport: exists(path.join(OUT_DIR, "layer-export.png")),
  layerQuick: exists(path.join(OUT_DIR, "layer-quick.png")),
  layersDir: (() => { try { return fs.readdirSync(path.join(OUT_DIR, "layers")); } catch { return null; } })(),
};

const work = await step("file.new work", () => client.exec("file.new", {
  width: 800, height: 600, background: "transparent", name: "probe-work",
}));
const workIndex = work && work.document;
const copy = await step("layer.copyToDocument", () => client.exec("layer.copyToDocument", {
  source: sourceIndex, document: workIndex, layers: [textLayer], at: [400, 300], name: "probe-copy",
}));
const copyLayer = copy && copy.layers && copy.layers[0];
results.copyLayer = copyLayer;
await step("image.trim work", () => client.exec("image.trim", { basedOn: "transparent" }));
await step("image.canvasSize work", () => client.exec("image.canvasSize", {
  width: 700, height: 500, anchor: "topLeft", extensionColor: "transparent",
}));
if (copyLayer != null) {
  await step("layer.translate work", () => client.exec("layer.translate", { layer: copyLayer, dx: 40, dy: 30 }));
}
results.saveInsideRoot = await step("app.save inside write root", () => client.request("app.save", {
  path: path.join(OUT_DIR, "work.png"),
}, 60000));
results.saveOutsideRoot = await step("app.save outside write root", () => client.request("app.save", {
  path: path.join(path.dirname(OUT_DIR), "pc-probe-outside.png"),
}, 60000));
results.savedFile = exists(path.join(OUT_DIR, "work.png"));

await step("file.close work", () => client.exec("file.close", { document: workIndex, save: "discard" }));
await step("document.activate source", () => client.exec("document.activate", { document: sourceIndex }));

results.appSaveChinese = await step("app.save chinese filename", () => client.request("app.save", {
  path: path.join(OUT_DIR, "中文-测试.png"),
}, 60000));
results.chineseFile = exists(path.join(OUT_DIR, "中文-测试.png"));
results.pngHeader = (() => {
  try {
    const b = fs.readFileSync(path.join(OUT_DIR, "work.png"));
    return { bytes: b.length, signature: b.subarray(0, 8).toString("hex") };
  } catch { return null; }
})();

await step("file.close source", () => client.exec("file.close", { document: sourceIndex, save: "discard" }));
client.close();

fs.writeFileSync(path.join(OUT_DIR, "probe-result.json"), JSON.stringify(results, null, 2));
log("\n结果已写入", path.join(OUT_DIR, "probe-result.json"));
log(JSON.stringify({
  capabilities: results.capabilities,
  trimSize: results.docAfterTrim && results.docAfterTrim.ok ? {
    width: results.docAfterTrim.value.width, height: results.docAfterTrim.value.height,
  } : null,
  layerExportAs: results.layerExportAs,
  quickExport: results.layerQuickExport,
  layersToFiles: results.layersToFiles,
  filesAfterLayerExport: results.filesAfterLayerExport,
  saveInsideRoot: results.saveInsideRoot && results.saveInsideRoot.ok,
  saveOutsideRoot: results.saveOutsideRoot,
  savedFile: results.savedFile,
  pngHeader: results.pngHeader,
}, null, 2));
