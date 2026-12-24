import test from "node:test";
import assert from "node:assert/strict";
import { amounts, Sky, weatherName } from "./weather.js";

const RAIN = 64, SNOW = 32, FOG = 1, LIGHT = 1024, HEAVY = 2048;
const run = (sky, from, seconds) => { for (let t = 0; t <= seconds * 1000; t += 100) sky.step(from + t); return from + seconds * 1000; };

test("small, medium and big are three different rains and snows", () => {
  for (const [kind, name] of [[RAIN, "rain"], [SNOW, "snow"]]) {
    const [small, medium, big] = [kind | LIGHT, kind, kind | HEAVY].map((s) => amounts(s)[name]);
    assert.ok(0 < small && small < medium && medium < big && big === 1);
  }
  assert.deepEqual(amounts(0), { rain: 0, snow: 0, fog: 0 });
  assert.deepEqual([RAIN | LIGHT, RAIN, SNOW | HEAVY, FOG, 0].map(weatherName), ["小雨", "中雨", "大雪", "雾", ""]);
});

test("weather comes on by degrees, and is there already on arriving", () => {
  const sky = new Sky();
  sky.step(0); sky.set(SNOW | HEAVY, false, 0);
  let now = run(sky, 0, 2);
  assert.ok(sky.snow > 0 && sky.snow < 0.5 && sky.cover < 0.1);
  now = run(sky, now, 120);
  assert.equal(sky.snow, 1); assert.equal(sky.cover, 1);
  sky.set(0, false, now); now = run(sky, now, 20);
  assert.equal(sky.snow, 0); assert.ok(sky.cover > 0.5); // it lies on after it stops
  run(sky, now, 90);
  assert.equal(sky.onGround, false); assert.equal(sky.inAir, false);
  const there = new Sky(); there.set(RAIN, true, 0);
  assert.ok(there.rain > 0.5 && there.wet > 0.5);
});

test("only heavy rain thunders", () => {
  for (const [setting, heard] of [[RAIN | HEAVY, true], [RAIN, false], [SNOW | HEAVY, false]]) {
    const sky = new Sky(); let count = 0;
    sky.onThunder = () => count++;
    sky.set(setting, true, 0); run(sky, 0, 60);
    assert.equal(count > 0, heard);
  }
});
