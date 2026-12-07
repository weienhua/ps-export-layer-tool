/**
 * DesktopSession adapts the PhotoCraft desktop control channel to the same
 * request surface the headless session exposes (doc.new/save/close/select/inspect),
 * so the existing exporter/text modules can run inside the live PhotoCraft process.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

function defaultWorkDir() {
  return path.join(os.homedir(), "Documents", "ArtCraft", "Agents", "PhotoCraft", "ps-export-layer-tool");
}

class DesktopSession {
  constructor(client, opts) {
    this.client = client;
    this.tempDir = (opts && opts.tempDir) || defaultWorkDir();
    fs.mkdirSync(this.tempDir, { recursive: true });
    this.counter = 0;
    this.docIndex = 0;
    this.workDocs = [];
  }

  async init() {
    const ui = await this.client.request("ui.inspect", {});
    this.docIndex = ui && ui.session ? ui.session.active : 0;
    return this;
  }

  async activeIndex() {
    const ui = await this.client.request("ui.inspect", {});
    return ui && ui.session ? ui.session.active : 0;
  }

  async selectDoc(index) {
    if (index == null) return;
    const active = await this.activeIndex();
    if (active === index) return;
    await this.client.request("ui.menu.invoke", { id: "window.document." + index });
    const after = await this.activeIndex();
    if (after !== index) throw new Error("无法激活 PhotoCraft 文档 #" + index);
  }

  async request(method, params) {
    params = params || {};
    if (method === "doc.new") return this.newDoc(params);
    if (method === "doc.save") return this.saveDoc(params);
    if (method === "doc.close") return this.closeDoc(params);
    if (method === "doc.select") { await this.selectDoc(params.index); return { index: params.index }; }
    if (method === "doc.inspect") {
      if (params.index != null) await this.selectDoc(params.index);
      return this.client.request("engine.execute", { command: "document.inspect", params: {} });
    }
    if (method === "doc.exportLayers") {
      throw new Error("桌面模式不支持 doc.exportLayers（应使用工作文档导出）");
    }
    return this.client.request(method, params);
  }

  async newDoc(params) {
    await this.client.request("engine.execute", {
      command: "file.new",
      params: {
        width: params.width,
        height: params.height,
        mode: params.mode || "rgb",
        depth: params.depth || 8,
        background: params.background || "transparent",
      },
    });
    const index = await this.activeIndex();
    this.workDocs.push(index);
    return { document: index };
  }

  async saveDoc(params) {
    const index = params.index != null ? params.index : this.docIndex;
    await this.selectDoc(index);
    if (!params.path) throw new Error("桌面模式保存需要临时路径");
    const res = await this.client.request("app.save", { path: params.path }).catch(function (e) {
      if (/write root|automation/i.test(String(e && e.message || e))) {
        throw new Error("PhotoCraft 未配置自动化写入目录，请先用 start-photocraft-control.cmd 重新启动 PhotoCraft（带 --automation-write-root）");
      }
      throw e;
    });
    return { path: params.path, warnings: (res && res.warnings) || [] };
  }

  async closeDoc(params) {
    const index = params.index != null ? params.index : await this.activeIndex();
    if (index === this.docIndex) return { skipped: true };
    try { await this.selectDoc(index); } catch (e) { return {}; }
    try {
      await this.client.request("engine.execute", { command: "file.close", params: {} });
    } catch (e) {
      // A refused close can mean the unsaved-changes prompt is up; handled below.
    }
    try {
      const ui = await this.client.request("ui.inspect", {});
      const dialogs = (ui && ui.dialogs) || [];
      if (dialogs.some(function (d) { return d.id === "discard"; })) {
        await this.client.request("ui.dialog.confirm", { dialog: "discard", choice: "dontSave" });
      }
    } catch (e) {}
    this.workDocs = this.workDocs.filter(function (i) { return i !== index; });
    return {};
  }

  inspect() {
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
    for (const index of this.workDocs.slice()) {
      try { await this.closeDoc({ index: index }); } catch (e) {}
    }
    try { await this.selectDoc(this.docIndex); } catch (e) {}
    try { this.client.close(); } catch (e) {}
  }

  stop() { try { this.client.close(); } catch (e) {} }
}

module.exports = { DesktopSession };
