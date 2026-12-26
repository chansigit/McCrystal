import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { MINUTES } from "./meal.js";
import { FOOD_ICONS, TEAS, foodGrade, itemIcon } from "./item-icon.js";

test("every dish has a picture of its own, and it is there", () => {
  const pictures = Object.keys(MINUTES).map((Name) => itemIcon({ Name, Image: 5 }));
  assert.ok(new Set(pictures).size === 7 && pictures.every((path) => /^(food|herbs)\//.test(path)));
  for (const name of FOOD_ICONS) assert.ok(existsSync(new URL(`../wwwroot/food/${name}.webp`, import.meta.url)), name);
  for (const name of Object.values(TEAS)) assert.ok(existsSync(new URL(`../wwwroot/herbs/${name}.webp`, import.meta.url)), name);
  assert.equal(itemIcon({ Name: "肉", Image: 1 }), "/assets/frame?library=Items&index=1");
});

test("the colour behind meat, raw or roast, follows its quality", () => {
  for (const info of [{ Type: 15 }, { Type: 13, Shape: 6 }])
    assert.deepEqual([0, 3999, 4000, 6499, 6500, 8999, 9000, 14000].map((CurrentDura) => foodGrade({ CurrentDura, MaxDura: 10000 }, info)),
      ["poor", "poor", "fair", "fair", "good", "good", "best", "best"]);
  assert.equal(foodGrade({}, { Type: 13, Shape: 0 }), null);
});
