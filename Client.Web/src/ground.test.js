import test from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { goesWithOpenGround, isRoughGround, isBank, isOpenGround } from "./ground.js";
import { isShore, isWetTile } from "./water.js";

const TILES = "Map/WemadeMir2/Tiles";

test("grass, sand and earth are open ground; paving, rock, water and floors are not", () => {
  for (const index of [0, 250, 350, 950, 1000, 1050, 1454, 2150, 2300, 2350, 2500]) assert.ok(isOpenGround(TILES, index), `${index}`);
  for (const index of [1800, 1900, 1950, 2000, 2400, 2550, 2850, 2950, 3000, 3050, 3100, 5080, 6150])
    assert.ok(!isOpenGround(TILES, index), `${index}`);
  assert.ok(isOpenGround("Map/WemadeMir2/Smtiles", 5));
  assert.ok(!isOpenGround("Map/WemadeMir2/Objects", 250));
});

test("no tile is both open ground and water", () => {
  for (let index = 0; index < 8000; index++) assert.ok(!(isOpenGround(TILES, index) && isWetTile(TILES, index)), `${index}`);
});

test("river banks are flat pieces of shore; walls, cliffs and jetties are not", () => {
  const OBJECTS = "Map/WemadeMir2/Objects";
  for (const index of [62, 738, 818, 913, 1010, 3015, 3055]) assert.ok(isBank(OBJECTS, index) && isShore(OBJECTS, index), `${index}`);
  for (const index of [94, 142, 195, 560, 701, 717, 773, 7006, 8200]) assert.ok(!isBank(OBJECTS, index), `${index}`);
  assert.ok(!isBank("Map/WemadeMir2/Objects5", 740));
});

test("the pictures the shaders ask for are there", async () => {
  for (const name of ["grass", "sand", "earth", "stone"]) await access(new URL(`../wwwroot/ground/${name}.webp`, import.meta.url));
});

test("cracked earth is rough ground, and goes with the open ground", () => {
  const tiles = "Map/WemadeMir2/Tiles";
  assert.ok(isRoughGround(tiles, 2050) && goesWithOpenGround(tiles, 2050) && !isOpenGround(tiles, 2050));
  assert.ok(!isRoughGround(tiles, 0) && !isRoughGround("Map/WemadeMir2/Objects", 2050));
});
