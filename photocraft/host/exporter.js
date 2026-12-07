/**
 * Layer export orchestration for PhotoCraft.
 *
 * Headless sessions refuse ambient path commands (layer.quickExportAsPng), so layer
 * images come from the capability-scoped `doc.exportLayers`, then alpha-trimmed.
 */
const fs = require("fs");
const path = require("path");
const { placeOnCanvas, alphaBBox, cropBBox } = require("./compositor");

function padZero(num, len) {
  let s = String(num);
  while (s.length < len) s = "0" + s;
  return s;
}

function calcAnchorOffsetX(anchor, boundsX, textWidth, canvasWidth, padL, padR) {
  const left = boundsX;
  const center = boundsX + textWidth / 2;
  const right = boundsX + textWidth;
  if (anchor === "top-left" || anchor === "middle-left" || anchor === "bottom-left") {
    return -left + padL;
  }
  if (anchor === "top-center" || anchor === "middle-center" || anchor === "bottom-center") {
    return canvasWidth / 2 - center;
  }
  return canvasWidth - right - padR;
}

function calcAnchorOffsetY(anchor, boundsY, textHeight, canvasHeight, padT, padB) {
  const top = boundsY;
  const middle = boundsY + textHeight / 2;
  const bottom = boundsY + textHeight;
  if (anchor === "top-left" || anchor === "top-center" || anchor === "top-right") {
    return -top + padT;
  }
  if (anchor === "middle-left" || anchor === "middle-center" || anchor === "middle-right") {
    return canvasHeight / 2 - middle;
  }
  return canvasHeight - bottom - padB;
}

function fitOffset(offsetX, offsetY, w, h, canvasW, canvasH, padT, padR, padB, padL) {
  let x = offsetX;
  let y = offsetY;
  if (h <= canvasH) {
    if (y < padT) y -= y - padT;
    else if (y + h > canvasH - padB) y -= (y + h) - (canvasH - padB);
  }
  if (w <= canvasW) {
    if (x < padL) x -= x - padL;
    else if (x + w > canvasW - padR) x -= (x + w) - (canvasW - padR);
  }
  return { x: x, y: y };
}

/**
 * Export each layer through a transparent scratch document.
 *
 * `doc.exportLayers` renders the document background and is not suitable here, and
 * ambient-path commands are refused by headless sessions. copyToDocument + doc.save
 * on a transparent scratch document keeps the layer's own pixels and effects.
 *
 * @param layers document layers (top-down) to export, in order
 */
async function exportLayerImages(session, layers) {
  let maxW = 0;
  let maxH = 0;
  for (const l of layers) {
    if (l.bounds) {
      if (l.bounds[2] > maxW) maxW = Math.ceil(l.bounds[2]);
      if (l.bounds[3] > maxH) maxH = Math.ceil(l.bounds[3]);
    }
  }
  const size = Math.min(8000, Math.max(2000, maxW + 400, maxH + 400));
  const cx = Math.round(size / 2);
  const cy = Math.round(size / 2);

  const created = await session.request("doc.new", {
    width: size, height: size, mode: "rgb", depth: 8, background: "transparent",
  });
  const workIndex = created.document != null ? created.document : 1;
  const sourceIndex = session.docIndex;
  const images = [];

  try {
    for (const l of layers) {
      let copyId = null;
      try {
        const copied = await session.request("engine.execute", {
          command: "layer.copyToDocument",
          params: { source: sourceIndex, document: workIndex, layers: [l.id], at: [cx, cy], name: "_export" },
        });
        copyId = copied.layers && copied.layers.length ? copied.layers[0] : null;
        if (copyId == null) throw new Error("复制图层失败");

        const temp = session.uniqueTempPath(".png");
        await session.request("doc.save", { index: workIndex, path: temp, format: "png" });
        let buffer;
        try { buffer = fs.readFileSync(temp); } finally { try { fs.unlinkSync(temp); } catch (e) {} }
        const bbox = await alphaBBox(buffer);
        if (!bbox) {
          images.push({ buffer: null, width: 0, height: 0, name: l.name });
        } else {
          const cropped = await cropBBox(buffer, bbox);
          images.push({ buffer: cropped, width: bbox.width, height: bbox.height, name: l.name });
        }
      } finally {
        if (copyId != null) {
          try {
            await session.request("doc.select", { index: workIndex });
            await session.request("engine.execute", { command: "layer.select", params: { layer: copyId } });
            await session.request("engine.execute", { command: "layer.delete", params: {} });
          } catch (e) {}
        }
      }
    }
  } finally {
    try { await session.request("doc.select", { index: sourceIndex }); } catch (e) {}
    try { await session.request("doc.close", { index: workIndex }); } catch (e) {}
  }
  return images;
}

function extFor(format) {
  return format === "jpg" ? ".jpg" : ".png";
}

/**
 * Unified canvas export: one image per layer, all on the same canvas.
 * @param layers document layers (top-down), used to map layerId -> image order
 */
async function exportUnified(session, layers, config, outputDir) {
  const images = await exportLayerImages(session, layers);
  const byId = new Map();
  for (let i = 0; i < layers.length && i < images.length; i++) byId.set(layers[i].id, images[i]);

  let ordered = layers.slice();
  if (config.reversed) ordered = ordered.reverse();

  let maxW = 0;
  let maxH = 0;
  for (const l of ordered) {
    const img = byId.get(l.id);
    if (!img || !img.buffer) continue;
    if (img.width > maxW) maxW = img.width;
    if (img.height > maxH) maxH = img.height;
  }

  const padT = config.paddingTop || 0;
  const padR = config.paddingRight || 0;
  const padB = config.paddingBottom || 0;
  const padL = config.paddingLeft || 0;
  const canvasW = config.sizeMode === "auto" ? maxW + (config.paddingW || 0) + padL + padR : config.exportWidth;
  const canvasH = config.sizeMode === "auto" ? maxH + (config.paddingH || 0) + padT + padB : config.exportHeight;
  if (canvasW <= 0 || canvasH <= 0) throw new Error("画布尺寸无效");

  const startIndex = config.startIndex != null ? config.startIndex : 0;
  const padLen = String(startIndex + ordered.length - 1).length;
  const ext = extFor(config.format);
  const files = [];

  for (let i = 0; i < ordered.length; i++) {
    const img = byId.get(ordered[i].id);
    if (!img || !img.buffer) continue;
    let ox = calcAnchorOffsetX(config.anchor, 0, img.width, canvasW, padL, padR);
    let oy = calcAnchorOffsetY(config.anchor, 0, img.height, canvasH, padT, padB);
    const fitted = fitOffset(ox, oy, img.width, img.height, canvasW, canvasH, padT, padR, padB, padL);
    const buffer = await placeOnCanvas(img.buffer, img.width, img.height, canvasW, canvasH, fitted.x, fitted.y, config.format);
    const filename = (config.prefix || "") + padZero(startIndex + i, padLen) + ext;
    const filePath = path.join(outputDir, filename);
    fs.writeFileSync(filePath, buffer);
    files.push(filePath);
  }
  return { total: files.length, maxWidth: maxW, maxHeight: maxH, finalWidth: canvasW, finalHeight: canvasH, outputDir: outputDir, files: files };
}

/**
 * Free export: each layer keeps its own size plus four-side padding.
 * `config.layers` carries the user-edited names and export order.
 */
async function exportFree(session, documentLayers, config, outputDir) {
  const images = await exportLayerImages(session, documentLayers);
  const byId = new Map();
  for (let i = 0; i < documentLayers.length && i < images.length; i++) byId.set(documentLayers[i].id, images[i]);

  let list = (config.layers || []).slice();
  if (config.reversed) list.reverse();

  const ext = extFor(config.format);
  const files = [];
  for (const item of list) {
    const img = byId.get(item.layerId);
    if (!img || !img.buffer) continue;
    const canvasW = img.width + (config.paddingLeft || 0) + (config.paddingRight || 0);
    const canvasH = img.height + (config.paddingTop || 0) + (config.paddingBottom || 0);
    const buffer = await placeOnCanvas(
      img.buffer, img.width, img.height, canvasW, canvasH,
      config.paddingLeft || 0, config.paddingTop || 0, config.format
    );
    const filePath = path.join(outputDir, item.exportFileName + ext);
    fs.writeFileSync(filePath, buffer);
    files.push(filePath);
  }
  return { total: files.length, outputDir: outputDir, files: files };
}

module.exports = {
  calcAnchorOffsetX,
  calcAnchorOffsetY,
  fitOffset,
  exportLayerImages,
  exportUnified,
  exportFree,
};
