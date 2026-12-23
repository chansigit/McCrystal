import test from "node:test";
import assert from "node:assert/strict";
import { castSounds, swingSound } from "./spell-sounds.js";

test("a spell sounds at the start, on release and on landing", () => {
  assert.deepEqual(castSounds(31, { distance: 4 }).map((s) => [s.sound, s.delay]), [[20310, 0], [20311, 400], [20312, 700]]);
  // 雷电术 and 魔法盾 have only a -0 file; asking for -1 was silence.
  assert.deepEqual(castSounds(36), [{ sound: 20360, delay: 0 }]);
  assert.deepEqual(castSounds(43), [{ sound: 20430, delay: 0 }]);
  assert.deepEqual(castSounds(31, { cast: false }).map((s) => s.sound), [20310]);
  assert.equal(castSounds(9, { gender: 1 })[0].sound, 20091);
  assert.deepEqual(castSounds(0), []);
});
test("sword arts add a sound to the swing", () => {
  assert.equal(swingSound(2, 1), 20021); assert.equal(swingSound(8), 20081); assert.equal(swingSound(4), 20040);
  assert.equal(swingSound(0), null);
});
