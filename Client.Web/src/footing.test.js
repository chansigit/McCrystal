import test from "node:test";
import assert from "node:assert/strict";
import { cutAt, footing } from "./footing.js";
import { isOpenGround } from "./ground.js";
import { FOOTING_ART, GROUND_KINDS } from "./footing-art.js";

const library = "Map/WemadeMir2/Objects";
const [strip, found] = FOOTING_ART[library].split(" ")[0].split(":"), kind = found.split("=")[0];
const map = (tile, middle = -1) => ({ width: 6, height: 40, libraries: ["Map/WemadeMir2/Tiles"],
  cells: Array.from({ length: 240 }, () => [0, tile, 0, middle, 0, -1]) });

test("the foot of a strip goes only where the same ground lies under it", () => {
  const same = GROUND_KINDS[kind].find((tile) => isOpenGround("Map/WemadeMir2/Tiles", tile));
  assert.ok(footing(map(same), library, +strip, 2, 30, 999));
  assert.equal(footing(map(-1), library, +strip, 2, 30, 999), null);
  assert.equal(footing(map(same, 5), library, +strip, 2, 30, 999), null);
  assert.equal(footing(map(same), "Map/WemadeMir2/Tiles", +strip, 2, 30, 999), null);
});

test("a foot ends softly, and columns without one are left alone", () => {
  assert.equal(cutAt([20, 20], 4, 1), 1);
  assert.ok(cutAt([20, 20], 4, 15) > 0 && cutAt([20, 20], 4, 15) < 1);
  assert.equal(cutAt([20, 20], 4, 21), 0);
  assert.equal(cutAt([0, 0, 20], 2, 1), 0);
});
