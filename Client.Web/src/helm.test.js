import test from "node:test";
import assert from "node:assert/strict";
import { Helm, bearingOf, nearBridge, readBridges, setClock, seaTime, speedOn, strideTime, under, windAt, windForce, windName } from "./helm.js";

const STEP = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
function sail(helm, at, water, strides) {
  const way = [];
  for (let i = 0; i < strides; i++) {
    const move = helm.next(at, (d) => { let n = 0; while (n < 3 && water(at.X + STEP[d][0] * (n + 1), at.Y + STEP[d][1] * (n + 1))) n++; return n; });
    if (!move || move.land !== undefined) return { at, way, move };
    way.push(move.direction);
    at = { X: at.X + STEP[move.direction][0] * move.cells, Y: at.Y + STEP[move.direction][1] * move.cells };
  }
  return { at, way };
}
test("a boat keeps to any course until the anchor drops", () => {
  const helm = new Helm();
  assert.equal(helm.next({ X: 0, Y: 0 }, () => 3), null);
  for (const [dx, dy] of [[10, 0], [10, 4], [3, -10], [-7, 7], [-1, -9]]) {
    helm.anchor(); helm.steer(dx, dy);
    const { at } = sail(helm, { X: 0, Y: 0 }, () => true, 40), long = Math.hypot(dx, dy);
    assert.ok(Math.abs(at.X * dy - at.Y * dx) / long < 3, `${dx},${dy} went to ${at.X},${at.Y}`);
    assert.ok((at.X * dx + at.Y * dy) / long > 100);
  }
  helm.anchor();
  assert.equal(helm.sailing, false);
});
test("a boat follows a bank, stops where the water ends, and lands when it is told to", () => {
  const helm = new Helm();
  helm.steer(0, 1);
  const river = (x, y) => y < 200 && x > Math.floor(y / 3) && x < Math.floor(y / 3) + 14; // runs south and a little east
  const { at, move } = sail(helm, { X: 5, Y: 0 }, river, 200);
  assert.equal(at.Y, 199);
  assert.equal(move, null);
  helm.anchor(); helm.steer(0, 1, true);
  assert.equal(helm.next({ X: 0, Y: 0 }, () => 9).cells, 9);
  assert.equal(helm.landing, false, "past a bridge the course is only a course");
  helm.anchor(); helm.steer(0, 1, true);
  assert.deepEqual(sail(helm, { X: 60, Y: 150 }, (x, y) => y < 180, 50).move, { land: 4 });
});
test("a boat goes under a bridge but not over a corner of the bank", () => {
  const maps = readBridges("; x\n3 N 5 S\n桥 0 10 10 5\r\n桥 0 90 90 4\n");
  assert.equal(maps.get("0").length, 2);
  const canal = (x, y) => x >= 8 && x <= 12 && (y < 9 || y > 11);
  assert.equal(under(maps.get("0"), { X: 10, Y: 8 }, 4, 3, canal), 4);
  assert.equal(under(maps.get("0"), { X: 10, Y: 6 }, 4, 3, canal), 6);
  assert.equal(under(maps.get("0"), { X: 10, Y: 5 }, 4, 3, canal), 0);
  assert.equal(under(maps.get("0"), { X: 10, Y: 12 }, 0, 3, canal), 4);
  assert.equal(under(maps.get("0"), { X: 10, Y: 8 }, 4, 3, (x, y) => canal(x, y) || x === 7), 0);
  assert.equal(under(undefined, { X: 10, Y: 8 }, 4, 3, canal), 0);
  assert.ok(nearBridge(maps.get("0"), 15, 5) && !nearBridge(maps.get("0"), 16, 5));
});
test("the wind helps nobody past full speed and is named after where it comes from", () => {
  const wind = { bearing: bearingOf(0, 1), strength: 1 };
  assert.equal(windName(wind), "北风");
  assert.equal(speedOn(bearingOf(0, 1), wind), 1);
  assert.ok(Math.abs(speedOn(bearingOf(0, -1), wind) - 0.48) < 1e-9);
  for (let t = 0; t < 3e8; t += 777777) {
    const now = windAt(t);
    assert.ok(now.strength > 0.2 && now.strength <= 1 && windForce(now) >= 2 && windForce(now) <= 7);
    for (let d = 0; d < 8; d++) assert.ok(strideTime(d, t) >= 600 && strideTime(d, t) < 1300);
  }
});
test("the server reckons the same wind, by its own clock", () => {
  // The same figures as in Tests/Regression.
  for (const [time, up, downRight, left] of [[1700000000000, 0.7502136164876356, 0.9989485358060065, 0.7744050845460471],
    [1766700000000, 0.7748851051143375, 0.9859768729146215, 0.6806654479754911]])
    [[0, up], [3, downRight], [6, left]].forEach(([d, speed]) => assert.ok(Math.abs(600 / strideTime(d, time) - speed) < 1e-9));
  setClock(Date.now() + 7200000);
  assert.ok(Math.abs(seaTime() - Date.now() - 7200000) < 50);
  setClock(NaN);
  assert.ok(seaTime() - Date.now() > 7000000, "a missing date changes nothing");
  setClock(Date.now());
});
