import { itemIcon } from "./item-icon.js";
import { attachTip } from "./item-tip.js";
import { emptyBagSlot } from "./inventory.js";
import { blockedFromStorage, slotLabel } from "./storage.js";
import { applyGridMove, firstEmptySlot } from "./grid-transfer.js";

const $ = (id) => document.getElementById(id);

// Shared/Enums.cs GuildRankOptions. The bit number is what C.EditGuildMember sends.
export const RECRUIT = 2, KICK = 4, STORE = 8, RETRIEVE = 16, NOTICE = 64, CHANGE_RANK = 1;
// 32 is alliances, which nothing in the engine lets a player make, and 128 is guild buffs,
// which 1.76 does not have, so neither is offered.
export const RANK_OPTIONS = [
  [0, "调整职位"], [1, "招收成员"], [2, "开除成员"],
  [3, "存入仓库"], [4, "取出仓库"], [6, "修改公告"],
];
export const NOTICE_LINES = 200, NOTICE_LENGTH = 2000;

/// <summary>Whose rank and options the player has, out of the server's list of ranks.</summary>
export function ownRank(ranks, name) {
  const index = ranks.findIndex((rank) => rank.Members?.some((member) => member.Name === name));
  return index < 0 ? null : { index, options: ranks[index].Options };
}

// GuildObject.ChangeRank and DeleteMember: the leaders' rank may touch anybody, any other
// rank only those below it.
export function outranks(mine, theirs) { return mine === 0 || mine < theirs; }

/// <summary>Why a guild name cannot be used, or an empty string.</summary>
export function guildNameProblem(name) {
  if (name.length < 3 || name.length > 20) return "行会名要 3 到 20 个字";
  if (!/^[\u4e00-\u9fa5_A-Za-z0-9]+$/.test(name)) return "行会名只能用汉字、字母、数字和下划线";
  return "";
}

/// <summary>The text of a notice as the lines the server keeps, or an error.</summary>
export function noticeLines(text) {
  const lines = text.replace(/\r/g, "").replace(/\t/g, " ").trimEnd().split("\n");
  if (lines.length > NOTICE_LINES) throw new Error(`公告最多 ${NOTICE_LINES} 行`);
  if (text.length > NOTICE_LENGTH) throw new Error(`公告最多 ${NOTICE_LENGTH} 字`);
  return lines;
}

// S.GuildStorageItemChange: 0 store, 1 retrieve, 2 move. It goes to the whole guild, so the
// bag only changes when the player made the transfer themself. 3 and up are refusals.
export function applyGuildItem(bag, items, p, own) {
  const desync = { slot: "行会仓库位置同步异常，请重新登录", source: "行会仓库物品同步异常，请重新登录", target: "行会仓库目标格同步异常，请重新登录" };
  if (p.Type === 0) {
    if (items) items[p.To] = p.Item?.Item ?? null;
    if (own) bag[p.From] = null;
  } else if (p.Type === 1) {
    if (own) applyGridMove(items, bag, p.From, p.To, desync);
    else if (items) items[p.From] = null;
  } else if (p.Type === 2 && items) {
    [items[p.To], items[p.From]] = [items[p.From], items[p.To]];
  }
}

export class GuildPanel {
  constructor(getUser, getInfo, send, say, bagChanged) {
    this.getUser = getUser; this.getInfo = getInfo; this.send = send; this.say = say; this.bagChanged = bagChanged;
    this.panel = $("guild-panel");
    $("guild-close").onclick = () => this.close();
    for (const tab of ["notice", "members", "ranks", "storage"])
      $(`guild-tab-${tab}`).onclick = () => { this.tab = tab; this.status(""); this.refresh(); };
    $("guild-notice-save").onclick = () => this.saveNotice();
    $("guild-notice-text").oninput = () => { this.edited = true; };
    $("guild-add").onclick = () => this.invite($("guild-member-name").value);
    $("guild-allow").onclick = () => this.command("@ALLOWGUILD");
    $("guild-leave").onclick = () => this.confirm("leave", () => this.command("@LEAVEGUILD"));
    $("guild-rank-add").onclick = () => this.edit(4);
    $("guild-deposit").onclick = () => this.gold(0);
    $("guild-withdraw").onclick = () => this.gold(1);
    $("guild-accept").onclick = () => this.answer(true);
    $("guild-decline").onclick = () => this.answer(false);
    $("guild-name-form").onsubmit = (event) => { event.preventDefault(); this.submitName(); };
    $("guild-name-cancel").onclick = () => this.cancelName();
    for (const id of ["guild-name-input", "guild-member-name", "guild-gold", "guild-notice-text"])
      $(id).onkeydown = (event) => {
        if (event.key === "Escape") { event.target.blur(); if (id === "guild-name-input") this.cancelName(); }
        if (event.key === "Enter" && id === "guild-member-name") { event.preventDefault(); this.invite(event.target.value); }
      };
    this.reset();
  }
  reset() {
    clearTimeout(this.timer); clearTimeout(this.confirmTimer);
    this.info = null; this.rankID = null; this.options = 0;
    this.ranks = null; this.notice = null; this.items = null;
    this.staleMembers = this.staleNotice = true; this.askedItems = false;
    this.edited = false; this.pending = null; this.confirming = null; this.asking = null;
    this.tab = "notice";
    this.panel.hidden = true;
    $("guild-invite").hidden = true; $("guild-name-form").hidden = true;
    this.status("");
  }
  toggle() { if (this.panel.hidden) { this.panel.hidden = false; this.refresh(); } else this.close(); }
  close() { this.panel.hidden = true; this.edited = false; }
  status(text) { $("guild-status").textContent = text; }
  self() { return this.getUser()?.Name || ""; }
  can(option) { return !!(this.options & option); }
  command(text) { if (!this.say(text)) this.status("连接已断开"); }
  request(type, data) {
    const sent = this.send(type, data);
    if (!sent) this.status("连接已断开");
    return sent;
  }
  // window.confirm would stop the game, so a button that cannot be undone wants a second press.
  confirm(key, action) {
    clearTimeout(this.confirmTimer);
    if (this.confirming === key) { this.confirming = null; action(); this.render(); return; }
    this.confirming = key;
    this.confirmTimer = setTimeout(() => { this.confirming = null; this.render(); }, 4000);
    this.render();
  }

  // Being asked: to join a guild, or for a name by the King.
  ask(name) { $("guild-invite-name").textContent = `${name} 邀请你加入行会`; $("guild-invite").hidden = false; }
  answer(accept) { $("guild-invite").hidden = true; this.request("GuildInvite", { AcceptInvite: accept }); }
  askName(kind) {
    this.asking = kind;
    $("guild-name-title").textContent = kind === "war" ? "向哪个行会宣战？" : "给行会取个名字";
    $("guild-name-hint").textContent = kind === "war"
      ? "战争费用从行会资金里扣"
      : "3 到 20 个字，汉字、字母、数字和下划线。建立时收 100 万金币和一个沃玛号角";
    $("guild-name-input").value = "";
    $("guild-name-form").hidden = false;
    $("guild-name-input").focus();
  }
  submitName() {
    const name = $("guild-name-input").value.trim();
    if (this.asking === "war") {
      if (!name) return;
      if (!this.request("GuildWarReturn", { Name: name })) return;
    } else {
      const problem = guildNameProblem(name);
      if (problem) { $("guild-name-hint").textContent = problem; return; }
      if (!this.request("GuildNameReturn", { Name: name })) return;
    }
    this.closeName();
  }
  cancelName() {
    // An empty name is how the server is told the player thought better of it.
    if (this.asking === "create") this.request("GuildNameReturn", { Name: "" });
    this.closeName();
  }
  closeName() { this.asking = null; $("guild-name-input").blur(); $("guild-name-form").hidden = true; }

  edit(ChangeType, Name = "", RankIndex = 0, RankName = "") {
    return this.request("EditGuildMember", { ChangeType, Name, RankIndex, RankName });
  }
  invite(value) {
    const name = String(value || "").trim();
    if (!name) { this.status("请输入要邀请的角色名"); return; }
    if (this.edit(0, name)) {
      $("guild-member-name").value = "";
      this.status("邀请已发出。对方要先在行会窗口点「切换行会邀请」，没成功的原因会写在聊天里");
    }
  }
  renameRank(index, value) {
    const name = value.trim();
    if (name === this.ranks[index].Name) return;
    if (name.length < 3 || name.length > 20 || name.includes("\\")) { this.status("职位名要 3 到 20 个字"); this.render(); return; }
    this.edit(3, "", index, name);
  }
  saveNotice() {
    try {
      const notice = noticeLines($("guild-notice-text").value);
      if (this.request("EditGuildNotice", { notice })) { this.edited = false; this.status("公告已提交"); }
    } catch (error) { this.status(error.message); }
  }
  gold(Type) {
    const Amount = Number($("guild-gold").value);
    if (!Number.isInteger(Amount) || Amount < 1 || Amount > 0xffffffff) { this.status("请输入金币数"); return; }
    if (this.request("GuildStorageGoldChange", { Type, Amount })) { $("guild-gold").value = ""; this.status(""); }
  }
  transfer(grid, index) {
    if (this.pending || !this.items) return;
    const bag = this.getUser().Inventory, store = grid === "bag";
    const item = (store ? bag : this.items)[index];
    if (!item) return;
    if (!this.can(store ? STORE : RETRIEVE)) { this.status(store ? "你的职位不能存入行会仓库" : "你的职位不能从行会仓库取东西"); return; }
    if (store && blockedFromStorage(item, this.getInfo(item.ItemIndex))) { this.status("此物品无法存入仓库"); return; }
    const to = store ? firstEmptySlot(this.items) : emptyBagSlot(bag);
    if (to < 0) { this.status(store ? "行会仓库已满" : "背包已满"); return; }
    if (!this.request("GuildStorageItemChange", { Type: store ? 0 : 1, From: index, To: to })) return;
    this.pending = true;
    this.status("等待服务器确认…");
    // Not every refusal is answered with a packet; some are only a line of chat.
    this.timer = setTimeout(() => { this.settle("服务器没有答应，原因见聊天"); this.render(); }, 3000);
    this.render();
  }
  settle(text) { clearTimeout(this.timer); this.pending = null; this.status(text); }

  receive(type, p) {
    const user = this.getUser();
    switch (type) {
      case "GuildInvite": this.ask(p.Name); return;
      case "GuildNameRequest": this.askName("create"); return;
      case "GuildRequestWar": this.askName("war"); return;
      case "GuildStatus": {
        const before = this.info?.GuildName || "";
        if (user) { user.GuildName = p.GuildName; user.GuildRankName = p.GuildRankName; }
        if (!p.GuildName) { const open = !this.panel.hidden; this.reset(); this.panel.hidden = !open; break; }
        this.info = p; this.options = p.MyOptions; this.rankID = p.MyRankId;
        if (!before) { this.staleMembers = this.staleNotice = true; this.items = null; this.askedItems = false; }
        break;
      }
      case "GuildExpGain": if (this.info) this.info.Experience += p.Amount; break;
      case "GuildNoticeChange":
        if (p.update === -1) this.staleNotice = true;
        else { this.notice = p.notice || []; this.staleNotice = false; }
        break;
      case "GuildMemberChange":
        if (p.Status === 255) {
          this.ranks = p.Ranks || []; this.staleMembers = false;
          const mine = ownRank(this.ranks, this.self());
          if (mine) { this.rankID = mine.index; this.options = mine.options; }
          if (this.info) this.info.MemberCount = this.ranks.reduce((sum, rank) => sum + rank.Members.length, 0);
          break;
        }
        // Every other status is one change to that list; asking again is simpler than
        // applying it, and a new rank moves the ones after it.
        this.staleMembers = true;
        if (p.Status === 8 && p.Ranks?.[0]) { this.options = p.Ranks[0].Options; this.rankID = p.Ranks[0].Index; }
        if (this.info && p.Status === 2) this.info.MemberCount++;
        if (this.info && (p.Status === 3 || p.Status === 4)) this.info.MemberCount--;
        break;
      case "GuildStorageGoldChange":
        if (this.info) this.info.Gold = Math.max(0, this.info.Gold + (p.Type === 0 || p.Type === 3 ? p.Amount : -p.Amount));
        break;
      case "GuildStorageList":
        this.items = (p.Items || []).map((slot) => slot?.Item ?? null);
        break;
      case "GuildStorageItemChange": {
        if (p.Type > 2) { this.settle("服务器没有答应，原因见聊天"); break; }
        const own = p.User === user?.RealId;
        if (own) this.settle("");
        try { if (user) applyGuildItem(user.Inventory, this.items, p, own); }
        catch (error) { this.items = null; this.status(error.message); }
        if (own) this.bagChanged();
        break;
      }
      default: return;
    }
    this.refresh();
  }
  /// <summary>Draws the window and asks for whatever the open tab is missing.</summary>
  refresh() {
    if (this.panel.hidden) return;
    if (this.info) {
      if (this.staleNotice && this.tab === "notice") { this.staleNotice = false; this.send("RequestGuildInfo", { Type: 0 }); }
      if (this.staleMembers && this.tab !== "storage") { this.staleMembers = false; this.send("RequestGuildInfo", { Type: 1 }); }
      // The server sends the vault once per login and every change after that.
      if (this.tab === "storage" && !this.items && !this.askedItems) {
        this.askedItems = true;
        this.send("GuildStorageItemChange", { Type: 3, From: 0, To: 0 });
      }
    }
    this.render();
  }

  button(text, action, danger = false) {
    const node = document.createElement("button");
    node.type = "button"; node.textContent = text; node.onclick = action;
    if (danger) node.className = "danger";
    return node;
  }
  memberRow(member, index) {
    const row = document.createElement("div");
    row.className = "group-row";
    const self = member.Name === this.self(), label = document.createElement("span");
    label.textContent = `${member.Name}${self ? "（你）" : ""}`;
    if (!member.Online) { label.className = "guild-offline"; label.textContent += " · 不在线"; }
    row.append(label);
    if (this.can(CHANGE_RANK) && outranks(this.rankID, index) && this.ranks.length > 1) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `${member.Name} 的职位`);
      this.ranks.forEach((rank, target) => {
        const option = document.createElement("option");
        option.value = String(target); option.textContent = rank.Name; option.selected = target === index;
        select.append(option);
      });
      select.onchange = () => {
        this.edit(2, member.Name, Number(select.value), this.ranks[select.value].Name);
        select.blur();
        // A refusal is only a line of chat, so show what the server last said until it changes.
        select.value = String(index);
      };
      row.append(select);
    }
    if (!self && this.can(KICK) && outranks(this.rankID, index)) {
      const key = `kick:${member.Name}`;
      row.append(this.button(this.confirming === key ? "确定开除" : "开除", () => this.confirm(key, () => this.edit(1, member.Name))));
    }
    return row;
  }
  rankBlock(rank, index) {
    const block = document.createElement("div");
    block.className = "guild-rank";
    // The leaders may rename their own rank, but nobody may change the options of their own.
    const rename = this.can(CHANGE_RANK) && this.rankID <= index;
    const change = this.can(CHANGE_RANK) && this.rankID < index;
    const name = document.createElement("input");
    name.value = rank.Name; name.maxLength = 20; name.disabled = !rename;
    name.setAttribute("aria-label", "职位名");
    name.onchange = () => this.renameRank(index, name.value);
    name.onkeydown = (event) => { if (event.key === "Enter" || event.key === "Escape") name.blur(); };
    block.append(name);
    for (const [bit, text] of RANK_OPTIONS) {
      const label = document.createElement("label"), box = document.createElement("input");
      box.type = "checkbox"; box.checked = !!(rank.Options & (1 << bit)); box.disabled = !change;
      // The server flips the option when told "false", so one change at a time.
      box.onchange = () => { box.disabled = true; this.edit(5, String(box.checked), index, String(bit)); };
      label.append(box, text);
      block.append(label);
    }
    return block;
  }
  slot(grid, index) {
    const item = (grid === "bag" ? this.getUser().Inventory : this.items)[index], info = item && this.getInfo(item.ItemIndex);
    const place = grid === "bag" ? slotLabel("bag", index) : `行会仓库 ${index + 1}`;
    const button = document.createElement("button");
    button.type = "button"; button.className = "slot"; button.disabled = !!this.pending;
    button.setAttribute("aria-label", `${place}${item ? `：${info?.Name || "未知物品"}，${item.Count} 个` : "：空"}`);
    button.title = button.getAttribute("aria-label");
    attachTip(button, item, info);
    if (info) {
      const image = document.createElement("img");
      image.src = itemIcon(info);
      image.alt = ""; image.draggable = false; button.append(image);
    }
    if (item?.Count > 1) { const count = document.createElement("small"); count.textContent = item.Count; button.append(count); }
    button.onclick = () => this.transfer(grid, index);
    return button;
  }
  render() {
    if (this.panel.hidden) return;
    const info = this.info;
    $("guild-title").textContent = info ? info.GuildName : "行会";
    $("guild-none").hidden = !!info; $("guild-body").hidden = !info;
    if (!info) return;
    $("guild-summary").textContent = `${info.Level} 级 · 成员 ${info.MemberCount}${info.MaxMembers ? `/${info.MaxMembers}` : ""} · 资金 ${Number(info.Gold).toLocaleString()}`
      + `${this.ranks?.[this.rankID] ? ` · 你是「${this.ranks[this.rankID].Name}」` : ""}`;
    for (const tab of ["notice", "members", "ranks", "storage"]) {
      $(`guild-${tab}`).hidden = this.tab !== tab;
      $(`guild-tab-${tab}`).setAttribute("aria-pressed", String(this.tab === tab));
    }
    $("guild-leave").textContent = this.confirming === "leave" ? "再按一次确定退出" : "退出行会";
    if (this.tab === "notice") {
      const text = $("guild-notice-text"), may = this.can(NOTICE);
      text.readOnly = !may; $("guild-notice-save").hidden = !may;
      text.placeholder = this.notice ? "还没有公告" : "正在读取…";
      // A redraw must not throw away what is being typed.
      if (!this.edited) text.value = (this.notice || []).join("\n");
    } else if (this.tab === "members") {
      $("guild-invite-row").hidden = !this.can(RECRUIT);
      const list = document.createDocumentFragment();
      (this.ranks || []).forEach((rank, index) => {
        if (!rank.Members.length) return;
        const title = document.createElement("h3");
        title.textContent = rank.Name;
        list.append(title, ...rank.Members.map((member) => this.memberRow(member, index)));
      });
      $("guild-member-list").replaceChildren(list);
    } else if (this.tab === "ranks") {
      $("guild-rank-add").hidden = !this.can(CHANGE_RANK);
      const editing = document.activeElement?.closest?.(".guild-rank input:not([type=checkbox])");
      if (!editing) $("guild-rank-list").replaceChildren(...(this.ranks || []).map((rank, index) => this.rankBlock(rank, index)));
    } else {
      $("guild-withdraw").hidden = this.rankID !== 0;
      $("guild-item-grid").replaceChildren(...(this.items || []).map((_, index) => this.slot("guild", index)));
      $("guild-bag-grid").replaceChildren(...this.getUser().Inventory.map((_, index) => this.slot("bag", index)));
    }
  }
}
