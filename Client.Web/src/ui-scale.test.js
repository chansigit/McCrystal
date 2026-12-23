import test from "node:test";
import assert from "node:assert/strict";
import { uiScale, worldTextScale } from "./ui-scale.js";
import { clampPanel } from "./drag.js";

test("panels grow with the window and never outgrow it", () => {
  assert.equal(uiScale(390, 800), 1);
  assert.equal(uiScale(1512, 860), 1.01);
  assert.ok(uiScale(2560, 1330) > 1.5);
  assert.equal(uiScale(2560, 1330, 1.25), 1.25);
  assert.ok(uiScale(1200, 700, 1.75) * 1024 <= 1200 + 5); // a choice too large for the window is held back
  assert.equal(uiScale(800, 600, 1.75), 1); // the narrow layout is left alone
  assert.ok(worldTextScale(1) >= 1.25 && worldTextScale(1.6) > worldTextScale(1));
});
test("a dragged panel keeps its header within reach", () => {
  const panel = { width: 300, height: 400 }, view = { width: 1000, height: 800 };
  assert.deepEqual(clampPanel(100, 50, panel, view), { left: 100, top: 50 });
  assert.deepEqual(clampPanel(-900, -20, panel, view), { left: -260, top: 0 });
  assert.deepEqual(clampPanel(5000, 5000, panel, view), { left: 960, top: 760 });
});
