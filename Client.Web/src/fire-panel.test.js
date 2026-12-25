import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bagFor, fireKey, heatWord } from "./fire-panel.js";
import { isSpice, isWood } from "./item-icon.js";
import { holdsAxe } from "./mining.js";
import { trunkOf } from "./trees.js";

const infos = { 1: { Type: 17, Shape: 30 }, 2: { Type: 16, Shape: 40 }, 3: { Type: 16, Shape: 0 } };

test("a fire is asked with keys the server takes, by the place in the bag", () => {
  const bag = [null, { ItemIndex: 2 }, { ItemIndex: 3 }, { ItemIndex: 1 }], get = (index) => infos[index];
  assert.deepEqual(bagFor(bag, get, isWood).map(({ slot }) => slot), [3]);
  assert.deepEqual(bagFor(bag, get, isSpice).map(({ slot }) => slot), [1]);
  assert.equal(fireKey("ROAST", 119, 118), "[@FIRE ROAST 119 118]");
  assert.ok(fireKey("ROAST", 245, 245).length <= 30);
  assert.deepEqual([60, 80, 90, 100].map(heatWord), ["不旺", "普通", "很旺", "最旺"]);
});

test("only an axe that is whole and in the hand of one on foot cuts", () => {
  const user = { Equipment: [{ CurrentDura: 1 }] }, axe = { Type: 1, Effect: 50 };
  assert.ok(holdsAxe(user, axe));
  assert.ok(!holdsAxe(user, { Type: 1, Effect: 51 }) && !holdsAxe({ ...user, RidingMount: true }, axe));
  assert.ok(!holdsAxe({ Equipment: [{ CurrentDura: 0 }] }, axe) && !holdsAxe({ Equipment: [null] }, axe));
});

test("the trees that can be cut are where the server has them", () => {
  const source = readFileSync(new URL("../../Server/MirEnvir/Woods.cs", import.meta.url), "utf8");
  const server = [...source.matchAll(/new\((\d+) \+ (\d+), (-?\d+), (-?\d+), /g)].map((m) => [+m[1] + +m[2], +m[3], +m[4]]);
  assert.equal(server.length, 6);
  for (const [index, x, y] of server) assert.deepEqual(trunkOf("Map/WemadeMir2/Objects", index, 100, 100), { X: 100 + x, Y: 100 + y }, String(index));
  let trunks = 0;
  for (let index = 1300; index < 1500; index++) if (trunkOf("Map/WemadeMir2/Objects", index, 0, 0)) trunks++;
  assert.equal(trunks, server.length);
});
