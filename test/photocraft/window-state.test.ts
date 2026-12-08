import { test } from "node:test";
import assert from "node:assert/strict";
import { restoreWindowBounds } from "../../photocraft/core/window-state";

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
test("new windows fit two preset columns and dock to the primary work area", () => {
  assert.deepEqual(restoreWindowBounds(null, [primary]), {x:1552,y:0,width:368,height:1040});
});
test("restores saved position and size on a negative-coordinate secondary monitor", () => {
  const saved = {x:-1200,y:100,width:420,height:700};
  assert.deepEqual(restoreWindowBounds(saved, [primary,{x:-1600,y:0,width:1600,height:900}]), saved);
});
test("removed monitors and oversized windows are constrained to the remaining work area", () => {
  assert.deepEqual(restoreWindowBounds({x:3000,y:1500,width:2500,height:2000}, [primary]), primary);
});
test("old narrow windows and invalid state recover to usable bounds", () => {
  assert.equal(restoreWindowBounds({x:0,y:0,width:240,height:700}, [primary]).width, 240);
  assert.deepEqual(restoreWindowBounds({x:0,y:0,width:30,height:40}, [primary]), {x:0,y:0,width:75,height:75});
  assert.deepEqual(restoreWindowBounds({x:"bad",y:0,width:400,height:700}, [primary]), restoreWindowBounds(null,[primary]));
});
