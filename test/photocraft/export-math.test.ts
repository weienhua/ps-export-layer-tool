import test from "node:test";
import assert from "node:assert/strict";
import {
  calcAnchorOffsetX,
  calcAnchorOffsetY,
  calcAxisCanvasSize,
  clampAnchorOffset,
  isUnifyAxis,
  padZero,
  pickModeInkFrame,
  sanitizeFilename,
} from "../../src/jsx/modules/exportMath";

test("anchor offsets follow the 9-point grid", () => {
  assert.equal(calcAnchorOffsetX("top-left", 10, 100, 300, 5, 7), -5);
  assert.equal(calcAnchorOffsetX("middle-center", 10, 100, 300, 5, 7), 90);
  assert.equal(calcAnchorOffsetX("bottom-right", 10, 100, 300, 5, 7), 183);
  assert.equal(calcAnchorOffsetY("top-center", 20, 50, 200, 3, 4), -17);
  assert.equal(calcAnchorOffsetY("middle-center", 20, 50, 200, 3, 4), 55);
  assert.equal(calcAnchorOffsetY("bottom-right", 20, 50, 200, 3, 4), 126);
});

test("clamp only constrains when the content does not fit", () => {
  assert.equal(clampAnchorOffset(-20, 100, 300, 5, 5), 5);
  assert.equal(clampAnchorOffset(0, 100, 300, 5, 5), 5);
  assert.equal(clampAnchorOffset(999, 100, 300, 5, 5), 195);
  assert.equal(clampAnchorOffset(999, 300, 300, 5, 5), 5);
});

test("axis canvas size handles unified and trimmed axes", () => {
  assert.equal(calcAxisCanvasSize(120.4, 200, true, 10, 2, 3), 200);
  assert.equal(calcAxisCanvasSize(120.4, 0, false, 10, 2, 3), 136);
  assert.equal(calcAxisCanvasSize(120.4, 0, true, 10, 2, 3), 0);
  assert.equal(isUnifyAxis(undefined), true);
  assert.equal(isUnifyAxis(false), false);
});

test("mode ink frame picks the most common box, then the shorter one", () => {
  assert.deepEqual(
    pickModeInkFrame([
      { y: 10, height: 20 },
      { y: 20, height: 30 },
      { y: 20, height: 30 },
    ]),
    { top: 20, height: 30 }
  );
  assert.equal(pickModeInkFrame([{ y: 1, height: 2 }]), null);
});

test("filename and serial helpers", () => {
  assert.equal(sanitizeFilename('a:b/c\\d*e?f"g<h>i|j'), "a-b_c_d_e_f_g_h_i_j");
  assert.equal(padZero(7, 3), "007");
});
