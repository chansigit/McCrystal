import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DONE_AT, PAST_AT, PERFECT_AT, RoastBar, stageAt } from "./roast.js";

test("the bar's stages are the server's", () => {
  const source = readFileSync(new URL("../../Server/MirEnvir/CookBook.cs", import.meta.url), "utf8");
  assert.match(source, new RegExp(`DoneAt = ${DONE_AT}, PerfectAt = ${PERFECT_AT}, PastAt = ${PAST_AT};`));
  assert.deepEqual([0, 54, 55, 74, 75, 87, 88, 99, 100].map(stageAt),
    ["raw", "raw", "done", "done", "perfect", "perfect", "done", "done", "burnt"]);
});

test("the bar runs while meat is on the fire, and only for that timer", () => {
  globalThis.requestAnimationFrame = () => {};
  const parts = { i: { style: {} }, strong: { textContent: "" } };
  const root = { hidden: true, dataset: {}, style: { setProperty() {} }, querySelector: (name) => parts[name] };
  let now = 0, taken = 0;
  const bar = new RoastBar(() => taken++, root, () => now);
  assert.equal(bar.receive("SetTimer", { Key: "Quest-3", Seconds: 9 }), false);
  assert.equal(bar.press(), false);
  bar.receive("SetTimer", { Key: "roast", Seconds: 10 });
  now = 8000; bar.draw();
  assert.equal(root.dataset.stage, "perfect");
  assert.equal(parts.i.style.left, "80%");
  assert.ok(bar.press() && taken === 1 && !root.hidden); // the server says when it is off
  bar.receive("ExpireTimer", { Key: "roast" });
  assert.ok(root.hidden && !bar.press() && taken === 1);
});
