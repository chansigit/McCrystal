import { itemIcon, foodGrade } from "./item-icon.js";
import { createIcons, Shirt, PackageOpen, FlaskConical, Trash2, Split } from "lucide";
import { MEAT } from "./roast.js";
import { BELT_SIZE, equipmentNames, usableTypes, equipSlot, canEquipAt, emptyBagSlot, applyInventoryPacket, equipRefusal, placeItem, clampCount } from "./inventory.js";
import { armourLook, equippedWeapon } from "./appearance.js";
import { itemGainSound } from "./item-sounds.js";
import { dialog } from "./ask.js";
import { attachTip, itemLines } from "./item-tip.js";

const $ = (id) => document.getElementById(id);
// A command is settled by the packet the server answers it with; only a split is
// acknowledged under a different name (S.SplitItem1 carries the result, S.SplitItem the new stack).
const acks = {
  MoveItem: "MoveItem", EquipItem: "EquipItem", RemoveItem: "RemoveItem",
  UseItem: "UseItem", DropItem: "DropItem", SplitItem: "SplitItem1",
};
// The server refuses a drop or a split without saying why, so name the causes it actually checks.
const failures = {
  DropItem: "无法丢弃：物品已绑定，或此地图禁止丢弃",
  SplitItem: "无法拆分：数量超出堆叠或背包已满",
};
export class InventoryUI {
  constructor(getUser, getInfo, send, getStats = () => ({})) {
    this.getStats = getStats;
    this.getUser = getUser; this.getInfo = getInfo; this.send = send;
    this.isGround = () => false;
    this.reset();
    window.addEventListener?.("pointermove", (event) => this.follow(event), { capture: true });
    window.addEventListener?.("pointerdown", (event) => this.press(event), { capture: true });
    $("item-action").onclick = () => this.selected && this.activate(this.selected);
    $("item-drop").onclick = () => this.dropItem();
    $("item-split").onclick = () => this.splitItem();
    $("drop-gold").onclick = () => this.dropGold();
  }
  reset() {
    clearTimeout(this.timer);
    this.putDown();
    this.pending = null; this.uncertain = false; this.selected = null; this.dragged = null;
    $("inventory-status").textContent = "";
    $("item-details").hidden = true;
  }
  item(ref) {
    return this.getUser()?.[ref.grid === "equipment" ? "Equipment" : "Inventory"]?.[ref.index];
  }
  available() { return !!this.getUser() && !this.getUser().Dead && !this.pending && !this.uncertain; }
  request(type, data) {
    if (!this.available()) return;
    this.pending = { type, data };
    $("inventory-status").textContent = "等待服务器确认…";
    this.send(type, data);
    // Nothing here is applied optimistically, so a late reply still lands correctly.
    // An unanswered command therefore only has to release the UI lock; keeping it, as
    // this timeout used to, stranded the whole bag until the player logged in again.
    this.timer = setTimeout(() => {
      this.pending = null;
      $("inventory-status").textContent = "服务器未回应，请重试";
      this.render();
    }, 8000);
    this.render();
  }
  receive(type, data) {
    if (!this.getUser()) return;
    if (this.pending && acks[this.pending.type] === type &&
        (type === "MoveItem" ? this.pending.data.From === data.From && this.pending.data.To === data.To
          : this.pending.data.UniqueID === data.UniqueID)) {
      const attempted = this.pending.type, sent = this.pending.data;
      clearTimeout(this.timer); this.pending = null;
      // Meat stays in the bag while it roasts, so its use is never granted; the chat says what came of it.
      const roasting = attempted === "UseItem" && this.getInfo(this.getUser().Inventory.find((i) => i?.UniqueID === sent.UniqueID)?.ItemIndex)?.Type === MEAT;
      $("inventory-status").textContent = data.Success || roasting ? ""
        : (attempted === "EquipItem" && this.whyNot(sent)) || failures[attempted] || "服务器未允许此操作";
    }
    try {
      if (type === "SplitItem") {
        if (data.Grid === 1 && data.Item) placeItem(this.getUser().Inventory, data.Item, this.getInfo(data.Item.ItemIndex));
      } else applyInventoryPacket(this.getUser(), type, data);
    }
    catch (error) { this.uncertain = true; $("inventory-status").textContent = error.message; }
    if (type === "DuraChanged" || type === "ItemRepaired") {
      this.updateAppearance(this.getUser()); this.renderDetails(this.getUser());
    }
    else this.render();
  }
  whyNot({ UniqueID, To }) {
    const user = this.getUser(), item = user.Inventory.find((i) => i?.UniqueID === UniqueID);
    return item ? equipRefusal(this.getInfo(item.ItemIndex), To, user, this.getStats(), this.getInfo) : "";
  }
  activate(ref) {
    const item = this.item(ref);
    if (!item || !this.available()) return;
    const info = this.getInfo(item.ItemIndex);
    if (!info) return;
    if (ref.grid === "equipment") {
      const To = emptyBagSlot(this.getUser().Inventory);
      if (To < 0) { $("inventory-status").textContent = "背包已满"; return; }
      this.request("RemoveItem", { Grid: 1, UniqueID: item.UniqueID, To });
    } else {
      const To = equipSlot(info, this.getUser().Equipment);
      if (To >= 0) this.request("EquipItem", { Grid: 1, UniqueID: item.UniqueID, To });
      else if (usableTypes.has(info.Type)) {
        const use = () => this.inBag(item) && this.request("UseItem", { Grid: 1, UniqueID: item.UniqueID });
        if (info.Type === 13 && info.Shape === 4) dialog.yes(`使用 ${info.Name}？`, use);
        else use();
      }
    }
  }
  /// <summary>The same item as it is now, wherever in the bag; undefined once it is gone.</summary>
  inBag({ UniqueID }) { return this.getUser()?.Inventory.find((i) => i?.UniqueID === UniqueID); }
  /// <summary>Uses any piece of meat again, which takes the one on the fire off it.</summary>
  takeOffFire() {
    const item = this.getUser()?.Inventory.find((i) => i && this.getInfo(i.ItemIndex)?.Type === MEAT);
    if (item) this.request("UseItem", { Grid: 1, UniqueID: item.UniqueID });
  }
  /// <summary>Takes an item in hand: its picture goes with the pointer until it is put somewhere.</summary>
  pickUp(ref, event) {
    const item = this.item(ref), info = item && this.getInfo(item.ItemIndex);
    if (!info || !this.available()) return;
    this.putDown();
    const picture = document.createElement("img");
    picture.id = "held-item"; picture.alt = ""; picture.src = itemIcon(info);
    document.body.append(picture);
    this.held = { ref, uniqueID: item.UniqueID, picture };
    this.follow(event);
    this.markHeld();
  }
  putDown() {
    this.held?.picture.remove();
    this.held = null;
    this.markHeld();
  }
  follow({ clientX, clientY }) {
    if (this.held) this.held.picture.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`;
  }
  markHeld() {
    const { grid, index } = this.held?.ref || {};
    document.querySelectorAll?.(".slot").forEach((slot) => slot.classList.toggle("held", slot.dataset.ref === `${grid}:${index}`));
  }
  /// <summary>Where a press puts what is in hand: on the ground it is dropped, a cell takes it by its own click, and anywhere else it goes back.</summary>
  press(event) {
    if (!this.held || event.target.closest?.(".slot")) return;
    const { ref } = this.held, item = this.item(ref);
    if (this.isGround(event.target)) {
      // Not a step or a blow as well.
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.button === 0 && item) {
        if (!this.available()) return;
        if (ref.grid === "bag") this.request("DropItem", { UniqueID: item.UniqueID, Count: item.Count, HeroInventory: false });
        else $("inventory-status").textContent = "先卸下来，才能丢掉";
      }
    }
    this.putDown();
  }
  // Native drop: a single item asks for confirmation, a stack asks for an amount instead.
  dropItem() {
    const ref = this.selected, item = ref?.grid === "bag" && this.item(ref);
    if (!item || !this.available()) return;
    const name = this.getInfo(item.ItemIndex)?.Name || "未知物品";
    const drop = (answer) => {
      const Count = clampCount(answer, this.inBag(item)?.Count || 0);
      if (!Count) { $("inventory-status").textContent = "丢弃数量无效"; return; }
      this.request("DropItem", { UniqueID: item.UniqueID, Count, HeroInventory: false });
    };
    if (item.Count > 1) dialog.count(`丢弃 ${name} 的数量（1-${item.Count}）`, item.Count, drop);
    else dialog.yes(`丢弃 ${name}？`, () => drop("1"));
  }
  // The server rejects a split that fills the bag or takes the whole stack, so ask for
  // an amount the server can actually honour rather than burning the lock on a refusal.
  splitItem(ref = this.selected) {
    const item = ref?.grid === "bag" && this.item(ref);
    if (!item || item.Count < 2 || !this.available()) return;
    if (emptyBagSlot(this.getUser().Inventory) < 0) { $("inventory-status").textContent = "背包已满"; return; }
    const name = this.getInfo(item.ItemIndex)?.Name || "未知物品", max = item.Count - 1;
    dialog.count(`拆分 ${name} 的数量（1-${max}）`, 1, (answer) => {
      const Count = clampCount(answer, (this.inBag(item)?.Count || 1) - 1);
      if (!Count) { $("inventory-status").textContent = "拆分数量无效"; return; }
      this.request("SplitItem", { Grid: 1, UniqueID: item.UniqueID, Count });
    });
  }
  // Gold is never acknowledged: the server answers a successful drop with S.LoseGold and
  // stays silent otherwise, so this must not take the inventory lock it could never release.
  dropGold() {
    const user = this.getUser();
    if (!user || user.Dead) return;
    const gold = Number(user.Gold || 0);
    if (gold < 1) { $("inventory-status").textContent = "没有可丢弃的金币"; return; }
    dialog.count(`丢弃金币的数量（1-${gold}）`, 1, (answer) => {
      const Amount = clampCount(answer, Number(this.getUser()?.Gold || 0));
      if (!Amount) { $("inventory-status").textContent = "金币数量无效"; return; }
      $("inventory-status").textContent = this.send("DropGold", { Amount }) ? `正在丢弃 ${Amount} 金币…` : "连接已断开";
    });
  }
  drop(from, to) {
    const item = this.item(from);
    if (!item || !this.available()) return;
    if (from.grid === "bag" && to.grid === "bag" && from.index !== to.index)
      this.request("MoveItem", { Grid: 1, From: from.index, To: to.index });
    else if (from.grid === "bag" && to.grid === "equipment" && canEquipAt(this.getInfo(item.ItemIndex), to.index))
      this.request("EquipItem", { Grid: 1, UniqueID: item.UniqueID, To: to.index });
    else if (from.grid === "equipment" && to.grid === "bag" && !this.item(to))
      this.request("RemoveItem", { Grid: 1, UniqueID: item.UniqueID, To: to.index });
  }
  slot(ref, label, quick = false) {
    const item = this.item(ref), info = item && this.getInfo(item.ItemIndex);
    const button = document.createElement("button");
    button.type = "button"; button.className = "slot";
    button.disabled = !this.available();
    button.draggable = !!item && this.available();
    button.setAttribute("aria-label", `${label}${item ? `：${info?.Name || "未知物品"}，${item.Count} 个` : "：空"}`);
    button.title = button.getAttribute("aria-label");
    attachTip(button, item, info);
    // The belt uses what it holds, and using it makes the sound.
    button.dataset.sound = info && !quick ? itemGainSound(info) : "";
    if (this.selected?.grid === ref.grid && this.selected?.index === ref.index) button.classList.add("selected");
    if (info) {
      const img = document.createElement("img");
      const grade = foodGrade(item, info);
      if (grade) button.dataset.grade = grade;
      img.src = itemIcon(info);
      img.alt = ""; img.draggable = false; button.append(img);
    }
    if (item?.Count > 1) {
      const count = document.createElement("small"); count.textContent = item.Count; button.append(count);
    }
    if (quick) {
      const key = document.createElement("span"); key.className = "belt-key";
      key.textContent = ref.index + 1; button.append(key);
    }
    button.dataset.ref = `${ref.grid}:${ref.index}`;
    if (this.held?.ref.grid === ref.grid && this.held.ref.index === ref.index) button.classList.add("held");
    button.onclick = (event) => {
      if (this.held) {
        const from = this.held.ref;
        this.putDown();
        if (from.grid !== ref.grid || from.index !== ref.index) this.drop(from, ref);
        return;
      }
      if (quick) { this.activate(ref); return; }
      // A mouse shows what an item is by resting on it. A finger cannot, so a tap opens the panel.
      if (event.pointerType !== "touch") {
        if (event.shiftKey) this.splitItem(ref);
        else if (event.detail < 2) this.pickUp(ref, event);
        return;
      }
      if (!item && this.selected && this.item(this.selected)) {
        this.drop(this.selected, ref); return;
      }
      this.selected = ref;
      document.querySelectorAll(".slot.selected").forEach((slot) => slot.classList.remove("selected"));
      button.classList.add("selected"); this.renderDetails(this.getUser());
    };
    button.ondblclick = () => { if (!quick) { this.putDown(); this.activate(ref); } };
    button.oncontextmenu = (e) => { e.preventDefault(); if (this.held) { this.putDown(); return; } this.activate(ref); };
    button.ondragstart = (e) => {
      this.putDown();
      this.dragged = { ...ref, uniqueID: item.UniqueID };
      e.dataTransfer.setData("text/plain", "crystal-item");
      e.dataTransfer.effectAllowed = "move";
    };
    button.ondragend = () => { this.dragged = null; };
    button.ondragover = (e) => { if (this.dragged) e.preventDefault(); };
    button.ondrop = (e) => {
      e.preventDefault();
      const from = this.dragged; this.dragged = null;
      if (from && this.item(from)?.UniqueID === from.uniqueID) this.drop(from, ref);
    };
    return button;
  }
  render() {
    const user = this.getUser();
    if (!user) return;
    if (this.held && this.item(this.held.ref)?.UniqueID !== this.held.uniqueID) this.putDown(); // used up or moved meanwhile
    const bag = document.createDocumentFragment();
    for (let i = BELT_SIZE; i < user.Inventory.length; i++) bag.append(this.slot({ grid: "bag", index: i }, `背包 ${i - BELT_SIZE + 1}`));
    $("inventory-grid").replaceChildren(bag);
    const belt = document.createDocumentFragment();
    for (let i = 0; i < Math.min(BELT_SIZE, user.Inventory.length); i++) belt.append(this.slot({ grid: "bag", index: i }, `快捷栏 ${i + 1}`, true));
    $("belt").replaceChildren(belt);
    const equipment = document.createDocumentFragment();
    for (let i = 0; i < user.Equipment.length; i++) {
      const entry = document.createElement("div"); entry.className = "equipment-entry";
      const label = document.createElement("span"); label.textContent = equipmentNames[i];
      entry.append(this.slot({ grid: "equipment", index: i }, equipmentNames[i]), label); equipment.append(entry);
    }
    $("equipment-grid").replaceChildren(equipment);
    $("gold").textContent = `金币 ${Number(user.Gold || 0).toLocaleString()} · 背包 ${user.Inventory.slice(BELT_SIZE).filter(Boolean).length}/${user.Inventory.length - BELT_SIZE}`;
    $("drop-gold").disabled = !!user.Dead || Number(user.Gold || 0) < 1;
    this.updateAppearance(user);
    this.renderDetails(user);
  }
  renderDetails(user) {
    const item = this.selected && this.item(this.selected), info = item && this.getInfo(item.ItemIndex);
    $("item-details").hidden = !item;
    $("item-name").textContent = info?.Name || "未知物品";
    $("item-stats").textContent = itemLines(item, info).join(" · ");
    const removing = this.selected?.grid === "equipment", equipping = equipSlot(info, user.Equipment) >= 0;
    const action = $("item-action");
    action.hidden = !item || (!removing && !equipping && !usableTypes.has(info?.Type));
    action.disabled = !this.available();
    action.replaceChildren();
    const icon = document.createElement("i"); icon.dataset.lucide = removing ? "package-open" : equipping ? "shirt" : "flask-conical";
    const text = document.createElement("span"); text.textContent = removing ? "卸下" : equipping ? "装备" : "使用";
    action.append(icon, text);
    createIcons({ icons: { Shirt, PackageOpen, FlaskConical }, root: action });
    // Only bag items can be thrown away or split; equipment has to be taken off first.
    const bagged = this.selected?.grid === "bag" && !!item;
    this.extraAction("item-drop", bagged, "trash-2", "丢弃");
    this.extraAction("item-split", bagged && item.Count > 1, "split", "拆分");
  }
  extraAction(id, visible, lucide, label) {
    const button = $(id);
    button.hidden = !visible;
    button.disabled = !this.available();
    button.replaceChildren();
    if (!visible) return;
    const icon = document.createElement("i"); icon.dataset.lucide = lucide;
    const text = document.createElement("span"); text.textContent = label;
    button.append(icon, text);
    createIcons({ icons: { Trash2, Split }, root: button });
  }
  hideDetails() {
    this.putDown();
    this.selected = null;
    $("item-details").hidden = true;
    document.querySelectorAll(".slot.selected").forEach((slot) => slot.classList.remove("selected"));
  }
  updateAppearance(user) {
    user.Armour = armourLook(this.getInfo(user.Equipment[1]?.ItemIndex), user.Gender);
    const weapon = user.Equipment[0];
    Object.assign(user, equippedWeapon(weapon, this.getInfo(weapon?.ItemIndex)));
  }
}
