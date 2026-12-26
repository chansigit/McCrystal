import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chance, dressing, herbOf, openSea, readField, readFinds, readHerbal, snowTile, underSnow } from "./herbs.js";
import { herbLines } from "./herbal.js";

const envir = new URL("../../Packs/mir-176/Envir/", import.meta.url);
const list = readHerbal(readFileSync(new URL("Herbal.txt", envir), "utf8")), field = readField(readFileSync(new URL("Herbs.txt", envir), "utf8"));

test("a plant's Image tells the herb and how rare it is", () => {
  assert.equal(herbOf(12), null);
  assert.deepEqual(herbOf(10037), { number: 37, rare: 1 });
  assert.deepEqual(herbOf(30003), { number: 3, rare: 3 });
});
test("the book has every herb once, and each that grows has its picture", () => {
  assert.ok(list.length > 440);
  assert.equal(new Set(list.map((h) => h.number)).size, list.length);
  assert.equal(new Set(list.map((h) => h.name)).size, list.length);
  assert.equal(field.size, 47);
  for (const name of field.keys()) {
    const herb = list.find((h) => h.name === name);
    assert.ok(herb, name);
    assert.ok(existsSync(new URL(`../wwwroot/herbs/${herb.number}.webp`, import.meta.url)), name);
  }
});
test("the finds come a bit to a number", () => {
  assert.deepEqual([...readFinds(Buffer.from([0b1000, 0, 1]).toString("base64"))], [3, 16]);
});
test("a page of the book tells where a herb grows", () => {
  const herb = list.find((h) => h.name === "人参");
  assert.deepEqual(herbLines(herb, field.get("人参")), ["山草 · 性微寒 · 味甘 · 无毒", "珍稀 · 毒蛇山谷，深草树林里 · 起雾时才长"]);
});
test("the ground is dressed the same every time, and not too thickly", () => {
  assert.equal(chance(5, 9, 1), chance(5, 9, 1));
  let some = 0;
  for (let x = 0; x < 100; x++) for (let y = 0; y < 100; y++) if (dressing("grass", x, y)) some++;
  assert.ok(some > 600 && some < 2500, String(some));
});

test("a pond is no sea, so no lotus grows out there", () => {
  const map = { width: 10, height: 4 }, water = new Uint8Array(40);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) water[y * 10 + x] = 1;
  water[9] = water[19] = 1;                            // beside the side of the map, and not joined round it
  const sea = openSea(map, water, 20);
  assert.equal(sea.reduce((a, b) => a + b), 24);
  assert.equal(sea[9], 0);
  assert.equal(openSea(map, null).some(Boolean), false);
});
test("the snow on the heights is where the server has it, and lies on earth", () => {
  const source = readFileSync(new URL("../../Server/MirEnvir/Herbs.cs", import.meta.url), "utf8");
  const [, first, last] = /Snow = (\d+), Thaw = (\d+)/.exec(source).map(Number);
  assert.deepEqual([snowTile(first - 1), snowTile(first), snowTile(last), snowTile(last + 1)], [0, 2, 1, 0]);
  assert.ok(underSnow(first, 4, 6) >= 350 && underSnow(first, 4, 6) < 355);
  assert.equal(underSnow(12, 4, 6), 12);
});
