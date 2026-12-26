import test from "node:test";
import assert from "node:assert/strict";
import { Skills, castAim, castDirection, isAttack, castError, manaCost, skillModes, keyName, slotForKey, ALL_KEYS } from "./skills.js";

const fireball = { Spell: 31, BaseCost: 5, LevelCost: 2, Level: 3, Range: 8 };
const user = () => ({ ObjectID: 1, MP: 100, Location: { X: 10, Y: 10 }, Magics: [fireball] });
const monster = () => ({ ObjectID: 2, kind: "monster", Location: { X: 12, Y: 12 } });
test("spell cost includes learned level and target range includes diagonals", () => {
  assert.equal(manaCost(fireball), 11);
  const target = monster();
  assert.equal(castError(user(), fireball, target, target.Location, 1000), "");
  target.Location = { X: 18, Y: 18 };
  assert.equal(castError(user(), fireball, target, target.Location, 1000), "");
  target.Location.X = 19;
  assert.match(castError(user(), fireball, target, target.Location, 1000), /距离/);
});
test("unlearned, passive, insufficient mana and cooldown casts are rejected", () => {
  const u = user(), target = monster();
  assert.match(castError(u, { ...fireball, Spell: 36 }, target, target.Location, 1000), /学会/);
  u.MP = 10; assert.match(castError(u, fireball, target, target.Location, 1000), /魔法不足/);
  u.MP = 100; assert.match(castError(u, fireball, target, target.Location, 1000, 1100), /冷却/);
  u.Magics = [{ ...fireball, Spell: 1 }];
  assert.match(castError(u, u.Magics[0], target, target.Location, 1000), /未接入/);
  assert.equal(skillModes.has(1), false);
});
test("hostile spells reject dead, removed and hidden targets", () => {
  const target = monster(); target.Dead = true;
  assert.match(castError(user(), fireball, target, target.Location, 1000), /存活/);
  assert.match(castError(user(), fireball, null, null, 1000), /存活/);
  target.Dead = false; target.Hidden = true;
  assert.match(castError(user(), fireball, target, target.Location, 1000), /存活/);
});
test("healing targets self and ground spells accept empty cells", () => {
  const u = user(); const healing = { ...fireball, Spell: 61 }, wall = { ...fireball, Spell: 39 };
  u.Magics.push(healing, wall);
  assert.equal(castError(u, healing, u, u.Location, 1000), "");
  assert.equal(castError(u, wall, null, { X: 11, Y: 12 }, 1000), "");
  assert.match(castError(u, wall, null, null, 1000), /位置/);
});

test("each skill slot is named after its letter, the second row with Shift", () => {
  assert.equal(keyName(0), ""); // 0 is how the server records "no key"
  assert.equal(keyName(1), "Q");
  assert.equal(keyName(8), "X");
  assert.equal(keyName(9), "⇧Q"); // the second row starts at 9
  assert.equal(keyName(16), "⇧X");
  assert.equal(keyName(17), ""); // 17 and up belong to a hero this client never spawns
  assert.equal(keyName(undefined), "");
});
test("a slot answers to its letter and to its function key", () => {
  assert.equal(slotForKey({ code: "KeyQ", key: "q" }), 1);
  assert.equal(slotForKey({ code: "KeyQ", key: "Process" }), 1); // a Chinese input method is on
  assert.equal(slotForKey({ code: "KeyX", key: "X", shiftKey: true }), 16);
  assert.equal(slotForKey({ code: "F3", key: "F3" }), 3);
  assert.equal(slotForKey({ code: "F3", key: "F3", ctrlKey: true }), 11);
  for (const key of ["KeyR", "KeyT", "KeyZ"]) {
    assert.equal(slotForKey({ code: key, metaKey: true }), 0); // Command+R still reloads
    assert.equal(slotForKey({ code: key, ctrlKey: true }), 0);
  }
  // Every letter and digit, with and without Shift, is a key of its own that says its name.
  const seen = new Set();
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") for (const shiftKey of [false, true]) {
    const slot = slotForKey({ code: (/\d/.test(c) ? "Digit" : "Key") + c, shiftKey });
    assert.equal(keyName(slot), (shiftKey ? "⇧" : "") + c);
    seen.add(slot);
  }
  assert.equal(seen.size, 72);
  assert.deepEqual([...seen].sort((a, b) => a - b), ALL_KEYS);
  assert.equal(slotForKey({ code: "Numpad1" }), slotForKey({ code: "Digit1" }));
  assert.equal(slotForKey({ code: "Enter" }), 0);
});

test("a skill key aims at what the pointer is on", () => {
  const user = { ObjectID: 1, Location: { X: 5, Y: 5 } }, wolf = { ObjectID: 2, kind: "monster", Location: { X: 8, Y: 5 } };
  const cell = { X: 9, Y: 9 };
  assert.deepEqual(castAim(36, user, wolf, cell, null), { target: wolf, point: wolf.Location });
  assert.equal(castAim(36, user, null, cell, null), null);
  assert.equal(castAim(36, user, null, cell, wolf).target, wolf);
  assert.equal(castAim(36, user, null, cell, { ...wolf, Dead: true }), null);
  assert.deepEqual(castAim(39, user, null, cell, null), { target: null, point: cell });
  // Locked: area attacks follow it, a blink does not, and pointing at another monster wins.
  assert.equal(castAim(39, user, null, cell, wolf).target, wolf);
  assert.deepEqual(castAim(37, user, null, cell, wolf), { target: null, point: cell });
  const deer = { ObjectID: 3, kind: "monster", Location: { X: 1, Y: 1 } };
  assert.equal(castAim(36, user, deer, cell, wolf).target, deer);
  assert.equal(castAim(36, user, { ObjectID: 4, kind: "player", Location: cell }, cell, wolf).target, wolf);
  assert.ok(isAttack(46) && !isAttack(37) && !isAttack(61));
  assert.equal(castAim(61, user, null, cell, wolf).target, user);
  assert.equal(castAim(43, user, wolf, cell, null).target, user);
});

test("a teleport goes the nearest way on screen, where other spells take any slant as a diagonal", () => {
  const from = { X: 10, Y: 10 };
  assert.equal(castDirection(37, from, { X: 20, Y: 11 }), 2);
  assert.equal(castDirection(31, from, { X: 20, Y: 11 }), 3);
  assert.equal(castDirection(37, from, { X: 16, Y: 18 }), 3);
  assert.equal(castDirection(37, from, { X: 9, Y: 2 }), 0);
  assert.equal(castDirection(37, from, from), -1);
});
test("a teleport is aimed at the ground, not at the monster under the pointer", () => {
  assert.deepEqual(castAim(37, user(), monster(), { X: 5, Y: 6 }, monster()), { target: null, point: { X: 5, Y: 6 } });
});

test("a runner stops for a skill only when it can go, and a leaper not for one that needs the ground", () => {
  const due = (skills, inAir) => Skills.prototype.due.call(skills, inAir), soon = performance.now() + 5000;
  assert.equal(due({ queued: null, globalReadyAt: 0 }), false);
  assert.equal(due({ queued: { spell: 31 }, globalReadyAt: 0 }), true);
  assert.equal(due({ queued: { spell: 31 }, globalReadyAt: soon }), false, "still tired from the last cast");
  assert.equal(due({ queued: { spell: 31 }, globalReadyAt: 0 }, true), true);
  assert.equal(due({ queued: { spell: 37 }, globalReadyAt: 0 }, true), false, "瞬息移动 waits for the landing");
  assert.equal(due({ pending: {}, queued: null, globalReadyAt: 0 }), true);
});
