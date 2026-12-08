/**
 * PhotoCraft 导出引擎
 *
 * 所有文档/图层/文字/画布/导出操作都通过 PhotoCraft 控制通道完成；
 * 裁剪用 image.trim（含图层效果），画布/定位用 image.canvasSize + layer.translate，
 * 最后用 app.save 写入 automation write root 内的暂存目录。
 */

import path from "node:path";
import type { ControlClient } from "./control-client";
import type {
  BatchExportConfig,
  BatchExportLayersConfig,
  BatchExportLayersResult,
  BatchExportResult,
  DocumentInspect,
  FreeExportConfig,
  FreeExportResult,
  LayerNode,
  LayerSummary,
  MeasureLayersResult,
  SelectedLayersInfo,
  TextLayerInfo,
} from "./types";
import {
  calcAnchorOffsetX,
  calcAnchorOffsetY,
  isUnifyAxis,
  padZero,
  sanitizeFilename,
} from "../../src/jsx/modules/exportMath";
import { computeTextLayout, workCanvasSize, type RenderedText } from "./text-layout";
import type { Staging } from "./staging";

const EFFECT_MARGIN = 1024;
const KIND_NAMES: Record<string, string> = {
  Pixel: "像素图层",
  Group: "图层组",
  Type: "文本图层",
  Shape: "形状图层",
  "Smart Object": "智能对象",
};
const KIND_CODES: Record<string, number> = {
  Pixel: 1,
  Group: 2,
  Type: 3,
  Shape: 4,
  "Smart Object": 5,
};

export class ExportCancelledError extends Error {
  constructor() {
    super("用户取消导出");
    this.name = "ExportCancelledError";
  }
}

export interface EngineOptions {
  onProgress?: (current: number, total: number, label: string) => void;
  shouldCancel?: () => boolean;
}

interface WorkDoc {
  index: number;
  baseW: number;
  baseH: number;
}

interface LayerJob {
  layer: LayerNode;
  w: number;
  h: number;
  offsetX: number;
  offsetY: number;
}

function flatten(nodes: LayerNode[], out: LayerNode[] = []): LayerNode[] {
  for (const node of nodes || []) {
    out.push(node);
    if (node.children && node.children.length) flatten(node.children, out);
  }
  return out;
}

function colorHex(color: any): string {
  if (!color) return "#000000";
  const c = color.c || color;
  if (Array.isArray(c) && c.length >= 3) {
    const toByte = (v: number) => Math.max(0, Math.min(255, Math.round((Number(v) || 0) * 255)));
    return "#" + [toByte(c[0]), toByte(c[1]), toByte(c[2])]
      .map((v) => v.toString(16).padStart(2, "0").toUpperCase())
      .join("");
  }
  return "#000000";
}

function extFor(format: string): string {
  return format === "jpg" ? ".jpg" : ".png";
}

function isNoDocError(error: any): boolean {
  return /no document open|no document/i.test(String(error && error.message ? error.message : error));
}

export class PhotocraftExportEngine {
  private readonly client: ControlClient;
  private readonly stagingRoot: string;
  private readonly options: EngineOptions;
  private sourceIndex = 0;

  constructor(client: ControlClient, stagingRoot: string, options: EngineOptions = {}) {
    this.client = client;
    this.stagingRoot = stagingRoot;
    this.options = options;
  }

  private async exec<T = any>(command: string, params?: any): Promise<T> {
    return this.client.exec<T>(command, params);
  }

  private progress(current: number, total: number, label: string): void {
    this.options.onProgress?.(current, total, label);
  }

  private checkCancel(): void {
    if (this.options.shouldCancel && this.options.shouldCancel()) throw new ExportCancelledError();
  }

  async session(): Promise<any> {
    return this.exec("session.inspect");
  }

  async activeIndex(): Promise<number> {
    const session = await this.session();
    if (!session || !session.documents || !session.documents.length) {
      throw new Error("no document open");
    }
    return session.active == null ? 0 : session.active;
  }

  async inspect(index?: number): Promise<DocumentInspect> {
    const session = await this.session();
    if (!session || !session.documents || !session.documents.length) {
      throw new Error("no document open");
    }
    const target = index == null ? (session.active == null ? 0 : session.active) : index;
    return this.exec("document.inspect", { document: target });
  }

  async layerList(index?: number): Promise<{ layers: LayerSummary[]; activeLayer?: number | null }> {
    return this.exec("layer.list", index == null ? { flat: true } : { document: index, flat: true });
  }

  async getDocumentInfo(): Promise<{ name: string; width: number; height: number }> {
    const index = await this.activeIndex();
    const info = await this.inspect(index);
    return { name: info.name, width: info.width, height: info.height };
  }

  async getDocumentPath(): Promise<string> {
    const index = await this.activeIndex();
    const info = await this.inspect(index);
    return info.path || "";
  }

  async selectedLayerNodes(): Promise<LayerNode[]> {
    const info = await this.inspect();
    const selected = new Set(info.selectedLayers || []);
    return flatten(info.layers).filter((node) => selected.has(node.id) && node.kind !== "Group");
  }

  async selectedLayersInfo(): Promise<SelectedLayersInfo> {
    const nodes = await this.selectedLayerNodes();
    return {
      layers: nodes.map((node) => {
        const bounds = node.bounds || [0, 0, 0, 0];
        const code = KIND_CODES[node.kind] || 0;
        return {
          layerId: node.id,
          layerName: node.name,
          kind: code,
          kindName: KIND_NAMES[node.kind] || node.kind || "未知类型",
          width: Math.ceil(bounds[2] || 0),
          height: Math.ceil(bounds[3] || 0),
        };
      }),
      totalCount: nodes.length,
    };
  }

  async getTextLayerInfo(): Promise<TextLayerInfo> {
    const info = await this.inspect();
    const all = flatten(info.layers);
    const selected = new Set(info.selectedLayers || []);
    let layer = all.find((node) => selected.has(node.id) && node.kind === "Type");
    if (!layer && info.activeLayer != null) {
      layer = all.find((node) => node.id === info.activeLayer && node.kind === "Type");
    }
    if (!layer) throw new Error("未选中任何图层，请在 PhotoCraft 中选中一个文本图层");
    return this.textInfo(layer);
  }

  private async textInfo(layer: LayerNode): Promise<TextLayerInfo> {
    const typeInfo = await this.exec<any>("type.info", { layer: layer.id });
    const run = (typeInfo.runs && typeInfo.runs.length ? typeInfo.runs[0].style : {}) || {};
    const pxPerPt = typeInfo.pxPerPt || 1;
    let fontAvailable = true;
    try {
      const fonts = await this.exec<any>("type.fonts", { family: run.font_family || "" });
      if (Array.isArray(fonts && fonts.families)) {
        fontAvailable = !run.font_family || fonts.families.indexOf(run.font_family) >= 0;
      } else if (Array.isArray(fonts && fonts.faces)) {
        fontAvailable = fonts.faces.length > 0;
      }
    } catch {
      /* 字体查询失败时不误报缺失 */
    }
    const opacity = layer.opacity == null ? 1 : layer.opacity;
    const effects = layer.effects && layer.effects.enabled && layer.effects.items
      ? layer.effects.items.filter((item) => item.enabled).map((item) => item.kind)
      : [];
    return {
      fontName: run.font_family || "",
      fontStyle: run.font_style || "",
      fontScriptName: run.postscript_name || run.font_family || "",
      fontSize: Math.round((run.size_pt || 0) * pxPerPt * 100) / 100,
      color: colorHex(run.color),
      syntheticBold: !!run.faux_bold,
      syntheticItalic: !!run.faux_italic,
      horizontalScale: Math.round((run.horizontal_scale == null ? 1 : run.horizontal_scale) * 100),
      verticalScale: Math.round((run.vertical_scale == null ? 1 : run.vertical_scale) * 100),
      autoLeading: run.leading_pt == null,
      lineHeight: run.leading_pt == null ? -1 : run.leading_pt,
      layerId: layer.id,
      layerName: layer.name,
      fontAvailable,
      antiAlias: typeInfo.antialias || "antiAliasSmooth",
      opacity: Math.round(opacity * 255),
      activeEffects: effects,
    };
  }

  // ── 工作文档 ───────────────────────────────────────────────

  private async newWorkDoc(name: string, width: number, height: number): Promise<WorkDoc> {
    const result = await this.exec<any>("file.new", {
      width,
      height,
      mode: "rgb",
      depth: 8,
      background: "transparent",
      name,
    });
    return { index: result.document, baseW: width, baseH: height };
  }

  private async copyToWork(sourceIndex: number, work: WorkDoc, layerId: number, offset: [number, number], name: string): Promise<number> {
    const result = await this.exec<any>("layer.copyToDocument", {
      source: sourceIndex,
      document: work.index,
      layers: [layerId],
      offset,
      name,
    });
    const copyId = result && result.layers && result.layers.length ? result.layers[0] : null;
    if (copyId == null) throw new Error("复制图层失败");
    return copyId;
  }

  private async trim(): Promise<{ width: number; height: number; x: number; y: number }> {
    const result = await this.exec<any>("image.trim", { basedOn: "transparent" });
    return {
      width: result && result.width != null ? result.width : 0,
      height: result && result.height != null ? result.height : 0,
      x: result && result.x != null ? result.x : 0,
      y: result && result.y != null ? result.y : 0,
    };
  }

  /** 空字形/全透明图层会让 image.trim 报 nothing to trim to；该项跳过，不中断整批导出 */
  private isNothingToTrim(error: any): boolean {
    return /nothing to trim to/i.test(String(error && error.message ? error.message : error));
  }
  /**
   * image.trim 按可见合成像素裁切；图层表面（含抗锯齿边缘）可能比 trim 大几像素。
   * 取「trim 框 ∪ 图层表面框」作为真实内容框，避免导出时边缘被裁掉。
   * 返回的是当前文档坐标（trim 后 trim 框位于 0,0）。
   */
  private async contentBox(
    layerId: number,
    trim: { width: number; height: number; x: number; y: number }
  ): Promise<{ x: number; y: number; w: number; h: number }> {
    try {
      const list = await this.layerList();
      const node = (list.layers || []).find((layer) => layer.id === layerId);
      const bounds = node && node.bounds;
      if (!bounds) return { x: 0, y: 0, w: trim.width, h: trim.height };
      const left = Math.min(0, bounds[0]);
      const top = Math.min(0, bounds[1]);
      const right = Math.max(trim.width, bounds[0] + bounds[2]);
      const bottom = Math.max(trim.height, bounds[1] + bounds[3]);
      return { x: left, y: top, w: right - left, h: bottom - top };
    } catch {
      return { x: 0, y: 0, w: trim.width, h: trim.height };
    }
  }

  private async canvas(width: number, height: number): Promise<void> {
    await this.exec("image.canvasSize", {
      width,
      height,
      anchor: "topLeft",
      extensionColor: "transparent",
    });
  }

  private async translate(layerId: number, dx: number, dy: number): Promise<void> {
    if (dx === 0 && dy === 0) return;
    await this.exec("layer.translate", { layer: layerId, dx: Math.round(dx), dy: Math.round(dy) });
  }

  private async removeLayer(layerId: number): Promise<void> {
    try {
      await this.exec("layer.delete", { layer: layerId });
    } catch {
      /* ignore cleanup error */
    }
  }

  private async saveActive(filePath: string): Promise<void> {
    await this.client.request("app.save", { path: filePath }, 120000);
  }

  private async closeWork(work: WorkDoc): Promise<void> {
    try {
      await this.exec("file.close", { document: work.index, save: "discard" });
    } catch {
      /* ignore */
    }
  }

  private async restore(index: number): Promise<void> {
    try {
      await this.exec("document.activate", { document: index });
    } catch {
      /* ignore */
    }
  }

  private async resetCanvas(work: WorkDoc): Promise<void> {
    await this.canvas(work.baseW, work.baseH);
  }

  // ── 图层测量/导出 ─────────────────────────────────────────

  private async measureLayerJobs(): Promise<{ sourceIndex: number; jobs: LayerJob[] }> {
    const sourceIndex = await this.activeIndex();
    const nodes = await this.selectedLayerNodes();
    if (!nodes.length) throw new Error("未选中任何有效图层（图层组已跳过）");
    let maxW = 0;
    let maxH = 0;
    for (const node of nodes) {
      const bounds = node.bounds || [0, 0, 0, 0];
      if (bounds[2] > maxW) maxW = Math.ceil(bounds[2]);
      if (bounds[3] > maxH) maxH = Math.ceil(bounds[3]);
    }
    if (maxW <= 0 && maxH <= 0) throw new Error("未选中任何有效图层（内容为空）");
    const baseW = Math.min(30000, maxW + EFFECT_MARGIN * 2);
    const baseH = Math.min(30000, maxH + EFFECT_MARGIN * 2);
    const work = await this.newWorkDoc("_photocraft_export_measure", baseW, baseH);
    const jobs: LayerJob[] = [];
    try {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        this.checkCancel();
        const bounds = node.bounds || [0, 0, 0, 0];
        const copyId = await this.copyToWork(
          sourceIndex, work, node.id,
          [EFFECT_MARGIN - bounds[0], EFFECT_MARGIN - bounds[1]],
          "_measure"
        );
        const trimmed = await this.trim();
        const box = await this.contentBox(copyId, trimmed);
        if (box.w > 0 && box.h > 0) {
          jobs.push({
            layer: node,
            w: Math.ceil(box.w),
            h: Math.ceil(box.h),
            offsetX: 0,
            offsetY: 0,
          });
        }
        await this.removeLayer(copyId);
        await this.resetCanvas(work);
      }
    } finally {
      await this.closeWork(work);
      await this.restore(sourceIndex);
    }
    if (!jobs.length) throw new Error("未选中任何有效图层（内容为空）");
    return { sourceIndex, jobs };
  }

  async measureLayers(): Promise<MeasureLayersResult> {
    const { jobs } = await this.measureLayerJobs();
    let maxW = 0;
    let maxH = 0;
    for (const job of jobs) {
      if (job.w > maxW) maxW = job.w;
      if (job.h > maxH) maxH = job.h;
    }
    return { maxWidth: maxW, maxHeight: maxH, finalWidth: maxW, finalHeight: maxH };
  }

  private layerFinalCanvas(
    config: BatchExportLayersConfig,
    jobs: LayerJob[]
  ): { finalW: number; finalH: number } {
    let maxW = 0;
    let maxH = 0;
    for (const job of jobs) {
      if (job.w > maxW) maxW = job.w;
      if (job.h > maxH) maxH = job.h;
    }
    if (config.sizeMode === "manual") {
      return {
        finalW: config.exportWidth > 0 ? config.exportWidth : maxW,
        finalH: config.exportHeight > 0 ? config.exportHeight : maxH,
      };
    }
    return {
      finalW: maxW + (config.paddingW || 0) + (config.paddingLeft || 0) + (config.paddingRight || 0),
      finalH: maxH + (config.paddingH || 0) + (config.paddingTop || 0) + (config.paddingBottom || 0),
    };
  }

  private layerOffsets(
    config: BatchExportLayersConfig,
    job: LayerJob,
    finalW: number,
    finalH: number
  ): { x: number; y: number } {
    const padT = config.paddingTop || 0;
    const padR = config.paddingRight || 0;
    const padB = config.paddingBottom || 0;
    const padL = config.paddingLeft || 0;
    let tx = calcAnchorOffsetX(config.anchor, 0, job.w, finalW, padL, padR);
    let ty = calcAnchorOffsetY(config.anchor, 0, job.h, finalH, padT, padB);
    if (job.h <= finalH) {
      if (ty < padT) ty -= ty - padT;
      else if (ty + job.h > finalH - padB) ty -= (ty + job.h) - (finalH - padB);
    }
    if (job.w <= finalW) {
      if (tx < padL) tx -= tx - padL;
      else if (tx + job.w > finalW - padR) tx -= (tx + job.w) - (finalW - padR);
    }
    return { x: tx, y: ty };
  }

  async exportLayers(config: BatchExportLayersConfig, staging: Staging): Promise<{ result: BatchExportLayersResult; files: string[] }> {
    const measured = await this.measureLayerJobs();
    let jobs = measured.jobs.slice();
    if (config.reversed) jobs = jobs.reverse();
    const { finalW, finalH } = this.layerFinalCanvas(config, jobs);
    if (finalW <= 0 || finalH <= 0) throw new Error("画布尺寸无效");
    const maxW = Math.max(...jobs.map((job) => job.w));
    const maxH = Math.max(...jobs.map((job) => job.h));
    const padLen = String((config.startIndex || 0) + jobs.length - 1).length;
    const ext = extFor(config.format);
    const sourceIndex = measured.sourceIndex;
    const baseW = Math.min(30000, maxW + EFFECT_MARGIN * 2);
    const baseH = Math.min(30000, maxH + EFFECT_MARGIN * 2);
    const work = await this.newWorkDoc("_photocraft_export_layers", baseW, baseH);
    let count = 0;
    const files: string[] = [];
    try {
      for (let i = 0; i < jobs.length; i++) {
        this.checkCancel();
        const job = jobs[i];
        this.progress(i + 1, jobs.length, job.layer.name);
        const bounds = job.layer.bounds || [0, 0, 0, 0];
        const copyId = await this.copyToWork(
          sourceIndex, work, job.layer.id,
          [EFFECT_MARGIN - bounds[0], EFFECT_MARGIN - bounds[1]],
          "_export"
        );
        const trimmed = await this.trim();
        const box = await this.contentBox(copyId, trimmed);
        if (box.w <= 0 || box.h <= 0) {
          await this.removeLayer(copyId);
          await this.resetCanvas(work);
          continue;
        }
        await this.canvas(finalW, finalH);
        const offset = this.layerOffsets(config, { ...job, w: box.w, h: box.h }, finalW, finalH);
        await this.translate(copyId, offset.x - box.x, offset.y - box.y);
        const filename = sanitizeFilename(String(config.prefix || "")) +
          padZero((config.startIndex || 0) + i, padLen) + ext;
        const filePath = staging.file(filename);
        await this.saveActive(filePath);
        files.push(path.basename(filePath));
        count++;
        await this.removeLayer(copyId);
        await this.resetCanvas(work);
      }
    } finally {
      await this.closeWork(work);
      await this.restore(sourceIndex);
    }
    return {
      result: { total: count, maxWidth: maxW, maxHeight: maxH, outputDir: config.outputDir },
      files,
    };
  }

  async exportFree(config: FreeExportConfig, staging: Staging): Promise<{ result: FreeExportResult; files: string[] }> {
    const measured = await this.measureLayerJobs();
    const byId = new Map<number, LayerJob>();
    for (const job of measured.jobs) byId.set(job.layer.id, job);
    let list = (config.layers || []).slice();
    if (config.reversed) list.reverse();
    const ext = extFor(config.format);
    const sourceIndex = measured.sourceIndex;
    const maxW = Math.max(1, ...measured.jobs.map((job) => job.w + (config.paddingLeft || 0) + (config.paddingRight || 0)));
    const maxH = Math.max(1, ...measured.jobs.map((job) => job.h + (config.paddingTop || 0) + (config.paddingBottom || 0)));
    const work = await this.newWorkDoc("_photocraft_export_free", Math.min(30000, maxW + EFFECT_MARGIN * 2), Math.min(30000, maxH + EFFECT_MARGIN * 2));
    let count = 0;
    const files: string[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        this.checkCancel();
        const entry = list[i];
        const job = byId.get(entry.layerId);
        if (!job) continue;
        this.progress(i + 1, list.length, job.layer.name);
        const bounds = job.layer.bounds || [0, 0, 0, 0];
        const copyId = await this.copyToWork(
          sourceIndex, work, job.layer.id,
          [EFFECT_MARGIN - bounds[0], EFFECT_MARGIN - bounds[1]],
          "_export"
        );
        const trimmed = await this.trim();
        const box = await this.contentBox(copyId, trimmed);
        if (box.w <= 0 || box.h <= 0) {
          await this.removeLayer(copyId);
          await this.resetCanvas(work);
          continue;
        }
        const canvasW = box.w + (config.paddingLeft || 0) + (config.paddingRight || 0);
        const canvasH = box.h + (config.paddingTop || 0) + (config.paddingBottom || 0);
        await this.canvas(canvasW, canvasH);
        await this.translate(copyId, (config.paddingLeft || 0) - box.x, (config.paddingTop || 0) - box.y);
        const filename = sanitizeFilename(entry.exportFileName || job.layer.name) + ext;
        const filePath = staging.file(filename);
        await this.saveActive(filePath);
        files.push(path.basename(filePath));
        count++;
        await this.removeLayer(copyId);
        await this.resetCanvas(work);
      }
    } finally {
      await this.closeWork(work);
      await this.restore(sourceIndex);
    }
    return { result: { total: count, outputDir: config.outputDir }, files };
  }

  // ── 文字测量/导出 ─────────────────────────────────────────

  private async textSource(): Promise<{ layer: LayerNode; shape: string; fontSize: number }> {
    const info = await this.inspect();
    const selected = new Set(info.selectedLayers || []);
    const all = flatten(info.layers);
    let layer = all.find((node) => selected.has(node.id) && node.kind === "Type");
    if (!layer && info.activeLayer != null) {
      layer = all.find((node) => node.id === info.activeLayer && node.kind === "Type");
    }
    if (!layer) throw new Error("请先选中一个文本图层");
    const typeInfo = await this.exec<any>("type.info", { layer: layer.id });
    const run = typeInfo.runs && typeInfo.runs.length ? typeInfo.runs[0].style : {};
    const pxPerPt = typeInfo.pxPerPt || 1;
    return {
      layer,
      shape: typeInfo.shape || "Point",
      fontSize: (run.size_pt || 12) * pxPerPt,
    };
  }

  private async duplicateText(templateId: number): Promise<number> {
    const result = await this.exec<any>("layer.duplicate", { layer: templateId });
    const id = result && (result.layer != null ? result.layer : (result.layers && result.layers[0]));
    if (id == null) throw new Error("复制文本模板失败");
    await this.exec("layer.setProps", { layer: id, visible: true });
    return id;
  }

  /**
   * image.trim 会把内容移到 0,0，resetCanvas 用 topLeft 扩回原尺寸后，
   * 副本会逐渐漂移到画布外；复制后、编辑前把可见副本移回工作画布中心。
   * 注意不能移动隐藏模板：layer.translate 对隐藏图层不生效。
   */
  private async recenterLayer(layerId: number, work: WorkDoc): Promise<void> {
    try {
      const list = await this.layerList();
      const node = (list.layers || []).find((layer) => layer.id === layerId);
      const bounds = node && node.bounds;
      if (!bounds) return;
      const dx = Math.round(work.baseW / 2 - (bounds[0] + bounds[2] / 2));
      const dy = Math.round(work.baseH / 2 - (bounds[1] + bounds[3] / 2));
      if (dx !== 0 || dy !== 0) await this.translate(layerId, dx, dy);
    } catch {
      /* 定位失败不阻塞导出；下一次仍会尝试 */
    }
  }

  private async measureTextItems(config: BatchExportConfig): Promise<{
    sourceIndex: number;
    rendered: RenderedText[];
    layout: ReturnType<typeof computeTextLayout>;
    shape: string;
  }> {
    const source = await this.textSource();
    const sourceIndex = await this.activeIndex();
    const maxLen = Math.max(1, ...(config.items || []).map((item) => {
      const text = item.text == null ? "" : String(item.text);
      return text.split(/\r?\n/).reduce((n, line) => Math.max(n, line.length), 0);
    }));
    const base = workCanvasSize(source.fontSize, config.items || [], EFFECT_MARGIN);
    const work = await this.newWorkDoc("_photocraft_export_text_measure", base, base);
    const rendered: RenderedText[] = [];
    try {
      const templateId = await this.copyToWork(
        sourceIndex, work, source.layer.id,
        [
          Math.round(base / 2) - (source.layer.bounds ? source.layer.bounds[0] + source.layer.bounds[2] / 2 : 0),
          Math.round(base / 2) - (source.layer.bounds ? source.layer.bounds[1] + source.layer.bounds[3] / 2 : 0),
        ],
        "_template"
      );
      await this.exec("layer.setProps", { layer: templateId, visible: false });
      for (let i = 0; i < (config.items || []).length; i++) {
        this.checkCancel();
        const item = config.items[i];
        const text = item.text == null ? "" : String(item.text);
        const copyId = await this.duplicateText(templateId);
        await this.recenterLayer(copyId, work);
        try {
          let info = await this.exec<any>("type.edit", { layer: copyId, text });
          if (!info || !info.transform || !info.lines) {
            info = await this.exec<any>("type.info", { layer: copyId });
          }
          const transform = info && info.transform ? info.transform : [1, 0, 0, 1, 0, 0];
          const lines = (info && info.lines) || [];
          let trimmed: { width: number; height: number; x: number; y: number } | null = null;
          try {
            trimmed = await this.trim();
          } catch (e) {
            if (!this.isNothingToTrim(e)) throw e;
          }
          if (!trimmed) {
            const multilineEmpty = lines.length > 1 || text.indexOf("\n") >= 0 || text.indexOf("\r") >= 0;
            rendered.push({ item, text, ink: null, layoutWidth: 0, multiline: multilineEmpty });
            continue;
          }
          const box = await this.contentBox(copyId, trimmed);
          let ink = null;
          if (box.w > 0 && box.h > 0) {
            ink = {
              x: trimmed.x + box.x - transform[4],
              y: trimmed.y + box.y - transform[5],
              w: box.w,
              h: box.h,
            };
          }
          let layoutWidth = 0;
          for (const line of lines) {
            if (line && line.x1 > layoutWidth) layoutWidth = line.x1;
          }
          const multiline = lines.length > 1 || text.indexOf("\n") >= 0 || text.indexOf("\r") >= 0;
          rendered.push({ item, text, ink, layoutWidth, multiline });
        } finally {
          await this.removeLayer(copyId);
          await this.resetCanvas(work);
        }
      }
    } finally {
      await this.closeWork(work);
      await this.restore(sourceIndex);
    }
    const layout = computeTextLayout(config, rendered, source.shape);
    if (process.env.PHOTOCRAFT_DEBUG_EXPORT) {
      console.log("[photocraft] rendered", rendered.map((r) => ({ text: r.text, ink: r.ink, layoutWidth: r.layoutWidth, multiline: r.multiline })));
      console.log("[photocraft] layout", layout);
    }
    return { sourceIndex, rendered, layout, shape: source.shape };
  }

  async measureCharacters(config: BatchExportConfig): Promise<{ maxWidth: number; maxHeight: number }> {
    const measured = await this.measureTextItems(config);
    return { maxWidth: measured.layout.maxW, maxHeight: measured.layout.maxH };
  }

  async exportText(config: BatchExportConfig, staging: Staging): Promise<{ result: BatchExportResult; files: string[] }> {
    const measured = await this.measureTextItems(config);
    const source = await this.textSource();
    const sourceIndex = measured.sourceIndex;
    const base = workCanvasSize(source.fontSize, config.items || [], EFFECT_MARGIN);
    const work = await this.newWorkDoc("_photocraft_export_text", base, base);
    const ext = extFor(config.format);
    let count = 0;
    let skippedCount = 0;
    let lastSkipReason = "";
    let trimmedCount = 0;
    const files: string[] = [];
    try {
      const templateId = await this.copyToWork(
        sourceIndex, work, source.layer.id,
        [
          Math.round(base / 2) - (source.layer.bounds ? source.layer.bounds[0] + source.layer.bounds[2] / 2 : 0),
          Math.round(base / 2) - (source.layer.bounds ? source.layer.bounds[1] + source.layer.bounds[3] / 2 : 0),
        ],
        "_template"
      );
      await this.exec("layer.setProps", { layer: templateId, visible: false });
      for (let i = 0; i < measured.rendered.length; i++) {
        this.checkCancel();
        const rendered = measured.rendered[i];
        const plan = measured.layout.plans[i];
        const item = rendered.item;
        if (!isUnifyAxis(item.unifyWidth) || !isUnifyAxis(item.unifyHeight)) trimmedCount++;
        if (!rendered.ink || !plan) {
          skippedCount++;
          lastSkipReason = rendered.text ? "no-visible-content" : "empty-text";
          continue;
        }
        this.progress(i + 1, measured.rendered.length, rendered.text || "(空)");
        const copyId = await this.duplicateText(templateId);
        await this.recenterLayer(copyId, work);
        try {
          await this.exec("type.edit", { layer: copyId, text: rendered.text });
          let trimmed: { width: number; height: number; x: number; y: number } | null = null;
          try {
            trimmed = await this.trim();
          } catch (e) {
            if (!this.isNothingToTrim(e)) throw e;
          }
          if (!trimmed) {
            skippedCount++;
            lastSkipReason = "no-visible-content";
            continue;
          }
          const box = await this.contentBox(copyId, trimmed);
          if (box.w <= 0 || box.h <= 0) {
            skippedCount++;
            lastSkipReason = "no-visible-content";
            continue;
          }
          if (process.env.PHOTOCRAFT_DEBUG_EXPORT) {
            console.log("[photocraft] export item", rendered.text, "trim", trimmed, "box", box, "plan", plan);
          }
          await this.canvas(plan.canvasW, plan.canvasH);
          await this.translate(copyId, plan.left - box.x, plan.top - box.y);
          const name = item.name && String(item.name) ? String(item.name) : sanitizeFilename(rendered.text);
          const filename = sanitizeFilename(String(config.prefix || "")) + (name || "text") + ext;
          const filePath = staging.file(filename);
          await this.saveActive(filePath);
          files.push(path.basename(filePath));
          count++;
        } finally {
          await this.removeLayer(copyId);
          await this.resetCanvas(work);
        }
      }
    } finally {
      await this.closeWork(work);
      await this.restore(sourceIndex);
    }
    const result: BatchExportResult = {
      total: count,
      maxWidth: measured.layout.maxW,
      maxHeight: measured.layout.maxH,
      unifiedWCount: measured.layout.unifiedWCount,
      unifiedHCount: measured.layout.unifiedHCount,
      trimmedCount,
      skippedCount,
      skipReason: lastSkipReason,
      hostVersion: "photocraft-0.1",
      outputDir: config.outputDir,
      alignModeX: measured.layout.layoutXEffective ? "layout" : "ink",
      alignModeY: measured.layout.layoutYEffective ? "layout" : "ink",
      alignFallback: measured.layout.alignFallback,
    };
    return { result, files };
  }
}
