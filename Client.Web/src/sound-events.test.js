import test from "node:test";
import assert from "node:assert/strict";
import { actorSound, audible, monsterAttackSounds, weaponHitSound } from "./sound-events.js";
test("Monster attack, flinch and death use native image sound families", () => {
  for (const image of [0, 7, 25, 57]) {
    const actor = { kind: "monster", Image: image };
    assert.equal(actorSound(actor, "show"), image * 10);
    assert.equal(actorSound(actor, "attack"), image * 10 + 1);
    assert.equal(actorSound(actor, "struck"), image * 10 + 2);
    assert.equal(actorSound(actor, "die"), image * 10 + 3);
  }
});
test("Water Dragon emergence uses its native popup sound", () => {
  assert.equal(actorSound({ kind: "monster", Image: 371 }, "show"), 3710);
});
test("Player flinch and death retain gender-specific voices, not generic weapon hits", () => {
  assert.equal(actorSound({ kind: "player", Gender: 0 }, "struck"), 10138);
  assert.equal(actorSound({ kind: "player", Gender: 1 }, "struck"), 10139);
  assert.equal(actorSound({ kind: "player", Gender: 0 }, "die"), 10144);
  assert.equal(actorSound({ kind: "player", Gender: 1 }, "die"), 10145);
  assert.equal(actorSound({ kind: "npc" }, "die"), null);
});
test("Unrelated distant actors do not flood the sound mixer", () => {
  const user = { Location: { X: 100, Y: 100 } };
  assert.equal(audible({ Location: { X: 112, Y: 100 } }, user), true);
  assert.equal(audible({ Location: { X: 113, Y: 100 } }, user), false);
  assert.equal(audible(null, user), false);
});
test("A monster's attack is its voice and then its swing", () => {
  const ids = (Image, type, ranged) => monsterAttackSounds({ kind: "monster", Image }, type, ranged).map((s) => [s.sound, s.delay]);
  assert.deepEqual(ids(19, 0, false), [[191, 0], [194, 300]]); // CaveBat
  assert.deepEqual(ids(126, 1, false), [[1266, 0], [1264, 300]]);
  assert.deepEqual(ids(126, 2, false), [[1267, 0]]);
  assert.deepEqual(ids(99, 0, true), [[995, 0], [994, 200]]); // a caster's spell is not its claw
  assert.deepEqual(ids(24, 0, true), [[241, 0], [244, 200]]);
  assert.deepEqual(monsterAttackSounds({ kind: "player", Weapon: 1 }), []);
  assert.equal(actorSound({ kind: "monster", Image: 68 }, "show"), 685);
  assert.equal(actorSound({ kind: "monster", Image: 79 }, "show"), 796);
});
test("What a blow sounds like depends on the weapon", () => {
  assert.equal(weaponHitSound({ kind: "player", Weapon: 21 }), 10065);
  assert.equal(weaponHitSound({ Weapon: 0 }), 10061); // the player themself carries no kind
  assert.equal(weaponHitSound({ kind: "player", Weapon: -1 }), null);
  assert.equal(weaponHitSound({ kind: "monster", Weapon: 1 }), null);
  assert.equal(weaponHitSound(undefined), null);
});
