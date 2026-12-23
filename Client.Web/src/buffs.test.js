import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUFFS, BuffBar, buffText, duration, remaining, shortDuration } from "./buffs.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("every icon index is the one BuffDialog.BuffImage returns", () => {
  const ids = {};
  let next = 0;
  for (const [, name, value] of read("../../Shared/Enums.cs").match(/enum BuffType[^{]*\{([\s\S]*?)\n\}/)[1]
    .replace(/\/\/.*/g, "").matchAll(/(\w+)(?:\s*=\s*(\d+))?\s*,/g)) {
    if (value) next = Number(value);
    ids[name] = next++;
  }
  const body = read("../../Client/MirScenes/Dialogs/BuffDialog.cs").match(/int BuffImage\(BuffType type\)([\s\S]*?)default:/)[1];
  let labels = [], seen = 0;
  for (const [, label, index] of body.matchAll(/case BuffType\.(\w+):|return (\d+);/g)) {
    if (label) { labels.push(label); continue; }
    for (const name of labels) { assert.equal(BUFFS.get(ids[name])?.[1], Number(index), name); seen++; }
    labels = [];
  }
  assert.ok(seen > 40);
});

test("durations read the way they are shown", () => {
  assert.equal(duration(3_725_000), "1 小时 2 分");
  assert.equal(duration(65_000), "1 分 5 秒");
  assert.equal(duration(-5), "0 秒");
  assert.deepEqual([7_200_000, 90_000, 4_000].map(shortDuration), ["2h", "1m", "4s"]);
});

test("the tooltip lists only the stats that move", () => {
  const text = buffText({ Type: 6, Stats: { MinMAC: 0, MaxMAC: 3, ExpRatePercent: -5 }, deadline: 61_000, Caster: "道士" }, 1000);
  assert.equal(text, "幽灵盾\n最大魔御 +3\n经验 -5%\n剩余 1 分 0 秒\n施放者：道士");
  assert.match(buffText({ Type: 250, Infinite: true }, 0), /^状态 250\n持续有效$/);
});

test("the strip keeps the player's own buffs, and a pause stops the clock", () => {
  let now = 1000;
  const bar = new BuffBar(() => ({ ObjectID: 7 }), null, () => now);
  const add = (Type, ObjectID, more) => bar.receive("AddBuff", { Buff: { Type, ObjectID, ExpireTime: 10_000, Paused: false, ...more } });
  add(6, 7); add(7, 8);
  assert.deepEqual([...bar.buffs.keys()], [6]);
  now = 4000;
  bar.receive("PauseBuff", { Type: 6, ObjectID: 7, Paused: true });
  now = 60_000;
  assert.equal(remaining(bar.buffs.get(6), now), 7000);
  bar.receive("PauseBuff", { Type: 6, ObjectID: 7, Paused: false });
  now = 62_000;
  assert.equal(remaining(bar.buffs.get(6), now), 5000);
  // One that arrives paused holds its remaining time until released.
  add(102, 7, { Paused: true });
  now = 90_000;
  bar.receive("PauseBuff", { Type: 102, ObjectID: 7, Paused: false });
  assert.equal(remaining(bar.buffs.get(102), now), 10_000);
  bar.receive("RemoveBuff", { Type: 6, ObjectID: 8 });
  assert.ok(bar.buffs.has(6));
  bar.receive("RemoveBuff", { Type: 6, ObjectID: 7 });
  assert.ok(!bar.buffs.has(6));
});
