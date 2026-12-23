import test from "node:test";
import assert from "node:assert/strict";
import { ChatHistory } from "./chat.js";

test("up and down walk through sent lines and give the draft back", () => {
  const h = new ChatHistory();
  assert.equal(h.move(-1, ""), null, "nothing sent yet");
  h.add("one"); h.add("two"); h.add("two");
  assert.equal(h.move(-1, "dra"), "two");
  assert.equal(h.move(-1, "two"), "one", "a repeated line is kept once");
  assert.equal(h.move(-1, "one"), null);
  assert.equal(h.move(1, "one"), "two");
  assert.equal(h.move(1, "two"), "dra");
  assert.equal(h.move(1, "dra"), null);
});
test("the GM password typed after @LOGIN is not kept", () => {
  const h = new ChatHistory();
  h.add("@LOGIN"); h.add("hunter2"); h.add("@MOB 134");
  assert.deepEqual(h.lines, ["@LOGIN", "@MOB 134"]);
});
