import test from "node:test";
import assert from "node:assert/strict";
import { waterCells, glide, headingOf, leaveWake, wakeSpots } from "./sailing.js";

test("water is a closed cell over a sea tile, and the tile is on the even cell", () => {
  const cell = (tile, blocked, library = 0) => [library, tile, 0, 0, 0, 0, blocked];
  const cells = [cell(1800, 1), cell(-1, 1), cell(5, 1), cell(-1, 1), cell(-1, 1), cell(-1, 0), cell(-1, 1), cell(-1, 0)];
  assert.deepEqual([...waterCells({ width: 4, height: 2, cells })], [1, 1, 0, 0, 1, 0, 0, 0]);
  assert.equal(waterCells({ width: 1, height: 1, cells: [cell(1800, 0)] }), null);
  assert.equal(waterCells({ width: 1, height: 1, cells: [cell(3004, 1, 9)] }), null);
});
test("a boat gathers way, runs on, comes to rest where it is and never swings past", () => {
  let boat = glide(null, { X: 10, Y: 10 }, 0, 0);
  assert.deepEqual([boat.x, boat.y, boat.vx], [10, 10, 0]);
  boat = glide(boat, { X: 13, Y: 10 }, 2, 100);
  assert.ok(boat.x > 10 && boat.x < 11);
  let furthest = 0;
  for (let now = 116; now < 3000; now += 16) { boat = glide(boat, { X: 13, Y: 10 }, 2, now); furthest = Math.max(furthest, boat.x); }
  assert.ok(Math.abs(boat.x - 13) < 0.01 && furthest < 13.02);
  assert.equal(headingOf(boat.bearing, 32), 8);
});
test("a boat turns the short way round, and one that is moved far away is simply there", () => {
  let boat = glide(null, { X: 5, Y: 5 }, 7, 0);
  const before = boat.bearing;
  boat = glide(boat, { X: 5, Y: 5 }, 0, 50);
  assert.ok(boat.bearing > before);
  assert.equal(headingOf(-Math.PI / 4, 8), 7);
  assert.equal(glide(boat, { X: 90, Y: 5 }, 0, 100).x, 90);
});
test("a wake is left only under way, spreads, and fades", () => {
  const boat = { x: 5, y: 5, vx: 0, vy: 0, bearing: Math.PI / 2 }, marks = [];
  assert.equal(leaveWake(marks, boat, 0).length, 0);
  const still = [...wakeSpots(marks, boat, 0)].length;
  boat.vx = 4;
  for (let i = 0; i < 20; i++) { boat.x += 0.3; leaveWake(marks, boat, i * 75); }
  assert.ok(marks.length > 10);
  const [, left, right] = wakeSpots(marks, boat, 1500);
  assert.ok(Math.abs(left.y - right.y) > 80 && Math.abs(left.x - right.x) < 1);
  boat.vx = 0;
  leaveWake(marks, boat, 60000);
  assert.equal([...wakeSpots(marks, boat, 60000)].length, still);
});
