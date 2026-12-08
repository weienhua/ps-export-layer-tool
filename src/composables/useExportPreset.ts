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

interface PresetPaths {
  dir: string;
  file: string;
}

/**
 * 预设路径：
 * - PhotoCraft：preload 注入 <userData>/presets/{default.json}
 * - CEP：<扩展目录>/dist/lib/presets/default.json（保持旧路径）
 */
function getPresetPaths(): PresetPaths {
  const injected = (window as any).__PHOTOCRAFT_PATHS__;
  if (injected && injected.presetDir && injected.presetFile) {
    return { dir: injected.presetDir, file: injected.presetFile };
  }
  try {
    const extPath = new (window as any).CSInterface().getSystemPath("extension") || "";
    if (extPath) {
      return {
        dir: extPath + "/dist/lib/presets",
        file: extPath + "/dist/lib/presets/default.json",
      };
    }
  } catch (e) { /* ignore */ }
  return { dir: "", file: "" };
}

// 单例状态：预设区、设置抽屉等共享同一份数据
const presets = ref<ExportPreset[]>([]);
const loading = ref(false);
const loaded = ref(false);

export function useExportPreset() {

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

  async function persist(strict = false): Promise<void> {
    saveToStorage(presets.value);
    try {
      var paths = getPresetPaths();
      if (paths.dir && paths.file) {
        await psBridge.ensureDirectory(paths.dir);
        const written = await psBridge.writeFile(paths.file, JSON.stringify(presets.value, null, 2));
        if (!written.success) throw new Error(written.error || "预设写入失败");
      } else if (strict) {
        throw new Error("无法获取预设保存路径");
      }
    } catch (e) {
      console.error("[useExportPreset] persist error:", e);
      if (strict) throw e;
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
      var paths = getPresetPaths();
      if (paths.dir && paths.file) {
        var dirPath = paths.dir;
        var filePath = paths.file;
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

    // 无扩展路径时的 fallback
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

  /**
   * 导入两种面板通用的 JSON。CEP 合并，PhotoCraft 可选择合并或替换。
   */
  async function importFromCep(): Promise<{ success: boolean; error?: string; imported?: number }> {
    const result = await psBridge.importPresets();
    if (!result || !result.success || !result.data) {
      return { success: false, error: (result && result.error) || "导入失败" };
    }
    const data = result.data as { presets: ExportPreset[]; mode: "merge" | "replace"; sourcePath?: string };
    if (!Array.isArray(data.presets) || !data.presets.every(p => p && typeof p.name === "string" && Array.isArray(p.items) && p.items.every(item => item && typeof item.text === "string"))) {
      return { success: false, error: "预设文件格式无效" };
    }
    if (data.mode === "replace") {
      presets.value = normalize(data.presets);
    } else {
      for (var i = 0; i < data.presets.length; i++) {
        var incoming = data.presets[i];
        var found = -1;
        for (var j = 0; j < presets.value.length; j++) {
          if (presets.value[j].name === incoming.name) { found = j; break; }
        }
        if (found >= 0) {
          presets.value[found] = Object.assign({}, incoming, { id: presets.value[found].id });
        } else {
          presets.value.push(Object.assign({}, incoming, { id: incoming.id || String(Date.now() + i) }));
        }
      }
      presets.value = normalize(presets.value);
    }
    try { await persist(true); }
    catch (e) { return { success: false, error: "预设保存失败：" + String(e) }; }
    return { success: true, imported: data.presets.length };
  }

  /**
   * 导出当前预设为 CEP / PhotoCraft 通用 JSON。
   */
  async function exportToFile(): Promise<{ success: boolean; error?: string; path?: string }> {
    const result = await psBridge.exportPresets(JSON.stringify(presets.value, null, 2));
    if (!result || !result.success) {
      return { success: false, error: (result && result.error) || "导出失败" };
    }
    return { success: true, path: result.data && result.data.path };
  }

  return {
    presets, loading, loaded, load, save, remove, reorder, persist,
    importFromCep, exportToFile,
  };
}
