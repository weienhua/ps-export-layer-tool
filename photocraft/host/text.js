/**
 * Text export for PhotoCraft.
 *
 * A transparent scratch document holds a copy of the source type layer. Each item is
 * duplicated from that template, its text replaced, rendered to a full-canvas PNG and
 * alpha-trimmed. Canvas sizing and anchoring mirror the PS host implementation.
 */
const fs = require("fs");
const path = require("path");
const { alphaBBox, cropBBox, placeOnCanvas } = require("./compositor");
const { calcAnchorOffsetX, calcAnchorOffsetY } = require("./exporter");

function isUnifyAxis(v) { return v !== false; }
function ceil(v) { return Math.ceil(v); }

function calcAxisCanvasSize(contentSize, unifiedSize, isUnified, padding, padStart, padEnd) {
  if (isUnified) return unifiedSize > 0 ? unifiedSize : 0;
  return ceil(contentSize) + padding + padStart + padEnd;
}

function clampAnchorOffset(offset, contentSize, canvasSize, padStart, padEnd) {
  let boxSize = contentSize;
  if (ceil(contentSize) >= canvasSize) boxSize = ceil(contentSize);
  const maxOffset = canvasSize - boxSize - padEnd;
  if (maxOffset < padStart) return padStart;
  let result = offset;
  if (result < padStart) result = padStart;
  if (result > maxOffset) result = maxOffset;
  return result;
}

function pickModeInkFrame(boxes) {
  const keys = [];
  const counts = [];
  const firsts = [];
  for (const box of boxes) {
    if (!box || !(box.height > 0)) continue;
    const key = Math.round(box.y) + ":" + Math.round(box.height);
    let found = -1;
    for (let j = 0; j < keys.length; j++) if (keys[j] === key) { found = j; break; }
    if (found < 0) { keys.push(key); counts.push(1); firsts.push(box); }
    else counts[found] += 1;
  }
  let best = -1;
  let bestCount = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > bestCount) { bestCount = counts[i]; best = i; }
    else if (counts[i] === bestCount && best >= 0 && firsts[i].height < firsts[best].height) best = i;
  }
  if (best < 0 || bestCount < 2) return null;
  return { top: firsts[best].y, height: firsts[best].height };
}

function anchorNeedsWidthReference(anchor) {
  return anchor === "top-center" || anchor === "middle-center" || anchor === "bottom-center" ||
    anchor === "top-right" || anchor === "middle-right" || anchor === "bottom-right";
}

/**
 * PhotoCraft's Windows LCD rasterizer draws about 1px less ink than Photoshop's
 * Platform LCD; rendering those layers with Smooth matches PS bounds and edges.
 */
function mapAntialias(value) {
  if (!value) return null;
  var lower = String(value).toLowerCase();
  if (lower === "windowslcd") return "smooth";
  if (lower === "none" || lower === "sharp" || lower === "crisp" || lower === "strong" || lower === "smooth") return lower;
  return null;
}

function workCanvasSize(fontSize, items) {
  let maxLen = 0;
  for (const item of items) {
    const text = item.text == null ? "" : String(item.text);
    const longest = text.split(/\r?\n/).reduce(function (n, line) { return Math.max(n, line.length); }, 0);
    if (longest > maxLen) maxLen = longest;
  }
  const byText = Math.round(maxLen * fontSize * 1.8 + 600);
  const byFont = Math.round(fontSize * 6 + 400);
  return Math.min(8000, Math.max(2000, byText, byFont));
}

/**
 * Render every item once and collect its ink box relative to the type origin,
 * its laid-out width, and the trimmed PNG buffer.
 */
async function renderItems(session, sourceLayer, items, fontSize) {
  const size = workCanvasSize(fontSize, items);
  const cx = Math.round(size / 2);
  const cy = Math.round(size / 2);
  const created = await session.request("doc.new", {
    width: size, height: size, mode: "rgb", depth: 8, background: "transparent",
  });
  const workIndex = created.document != null ? created.document : 1;
  const sourceIndex = session.docIndex;
  const results = [];

  try {
    const copied = await session.request("engine.execute", {
      command: "layer.copyToDocument",
      params: { source: sourceIndex, document: workIndex, layers: [sourceLayer.id], at: [cx, cy], name: "_tpl" },
    });
    const templateId = copied.layers && copied.layers.length ? copied.layers[0] : null;
    if (templateId == null) throw new Error("复制文本模板失败");
    await session.request("engine.execute", { command: "layer.setProps", params: { layer: templateId, visible: false } });

    const templateInfo = await session.request("engine.execute", { command: "type.info", params: { layer: templateId } });
    const shape = templateInfo.shape || "Point";
    const renderAntialias = mapAntialias(templateInfo.antialias);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const text = item.text == null ? "" : String(item.text);
      let copyId = null;
      try {
        const dup = await session.request("engine.execute", { command: "layer.duplicate", params: { layer: templateId } });
        copyId = dup.layer;
        await session.request("engine.execute", { command: "layer.setProps", params: { layer: copyId, visible: true } });
        var editParams = { layer: copyId, text: text };
        if (renderAntialias) editParams.antialias = renderAntialias;
        const info = await session.request("engine.execute", { command: "type.edit", params: editParams });

        const temp = session.uniqueTempPath(".png");
        await session.request("doc.save", { index: workIndex, path: temp, format: "png" });
        let buffer;
        try { buffer = fs.readFileSync(temp); } finally { try { fs.unlinkSync(temp); } catch (e) {} }
        const bbox = await alphaBBox(buffer);
        if (!bbox) {
          results.push({ index: i, item: item, text: text, ink: null, layoutWidth: 0, lines: 0, buffer: null });
          continue;
        }
        const originX = info.transform ? info.transform[4] : 0;
        const originY = info.transform ? info.transform[5] : 0;
        const ink = {
          x: bbox.left - originX,
          y: bbox.top - originY,
          w: bbox.width,
          h: bbox.height,
        };
        const lines = info.lines || [];
        let layoutWidth = 0;
        for (const line of lines) if (line.x1 > layoutWidth) layoutWidth = line.x1;
        const multiline = lines.length > 1 || text.indexOf("\n") >= 0 || text.indexOf("\r") >= 0;
        const cropped = await cropBBox(buffer, bbox);
        results.push({ index: i, item: item, text: text, ink: ink, layoutWidth: layoutWidth, lines: lines.length, multiline: multiline, buffer: cropped });
      } finally {
        if (copyId != null) {
          try {
            await session.request("engine.execute", { command: "layer.select", params: { layer: copyId } });
            await session.request("engine.execute", { command: "layer.delete", params: {} });
          } catch (e) {}
        }
      }
    }
    return { results: results, shape: shape, size: size };
  } finally {
    try { await session.request("doc.select", { index: sourceIndex }); } catch (e) {}
    try { await session.request("doc.close", { index: workIndex }); } catch (e) {}
  }
}

/**
 * Compute per-axis sizes and the final canvas/offset for every item.
 */
function computeLayout(config, rendered, shape) {
  const alignModeX = config.alignModeX;
  const alignModeY = config.alignModeY;
  const layoutXRequested = alignModeX === "layout";
  const layoutYRequested = alignModeY !== "ink";
  const layoutXPre = layoutXRequested && shape === "Point";
  let advanceUsable = true;
  let advanceReason = "";
  for (const r of rendered) {
    if (r.multiline) { advanceUsable = false; advanceReason = "multiline"; }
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
  const boxes = [];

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
      if (!hasUnion) { unionTop = top; unionBottom = bottom; hasUnion = true; }
      else { if (top < unionTop) unionTop = top; if (bottom > unionBottom) unionBottom = bottom; }
      boxes.push({ y: r.ink.y, height: r.ink.h });
      if (!layoutYRequested && r.ink.h > maxH) maxH = r.ink.h;
    }
  }
  const unionH = hasUnion ? unionBottom - unionTop : 0;
  if (layoutYRequested && unifiedHCount > 0) maxH = ceil(unionH);

  let finalW = 0;
  let finalH = 0;
  if (config.sizeMode === "auto") {
    if (unifiedWCount > 0) finalW = maxW + (config.paddingW || 0) + (config.paddingLeft || 0) + (config.paddingRight || 0);
    if (unifiedHCount > 0) finalH = maxH + (config.paddingH || 0) + (config.paddingTop || 0) + (config.paddingBottom || 0);
  } else {
    if (config.exportWidth > 0) finalW = config.exportWidth;
    if (config.exportHeight > 0) finalH = config.exportHeight;
  }

  let layoutRefTop = unionTop;
  let layoutRefH = unionH;
  if (layoutYRequested && unifiedHCount > 0) {
    const modeFrame = pickModeInkFrame(boxes);
    if (modeFrame) { layoutRefTop = modeFrame.top; layoutRefH = modeFrame.height; }
  }

  let layoutYOffset = 0;
  let layoutYReady = false;
  const plans = [];
  for (const r of rendered) {
    const unifyW = isUnifyAxis(r.item.unifyWidth);
    const unifyH = isUnifyAxis(r.item.unifyHeight);
    if (!r.ink) { plans.push(null); continue; }
    const itemCanvasW = calcAxisCanvasSize(r.ink.w, finalW, unifyW, config.paddingW || 0, config.paddingLeft || 0, config.paddingRight || 0);
    const itemCanvasH = calcAxisCanvasSize(r.ink.h, finalH, unifyH, config.paddingH || 0, config.paddingTop || 0, config.paddingBottom || 0);
    if (itemCanvasW <= 0 || itemCanvasH <= 0) { plans.push(null); continue; }

    const itemIsLayoutW = layoutXEffective && unifyW;
    let refW = r.ink.w;
    if (itemIsLayoutW && r.layoutWidth > 0) {
      refW = r.layoutWidth;
      if (r.ink.w > refW) refW = r.ink.w;
    }
    const clampBoxW = Math.max(refW, r.ink.w);
    let translateX = calcAnchorOffsetX(config.anchor, r.ink.x, refW, itemCanvasW, config.paddingLeft || 0, config.paddingRight || 0);
    if (!unifyW || itemCanvasW < clampBoxW) {
      translateX = clampAnchorOffset(translateX, clampBoxW, itemCanvasW, config.paddingLeft || 0, config.paddingRight || 0);
    }

    let translateY;
    const itemIsLayoutH = layoutYRequested && unifyH;
    if (itemIsLayoutH) {
      if (!layoutYReady) {
        let raw = calcAnchorOffsetY(config.anchor, layoutRefTop, layoutRefH, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0);
        if (itemCanvasH < unionH) raw = clampAnchorOffset(raw, unionH, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0);
        layoutYOffset = raw;
        layoutYReady = true;
      }
      translateY = layoutYOffset;
    } else {
      translateY = calcAnchorOffsetY(config.anchor, r.ink.y, r.ink.h, itemCanvasH, config.paddingTop || 0, config.paddingBottom || 0);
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
    maxW: maxW, maxH: maxH, finalW: finalW, finalH: finalH,
    unifiedWCount: unifiedWCount, unifiedHCount: unifiedHCount,
    layoutXEffective: layoutXEffective, layoutYEffective: layoutYRequested,
    alignFallback: layoutXRequested && !layoutXEffective ? (shape !== "Point" ? "x:paragraph-text" : "x:" + advanceReason) : "",
    plans: plans,
  };
}

async function measureText(session, sourceLayer, config, fontSize) {
  const rendered = await renderItems(session, sourceLayer, config.items || [], fontSize);
  const layout = computeLayout(config, rendered.results, rendered.shape);
  return { maxWidth: layout.maxW, maxHeight: layout.maxH };
}

async function exportText(session, sourceLayer, config, fontSize) {
  const rendered = await renderItems(session, sourceLayer, config.items || [], fontSize);
  const layout = computeLayout(config, rendered.results, rendered.shape);
  const outputDir = config.outputDir;
  const isPng = config.format !== "jpg";
  const ext = isPng ? ".png" : ".jpg";
  let exportCount = 0;
  let trimmedCount = 0;
  let skippedCount = 0;
  let lastSkipReason = "";

  for (let i = 0; i < rendered.results.length; i++) {
    const r = rendered.results[i];
    const plan = layout.plans[i];
    const unifyW = isUnifyAxis(r.item.unifyWidth);
    const unifyH = isUnifyAxis(r.item.unifyHeight);
    if (!unifyW || !unifyH) trimmedCount++;
    if (!r.buffer || !plan) {
      skippedCount++;
      lastSkipReason = r.text ? "no-visible-content" : "empty-text";
      continue;
    }
    let canvasW = plan.canvasW;
    let canvasH = plan.canvasH;
    if (config.sizeMode === "auto") {
      if (layout.unifiedWCount === 0) canvasW = ceil(r.ink.w) + (config.paddingW || 0) + (config.paddingLeft || 0) + (config.paddingRight || 0);
      if (layout.unifiedHCount === 0) canvasH = ceil(r.ink.h) + (config.paddingH || 0) + (config.paddingTop || 0) + (config.paddingBottom || 0);
    }
    if (canvasW <= 0 || canvasH <= 0) { skippedCount++; lastSkipReason = "zero-canvas"; continue; }

    const buffer = await placeOnCanvas(r.buffer, r.ink.w, r.ink.h, canvasW, canvasH, plan.left, plan.top, config.format);
    const name = r.item.name || sanitizeFilename(r.text);
    const filename = (config.prefix || "") + name + ext;
    fs.writeFileSync(path.join(outputDir, filename), buffer);
    exportCount++;
  }

  return {
    total: exportCount,
    maxWidth: layout.maxW,
    maxHeight: layout.maxH,
    unifiedWCount: layout.unifiedWCount,
    unifiedHCount: layout.unifiedHCount,
    trimmedCount: trimmedCount,
    skippedCount: skippedCount,
    skipReason: lastSkipReason,
    hostVersion: "photocraft-0.1",
    outputDir: outputDir,
    alignModeX: layout.layoutXEffective ? "layout" : "ink",
    alignModeY: layout.layoutYEffective ? "layout" : "ink",
    alignFallback: layout.alignFallback,
  };
}

function sanitizeFilename(text) {
  return String(text == null ? "" : text).replace(/:/g, "-").replace(/[\/\\*?"<>|]/g, "_");
}

module.exports = { measureText, exportText, renderItems, computeLayout };
