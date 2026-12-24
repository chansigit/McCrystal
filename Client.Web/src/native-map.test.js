import test from "node:test";
import assert from "node:assert/strict";
import { radarRect, fitMap, exitGroups, placeLabels } from "./native-map.js";
test("Native radar crops around the player, not a whole-map collision mask", () => {
  assert.deepEqual(radarRect({ width: 1050, height: 700 }, { width: 700, height: 700 }, { X: 350, Y: 350 }),
    { x: 465, y: 296, width: 120, height: 108 });
});
test("Radar clamps to map edges and handles resources smaller than its viewport", () => {
  assert.deepEqual(radarRect({ width: 1050, height: 700 }, { width: 700, height: 700 }, { X: 699, Y: 699 }),
    { x: 930, y: 592, width: 120, height: 108 });
  assert.deepEqual(radarRect({ width: 60, height: 54 }, { width: 40, height: 54 }, { X: 0, Y: 0 }),
    { x: 0, y: 0, width: 60, height: 54 });
});
test("A finer picture shows the same cells around the player", () => {
  assert.deepEqual(radarRect({ width: 400, height: 200 }, { width: 100, height: 200 }, { X: 50, Y: 100 }),
    { x: 40, y: 46, width: 320, height: 108 });
});
test("Global map retains resource proportions and centers in the canvas", () => {
  assert.deepEqual(fitMap({ width: 200, height: 100 }, 400, 400), { x: 0, y: 100, width: 400, height: 200, scale: 2 });
});
test("Cells side by side that lead to one map are one exit, and far ones are not", () => {
  const to = (Destination, Title, X, Y) => ({ Destination, Title, Location: { X, Y } });
  const groups = exitGroups([to(4, "毒蛇山谷", 272, 751), to(4, "毒蛇山谷", 300, 751), to(4, "毒蛇山谷", 511, 775), to(9, "商店", 273, 751),
    to(4, "毒蛇山谷", 280, 751), to(4, "毒蛇山谷", 290, 751)]);
  assert.deepEqual(groups.map((g) => [g.title, g.cells.length]), [["毒蛇山谷", 4], ["毒蛇山谷", 1], ["商店", 1]]);
  assert.ok(groups[0].cells.includes(groups[0].location));
  assert.deepEqual(exitGroups(undefined), []);
});
test("Exit names in a crowded town do not cover each other or leave the map", () => {
  const labels = placeLabels([...Array(30).keys()].map((i) => ({ x: 200 + i % 6 * 8, y: 200 + Math.floor(i / 6) * 8, width: 40 })), { width: 740, height: 500 }, 15);
  for (const a of labels) {
    assert.ok(a.left >= 0 && a.top >= 0 && a.left + a.width <= 740 && a.top + 15 <= 500);
    for (const b of labels) assert.ok(a.left >= b.x + 4 || a.left + a.width <= b.x - 4 || a.top >= b.y + 4 || a.top + 15 <= b.y - 4);
    for (const b of labels) if (a !== b)
      assert.ok(a.left >= b.left + b.width || b.left >= a.left + a.width || a.top >= b.top + 15 || b.top >= a.top + 15);
  }
});
