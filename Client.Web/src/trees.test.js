import test from "node:test";
import assert from "node:assert/strict";
import { putBehind, KINDS, chance, findTrees, plantTree, treeStrip } from "./trees.js";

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
  assert.deepEqual([...arts].sort(), maple.variants.map((n) => `maple-${n}`));
  for (let i = 0; i < 500; i++) assert.ok(chance(i, i * 31) >= 0 && chance(i, i * 31) < 1);
});

test("each of the seven kinds is found in its own strips, side by side with the others", () => {
  assert.equal(KINDS.length, 7);
  const forest = KINDS.flatMap((kind, k) => kind.offsets.map((o, i) =>
    ({ x: 40 + k * 3 + i - (kind.offsets.length >> 1), y: 50 + k + o - kind.offsets[kind.offsets.length >> 1], index: kind.first + i })));
  assert.equal(new Set(forest.map((s) => s.index)).size, forest.length); // no strip belongs to two kinds
  const trees = findTrees(forest);
  assert.deepEqual(trees.map((t) => `${t.kind.name}:${t.x},${t.y}`).sort(), KINDS.map((kind, k) => `${kind.name}:${40 + k * 3},${50 + k}`).sort());
});

test("every picture a tree may ask for is there", async () => {
  const { readFile, access } = await import("node:fs/promises");
  const folder = new URL("../wwwroot/trees/", import.meta.url);
  const art = JSON.parse(await readFile(new URL("trees.json", folder)));
  const wanted = KINDS.flatMap((kind) => kind.variants.map((n) => `${kind.name}-${n}`));
  assert.deepEqual(Object.keys(art).sort(), wanted.sort());
  for (const name of wanted) for (const file of [name, `${name}-shadow`]) await access(new URL(`${file}.webp`, folder));
});

test("a cliff that a tree's strips were in front of goes behind the whole tree", () => {
  const strips = [{ x: 10, y: 20 }, { x: 11, y: 21 }], tree = { y: 15 * 32 };
  const thing = (x, y) => ({ x, y, z: y * 32 + 31 });
  const cliff = thing(10, 18), beside = thing(12, 21), front = thing(11, 24), far = thing(10, 5), z = far.z, before = front.z;
  putBehind(tree, strips, [cliff, beside, front, far, { tree: {}, x: 10, y: 18, z: 999 }]);
  assert.ok(cliff.z < tree.y);
  assert.ok(beside.z < tree.y);   // under a crown wider than the old one
  assert.ok(cliff.z < beside.z);  // and they keep their order
  assert.equal(front.z, before);
  assert.equal(far.z, z);
});
