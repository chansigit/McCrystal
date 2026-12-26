import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { raised, readRamparts } from "./ramparts.js";

test("someone on a wall is drawn before it, someone behind it is not", () => {
  const tops = readRamparts("; 说明\n门 0 5 5 9 9\n顶 0 10 20 22 30\n顶 坏的").get("0");
  assert.equal(raised(tops, 10, 21), 9 * 32);
  assert.ok(Math.abs(raised(tops, 10.3, 21.4) - 8.6 * 32) < 1e-6, "between two cells the depth does not jump");
  const lane = readRamparts("顶 0 10 20 20 30\n顶 0 11 19 19 29").get("0");
  for (let t = 0; t <= 1; t += 0.05) assert.ok(raised(lane, 10 + t, 20 - t) > 200, "all the way along a slanting step");
  assert.equal(raised(tops, 10, 19), 0);
  assert.equal(raised(tops, 11, 21), 0);
  assert.equal(raised(undefined, 10, 21), 0);
});

test("the walls of Bichon", () => {
  const text = readFileSync(new URL("../../Packs/mir-176/Envir/Ramparts.txt", import.meta.url), "utf8");
  const tops = readRamparts(text).get("0");
  const doors = text.split("\n").filter((l) => l.startsWith("门")).map((l) => l.split(" ").slice(2).map(Number));
  assert.equal(doors.length, 8 * 2 * 3, "four corners and four gates, both ways, three cells wide");
  const sources = new Set(doors.map(([x, y]) => `${x},${y}`));
  for (const [x, y, toX, toY] of doors) {
    assert.ok(tops.has(`${x},${y}`) && tops.has(`${toX},${toY}`), "doors join the tops of walls");
    assert.ok(!sources.has(`${toX},${toY}`), "nobody comes out in a door that takes them back");
  }
});
