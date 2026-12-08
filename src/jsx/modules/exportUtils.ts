/**
 * exportUtils.ts - 导出通用工具函数
 * 提供跨文档复制、画布裁剪、图层平移、锚点计算等基础操作
 *
 * 所有 ps-api 类统一从 index.ts 导入，避免多路径引用导致的模块冲突
 */

import { Document } from "../ps-api/src/index";
import { Layer } from "../ps-api/src/index";

/**
 * 跨文档复制源图层到目标文档，返回复制后的图层
 */
export function duplicateSourceLayer(
  srcDoc: any,
  srcLayerId: number,
  targetDocName: string
): any {
  // 切换到源文档
  app.activeDocument = srcDoc;

  // 选中源图层
  var selectDesc = new ActionDescriptor();
  var selectRef = new ActionReference();
  selectRef.putIdentifier(charIDToTypeID("Lyr "), srcLayerId);
  selectDesc.putReference(charIDToTypeID("null"), selectRef);
  selectDesc.putBoolean(charIDToTypeID("MkVs"), false);
  executeAction(charIDToTypeID("slct"), selectDesc, DialogModes.NO);

  // 复制到目标文档
  var dupDesc = new ActionDescriptor();
  var dupRef = new ActionReference();
  dupRef.putEnumerated(
    stringIDToTypeID("layer"),
    stringIDToTypeID("ordinal"),
    stringIDToTypeID("targetEnum")
  );
  dupDesc.putReference(stringIDToTypeID("null"), dupRef);
  var dstRef = new ActionReference();
  dstRef.putName(stringIDToTypeID("document"), targetDocName);
  dupDesc.putReference(stringIDToTypeID("to"), dstRef);
  dupDesc.putInteger(stringIDToTypeID("version"), 5);
  executeAction(stringIDToTypeID("duplicate"), dupDesc, DialogModes.NO);

  // 切回目标文档，获取复制后的图层（调用方可用 getLayerId 读取其 id）
  var targetDoc = app.documents.getByName(targetDocName);
  app.activeDocument = targetDoc;
  return Layer.getSelectedLayers()[0];
}

/**
 * 文档内复制图层（按 ID 选中后复制），返回复制后的图层
 * 复制完成后选中新图层（调用方可直接对 activeLayer 操作），并确保其可见（模板层已被隐藏）
 */
export function duplicateLayer(layerId: number): any {
  // 复制并按 ID 取回副本（走 duplicateLayerById：用 DOM activeLayer 解析复制出的图层，
  // 不用 Layer.getSelectedLayers()——其 targetLayersIDs 在连续复制时可能滞后而返回上一个图层，
  // 那样后面的 changeLayerText / 按 ID 删除就会作用到别的图层上，004 实测踩过）
  var dupLayer = new Layer(duplicateLayerById(layerId));
  dupLayer.show();
  return dupLayer;
}

/**
 * 读取当前活动图层 ID（DOM activeLayer；id 是属性不是方法）
 */
function getActiveLayerId(): number {
  return (app.activeDocument.activeLayer as any).id;
}

/**
 * 选中指定 ID 的图层
 */
function selectLayerById(layerId: number): void {
  var selectDesc = new ActionDescriptor();
  var selectRef = new ActionReference();
  selectRef.putIdentifier(charIDToTypeID("Lyr "), layerId);
  selectDesc.putReference(charIDToTypeID("null"), selectRef);
  selectDesc.putBoolean(charIDToTypeID("MkVs"), false);
  executeAction(charIDToTypeID("slct"), selectDesc, DialogModes.NO);
}

/**
 * 原地复制当前选中的图层
 */
function duplicateActiveLayer(): void {
  var dupDesc = new ActionDescriptor();
  var dupRef = new ActionReference();
  dupRef.putEnumerated(
    stringIDToTypeID("layer"),
    stringIDToTypeID("ordinal"),
    stringIDToTypeID("targetEnum")
  );
  dupDesc.putReference(stringIDToTypeID("null"), dupRef);
  dupDesc.putInteger(stringIDToTypeID("version"), 5);
  executeAction(stringIDToTypeID("duplicate"), dupDesc, DialogModes.NO);
}

/**
 * 复制指定 ID 的图层，返回新图层 ID（复制后新图层为选中状态）
 * 避免通过 putIdentifier 叠加引用推断 ID，直接读取文档 activeLayer.id
 */
export function duplicateLayerById(layerId: number): number {
  selectLayerById(layerId);
  duplicateActiveLayer();
  return app.activeDocument.activeLayer.id;
}

/**
 * 查询图层自身的 ID 属性（layer.id 是属性，不是方法）
 */
export function getLayerId(layer: any): number {
  return layer.id;
}

/**
 * 按 ID 读取当前文档中图层的 bounds（含图层效果，不改变选中状态）
 * @param layerId 图层 ID
 * @returns Rect { x, y, width, height }
 */
export function getBoundsById(layerId: number): any {
  var ref = new ActionReference();
  ref.putProperty(charIDToTypeID("Prpr"), stringIDToTypeID("bounds"));
  ref.putIdentifier(charIDToTypeID("Lyr "), layerId);
  var desc = executeActionGet(ref);
  var rect = desc.getObjectValue(stringIDToTypeID("bounds"));
  var left = rect.getUnitDoubleValue(charIDToTypeID("Left"));
  var top = rect.getUnitDoubleValue(charIDToTypeID("Top "));
  var right = rect.getUnitDoubleValue(charIDToTypeID("Rght"));
  var bottom = rect.getUnitDoubleValue(charIDToTypeID("Btom"));
  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * 按 ID 删除当前文档中的图层
 *
 * 重要：PS 的 delete 是「目标图层」语义 —— null 引用为 targetEnum 时会忽略 layerID 列表，
 * 实际删掉的是当前选中的图层（004 实测：未选中目标时会把别的图层删掉）。
 * 因此这里先按 ID 选中再删，既保证删的是指定图层，也不依赖调用方的选中状态。
 */
export function removeLayerById(layerId: number): void {
  selectLayerById(layerId);
  var desc = new ActionDescriptor();
  var ref = new ActionReference();
  ref.putEnumerated(
    stringIDToTypeID("layer"),
    stringIDToTypeID("ordinal"),
    stringIDToTypeID("targetEnum")
  );
  desc.putReference(stringIDToTypeID("null"), ref);
  var idList = new ActionList();
  idList.putInteger(layerId);
  desc.putList(stringIDToTypeID("layerID"), idList);
  executeAction(stringIDToTypeID("delete"), desc, DialogModes.NO);
}

/**
 * 带锚点的 resizeCanvas（ps-api 版本固定居中）
 */
export function resizeCanvasWithAnchor(
  doc: Document,
  width: number,
  height: number,
  hAnchor: number,
  vAnchor: number
): void {
  var c2t = charIDToTypeID;
  var desc = new ActionDescriptor();
  desc.putUnitDouble(c2t("Wdth"), c2t("#Pxl"), width);
  desc.putUnitDouble(c2t("Hght"), c2t("#Pxl"), height);
  desc.putEnumerated(c2t("Hrzn"), c2t("HrzL"), hAnchor);
  desc.putEnumerated(c2t("Vrtc"), c2t("VrtL"), vAnchor);
  executeAction(c2t("CnvS"), desc, DialogModes.NO);
}

/**
 * ActionManager 平移图层
 */
export function translateLayerBy(offsetX: number, offsetY: number): void {
  var c2t = charIDToTypeID;
  var desc = new ActionDescriptor();
  var ref = new ActionReference();
  ref.putEnumerated(c2t("Lyr "), c2t("Ordn"), c2t("Trgt"));
  desc.putReference(c2t("null"), ref);
  var offsetDesc = new ActionDescriptor();
  offsetDesc.putUnitDouble(c2t("Hrzn"), c2t("#Pxl"), offsetX);
  offsetDesc.putUnitDouble(c2t("Vrtc"), c2t("#Pxl"), offsetY);
  desc.putObject(c2t("T   "), c2t("Ofst"), offsetDesc);
  executeAction(c2t("move"), desc, DialogModes.NO);
}

export {
  calcAnchorOffsetX,
  calcAnchorOffsetY,
  clampAnchorOffset,
  calcAxisCanvasSize,
  calcAdvanceWidth,
  pickModeInkFrame,
  anchorNeedsWidthReference,
  pickUnifiedHeightBoxes,
  sanitizeFilenameChar,
  sanitizeFilename,
  padZero,
  isUnifyAxis,
} from "./exportMath";
