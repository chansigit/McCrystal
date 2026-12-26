// The window a click on a campfire or a butcher's hearth opens. The server decides everything
// (Server/MirObjects/Cook.cs); this asks with [@FIRE …] keys, naming things by their place in the bag,
// and hears of the fire in a timer called fire:<id>: Type its heat in hundredths, Seconds what is left to burn.
import { createIcons, X } from "lucide";
import { MEAT } from "./roast.js";
import { duration } from "./buffs.js";
import { foodGrade, isLeaf, isSpice, isWood, itemIcon, qualityOf } from "./item-icon.js";
import { attachTip } from "./item-tip.js";

/// <summary>How near the cook has to be: Campfire.Reach.</summary>
export const REACH = 2;
const ASK = 5000;
export const fireKey = (...words) => `[${["@FIRE", ...words].join(" ")}]`;
export const heatWord = (heat) => (heat >= 95 ? "最旺" : heat >= 85 ? "很旺" : heat >= 70 ? "普通" : "不旺");

/// <summary>What there is to choose from in a bag, each with its place.</summary>
export function bagFor(bag, getInfo, wanted) {
  return (bag || []).map((item, slot) => ({ item, slot, info: item && getInfo(item.ItemIndex) })).filter(({ info }) => info && wanted(info));
}

export class FirePanel {
  constructor({ getUser, getInfo, getFire, send, roast, root = document.getElementById("fire-panel"), clock = () => performance.now() }) {
    Object.assign(this, { getUser, getInfo, getFire, send, roast, root, clock });
    this.id = null;
    createIcons({ icons: { X }, root });
    this.part("[data-close]").onclick = () => this.close();
    this.part("[data-start]").onclick = () => this.start();
    this.part("[data-out]").onclick = () => this.ask("OUT");
    setInterval(() => this.tick(), 500).unref?.();
  }
  part(name) { return this.root.querySelector(name); }
  get open() { return this.id !== null; }
  get near() {
    const at = this.getUser()?.Location, fire = this.getFire(this.id)?.Location;
    return !!at && !!fire && Math.max(Math.abs(at.X - fire.X), Math.abs(at.Y - fire.Y)) <= REACH;
  }
  ask(...words) { if (this.open) this.send("CallNPC", { ObjectID: this.id, Key: fireKey(...words) }); }
  show(id) {
    if (this.id !== id) {
      this.id = id; this.fire = null; this.meat = null; this.spice = null; this.asked = -ASK;
      this.say("");
    }
    this.root.hidden = false;
    this.tick(); this.render();
  }
  /// <summary>Closing the window takes the meat off, so that none burns unseen.</summary>
  close() {
    if (!this.open) return;
    if (this.roast.active) this.ask("OFF");
    this.id = null; this.root.hidden = true;
  }
  reset() { this.id = null; this.root.hidden = true; }
  receive(packet) {
    const id = /^fire:(\d+)$/.exec(packet.Key)?.[1];
    if (id == null) return false;
    if (+id === this.id) {
      this.fire = { heat: packet.Type, until: this.clock() + packet.Seconds * 1000 };
      this.tick();
    }
    return true;
  }
  say(text) { this.part("[data-says]").textContent = text; }
  /// <summary>The server's own words about a fire come as hints.</summary>
  hear(text) { if (this.open && this.near) this.say(text); }
  start() {
    if (this.roast.active || !this.meat) return;
    const at = (id) => this.getUser().Inventory.findIndex((item) => item?.UniqueID === id);
    const meat = at(this.meat), spice = this.spice ? at(this.spice) : -1;
    if (meat >= 0) this.ask("ROAST", meat, ...(spice >= 0 ? [spice] : []));
  }
  tick() {
    if (!this.open) return;
    const fire = this.getFire(this.id);
    if (!fire) { this.reset(); return; }
    const near = this.near, hearth = !!fire.definition.hearth;
    if (near && this.clock() - this.asked >= ASK) { this.asked = this.clock(); this.ask(); }
    this.part("[data-name]").textContent = hearth ? "长明灶" : "火堆";
    this.root.dataset.kind = hearth ? "hearth" : "wild";
    const heat = this.fire?.heat;
    this.part("[data-heat]").textContent = heat == null ? (near ? "…" : "走近一点") : `火力 ${heat}% · ${heatWord(heat)}`;
    this.part("[data-flame]").style.width = `${heat ?? 0}%`;
    const left = this.fire ? Math.max(0, this.fire.until - this.clock()) : 0;
    this.part("[data-left]").textContent = hearth ? (left ? `添的柴还能烧 ${duration(left)}` : "永不熄灭，添柴更旺") : this.fire ? `还能烧 ${duration(left)}` : "";
    this.part("[data-start]").disabled = !near || !this.meat || this.roast.active;
    this.part("[data-out]").disabled = !near || this.roast.active;
    if (this.roast.active !== this.wasRoasting) { this.wasRoasting = this.roast.active; this.root.classList.toggle("roasting", this.wasRoasting); }
  }
  render() {
    if (!this.open) return;
    const bag = this.getUser()?.Inventory, hearth = !!this.getFire(this.id)?.definition.hearth;
    const meats = bagFor(bag, this.getInfo, (info) => info.Type === MEAT || isLeaf(info)).sort((a, b) => qualityOf(b.item) - qualityOf(a.item));
    const spices = hearth ? bagFor(bag, this.getInfo, isSpice).sort((a, b) => b.info.Effect - a.info.Effect) : [];
    if (!meats.some(({ item }) => item.UniqueID === this.meat)) this.meat = meats[0]?.item.UniqueID ?? null;
    if (!spices.some(({ item }) => item.UniqueID === this.spice)) this.spice = null;
    const tea = isLeaf(meats.find(({ item }) => item.UniqueID === this.meat)?.info);
    if (tea) { this.spice = null; spices.length = 0; }
    this.part("[data-start]").textContent = tea ? "焙茶" : "开烤";
    this.fill("[data-meats]", meats, "背包里没有生肉，也没有鲜茶叶", ({ item }) => item.UniqueID === this.meat, ({ item }) => { this.meat = item.UniqueID; });
    this.fill("[data-spices]", spices, tea ? "焙茶不放香料，火越文越好" : "没有香料，屠夫那里有卖", ({ item }) => item.UniqueID === this.spice,
      ({ item }) => { this.spice = this.spice === item.UniqueID ? null : item.UniqueID; });
    this.fill("[data-woods]", bagFor(bag, this.getInfo, isWood), "没有木柴，屠夫和杂货铺有卖", () => false, ({ slot }) => this.ask("FEED", slot));
    this.tick();
  }
  fill(name, things, empty, chosen, press) {
    this.part(name).replaceChildren(...things.map((thing) => {
      const button = document.createElement("button"), picture = document.createElement("img");
      button.type = "button"; button.className = "slot";
      picture.src = itemIcon(thing.info); picture.alt = thing.info.Name;
      button.append(picture);
      if (thing.item.Count > 1) { const count = document.createElement("small"); count.textContent = thing.item.Count; button.append(count); }
      const grade = foodGrade(thing.item, thing.info);
      if (grade) button.dataset.grade = grade;
      button.setAttribute("aria-pressed", chosen(thing));
      attachTip(button, thing.item, thing.info);
      button.onclick = () => { if (!this.roast.active) { press(thing); this.render(); } };
      return button;
    }));
    if (!things.length) this.part(name).textContent = empty;
  }
}
