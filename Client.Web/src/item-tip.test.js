import test from "node:test";
import assert from "node:assert/strict";
import { itemLines } from "./item-tip.js";

test("an item's lines show totals, and what was added to this one", () => {
  const info = { Name: "嗜魂法杖", Stats: { MinDC: 6, MaxDC: 11, MinMC: 2, MaxMC: 8 }, Weight: 26, RequiredClass: 2, RequiredGender: 3, RequiredAmount: 35, RequiredType: 0 };
  const item = { AddedStats: { MaxMC: 50, Luck: 7 }, CurrentDura: 6446, MaxDura: 10000, Count: 1 };
  const lines = itemLines(item, info);
  assert.deepEqual(lines.slice(0, 5), ["攻击 6-11", "魔法 2-58（上限 +50）", "幸运 +7", "持久 6.4/10.0", "重量 26"]);
  assert.equal(lines[5], "职业 法师");
  assert.match(lines[6], /35/);
});
test("a missing item has nothing to say", () => assert.deepEqual(itemLines(null, null), []));
test("a potion that raises a stat for a while says how long, not how worn it is", () => {
  const info = { Name: "攻击神水", Type: 13, Shape: 3, Durability: 3, Stats: { MaxDC: 5 } };
  assert.deepEqual(itemLines({ CurrentDura: 3, MaxDura: 3, Count: 1 }, info), ["攻击 0-5", "持续 3 分钟"]);
});
test("meat and ore have a quality, not wear", () => {
  const item = { CurrentDura: 8164, MaxDura: 10000, Count: 1 };
  assert.deepEqual([14, 15].flatMap((Type) => itemLines(item, { Type })), ["品质 8", "品质 8（上等）"]);
});
