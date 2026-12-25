import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MINUTES, mealView } from "./meal.js";
import { itemLines } from "./item-tip.js";

test("the dishes last as long as the pack says", () => {
  const book = readFileSync(new URL("../../Packs/mir-176/Envir/Cooking.txt", import.meta.url), "utf8");
  const dishes = book.trim().split("\n").filter((line) => !line.startsWith(";")).map((line) => line.split(" "));
  assert.deepEqual(Object.fromEntries(dishes.map(([, name, , minutes]) => [name, +minutes])), MINUTES);
});

test("a roast says what a piece of its quality does", () => {
  const info = { Name: "烤肉", Type: 13, Shape: 6, Weight: 1, Durability: 10000, Stats: { HealthRecovery: 7, SpellRecovery: 7, BagWeight: 15 } };
  assert.deepEqual(itemLines({ CurrentDura: 8000, MaxDura: 10000, Count: 1 }, info),
    ["品质 8（上等）", "回血 +60%", "回蓝 +60%", "负重 +12", "饱腹 16 分钟", "重量 1"]);
});

test("a stomach empties as the meal wears off", () => {
  const buff = { deadline: 20 * 60000, Values: [357, 100, 1200], Stats: { HealthRecovery: 7, SpellRecovery: 7, BagWeight: 15 } };
  assert.deepEqual(mealView(buff, 0, () => "烤肉"), { full: 100, feeling: "吃饱了", food: "刚吃了烤肉 · 品质 10.0 · 还能顶 20 分 0 秒", effects: "回血 +70% · 回蓝 +70% · 负重 +15" });
  assert.equal(mealView(buff, 10 * 60000).full, 50);
  assert.equal(mealView(buff, 17 * 60000).feeling, "快饿了");
  assert.equal(mealView({ ...buff, Values: [] }, 0).full, 100);
  for (const empty of [mealView(buff, 21 * 60000), mealView(undefined, 0)]) assert.ok(empty.full === 0 && empty.feeling === "空腹");
});
