import test from "node:test";
import assert from "node:assert/strict";
import { mineInterval, holdsPickaxe, mineHitEffect } from "./mining.js";

test("a swing at rock waits as long as the server's own attack speed", () => {
  assert.equal(mineInterval(1), 1386);
  assert.equal(mineInterval(49), 1030); // capped at 370 ms off
});
test("only a pickaxe that still has durability digs, and not from a saddle", () => {
  const user = { Equipment: [{ CurrentDura: 5000 }] }, pickaxe = { CanMine: true };
  assert.equal(holdsPickaxe(user, pickaxe), true);
  assert.equal(holdsPickaxe(user, { CanMine: false }), false);
  assert.equal(holdsPickaxe({ Equipment: [{ CurrentDura: 0 }] }, pickaxe), false);
  assert.equal(holdsPickaxe({ ...user, RidingMount: true }, pickaxe), false);
  assert.equal(holdsPickaxe({ Equipment: [null] }, undefined), false);
});
test("rock flies the way the miner faces", () => {
  assert.deepEqual(mineHitEffect(3), ["Effect", 24, 3, 240]);
});
