import test from "node:test";
import assert from "node:assert/strict";
import { isShore, isWetTile } from "./water.js";

test("rivers, seas and shallows are water, their neighbours in the library are not", () => {
  const tiles = "Map/WemadeMir2/Tiles";
  for (const index of [1800, 1823, 3000, 3004, 6230]) assert.equal(isWetTile(tiles, index), true);
  for (const index of [390, 1799, 1824, 2999, 3024, 2550]) assert.equal(isWetTile(tiles, index), false);
  assert.equal(isWetTile("Map/WemadeMir2/Smtiles", 1800), false);
});

test("a river bank goes with the ground; a tree and a house do not", () => {
  const objects = "Map/WemadeMir2/Objects";
  for (const index of [107, 3014, 3036]) assert.equal(isShore(objects, index), true);
  for (const index of [1380, 2723]) assert.equal(isShore(objects, index), false);
});
