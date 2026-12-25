import test from "node:test";
import assert from "node:assert/strict";
import { fireStones } from "./campfire.js";

test("stones close the ring round a campfire, half behind the flame and half before it", () => {
  const back = fireStones(false), front = fireStones(true), all = [...back, ...front];
  assert.ok(back.every((s) => s.y < 0) && front.every((s) => s.y > 0) && all.length === 12);
  const around = all.toSorted((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
  around.forEach((s, i) => {
    const next = around[(i + 1) % around.length];
    assert.ok(Math.hypot(s.x - next.x, s.y - next.y) < s.size + next.size + 2, `gap after stone ${i}`);
  });
});
