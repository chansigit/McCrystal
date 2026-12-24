import test from "node:test";
import assert from "node:assert/strict";
import { waterCells, hull } from "./sailing.js";

test("water is a closed cell over a sea tile, and the tile is on the even cell", () => {
  const cell = (tile, blocked, library = 0) => [library, tile, 0, 0, 0, 0, blocked];
  const cells = [cell(1800, 1), cell(-1, 1), cell(5, 1), cell(-1, 1), cell(-1, 1), cell(-1, 0), cell(-1, 1), cell(-1, 0)];
  assert.deepEqual([...waterCells({ width: 4, height: 2, cells })], [1, 1, 0, 0, 1, 0, 0, 0]);
  assert.equal(waterCells({ width: 1, height: 1, cells: [cell(1800, 0)] }), null);
  assert.equal(waterCells({ width: 1, height: 1, cells: [cell(3004, 1, 9)] }), null);
});
test("the bow points the way the boat faces", () => {
  const bow = (direction) => hull(direction)[0];
  assert.ok(bow(0).y < -40 && Math.abs(bow(0).x) < 1e-9);
  assert.ok(bow(2).x > 60 && Math.abs(bow(2).y) < 1e-9);
  assert.ok(bow(5).x < 0 && bow(5).y > 0);
});
