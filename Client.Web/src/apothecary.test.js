import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { brewAct, brewKey, brewText, readBrews } from "./apothecary.js";
import { itemIcon, isRaw } from "./item-icon.js";

const thing = (Shape, Count = 1) => ({ info: { Type: 16, Shape }, item: { Count } });

test("the medicines come in the key of a timer, their herbs only when found out", () => {
  const [known, unknown] = readBrews("brews:1|桔梗汤|古方|桔梗+甘草|0|HP:80,MP:80|谜\n2|忍冬汤|古方||0|Cure:1|谜面");
  assert.deepEqual(known.herbs, ["桔梗", "甘草"]);
  assert.equal(unknown.herbs, null);
  assert.equal(unknown.riddle, "谜面");
  assert.equal(brewText(known), "生命 +80、魔力 +80，立刻见效");
  assert.equal(brewText({ does: [["MaxDC", 6]], minutes: 12 }), "攻击上限 +6，12 分钟");
});
test("the button says what the picked herbs are for", () => {
  assert.equal(brewKey(3, 17), "[@BREW 3 17]");
  assert.deepEqual(brewAct([]).ready, false);
  assert.deepEqual(brewAct([thing(42, 9)]), { text: "炮制 5 份", ready: true });
  assert.equal(brewAct([thing(42), thing(41)]).ready, false);
  assert.equal(brewAct([thing(41)]).ready, false);
  assert.equal(brewAct([thing(41), thing(43)]).ready, true);
  assert.ok(isRaw(thing(42).info) && !isRaw(thing(43).info));
});
test("every medicine and treated herb has its picture", () => {
  const rows = readFileSync(new URL("../../Packs/mir-176/Envir/Medicines.txt", import.meta.url), "utf8").split("\n").filter((row) => row && !row.startsWith(";")).map((row) => row.split(" "));
  assert.equal(rows.length, 13);
  const infos = [...rows.map((row) => ({ Type: 13, Name: row[1] })), ...["附子", "半夏", "曼陀罗花", "牵牛子", "钩吻"].map((name) => ({ Type: 16, Shape: 43, Name: `制${name}` }))];
  for (const info of infos) assert.ok(existsSync(new URL(`../wwwroot/${itemIcon(info)}`, import.meta.url)), `${info.Name} ${itemIcon(info)}`);
});
