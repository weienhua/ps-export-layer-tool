/**
 * Shared panel backend used by both the Electron shell and the local HTTP server.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { PhotoCraftSession } = require("./session");
const { DesktopClient, findConnection } = require("./desktop-client");
const { DesktopSession } = require("./desktop-session");
const { exportUnified, exportFree } = require("./exporter");
const { measureText, exportText } = require("./text");

const KIND_CODES = { Pixel: 1, Group: 2, Type: 3, Shape: 4, "Smart Object": 5, SmartObject: 5 };
const KIND_NAMES = { 1: "像素图层", 2: "图层组", 3: "文本图层", 4: "形状图层", 5: "智能对象" };

function psOk(data) { return { success: true, data: data }; }
function psError(message, noDocument) { return { success: false, error: String(message), noDocument: !!noDocument }; }

function flatten(layers, depth, out) {
  out = out || [];
  for (const l of layers || []) {
    out.push({ layer: l, depth: depth || 0 });
    if (l.children && l.children.length) flatten(l.children, (depth || 0) + 1, out);
  }
  return out;
}

function exportableLayers(insp) {
  const out = [];
  for (const entry of flatten(insp.layers)) {
    const l = entry.layer;
    if (l.kind === "Group") continue;
    if (!l.bounds || l.bounds.length !== 4) continue;
    out.push(l);
  }
  return out;
}

function toLayerInfo(l) {
  const code = KIND_CODES[l.kind] || 0;
  return {
    layerId: l.id,
    layerName: l.name,
    kind: code,
    kindName: KIND_NAMES[code] || l.kind || "未知类型",
    width: Math.ceil(l.bounds[2]),
    height: Math.ceil(l.bounds[3]),
  };
}

function findTypeLayer(insp) {
  const selected = new Set(insp.selectedLayers || []);
  const all = flatten(insp.layers).map(function (e) { return e.layer; });
  const types = all.filter(function (l) { return l.kind === "Type"; });
  for (const t of types) if (selected.has(t.id)) return t;
  return types.length ? types[0] : null;
}

function findTypeLayerById(insp, layerId) {
  const all = flatten(insp.layers).map(function (e) { return e.layer; });
  for (const l of all) if (l.id === layerId && l.kind === "Type") return l;
  return null;
}

function findLayerById(insp, layerId) {
  const all = flatten(insp.layers).map(function (e) { return e.layer; });
  for (const l of all) if (l.id === layerId) return l;
  return null;
}

function colorHex(color) {
  if (!color) return "#000000";
  const c = color.c || color;
  if (Array.isArray(c)) {
    const r = Math.min(255, Math.round((c[0] || 0) * 255));
    const g = Math.min(255, Math.round((c[1] || 0) * 255));
    const b = Math.min(255, Math.round((c[2] || 0) * 255));
    return "#" + [r, g, b].map(function (v) { return v.toString(16).padStart(2, "0").toUpperCase(); }).join("");
  }
  return "#000000";
}

function createService(options) {
  options = options || {};
  const dataDir = options.dataDir || path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "ps-export-layer-tool-photocraft");
  const chooseFolder = options.chooseFolder || null;
  let session = null;
  let currentFile = null;
  let desktop = null;
  let desktopSession = null;
  let mode = "headless";
  let busy = false;
  let lastDocumentInfo = null;
  let lastSelectionInfo = null;

  fs.mkdirSync(path.join(dataDir, "presets"), { recursive: true });
  try {
    const seedSrc = path.join(__dirname, "..", "assets", "default.json");
    const seedFallback = path.join(__dirname, "..", "..", "src", "lib", "presets", "default.json");
    const seed = fs.existsSync(seedSrc) ? seedSrc : seedFallback;
    const dest = path.join(dataDir, "presets", "default.json");
    if (!fs.existsSync(dest) && fs.existsSync(seed)) fs.copyFileSync(seed, dest);
  } catch (e) {}

  async function openFile(filePath) {
    if (desktopSession) { try { await desktopSession.close(); } catch (e) {} desktopSession = null; }
    if (desktop) { try { desktop.close(); } catch (e) {} desktop = null; }
    mode = "headless";
    if (session) { try { await session.close(); } catch (e) {} session = null; currentFile = null; }
    const s = new PhotoCraftSession({});
    try {
      await s.start(filePath);
      session = s;
      currentFile = filePath;
      return psOk({ path: filePath });
    } catch (e) {
      s.stop();
      return psError("打开失败: " + (e.message || e));
    }
  }

  async function ensureDesktop() {
    if (desktop && desktop.authenticated && desktop.socket && !desktop.socket.destroyed) return desktop;
    if (desktop) { try { desktop.close(); } catch (e) {} desktop = null; }
    const conn = findConnection(dataDir);
    if (!conn) throw new Error("未检测到 PhotoCraft 控制通道。请先运行 start-photocraft-control.cmd（以 --control 启动 PhotoCraft）");
    const client = new DesktopClient(conn);
    await client.connect();
    desktop = client;
    return client;
  }

  async function ensureDesktopSession() {
    const client = await ensureDesktop();
    if (!desktopSession || desktopSession.client !== client) {
      const ds = new DesktopSession(client);
      await ds.init();
      desktopSession = ds;
    }
    if (session && session !== desktopSession) {
      try { await session.close(); } catch (e) {}
    }
    session = desktopSession;
    mode = "desktop";
    return desktopSession;
  }

  async function detectPhotoCraftDocument() {
    if (busy && lastDocumentInfo) {
      return psOk({ connected: true, path: currentFile || "", name: lastDocumentInfo.name, width: lastDocumentInfo.width, height: lastDocumentInfo.height, saved: !!currentFile, selectedLayers: [], mode: mode });
    }
    try {
      const ds = await ensureDesktopSession();
      // Read the window's active document first: ds.inspect() activates the stored
      // document, so inspecting first would always undo the user's document switch.
      const active = await ds.activeIndex();
      if (ds.docIndex !== active && ds.workDocs.length === 0) {
        ds.docIndex = active;
      }
      const doc = await ds.inspect();
      currentFile = doc.path || "";
      lastDocumentInfo = { name: doc.name || "", width: doc.width, height: doc.height };
      return psOk({
        connected: true,
        path: doc.path || "",
        name: doc.name || "",
        width: doc.width,
        height: doc.height,
        saved: !/^Untitled/i.test(doc.name || ""),
        selectedLayers: doc.selectedLayers || [],
        mode: "desktop",
      });
    } catch (e) {
      return psError(e && e.message ? e.message : e);
    }
  }

  async function runBusy(fn) {
    if (busy) return psError("正在导出，请稍候");
    busy = true;
    try { return await fn(); } finally { busy = false; }
  }

  async function textLayerInfo(layerId) {
    const insp = await session.inspect();
    const layer = layerId != null ? findTypeLayerById(insp, layerId) : findTypeLayer(insp);
    if (!layer) throw new Error("未找到文本图层，请先打开包含文字图层的 PSD");
    const info = await session.request("engine.execute", { command: "type.info", params: { layer: layer.id } });
    const run = info.runs && info.runs.length ? info.runs[0].style : {};
    const pxPerPt = info.pxPerPt || 1;
    let fontAvailable = true;
    try {
      const fonts = await session.request("engine.execute", { command: "type.fonts", params: {} });
      const families = (fonts && fonts.families) || [];
      fontAvailable = !run.font_family || families.indexOf(run.font_family) >= 0;
    } catch (e) {}
    return {
      fontName: run.font_family || "",
      fontStyle: run.font_style || "",
      fontScriptName: run.postscript_name || "",
      fontSize: Math.round((run.size_pt || 0) * pxPerPt * 100) / 100,
      color: colorHex(run.color),
      syntheticBold: !!run.faux_bold,
      syntheticItalic: !!run.faux_italic,
      horizontalScale: Math.round((run.horizontal_scale || 1) * 100),
      verticalScale: Math.round((run.vertical_scale || 1) * 100),
      autoLeading: run.leading_pt == null,
      lineHeight: run.leading_pt == null ? -1 : run.leading_pt,
      layerId: layer.id,
      layerName: layer.name,
      fontAvailable: fontAvailable,
      antiAlias: info.antialias || "antiAliasSmooth",
      opacity: Math.round((layer.opacity != null ? layer.opacity : 1) * 255),
      activeEffects: [],
    };
  }

  async function textContext(layerId) {
    const insp = await session.inspect();
    const layer = layerId != null ? findTypeLayerById(insp, layerId) : findTypeLayer(insp);
    if (!layer) throw new Error("未找到文本图层，请先打开包含文字图层的 PSD");
    const info = await session.request("engine.execute", { command: "type.info", params: { layer: layer.id } });
    const run = info.runs && info.runs.length ? info.runs[0].style : {};
    const pxPerPt = info.pxPerPt || 1;
    return { layer: layer, fontSize: (run.size_pt || 12) * pxPerPt };
  }

  /**
   * Names selected in the PhotoCraft window, expanded through selected groups.
   * Returns null when the desktop app is not connected or shows a different document.
   */
  async function desktopSelectionNames() {
    try {
      const client = await ensureDesktop();
      const doc = await client.activeDocument();
      const base = path.basename(currentFile || "").toLowerCase();
      if (!base || String(doc.name || "").toLowerCase() !== base) return null;
      const selectedIds = new Set(doc.selectedLayers || []);
      const names = [];
      (function walk(list, insideSelectedGroup) {
        for (const l of list || []) {
          const selected = insideSelectedGroup || selectedIds.has(l.id);
          if (selected) {
            if (l.kind === "Group") walk(l.children, true);
            else names.push(l.name);
          } else if (l.children) {
            walk(l.children, false);
          }
        }
      })(doc.layers, false);
      return names;
    } catch (e) {
      return null;
    }
  }

  const handlers = {
    async getDocumentInfo() {
      if (!session) return psError("未打开文档", true);
      if (busy && lastDocumentInfo) return psOk(lastDocumentInfo);
      const insp = await session.inspect();
      const info = { name: insp.name || path.basename(currentFile || ""), width: insp.width, height: insp.height };
      lastDocumentInfo = info;
      return psOk(info);
    },
    async getDocumentPath() { return psOk({ path: currentFile || "" }); },
    async openPath(filePath) {
      if (!filePath) return psError("未指定文件路径");
      return openFile(filePath);
    },
    async detectPhotoCraftDocument() {
      return detectPhotoCraftDocument();
    },
    async getTextLayerInfo(layerId) {
      if (!session) return psError("未打开文档", true);
      return psOk(await textLayerInfo(layerId));
    },
    async getTextLayersInfo() {
      if (!session) return psError("未打开文档", true);
      const insp = await session.inspect();
      const all = flatten(insp.layers).map(function (e) { return e.layer; });
      const types = all.filter(function (l) { return l.kind === "Type"; }).map(function (l) {
        return { layerId: l.id, layerName: l.name, selected: !!l.selected };
      });
      return psOk({ layers: types, totalCount: types.length });
    },
    async measureCharacters(config) {
      if (!session) return psError("未打开文档", true);
      return runBusy(async function () {
        const ctx = await textContext(config.sourceLayerId);
        return psOk(await measureText(session, ctx.layer, config, ctx.fontSize));
      });
    },
    async batchExport(config) {
      if (!session) return psError("未打开文档", true);
      return runBusy(async function () {
        const ctx = await textContext(config.sourceLayerId);
        fs.mkdirSync(config.outputDir, { recursive: true });
        return psOk(await exportText(session, ctx.layer, config, ctx.fontSize));
      });
    },
    async getSelectedLayersInfo() {
      if (!session) return psError("未打开文档", true);
      if (busy && lastSelectionInfo) return lastSelectionInfo;
      const insp = await session.inspect();
      const raw = exportableLayers(insp);
      let layers;
      let selectionSource = "none";
      if (mode === "desktop") {
        const selectedIds = new Set(insp.selectedLayers || []);
        const expanded = new Set();
        (function walk(list, insideSelectedGroup) {
          for (const l of list || []) {
            const selected = insideSelectedGroup || selectedIds.has(l.id);
            if (selected) {
              if (l.kind === "Group") walk(l.children, true);
              else expanded.add(l.id);
            } else if (l.children) {
              walk(l.children, false);
            }
          }
        })(insp.layers, false);
        layers = raw.map(function (l) {
          const info = toLayerInfo(l);
          info.selected = expanded.has(l.id);
          return info;
        });
        selectionSource = "desktop";
      } else {
        layers = raw.map(toLayerInfo);
        const names = await desktopSelectionNames();
        const nameSet = names ? new Set(names) : null;
        for (const l of layers) l.selected = nameSet ? nameSet.has(l.layerName) : true;
        selectionSource = nameSet ? "desktop" : "none";
      }
      const result = psOk({
        layers: layers,
        totalCount: layers.length,
        selectionSource: selectionSource,
      });
      lastSelectionInfo = result;
      return result;
    },
    async measureLayers(layerIds) {
      if (!session) return psError("未打开文档", true);
      const insp = await session.inspect();
      const ids = Array.isArray(layerIds) && layerIds.length ? new Set(layerIds) : null;
      let maxW = 0, maxH = 0;
      for (const l of exportableLayers(insp)) {
        if (ids && !ids.has(l.id)) continue;
        if (l.bounds[2] > maxW) maxW = Math.ceil(l.bounds[2]);
        if (l.bounds[3] > maxH) maxH = Math.ceil(l.bounds[3]);
      }
      return psOk({ maxWidth: maxW, maxHeight: maxH, finalWidth: maxW, finalHeight: maxH });
    },
    async batchExportLayers(config) {
      if (!session) return psError("未打开文档", true);
      return runBusy(async function () {
        const insp = await session.inspect();
        let layers = exportableLayers(insp);
        if (Array.isArray(config.layerIds) && config.layerIds.length) {
          const ids = new Set(config.layerIds);
          layers = layers.filter(function (l) { return ids.has(l.id); });
        }
        if (!layers.length) return psError("没有勾选可导出的图层");
        const result = await exportUnified(session, layers, config, config.outputDir);
        return psOk({ total: result.total, maxWidth: result.maxWidth, maxHeight: result.maxHeight, outputDir: result.outputDir });
      });
    },
    async freeExport(config) {
      if (!session) return psError("未打开文档", true);
      return runBusy(async function () {
        const insp = await session.inspect();
        const result = await exportFree(session, exportableLayers(insp), config, config.outputDir);
        return psOk({ total: result.total, outputDir: result.outputDir });
      });
    },
    async selectFolderDialog() {
      if (!chooseFolder) return psError("当前运行模式不支持选择文件夹");
      const folder = await chooseFolder();
      if (!folder) return psError("用户取消操作");
      return psOk({ path: folder });
    },
    async readFile(filePath) {
      try {
        if (!fs.existsSync(filePath)) return psError("file not found");
        return psOk(fs.readFileSync(filePath, "utf8"));
      } catch (e) { return psError(e.message); }
    },
    async writeFile(filePath, content) {
      try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content, "utf8");
        return { success: true };
      } catch (e) { return psError(e.message); }
    },
    async ensureDirectory(dirPath) {
      try { fs.mkdirSync(dirPath, { recursive: true }); return { success: true }; } catch (e) { return psError(e.message); }
    },
    async getExtensionPath() { return psOk({ path: dataDir }); },
    async getHostStatus() {
      let doc = null;
      try { if (session) { const insp = await session.inspect(); doc = { name: insp.name, width: insp.width, height: insp.height }; } } catch (e) {}
      return psOk({ mode: mode, ready: !!session, filePath: currentFile || "", document: doc });
    },
  };

  async function invoke(method, args) {
    const fn = handlers[method];
    if (!fn) return psError("不支持的方法: " + method);
    try { return await fn.apply(null, args || []); } catch (e) { return psError(e && e.message ? e.message : e); }
  }

  async function dispose() {
    if (desktopSession) { try { await desktopSession.close(); } catch (e) {} desktopSession = null; }
    if (session) { try { await session.close(); } catch (e) {} session = null; }
    if (desktop) { try { desktop.close(); } catch (e) {} desktop = null; }
  }

  return { invoke, openFile, dispose, dataDir, getStatus: () => handlers.getHostStatus() };
}

module.exports = { createService };
