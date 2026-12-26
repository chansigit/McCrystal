import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { MINUTES } from "./meal.js";
import { FOOD_ICONS, TEAS, foodGrade, itemIcon } from "./item-icon.js";

test("every dish has a picture of its own, and it is there", () => {
  const pictures = Object.keys(MINUTES).map((Name) => itemIcon({ Name, Image: 5 }));
  assert.ok(new Set(pictures).size === 7 && pictures.every((path) => /^icons\//.test(path)));
  for (const name of FOOD_ICONS) assert.ok(existsSync(new URL(`../wwwroot/icons/${name}.webp`, import.meta.url)), name);
  for (const name of Object.values(TEAS)) assert.ok(existsSync(new URL(`../wwwroot/icons/${name}.webp`, import.meta.url)), name);
  // And so has every herb that grows, every medicine and every treated herb.
  const read = (file) => readFileSync(new URL(`../../Packs/mir-176/Envir/${file}`, import.meta.url), "utf8").split(/\r?\n/);
  const numbers = Object.fromEntries(read("Herbal.txt").map((line) => line.split("|")).map(([number, name]) => [name, number]));
  const grown = [...new Set(read("Herbs.txt").filter((line) => line && !/^[;#]/.test(line)).map((line) => line.split(" ")[0]))].filter((name) => !Object.hasOwn(TEAS, `鲜${name}`));
  assert.ok(grown.length > 40);
  for (const name of [...grown.map((name) => numbers[name]), "gall", ...Array.from({ length: 13 }, (_, i) => `m-${i + 1}`), ...[285, 294, 302, 329, 316].map((n) => `p-${n}`)])
    assert.ok(existsSync(new URL(`../wwwroot/icons/${name}.webp`, import.meta.url)), String(name));
  assert.equal(itemIcon({ Name: "肉", Image: 1 }), "/assets/frame?library=Items&index=1");
});

test("the colour behind meat, raw or roast, follows its quality", () => {
  for (const info of [{ Type: 15 }, { Type: 13, Shape: 6 }])
    assert.deepEqual([0, 3999, 4000, 6499, 6500, 8999, 9000, 14000].map((CurrentDura) => foodGrade({ CurrentDura, MaxDura: 10000 }, info)),
      ["poor", "poor", "fair", "fair", "good", "good", "best", "best"]);
  assert.equal(foodGrade({}, { Type: 13, Shape: 0 }), null);
});
