import test from "node:test";
import assert from "node:assert/strict";
import { computeTextLayout, workCanvasSize } from "../../photocraft/core/text-layout";
import type { BatchExportConfig } from "../../src/types";

function config(overrides: Partial<BatchExportConfig> = {}): BatchExportConfig {
  return {
    items: [],
    prefix: "",
    format: "png",
    sizeMode: "auto",
    exportWidth: 0,
    exportHeight: 0,
    paddingW: 10,
    paddingH: 10,
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    anchor: "middle-center",
    outputDir: "/tmp/out",
    fontName: "Inter",
    fontStyle: "",
    fontScriptName: "",
    fontSize: 100,
    colorHex: "#fff",
    syntheticBold: false,
    syntheticItalic: false,
    horizontalScale: 100,
    verticalScale: 100,
    autoLeading: true,
    lineHeight: -1,
    antiAlias: "antiAliasSmooth",
    opacity: 255,
    alignModeX: "ink",
    alignModeY: "layout",
    ...overrides,
  };
}

test("text layout unifies both axes by default", () => {
  const rendered = [
    { item: { text: "A" }, text: "A", ink: { x: 0, y: 0, w: 100, h: 120 }, layoutWidth: 110, multiline: false },
    { item: { text: "周" }, text: "周", ink: { x: 0, y: 0, w: 120, h: 120 }, layoutWidth: 120, multiline: false },
  ];
  const layout = computeTextLayout(config(), rendered, "Point");
  assert.equal(layout.maxW, 120);
  assert.equal(layout.maxH, 120);
  assert.equal(layout.unifiedWCount, 2);
  assert.equal(layout.unifiedHCount, 2);
  assert.equal(layout.plans[0]?.canvasW, 130);
  assert.equal(layout.plans[0]?.canvasH, 130);
});

test("text layout trims an axis when unifyWidth is false", () => {
  const rendered = [
    { item: { text: "A", unifyWidth: false }, text: "A", ink: { x: 0, y: 0, w: 100, h: 120 }, layoutWidth: 100, multiline: false },
    { item: { text: "B" }, text: "B", ink: { x: 0, y: 0, w: 80, h: 120 }, layoutWidth: 80, multiline: false },
  ];
  const layout = computeTextLayout(config(), rendered, "Point");
  assert.equal(layout.unifiedWCount, 1);
  assert.equal(layout.plans[0]?.canvasW, 100 + 10);
});

test("multiline text falls back to ink for horizontal layout", () => {
  const rendered = [
    { item: { text: "A\nB" }, text: "A\nB", ink: { x: 0, y: 0, w: 100, h: 120 }, layoutWidth: 100, multiline: true },
  ];
  const layout = computeTextLayout(config({ alignModeX: "layout" }), rendered, "Point");
  assert.equal(layout.layoutXEffective, false);
  assert.match(layout.alignFallback, /multiline/);
});

test("work canvas grows with font size and longest item", () => {
  const small = workCanvasSize(12, [{ text: "A" }], 0);
  const large = workCanvasSize(400, [{ text: "A" }], 0);
  const long = workCanvasSize(200, [{ text: "A".repeat(50) }], 0);
  assert.ok(large > small);
  assert.ok(long > large);
});
