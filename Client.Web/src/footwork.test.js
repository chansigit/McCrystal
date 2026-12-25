import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FARTHEST, Footwork, HOP, STRIDE, STRIDE_TIME, aim, airtime, artKeys, lean, lift } from "./footwork.js";
import { beginMotion, motionPosition } from "./movement.js";
import { slotForKey } from "./skills.js";

const key = (letter) => slotForKey({ code: `Key${letter}`, key: letter });

test("a stride and a flight take as long as the server's", () => {
  const source = readFileSync(new URL("../../Server/MirObjects/Footwork.cs", import.meta.url), "utf8");
  assert.match(source, new RegExp(`Stride = ${STRIDE};`));
  assert.match(source, new RegExp(`StrideTime = ${STRIDE_TIME};`));
  assert.match(source, new RegExp(`Farthest = ${FARTHEST}, Near = 3, Free = ${HOP};`));
  assert.match(source, /Math\.Min\(2400, 400 \+ 45 \* cells\)/);
  assert.deepEqual([1, 10, 60].map(airtime), [445, 850, 2400]);
});

test("an art moves off a key that a skill has, and a chosen key stays", () => {
  assert.deepEqual(artKeys({}, []), { sprint: key("V"), leap: key("B") });
  assert.deepEqual(artKeys({}, [{ Key: key("V") }, { Key: key("B") }]), { sprint: key("N"), leap: key("H") });
  assert.deepEqual(artKeys({ sprint: key("B") }, []), { sprint: key("B"), leap: key("N") });
  const user = { Magics: [] }, store = new Map();
  const footwork = new Footwork(() => user, () => true, { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) });
  assert.equal(footwork.on(key("V")), "sprint");
  footwork.choose("leap", key("V"));
  assert.ok(footwork.on(key("V")) === "leap" && footwork.keys().sprint === 0);
  user.Magics.push({ Key: key("V") }); // put there afterwards: the skill has it
  assert.equal(footwork.on(key("V")), null);
});

test("the pointer says which way and how far, and otherwise the player's face", () => {
  const user = { Location: { X: 10, Y: 10 }, Direction: 5 };
  assert.deepEqual(aim(user, { X: 18, Y: 10 }), { direction: 2, cells: 8 });
  for (const cell of [null, { X: 10, Y: 10 }]) assert.deepEqual(aim(user, cell), { direction: 5, cells: HOP });
});

test("a leap rises and comes down over a long way that a step would jump", () => {
  const user = { Location: { X: 0, Y: 0 }, Direction: 2 };
  beginMotion(user, { X: 40, Y: 0 }, 0, 1000); user.leap = 100;
  assert.equal(motionPosition(user, 508).X, 20);
  assert.ok(lift(user, 508) === 100 && lift(user, 100) < 40 && lean(user, 100) > 0 && lean(user, 1000) < 0);
  assert.ok(lift(user, 1016) === 0 && !user.leap && lean(user, 1016) === 0);
});
