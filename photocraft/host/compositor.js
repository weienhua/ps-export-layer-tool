/**
 * Image composition helpers (sharp) — canvas offsets and PNG/JPG encoding.
 */
const sharp = require("sharp");

function background() {
  return { r: 0, g: 0, b: 0, alpha: 0 };
}

async function placeOnCanvas(contentBuffer, contentWidth, contentHeight, canvasWidth, canvasHeight, left, top, format) {
  let buf = contentBuffer;
  let srcLeft = 0;
  let srcTop = 0;
  let dstLeft = Math.round(left);
  let dstTop = Math.round(top);

  if (dstLeft < 0) { srcLeft = -dstLeft; dstLeft = 0; }
  if (dstTop < 0) { srcTop = -dstTop; dstTop = 0; }
  let w = contentWidth - srcLeft;
  let h = contentHeight - srcTop;
  if (dstLeft + w > canvasWidth) w = canvasWidth - dstLeft;
  if (dstTop + h > canvasHeight) h = canvasHeight - dstTop;
  if (w <= 0 || h <= 0) {
    w = 0; h = 0;
  } else if (srcLeft > 0 || srcTop > 0 || w !== contentWidth || h !== contentHeight) {
    buf = await sharp(contentBuffer).extract({ left: srcLeft, top: srcTop, width: w, height: h }).png().toBuffer();
  }

  let canvas = sharp({ create: { width: canvasWidth, height: canvasHeight, channels: 4, background: background() } });
  if (w > 0 && h > 0) {
    canvas = canvas.composite([{ input: buf, left: dstLeft, top: dstTop }]);
  }
  if (format === "jpg") {
    return canvas.flatten({ background: "#ffffff" }).jpeg({ quality: 95 }).toBuffer();
  }
  return canvas.png().toBuffer();
}

async function pngSize(buffer) {
  const meta = await sharp(buffer).metadata();
  return { width: meta.width, height: meta.height };
}

/**
 * Bounding box of pixels whose alpha is above the threshold.
 */
async function alphaBBox(buffer, threshold) {
  const th = threshold == null ? 8 : threshold;
  const raw = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const data = raw.data;
  const width = raw.info.width;
  const height = raw.info.height;
  const channels = raw.info.channels;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * channels;
    for (let x = 0; x < width; x++) {
      if (data[row + x * channels + 3] > th) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

async function cropBBox(buffer, bbox) {
  return sharp(buffer).extract(bbox).png().toBuffer();
}

module.exports = { placeOnCanvas, pngSize, alphaBBox, cropBBox };
