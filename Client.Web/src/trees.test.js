import test from "node:test";
import assert from "node:assert/strict";
import { KINDS, chance, covers, findTrees, plantTree, sway, treeStrip } from "./trees.js";

const [maple] = KINDS;
const lay = (x, y, skip = [], slip = {}) => maple.offsets.map((o, i) =>
  ({ x: x + i - 4, y: y + o + (slip[i] || 0), index: maple.first + i })).filter((_, i) => !skip.includes(i));

test("only a tree's own strips are taken for it", () => {
  assert.equal(treeStrip("Map/WemadeMir2/Objects", 1380).strip, 4);
  assert.equal(treeStrip("Map/WemadeMir2/Objects", 1385), undefined);
  assert.equal(treeStrip("Map/WemadeMir2/Objects2", 1380), undefined);
});

test("strips are put back together, whichever comes first", () => {
  for (const strips of [lay(50, 60), lay(50, 60).reverse()]) {
    const trees = findTrees(strips);
    assert.equal(trees.length, 1);
    assert.deepEqual([trees[0].x, trees[0].y, trees[0].strips.length], [50, 60, 9]);
  }
});

test("neighbours do not swap strips", () => {
  const trees = findTrees([...lay(50, 60), ...lay(52, 61), ...lay(50, 64)]);
  assert.deepEqual(trees.map((t) => `${t.x},${t.y}`).sort(), ["50,60", "50,64", "52,61"]);
  assert.ok(trees.every((t) => t.strips.length === 9));
});

test("a tree out of line or short of strips is still one; a lone strip is not", () => {
  assert.equal(findTrees(lay(50, 60, [], { 7: 1 }))[0].strips.length, 9);
  assert.equal(findTrees(lay(50, 60, [0, 1, 8]))[0].strips.length, 6);
  assert.equal(findTrees(lay(50, 60).slice(0, 2)).length, 0);
});

test("a place always grows the same tree, and places differ", () => {
  const plant = (x, y) => plantTree({ kind: maple, x, y });
  assert.deepEqual(plant(10, 20), plant(10, 20));
  const arts = new Set(Array.from({ length: 60 }, (_, i) => plant(i * 3, i * 7).art));
  assert.deepEqual([...arts].sort(), ["maple-1", "maple-2", "maple-3"]);
  for (let i = 0; i < 500; i++) assert.ok(chance(i, i * 31) >= 0 && chance(i, i * 31) < 1);
});

test("the foot stands still and the top moves a little", () => {
  const tree = plantTree({ kind: maple, x: 10, y: 20 });
  let most = 0;
  for (let t = 0; t < 60000; t += 100) {
    assert.ok(sway(t, tree, 0, 0.5).every((v) => Math.abs(v) < 1e-9));
    most = Math.max(most, Math.abs(sway(t, tree, 1, 0.5)[0]));
  }
  assert.ok(most > 2 && most < 7, String(most));
});

test("a crown hides who stands behind it, not who stands in front or beside", () => {
  const tree = { x: 100, y: 400 }, rect = { x: 0, y: 0, width: 200, height: 390 };
  assert.equal(covers(tree, rect, { x: 100, y: 200 }), true);
  assert.equal(covers(tree, rect, { x: 100, y: 420 }), false);
  assert.equal(covers(tree, rect, { x: 5, y: 5 }), false);
});
