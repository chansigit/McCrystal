import test from "node:test";
import assert from "node:assert/strict";
import { loverLines, mentorLines, mentorRole, shortDate, RelationPanel } from "./relations.js";

function setup(connected = true) {
  const nodes = new Map(), sent = [];
  const node = () => ({ hidden: false, textContent: "", value: "", setAttribute() {}, replaceChildren(...c) { this.children = c; } });
  globalThis.document = {
    getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
    createElement: node,
  };
  const panel = new RelationPanel(() => ({ Name: "me", Level: 40 }), (type, data) => { if (connected) sent.push([type, data]); return connected; });
  return { panel, sent, $: (id) => nodes.get(id) };
}

test("the side of a mentorship comes from the levels, as in native", () => {
  assert.equal(mentorRole({ Level: 40 }, { Name: "a", Level: 12 }), "mentor");
  assert.equal(mentorRole({ Level: 12 }, { Name: "a", Level: 40 }), "student");
  assert.equal(mentorRole({ Level: 12 }, { Name: "", Level: 0 }), "none");
  assert.match(mentorLines({ Level: 40 }, { Name: "a", Level: 12, Online: true, MenteeEXP: 5 }).join(), /徒弟：a.*在线.*经验：5/);
  assert.equal(mentorLines({ Level: 12 }, { Name: "a", Level: 40 }).length, 1);
});

test("never married, divorced and married read differently", () => {
  assert.equal(shortDate("0001-01-01T00:00:00"), "");
  assert.deepEqual(loverLines({ Name: "", Date: "0001-01-01T00:00:00" }), ["未婚"]);
  assert.deepEqual(loverLines({ Name: "", Date: "2026-12-01T08:00:00" }), ["未婚", "上次离婚：2026-12-01"]);
  assert.match(loverLines({ Name: "b", Date: "2026-12-01T08:00:00", MarriedDays: 3, MapName: "" }).join(), /3 天.*不在线/);
});

test("requests of different kinds queue, and each gets its own answer", () => {
  const { panel, sent, $ } = setup();
  assert.equal($("relation-invite").hidden, true);
  panel.receive("MentorRequest", { Name: "a", Level: 9 });
  panel.receive("MarriageRequest", { Name: "b" });
  assert.match($("relation-invite-text").textContent, /a.*拜你为师/);
  panel.answer(true);
  assert.match($("relation-invite-text").textContent, /b 向你求婚/);
  panel.answer(false);
  panel.answer(true);
  assert.deepEqual(sent, [["MentorReply", { AcceptInvite: true }], ["MarriageReply", { AcceptInvite: false }]]);
  assert.equal($("relation-invite").hidden, true);
});

test("ending a mentorship takes two presses", () => {
  const { panel, sent } = setup();
  panel.cancelMentor();
  panel.receive("MentorUpdate", { Name: "a", Level: 9 });
  panel.cancelMentor();
  assert.deepEqual(sent, []);
  panel.cancelMentor();
  assert.deepEqual(sent.map(([type]) => type), ["CancelMentor"]);
  panel.disarm();
});

test("the marriage switch means recall once married, and a dead socket flips nothing", () => {
  const { panel } = setup();
  panel.toggleMarriage();
  panel.receive("LoverUpdate", { Name: "b" });
  panel.toggleMarriage();
  assert.deepEqual([panel.allowMarriage, panel.allowRecall], [true, true]);
  panel.reset();
  assert.deepEqual([panel.allowMarriage, panel.allowRecall, panel.lover], [false, false, null]);
  const offline = setup(false).panel;
  offline.toggleMentor();
  assert.equal(offline.allowMentor, false);
});
