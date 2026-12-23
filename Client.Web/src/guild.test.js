import test from "node:test";
import assert from "node:assert/strict";
import { applyGuildItem, guildNameProblem, noticeLines, outranks, ownRank, GuildPanel } from "./guild.js";

function setup() {
  const nodes = new Map(), sent = [], said = [];
  const node = () => ({ hidden: true, textContent: "", value: "", children: [], setAttribute() {}, getAttribute() { return ""; }, focus() {}, blur() {},
    append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c.flatMap((x) => x.fragment ? x.children : [x]); } });
  globalThis.document = {
    getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
    createElement: node, createDocumentFragment: () => ({ ...node(), fragment: true }),
  };
  const user = { Name: "me", RealId: 7, Inventory: Array(46).fill(null) };
  let bag = 0;
  const panel = new GuildPanel(() => user, () => null, (type, data) => { sent.push([type, data]); return true; },
    (text) => { said.push(text); return true; }, () => { bag++; });
  return { panel, user, sent, said, bagChanges: () => bag, $: document.getElementById };
}
const status = { GuildName: "测试行会", MyOptions: 255, MyRankId: 0, Level: 0, Gold: 100, MemberCount: 2, MaxMembers: 5, Experience: 0 };
const member = (Name, Online = true) => ({ Name, Online });
const ranks = [{ Name: "Leader", Options: 255, Index: 0, Members: [member("me")] }, { Name: "Members", Options: 8, Index: 1, Members: [member("b", false)] }];

test("names, notices and ranks follow the server's rules", () => {
  assert.equal(guildNameProblem("测试行会"), "");
  for (const bad of ["ab", "a b c", "abc[x]", "x".repeat(21)]) assert.notEqual(guildNameProblem(bad), "");
  assert.deepEqual(noticeLines("a\r\n\r\n\tb\n\n"), ["a", "", " b"]);
  assert.throws(() => noticeLines("\n".repeat(200) + "x"), /200/);
  assert.deepEqual(ownRank(ranks, "b"), { index: 1, options: 8 });
  assert.equal(ownRank(ranks, "nobody"), null);
  assert.ok(outranks(0, 0) && outranks(1, 2) && !outranks(1, 1));
});

test("a transfer in the guild vault only moves the bag of whoever made it", () => {
  const a = { UniqueID: 1 }, bag = [a, null], items = [null, null];
  applyGuildItem(bag, items, { Type: 0, From: 0, To: 1, Item: { Item: a } }, true);
  assert.deepEqual([bag, items], [[null, null], [null, a]]);
  applyGuildItem(bag, items, { Type: 2, From: 1, To: 0 }, false);
  assert.deepEqual(items, [a, null]);
  applyGuildItem(bag, items, { Type: 1, From: 0, To: 1 }, true);
  assert.deepEqual([bag, items], [[null, a], [null, null]]);
  items[0] = a; bag[0] = a;
  applyGuildItem(bag, items, { Type: 1, From: 0, To: 0 }, false);
  assert.deepEqual([bag[0], items[0]], [a, null]);
  applyGuildItem(bag, null, { Type: 0, From: 0, To: 1, Item: { Item: a } }, false);
  assert.equal(bag[0], a);
});

test("the King's question is answered with a name, or with nothing", () => {
  const { panel, sent, $ } = setup();
  panel.receive("GuildNameRequest", {});
  assert.equal($("guild-name-form").hidden, false);
  $("guild-name-input").value = "ab"; panel.submitName();
  assert.equal(sent.length, 0);
  $("guild-name-input").value = " 测试行会 "; panel.submitName();
  assert.deepEqual(sent.pop(), ["GuildNameReturn", { Name: "测试行会" }]);
  assert.equal($("guild-name-form").hidden, true);
  panel.receive("GuildNameRequest", {}); panel.cancelName();
  assert.deepEqual(sent.pop(), ["GuildNameReturn", { Name: "" }]);
  panel.receive("GuildRequestWar", {}); $("guild-name-input").value = "对手"; panel.submitName();
  assert.deepEqual(sent.pop(), ["GuildWarReturn", { Name: "对手" }]);
});

test("the open tab asks once for what it is missing, and again when it changed", () => {
  const { panel, sent, user } = setup();
  panel.receive("GuildStatus", status);
  assert.equal(user.GuildName, "测试行会");
  assert.equal(sent.length, 0);
  panel.toggle();
  assert.deepEqual(sent.map(([type, data]) => type + data.Type), ["RequestGuildInfo0", "RequestGuildInfo1"]);
  sent.length = 0;
  panel.receive("GuildMemberChange", { Status: 255, Ranks: ranks });
  panel.receive("GuildNoticeChange", { update: 0, notice: ["hi"] });
  assert.equal(sent.length, 0);
  panel.receive("GuildMemberChange", { Status: 2, Name: "c" });
  assert.deepEqual(sent, [["RequestGuildInfo", { Type: 1 }]]);
  sent.length = 0;
  panel.tab = "storage"; panel.refresh(); panel.refresh();
  assert.deepEqual(sent, [["GuildStorageItemChange", { Type: 3, From: 0, To: 0 }]]);
});

test("storing waits for the server, a refusal frees the window, and leaving clears it", () => {
  const { panel, sent, user, said, bagChanges, $ } = setup();
  const item = { UniqueID: 1, ItemIndex: 1, Count: 1 };
  user.Inventory[8] = item;
  panel.receive("GuildStatus", status); panel.tab = "storage"; panel.toggle();
  panel.receive("GuildStorageList", { Items: [null, null] });
  sent.length = 0;
  panel.transfer("bag", 8); panel.transfer("bag", 8);
  assert.deepEqual(sent, [["GuildStorageItemChange", { Type: 0, From: 8, To: 0 }]]);
  panel.receive("GuildStorageItemChange", { Type: 3, From: 8, To: 0 });
  assert.equal(user.Inventory[8], item);
  assert.equal(panel.pending, null);
  panel.transfer("bag", 8);
  panel.receive("GuildStorageItemChange", { Type: 0, User: 7, From: 8, To: 0, Item: { Item: item } });
  assert.deepEqual([user.Inventory[8], panel.items[0], bagChanges()], [null, item, 1]);
  panel.receive("GuildStorageGoldChange", { Type: 1, Amount: 40, Name: "b" });
  assert.equal(panel.info.Gold, 60);
  $("guild-leave").onclick();
  assert.equal(said.length, 0);
  $("guild-leave").onclick();
  assert.deepEqual(said, ["@LEAVEGUILD"]);
  panel.receive("GuildStatus", { GuildName: "", MyOptions: 0 });
  assert.deepEqual([user.GuildName, panel.info, panel.items], ["", null, null]);
  clearTimeout(panel.timer);
});
