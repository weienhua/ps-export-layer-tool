/**
 * useExportPreset - 导出预设管理 composable
 * 参考 ps-layer-tool usePreset.ts：面板侧 CSInterface 获取扩展路径
 *
 * 存储: <扩展目录>/dist/lib/presets/default.json + localStorage
 */

import { ref } from "vue";
import type { ExportPreset, AlignMode } from "../types";
import { psBridge } from "../bridge";

const STORAGE_KEY = "exportLayerTool.presets.v1";
const IS_PHOTOCRAFT = typeof window !== "undefined" && (!!(window as any).photocraftHost || !!(window as any).__pcHttpHost);
const PRESET_FILE = IS_PHOTOCRAFT ? "/presets/default.json" : "/dist/lib/presets/default.json";
const PRESET_DIR = IS_PHOTOCRAFT ? "/presets" : "/dist/lib/presets";

function getExtensionPathSync(): string {
  try {
    var host = (window as any).photocraftHost;
    if (host && typeof host.getDataPathSync === "function") {
      return host.getDataPathSync() || "";
    }
    return new (window as any).CSInterface().getSystemPath("extension") || "";
  } catch (e) {
    return "";
  }
}

export function useExportPreset() {
  var presets = ref<ExportPreset[]>([]);
  var loading = ref(false);
  var loaded = ref(false);

  function loadFromStorage(): ExportPreset[] | null {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as ExportPreset[];
    } catch (e) { /* ignore */ }
    return null;
  }

  function saveToStorage(data: ExportPreset[]): void {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }

  async function persist(): Promise<void> {
    saveToStorage(presets.value);
    try {
      var extPath = getExtensionPathSync();
      if (extPath) {
        var dirPath = extPath + PRESET_DIR;
        var filePath = extPath + PRESET_FILE;
        await psBridge.ensureDirectory(dirPath);
        await psBridge.writeFile(filePath, JSON.stringify(presets.value, null, 2));
      }
    } catch (e) {
      console.error("[useExportPreset] persist error:", e);
    }
  }

  function normalize(data: ExportPreset[]): ExportPreset[] {
    for (var i = 0; i < data.length; i++) {
      var p = data[i];
      if (p.prefix === undefined) p.prefix = "";
      if (p.format === undefined) p.format = "png";
      if (p.anchor === undefined) p.anchor = "middle-center";
      if (p.paddingW === undefined) p.paddingW = 10;
      if (p.paddingH === undefined) p.paddingH = 10;
      if (p.paddingTop === undefined) p.paddingTop = 0;
      if (p.paddingRight === undefined) p.paddingRight = 0;
      if (p.paddingBottom === undefined) p.paddingBottom = 0;
      if (p.paddingLeft === undefined) p.paddingLeft = 0;
      // 对齐基准（按轴，004）：缺省 = 混合（水平 ink 每张内容居中 / 垂直 layout 基线一致）
      // 旧数据只有 alignMode 时两轴继承它；随后清掉旧字段，落盘只写分轴字段
      var legacyMode: AlignMode | "" = p.alignMode === "ink" || p.alignMode === "layout" ? p.alignMode : "";
      var axisDefaultX: AlignMode = legacyMode === "" ? "ink" : legacyMode;
      var axisDefaultY: AlignMode = legacyMode === "" ? "layout" : legacyMode;
      if (p.alignModeX !== "ink" && p.alignModeX !== "layout") p.alignModeX = axisDefaultX;
      if (p.alignModeY !== "ink" && p.alignModeY !== "layout") p.alignModeY = axisDefaultY;
      if (p.alignMode !== undefined) delete p.alignMode;
      // 分轴统一字段补齐为 true：旧预设/内置预设行为不变，落盘结构明确
      var items = p.items;
      if (items) {
        for (var j = 0; j < items.length; j++) {
          if (items[j].unifyWidth === undefined) items[j].unifyWidth = true;
          if (items[j].unifyHeight === undefined) items[j].unifyHeight = true;
        }
      }
    }
    return data;
  }

  async function load(): Promise<void> {
    if (loaded.value) return;
    loading.value = true;

    try {
      var extPath = getExtensionPathSync();
      if (extPath) {
        var dirPath = extPath + PRESET_DIR;
        var filePath = extPath + PRESET_FILE;
        await psBridge.ensureDirectory(dirPath);

        // 1. 文件
        var fileResult = await psBridge.readFile(filePath);
        if (fileResult.success && fileResult.data) {
          var raw = fileResult.data;
          if (typeof raw === "string" && raw.indexOf("__ERROR__") === 0) { /* skip corrupt data */ }
          else {
            var parsed: ExportPreset[] = typeof raw === "string"
              ? JSON.parse(raw)
              : raw as ExportPreset[];
            if (Array.isArray(parsed) && parsed.length > 0) {
              presets.value = normalize(parsed);
              saveToStorage(presets.value);
              loaded.value = true;
              loading.value = false;
              return;
            }
          }
        }

        // 2. localStorage
        var storageData = loadFromStorage();
        if (storageData && storageData.length > 0) {
          presets.value = normalize(storageData);
          await psBridge.writeFile(filePath, JSON.stringify(presets.value, null, 2));
          saveToStorage(presets.value);
          loaded.value = true;
          loading.value = false;
          return;
        }

        // 3. 无数据：空列表
        presets.value = [];
        loaded.value = true;
        loading.value = false;
        return;
      }
    } catch (e) {
      console.error("[useExportPreset] load error:", e);
    }

    // 无扩展路径时的 fallback：localStorage → 伴生面板内置种子
    var localData = loadFromStorage();
    if (localData && localData.length > 0) {
      presets.value = normalize(localData);
      loaded.value = true;
      loading.value = false;
      return;
    }
    var webHost = (window as any).__pcHttpHost;
    if (webHost) {
      try {
        var seedRes = await fetch("/api/presets");
        var seeds = await seedRes.json();
        if (Array.isArray(seeds) && seeds.length > 0) {
          presets.value = normalize(seeds);
          saveToStorage(presets.value);
          loaded.value = true;
          loading.value = false;
          return;
        }
      } catch (e) { /* ignore */ }
    }

    presets.value = [];
    loaded.value = true;
    loading.value = false;
  }

  // Bug 2 fix: 按 name 匹配；新增强制生成新 ID，更新保留原 ID
  function save(preset: ExportPreset): void {
    var idx = -1;
    for (var i = 0; i < presets.value.length; i++) {
      if (presets.value[i].name === preset.name) { idx = i; break; }
    }
    if (idx >= 0) {
      presets.value[idx] = Object.assign({}, preset, { id: presets.value[idx].id });
    } else {
      presets.value.push(Object.assign({}, preset, { id: String(Date.now()) }));
    }
    persist().catch(function () {});
  }

  function remove(id: string): void {
    var filtered: ExportPreset[] = [];
    for (var i = 0; i < presets.value.length; i++) {
      if (presets.value[i].id !== id) filtered.push(presets.value[i]);
    }
    presets.value = filtered;
    persist().catch(function () {});
  }

  function reorder(fromId: string, toId: string): void {
    var fromIdx = -1, toIdx = -1;
    for (var i = 0; i < presets.value.length; i++) {
      if (presets.value[i].id === fromId) fromIdx = i;
      if (presets.value[i].id === toId) toIdx = i;
    }
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    var item = presets.value.splice(fromIdx, 1)[0];
    presets.value.splice(toIdx, 0, item);
    persist().catch(function () {});
  }

  return { presets, loading, loaded, load, save, remove, reorder, persist };
}
