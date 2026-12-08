/**
 * exportMath.ts - 纯计算（无 PS DOM 依赖）
 *
 * 同时被 ExtendScript 宿主（ES3）与 PhotoCraft 主进程（Node）使用，
 * 保证两种宿主下的画布尺寸、锚点、分轴对齐和文件名规则一致。
 * 禁止在此文件引用 app / Document / Layer 等宿主对象。
 */

/**
 * 某一轴是否参与统一画布：缺省（undefined）= 参与，只有显式 false 才裁剪
 */
export function isUnifyAxis(value: any): boolean {
  return value !== false;
}

/**
 * 水平锚点偏移计算
 */
export function calcAnchorOffsetX(
  anchor: string,
  boundsX: number,
  textWidth: number,
  canvasWidth: number,
  padL?: number,
  padR?: number
): number {
  var textLeft = boundsX;
  var textCenter = boundsX + textWidth / 2;
  var textRight = boundsX + textWidth;

  if (padL == null) { padL = 0; }
  if (padR == null) { padR = 0; }

  if (
    anchor === "top-left" ||
    anchor === "middle-left" ||
    anchor === "bottom-left"
  ) {
    return -textLeft + padL;
  } else if (
    anchor === "top-center" ||
    anchor === "middle-center" ||
    anchor === "bottom-center"
  ) {
    return canvasWidth / 2 - textCenter;
  } else {
    return canvasWidth - textRight - padR;
  }
}

/**
 * 垂直锚点偏移计算
 */
export function calcAnchorOffsetY(
  anchor: string,
  boundsY: number,
  textHeight: number,
  canvasHeight: number,
  padT?: number,
  padB?: number
): number {
  var textTop = boundsY;
  var textMiddle = boundsY + textHeight / 2;
  var textBottom = boundsY + textHeight;

  if (padT == null) { padT = 0; }
  if (padB == null) { padB = 0; }

  if (
    anchor === "top-left" ||
    anchor === "top-center" ||
    anchor === "top-right"
  ) {
    return -textTop + padT;
  } else if (
    anchor === "middle-left" ||
    anchor === "middle-center" ||
    anchor === "middle-right"
  ) {
    return canvasHeight / 2 - textMiddle;
  } else {
    return canvasHeight - textBottom - padB;
  }
}

/**
 * 对锚点偏移做边距钳制
 */
export function clampAnchorOffset(
  offset: number,
  contentSize: number,
  canvasSize: number,
  padStart: number,
  padEnd: number
): number {
  var boxSize = contentSize;
  if (Math.ceil(contentSize) >= canvasSize) {
    boxSize = Math.ceil(contentSize);
  }
  var maxOffset = canvasSize - boxSize - padEnd;
  if (maxOffset < padStart) {
    return padStart;
  }
  var result = offset;
  if (result < padStart) {
    result = padStart;
  }
  if (result > maxOffset) {
    result = maxOffset;
  }
  return result;
}

/**
 * 计算某一轴的画布尺寸
 */
export function calcAxisCanvasSize(
  contentSize: number,
  unifiedSize: number,
  isUnified: boolean,
  padding: number,
  padStart: number,
  padEnd: number
): number {
  if (isUnified) {
    if (unifiedSize > 0) {
      return unifiedSize;
    }
    return 0;
  }
  return Math.ceil(contentSize) + padding + padStart + padEnd;
}

/**
 * 由两次墨迹右边界求排版字宽之和
 */
export function calcAdvanceWidth(inkRightWithSuffix: number, inkRightSuffix: number): number {
  var advance = inkRightWithSuffix - inkRightSuffix;
  if (!(advance > 0)) {
    return 0;
  }
  return advance;
}

/**
 * 从一组墨迹框里挑「众数框」作为整组纵向定位参考
 */
export function pickModeInkFrame(boxes: any[]): any {
  var keys: string[] = [];
  var counts: number[] = [];
  var firsts: any[] = [];
  var i: number;
  var j: number;

  for (i = 0; i < boxes.length; i++) {
    var box = boxes[i];
    if (!box || !(box.height > 0)) {
      continue;
    }
    var key = Math.round(box.y) + ":" + Math.round(box.height);
    var found = -1;
    for (j = 0; j < keys.length; j++) {
      if (keys[j] === key) {
        found = j;
        break;
      }
    }
    if (found < 0) {
      keys.push(key);
      counts.push(1);
      firsts.push(box);
    } else {
      counts[found] = counts[found] + 1;
    }
  }

  var best = -1;
  var bestCount = 0;
  for (i = 0; i < counts.length; i++) {
    if (counts[i] > bestCount) {
      bestCount = counts[i];
      best = i;
    } else if (counts[i] === bestCount && best >= 0 && firsts[i].height < firsts[best].height) {
      best = i;
    }
  }

  if (best < 0 || bestCount < 2) {
    return null;
  }
  return { top: firsts[best].y, height: firsts[best].height };
}

/**
 * 横向锚点是否需要参考宽（居中/右侧需要字宽）
 */
export function anchorNeedsWidthReference(anchor: string): boolean {
  if (anchor === "top-center" || anchor === "middle-center" || anchor === "bottom-center") {
    return true;
  }
  if (anchor === "top-right" || anchor === "middle-right" || anchor === "bottom-right") {
    return true;
  }
  return false;
}

/**
 * 挑出参与统一高的项对应的墨迹框
 */
export function pickUnifiedHeightBoxes(items: any[], boxes: any[]): any[] {
  var out: any[] = [];
  for (var i = 0; i < items.length; i++) {
    if (i < boxes.length && isUnifyAxis(items[i].unifyHeight)) {
      out.push(boxes[i]);
    }
  }
  return out;
}

/**
 * 文件名特殊字符处理
 */
export function sanitizeFilenameChar(ch: string): string {
  if (ch === ":") return "-";
  if (ch === "/") return "_";
  if (ch === "\\") return "_";
  if (ch === "*") return "_";
  if (ch === "?") return "_";
  if (ch === "\"") return "_";
  if (ch === "<") return "_";
  if (ch === ">") return "_";
  if (ch === "|") return "_";
  return ch;
}

/**
 * 对完整字符串逐字符 sanitize
 */
export function sanitizeFilename(name: string): string {
  var result = "";
  for (var i = 0; i < name.length; i++) {
    result += sanitizeFilenameChar(name.charAt(i));
  }
  return result;
}

/**
 * 零填充序号
 */
export function padZero(num: number, len: number): string {
  var s = String(num);
  while (s.length < len) {
    s = "0" + s;
  }
  return s;
}
