import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Railway, carPicture, railCells, readRailway, spokes, strips, wheelPicture } from "./railway.js";

const line = readRailway(readFileSync(new URL("../../Packs/mir-176/Envir/Railway.txt", import.meta.url), "utf8"));
test("the line of the pack is read, and its cells follow one another", () => {
  assert.equal(line.map, "0");
  assert.deepEqual(line.stops.map((s) => s.name), ["边界村", "银杏山谷"]);
  const cells = railCells(line.bends);
  cells.slice(1).forEach((c, i) => assert.equal(Math.max(Math.abs(c.X - cells[i].X), Math.abs(c.Y - cells[i].Y)), 1));
  assert.deepEqual(railCells([{ X: 0, Y: 0 }, { X: 2, Y: 1 }, { X: 4, Y: 4 }]).map((c) => c.Y), [0, 0, 1, 2, 3, 4]); // halves to even, as in C#
  assert.equal(readRailway("nothing"), null);
});
test("the curve keeps by the cells, and the bridge is on a straight", () => {
  const rail = new Railway(line);
  for (const { X, Y } of rail.cells) {
    const { x, y } = rail.at(rail.nearest(X + 0.5, Y + 0.5));
    assert.ok(Math.hypot(x - X - 0.5, y - Y - 0.5) < 1.2);
  }
  const over = rail.curve.filter(([x]) => x > line.bridge[0] && x < line.bridge[1]);
  assert.ok(over.every(([, y]) => Math.abs(y - over[0][1]) < 0.02));
  assert.ok(rail.middle > rail.length * 0.4 && rail.middle < rail.length * 0.6);
});
test("a car runs smoothly after the server's steps and passes the other on the right", () => {
  const rail = new Railway(line), at = rail.cells.length >> 1;
  const go = (id, from, step) => {
    const car = { ObjectID: id, Direction: step > 0 ? 2 : 6, Location: rail.cells[from] };
    let last = rail.roll(car, 0).s, most = 0;
    for (let now = 16; now < 2400; now += 16) {
      const k = Math.floor(now / 400);
      const next = rail.cells[from + step * 3 * k];
      if (car.Location !== next) { car.from = car.Location; car.Location = next; car.movedAt = now; car.moveDuration = 416; }
      const { s } = rail.roll(car, now);
      most = Math.max(most, Math.abs(s - last)); last = s;
    }
    assert.ok(most < 0.25, `${most}`);
    return rail.cars.get(id);
  };
  const east = go(1, at - 9, 1), west = go(2, at + 9, -1);
  assert.ok(Math.hypot(east.x - west.x, (east.y - west.y)) > 1.5 && east.y > west.y);
});
test("a car looks the same from both ends", () => {
  assert.equal(carPicture(1, 0, 16), 8);
  assert.equal(carPicture(-1, 0, 16), 8);
  assert.equal(carPicture(0, -1, 16), carPicture(0, 1, 16));
});
test("wheels turn with the car, the other way when it goes back, and stand when it stands", () => {
  assert.equal(spokes(0), 0);
  assert.ok(Math.abs(spokes(0.2) - 0.2 * 8 / (Math.PI / 2)) < 0.05 && spokes(-7) < -10 && spokes(7) / 60 < 0.25);
  const shown = (dx, dy, way) => [0, 1, 2].map((k) => wheelPicture({ dx, dy, turn: way * (k + 0.5) / 6 }, 16, 6));
  assert.deepEqual(shown(1, 0, 1), [0, 1, 2]);
  assert.deepEqual(shown(1, 0, -1), [5, 4, 3]);
  assert.deepEqual(shown(-1, 0, 1), shown(1, 0, -1)); // a line that runs west shows the picture that faces east
});
test("the track is one strip to each side of the bridge and a second one in the middle", () => {
  const parts = strips(new Railway(line));
  assert.equal(parts.length, 3);
  for (const { positions, uvs, indices } of parts) assert.ok(positions.length === uvs.length && positions.every(Number.isFinite) && Math.max(...indices) === positions.length / 2 - 1);
});
