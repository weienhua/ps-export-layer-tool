/**
 * Minimal client for PhotoCraft's desktop control channel (127.0.0.1 JSON lines).
 * Used to detect the document currently open in the PhotoCraft window.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const net = require("net");
const crypto = require("crypto");

function configDir() {
  return process.env.PHOTOCRAFT_CONFIG_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "Photocraft");
}

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return false; }
}

/**
 * Find a connection: the published agent-connection.json first, then an explicit
 * --control launch using our data folder's control.token and port 7878.
 */
function findConnection(dataDir) {
  const published = path.join(configDir(), "agent-connection.json");
  if (fs.existsSync(published)) {
    try {
      const info = JSON.parse(fs.readFileSync(published, "utf8"));
      if (info && info.port && info.tokenFile && (!info.pid || pidAlive(info.pid)) && fs.existsSync(info.tokenFile)) {
        return { port: info.port, tokenFile: info.tokenFile, source: "agent-connection" };
      }
    } catch (e) {}
  }
  const tokenFile = path.join(dataDir, "control.token");
  if (fs.existsSync(tokenFile)) {
    return { port: parseInt(process.env.PHOTOCRAFT_CONTROL_PORT || "7878", 10), tokenFile: tokenFile, source: "control-flag" };
  }
  return null;
}

class DesktopClient {
  constructor(connection) {
    this.connection = connection;
    this.socket = null;
    this.buffer = "";
    this.pending = new Map();
    this.nextId = 0;
    this.authenticated = false;
  }

  connect() {
    const token = fs.readFileSync(this.connection.tokenFile, "utf8").trim();
    if (!/^[0-9a-fA-F]{64}$/.test(token)) return Promise.reject(new Error("控制通道 token 无效"));
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: "127.0.0.1", port: this.connection.port });
      this.socket = socket;
      const fail = (err) => { try { socket.destroy(); } catch (e) {} reject(err); };
      socket.setTimeout(5000);
      socket.once("error", fail);
      socket.once("timeout", () => fail(new Error("连接 PhotoCraft 控制通道超时")));
      socket.once("connect", () => {
        socket.setTimeout(0);
        socket.removeListener("error", fail);
        socket.on("data", (chunk) => this._onData(chunk));
        socket.on("error", () => { this.authenticated = false; this._rejectAll(new Error("PhotoCraft 控制连接中断")); });
        socket.on("close", () => { this.authenticated = false; this._rejectAll(new Error("PhotoCraft 控制连接已关闭")); });
        this._authenticate(token).then(() => { this.authenticated = true; resolve(); }).catch(fail);
      });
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

  _raw(method, params) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.write(JSON.stringify({ id: id, method: method, params: params || {} }) + "\n");
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error("PhotoCraft 请求超时: " + method)); }
      }, 15000);
    });
  }

  async _authenticate(token) {
    const clientNonce = crypto.randomBytes(32).toString("hex");
    const challenge = await this._raw("auth.challenge", { clientNonce: clientNonce });
    const serverNonce = challenge && challenge.serverNonce;
    const serverProof = challenge && challenge.serverProof;
    if (!serverNonce || !serverProof) throw new Error("PhotoCraft 控制通道握手失败");
    const key = Buffer.from(token, "utf8");
    const expected = crypto.createHmac("sha256", key)
      .update("photocraft-control-v1 server\n" + clientNonce + "\n" + serverNonce, "utf8").digest("hex");
    if (expected !== serverProof) throw new Error("PhotoCraft 控制通道校验失败");
    const proof = crypto.createHmac("sha256", key)
      .update("photocraft-control-v1 client\n" + clientNonce + "\n" + serverNonce, "utf8").digest("hex");
    await this._raw("auth", { proof: proof });
  }

  request(method, params) {
    if (!this.authenticated) return Promise.reject(new Error("尚未连接 PhotoCraft 控制通道"));
    return this._raw(method, params);
  }

  async activeDocument() {
    const result = await this.request("engine.execute", { command: "document.inspect", params: {} });
    if (!result) throw new Error("无法读取当前文档");
    return result;
  }

  close() {
    if (this.socket) { try { this.socket.destroy(); } catch (e) {} this.socket = null; }
  }

  _rejectAll(err) {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }
}

module.exports = { DesktopClient, findConnection, configDir };
