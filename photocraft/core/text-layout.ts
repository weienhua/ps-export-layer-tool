/**
 * 文字导出的分轴布局（004 语义）
 *
 * 与 PS 宿主 batchExport 的算法保持一致；输入是每个 item 的墨迹框与排印宽。
 */

import type { BatchExportConfig, ExportPresetItem } from "../../src/types";
import {
  anchorNeedsWidthReference,
  calcAnchorOffsetX,
  calcAnchorOffsetY,
  calcAxisCanvasSize,
  clampAnchorOffset,
  isUnifyAxis,
  pickModeInkFrame,
} from "../../src/jsx/modules/exportMath";

export interface InkBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderedText {
  item: ExportPresetItem;
  text: string;
  ink: InkBox | null;
  layoutWidth: number;
  multiline: boolean;
}

export interface TextPlan {
  canvasW: number;
  canvasH: number;
  left: number;
  top: number;
}

export interface TextLayoutResult {
  maxW: number;
  maxH: number;
  unifiedWCount: number;
  unifiedHCount: number;
  layoutXEffective: boolean;
  layoutYEffective: boolean;
  alignFallback: string;
  plans: Array<TextPlan | null>;
}

function ceil(value: number): number {
  return Math.ceil(value);
}

export function computeTextLayout(
  config: BatchExportConfig,
  rendered: RenderedText[],
  shape: string
): TextLayoutResult {
  const alignModeX = config.alignModeX;
  const alignModeY = config.alignModeY;
  const layoutXRequested = alignModeX === "layout";
  const layoutYRequested = alignModeY !== "ink";
  const layoutXPre = layoutXRequested && shape === "Point";

  let advanceUsable = true;
  let advanceReason = "";
  for (const r of rendered) {
    if (r.multiline) {
      advanceUsable = false;
      advanceReason = "multiline";
    }
  }
  const needAdvance = layoutXRequested && anchorNeedsWidthReference(config.anchor);
  const layoutXEffective = layoutXPre && advanceUsable;

  let maxW = 0;
  let maxH = 0;
  let unifiedWCount = 0;
  let unifiedHCount = 0;
  let unionTop = 0;
  let unionBottom = 0;
  let hasUnion = false;
  const boxes: Array<{ y: number; height: number }> = [];

  for (const r of rendered) {
    const unifyW = isUnifyAxis(r.item.unifyWidth);
    const unifyH = isUnifyAxis(r.item.unifyHeight);
    if (!r.ink) continue;
    if (unifyW) {
      unifiedWCount++;
      let candW = r.ink.w;
      if (layoutXEffective && needAdvance && r.layoutWidth > 0 && ceil(r.layoutWidth) > candW) {
        candW = ceil(r.layoutWidth);
      }
      if (candW > maxW) maxW = candW;
    }
    if (unifyH) {
      unifiedHCount++;
      const top = r.ink.y;
      const bottom = r.ink.y + r.ink.h;
      if (!hasUnion) {
        unionTop = top;
        unionBottom = bottom;
        hasUnion = true;
      } else {
        if (top < unionTop) unionTop = top;
        if (bottom > unionBottom) unionBottom = bottom;
      }
      boxes.push({ y: r.ink.y, height: r.ink.h });
      if (!layoutYRequested && r.ink.h > maxH) maxH = r.ink.h;
    }
  }
  const unionH = hasUnion ? unionBottom - unionTop : 0;
  if (layoutYRequested && unifiedHCount > 0) maxH = ceil(unionH);

  let finalW = 0;
  let finalH = 0;
  if (config.sizeMode === "auto") {
    if (unifiedWCount > 0) {
      finalW = maxW + (config.paddingW || 0) + (config.paddingLeft || 0) + (config.paddingRight || 0);
    }
    if (unifiedHCount > 0) {
      finalH = maxH + (config.paddingH || 0) + (config.paddingTop || 0) + (config.paddingBottom || 0);
    }
  } else {
    if (config.exportWidth > 0) finalW = config.exportWidth;
    if (config.exportHeight > 0) finalH = config.exportHeight;
  }

  let layoutRefTop = unionTop;
  let layoutRefH = unionH;
  if (layoutYRequested && unifiedHCount > 0) {
    const modeFrame = pickModeInkFrame(boxes);
    if (modeFrame) {
      layoutRefTop = modeFrame.top;
      layoutRefH = modeFrame.height;
    }
  }

  let layoutYOffset = 0;
  let layoutYReady = false;
  const plans: Array<TextPlan | null> = [];

  for (const r of rendered) {
    const unifyW = isUnifyAxis(r.item.unifyWidth);
    const unifyH = isUnifyAxis(r.item.unifyHeight);
    if (!r.ink) {
      plans.push(null);
      continue;
    }
    const itemCanvasW = calcAxisCanvasSize(
      r.ink.w, finalW, unifyW, config.paddingW || 0, config.paddingLeft || 0, config.paddingRight || 0
    );
    const itemCanvasH = calcAxisCanvasSize(
      r.ink.h, finalH, unifyH, config.paddingH || 0, config.paddingTop || 0, config.paddingBottom || 0
    );
    if (itemCanvasW <= 0 || itemCanvasH <= 0) {
      plans.push(null);
      continue;
    }

    const itemIsLayoutW = layoutXEffective && unifyW;
    let refW = r.ink.w;
    if (itemIsLayoutW && r.layoutWidth > 0) {
      refW = r.layoutWidth;
      if (r.ink.w > refW) refW = r.ink.w;
    }
    const clampBoxW = Math.max(refW, r.ink.w);
    let translateX = calcAnchorOffsetX(
      config.anchor, r.ink.x, refW, itemCanvasW, config.paddingLeft || 0, config.paddingRight || 0
    );
    if (!unifyW || itemCanvasW < clampBoxW) {
      translateX = clampAnchorOffset(translateX, clampBoxW, itemCanvasW, config.paddingLeft || 0, config.paddingRight || 0);
    }

    let translateY: number;
    const itemIsLayoutH = layoutYRequested && unifyH;
    if (itemIsLayoutH) {
      if (!layoutYReady) {
        let raw = calcAnchorOffsetY(
          config.anchor, layoutRefTop, layoutRefH, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0
        );
        if (itemCanvasH < unionH) {
          raw = clampAnchorOffset(raw, unionH, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0);
        }
        layoutYOffset = raw;
        layoutYReady = true;
      }
      translateY = layoutYOffset;
    } else {
      translateY = calcAnchorOffsetY(
        config.anchor, r.ink.y, r.ink.h, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0
      );
      if (!unifyH || itemCanvasH < r.ink.h) {
        translateY = clampAnchorOffset(translateY, r.ink.h, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0);
      }
    }

    plans.push({
      canvasW: itemCanvasW,
      canvasH: itemCanvasH,
      left: r.ink.x + translateX,
      top: r.ink.y + translateY,
    });
  }

  return {
    maxW,
    maxH,
    unifiedWCount,
    unifiedHCount,
    layoutXEffective,
    layoutYEffective: layoutYRequested,
    alignFallback: layoutXRequested && !layoutXEffective
      ? (shape !== "Point" ? "x:paragraph-text" : "x:" + advanceReason)
      : "",
    plans,
  };
}

/**
 * 估算工作文档尺寸：容纳最长 item 的文字 + 效果余量。
 */
export function workCanvasSize(fontSize: number, items: ExportPresetItem[], margin: number): number {
  let maxLen = 0;
  for (const item of items) {
    const text = item.text == null ? "" : String(item.text);
    const longest = text.split(/\r?\n/).reduce((n, line) => Math.max(n, line.length), 0);
    if (longest > maxLen) maxLen = longest;
  }
  const byText = Math.round(maxLen * fontSize * 1.8 + 600);
  const byFont = Math.round(fontSize * 6 + 600);
  return Math.min(20000, Math.max(2000, byText, byFont) + margin * 2);
}
