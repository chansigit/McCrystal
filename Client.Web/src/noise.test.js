import test from "node:test";
import assert from "node:assert/strict";
import { numbers } from "./noise.js";

test("the numbers for the noise are spread evenly and are the same every time", () => {
  const all = numbers();
  assert.equal(all.length, 256 * 256 * 4);
  assert.deepEqual(all.slice(0, 64), numbers().slice(0, 64));
  const counts = new Array(8).fill(0);
  for (let i = 0; i < all.length; i += 4) counts[all[i] >> 5]++;
  for (const count of counts) assert.ok(Math.abs(count / 8192 - 1) < 0.05, `${counts}`);
});
