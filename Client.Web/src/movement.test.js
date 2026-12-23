import test from "node:test";
import assert from "node:assert/strict";
import { directionTo, movementLength, motionPosition, beginMotion, resetMotion, canPath, MOVE_INTERVAL, worldScale, walkingPath, blockedTurn, singleDetourStep } from "./movement.js";
import PF from "pathfinding";

const from = { X: 10, Y: 10 };
test("Blocked ground input turns once without walking or repeating the same facing", () => {
  assert.equal(blockedTurn(2, 0, []), 2);
  assert.equal(blockedTurn(2, 2, []), null);
  assert.equal(blockedTurn(-1, 0, []), null);
  assert.equal(blockedTurn(2, 0, [{X:11,Y:10}]), null);
});
const straight = [{ X: 11, Y: 10 }, { X: 12, Y: 10 }, { X: 13, Y: 10 }];
test("Left walking queues only one cell, never an entire destination path", () => {
  assert.deepEqual(walkingPath(2, () => straight), [straight[0]]);
});
test("Left walking tries only native facing and adjacent directions around a blocker", () => {
  const tried = [];
  assert.deepEqual(walkingPath(0, direction => {
    tried.push(direction); return direction === 7 ? straight : [];
  }), [straight[0]]);
  assert.deepEqual(tried, [0, 1, 7]);
});
test("Walking on the current tile or into fully blocked neighbours stops", () => {
  assert.deepEqual(walkingPath(-1, () => { throw new Error("Unexpected path request"); }), []);
  assert.deepEqual(walkingPath(0, () => []), []);
});
test("A blocked click takes only the first routed detour step", () => {
  assert.deepEqual(singleDetourStep([], [{X: 10, Y: 11}, {X: 11, Y: 11}]), [{X: 10, Y: 11}]);
  assert.deepEqual(singleDetourStep([{X: 11, Y: 10}], [{X: 10, Y: 11}]), [{X: 11, Y: 10}]);
  assert.deepEqual(singleDetourStep([], []), []);
});
test("Running covers twice the walking distance over the same interpolation interval", () => {
  const walk = { Location: { X: 0, Y: 0 } }, run = { Location: { X: 0, Y: 0 } };
  beginMotion(walk, { X: 1, Y: 0 }, 100);
  beginMotion(run, { X: 2, Y: 0 }, 100);
  for (const time of [200, 400, 600, 746])
    assert.equal(motionPosition(run, time).X, 2 * motionPosition(walk, time).X);
});
test("Map changes snap to the new location and clear old movement/action animation", () => {
  const actor = { Location: { X: 328, Y: 328 }, from: { X: 327, Y: 328 }, movedAt: 10, running: true, attackStartedAt: 1000, castUntil: 1000 };
  resetMotion(actor, { X: 51, Y: 64 }, 3);
  assert.deepEqual(motionPosition(actor, 200), { X: 51, Y: 64, moving: false });
  assert.equal(actor.running, false);
  assert.equal(actor.Direction, 3);
  assert.equal(actor.attackStartedAt, null);
});
test("Pathfinding rejects old-map coordinates and unavailable grids during transfer", () => {
  const grid = new PF.Grid(100, 100);
  assert.equal(canPath(grid, { X: 328, Y: 328 }, { X: 51, Y: 64 }), false);
  assert.equal(canPath(null, { X: 51, Y: 64 }, { X: 52, Y: 64 }), false);
  assert.equal(canPath(grid, { X: 51, Y: 64 }, { X: 52, Y: 64 }), true);
});
test("walking consumes one tile and running consumes two", () => {
  assert.equal(movementLength(from, straight, false), 1);
  assert.equal(movementLength(from, straight, true), 2);
});
test("running never skips a turn or a missing intermediate tile", () => {
  assert.equal(movementLength(from, [straight[0], { X: 11, Y: 11 }], true), 1);
  assert.equal(movementLength(from, [straight[0], straight[2]], true), 1);
});
test("short paths walk and empty paths stop", () => {
  assert.equal(movementLength(from, [straight[0]], true), 1);
  assert.equal(movementLength(from, [], true), 0);
});
test("diagonal and three-tile runs preserve their full path", () => {
  assert.equal(movementLength(from, [{ X: 11, Y: 11 }, { X: 12, Y: 12 }], true), 2);
  assert.equal(movementLength(from, straight, true, 3), 3);
  assert.equal(movementLength(from, straight.slice(0, 2), true, 3), 1);
});
test("motion continues beyond 300ms and across the packet cadence", () => {
  const actor = { Location: { X: 0, Y: 0 } };
  beginMotion(actor, { X: 1, Y: 0 }, 100);
  assert.equal(motionPosition(actor, 700).moving, true);
  const before = motionPosition(actor, 100 + MOVE_INTERVAL);
  beginMotion(actor, { X: 2, Y: 0 }, 100 + MOVE_INTERVAL);
  assert.equal(motionPosition(actor, 100 + MOVE_INTERVAL).X, before.X);
  assert.ok(motionPosition(actor, 100 + MOVE_INTERVAL + 100).X > before.X);
});
test("stationary acknowledgements do not restart motion and teleports snap", () => {
  const actor = { Location: { X: 0, Y: 0 } };
  beginMotion(actor, { X: 1, Y: 0 }, 100);
  beginMotion(actor, { X: 1, Y: 0 }, 200);
  assert.equal(actor.movedAt, 100);
  beginMotion(actor, { X: 100, Y: 100 }, 300);
  assert.equal(motionPosition(actor, 300).X, 100);
});
test("wide and tall viewports stay within server interest range", () => {
  for (const [width, height] of [[390, 700], [1440, 900], [3440, 1440], [1024, 2400]]) {
    const scale = worldScale(width, height);
    assert.ok(width / scale / 48 / 2 <= 13);
    assert.ok(height / scale / 32 / 2 <= 12);
  }
});

test("a step takes exactly as long as the server allows", () => {
  // HumanObject.MoveDelay is 600 for both walking and running, and an early step is
  // queued for retry rather than refused, so there is nothing a longer interval buys.
  assert.equal(MOVE_INTERVAL, 600);
  const walker = { Location: { X: 5, Y: 5 } };
  beginMotion(walker, { X: 6, Y: 5 }, 1000);
  assert.equal(walker.moveDuration, 616); // one frame of slack over the cadence
  assert.equal(walker.running, false);
  assert.equal(motionPosition(walker, 1308).X, 5.5); // halfway at half the duration
  assert.equal(motionPosition(walker, 1616).moving, false);
  beginMotion(walker, { X: 8, Y: 5 }, 2000);
  assert.equal(walker.running, true); // two cells in one step is a run
});

test("a distant click picks the nearest of eight headings", () => {
  const at = (X, Y) => directionTo({ X: 0, Y: 0 }, { X, Y });
  assert.deepEqual([at(0, -6), at(6, -7), at(8, 1), at(7, 8), at(1, 6), at(-7, 8), at(-8, -1), at(-7, -9)], [0, 1, 2, 3, 4, 5, 6, 7]);
  // Within two cells it is the sign alone, so a neighbour is always reached.
  assert.equal(at(2, 1), 3); assert.equal(at(-1, -1), 7); assert.equal(at(0, 1), 4); assert.equal(at(0, 0), -1);
});
