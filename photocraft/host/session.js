/**
 * PhotoCraft headless session: wraps `photocraft-cli serve` JSON-lines protocol.
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

function findCli() {
  const candidates = [
    process.env.PHOTOCRAFT_CLI,
    "D:/PhotoCraft/photocraft-cli.exe",
    "C:/Program Files/PhotoCraft/photocraft-cli.exe",
    "C:/Program Files (x86)/PhotoCraft/photocraft-cli.exe",
    path.join(process.env.LOCALAPPDATA || "", "Programs", "PhotoCraft", "photocraft-cli.exe"),
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  return "photocraft-cli";
}

class PhotoCraftSession {
  constructor(opts) {
    this.cli = (opts && opts.cli) || findCli();
    this.tempDir = (opts && opts.tempDir) || path.join(process.env.TEMP || ".", "ps-export-layer-photocraft");
    fs.mkdirSync(this.tempDir, { recursive: true });
    this.proc = null;
    this.buffer = "";
    this.pending = new Map();
    this.nextId = 0;
    this.docIndex = 0;
    this.filePath = null;
    this.counter = 0;
  }

  start(filePath) {
    this.stop();
    this.filePath = filePath;
    const readRoot = path.dirname(path.resolve(filePath)).replace(/\\/g, "/");
    const writeRoot = this.tempDir.replace(/\\/g, "/");
    this.proc = spawn(this.cli, ["serve", "--automation-read-root", readRoot, "--automation-write-root", writeRoot], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc.stdout.on("data", (chunk) => this._onData(chunk));
    this.proc.stderr.on("data", () => {});
    this.proc.on("exit", () => { this._rejectAll(new Error("PhotoCraft 会话已结束")); this.proc = null; });
    return this.request("doc.open", { path: path.resolve(filePath).replace(/\\/g, "/") }).then((res) => {
      this.docIndex = res.index != null ? res.index : 0;
      return res;
    });
  }

  _onData(chunk) {
    this.buffer += chunk.toString("utf8");
    let i;
    while ((i = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, i).trim();
      this.buffer = this.buffer.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch (e) { continue; }
      const p = this.pending.get(msg.id);
      if (!p) continue;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error || "PhotoCraft 请求失败"));
    }
  }

  request(method, params) {
    if (!this.proc) return Promise.reject(new Error("PhotoCraft 会话未启动"));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.proc.stdin.write(JSON.stringify({ id, method, params: params || {} }) + "\n");
      } catch (e) {
        this.pending.delete(id);
        reject(e);
        return;
      }
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error("PhotoCraft 请求超时: " + method));
        }
      }, 120000);
    });
  }

  async inspect() {
    return this.request("doc.inspect", { index: this.docIndex });
  }

  uniqueTempPath(ext) {
    this.counter += 1;
    return path.join(this.tempDir, "pc_" + Date.now() + "_" + this.counter + (ext || ".png")).replace(/\\/g, "/");
  }

  uniqueTempDir() {
    this.counter += 1;
    const dir = path.join(this.tempDir, "pc_dir_" + Date.now() + "_" + this.counter);
    fs.mkdirSync(dir, { recursive: true });
    return dir.replace(/\\/g, "/");
  }

  async close() {
    try { if (this.proc) await this.request("doc.close", { index: this.docIndex }); } catch (e) {}
    this.stop();
  }

  stop() {
    if (this.proc) {
      try { this.proc.stdin.end(); } catch (e) {}
      try { this.proc.kill(); } catch (e) {}
      this.proc = null;
    }
    this._rejectAll(new Error("PhotoCraft 会话已关闭"));
  }

  _rejectAll(err) {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }
}

module.exports = { PhotoCraftSession, findCli };
