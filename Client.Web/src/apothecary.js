// The old herbalist's stove. The server decides everything (Server/MirObjects/Apothecary.cs); this asks with [@BREW …]
// keys, naming herbs by their place in the bag, and gets the medicines in a timer whose key carries them all,
// each with its riddle and, once found out, its herbs.
import { createIcons, X } from "lucide";
import { bagFor } from "./fire-panel.js";
import { isRaw, itemIcon } from "./item-icon.js";
import { attachTip } from "./item-tip.js";

export const BREWS_KEY = "brews:", REACH = 5, MOST = 4;
export const brewKey = (...words) => `[${["@BREW", ...words].join(" ")}]`;

export function readBrews(key) {
  return key.slice(BREWS_KEY.length).split("\n").filter(Boolean).map((row) => {
    const [number, name, kind, herbs, minutes, does, ...riddle] = row.split("|");
    return { number: Number(number), name, kind, herbs: herbs ? herbs.split("+") : null, minutes: Number(minutes),
      does: does.split(",").map((part) => part.split(":")).map(([what, much]) => [what, Number(much)]), riddle: riddle.join("|") };
  });
}
const WORDS = { Cure: "解毒", MaxDC: "攻击上限", MaxMC: "魔法上限", MaxSC: "道术上限", MaxAC: "防御上限", MaxMAC: "魔御上限",
  AttackSpeed: "攻速", HP: "生命", MP: "魔力", BagWeight: "背包负重" };
export function brewText({ does, minutes }) {
  return does.map(([what, much]) => (what === "Cure" ? WORDS.Cure : `${WORDS[what] || what} +${much}`)).join("、") + (minutes ? `，${minutes} 分钟` : "，立刻见效");
}
/// <summary>What the button would do with the herbs picked, and whether it can.</summary>
export function brewAct(picked) {
  const raw = picked.filter(({ info }) => isRaw(info));
  if (!picked.length) return { text: "先挑药材", ready: false };
  if (raw.length && picked.length > 1) return { text: "带毒的要先单独炮制", ready: false };
  if (raw.length) return { text: `炮制 ${Math.min(5, picked[0].item.Count)} 份`, ready: true };
  return picked.length > 1 ? { text: `${picked.length} 味一起煎`, ready: true } : { text: "再加一味", ready: false };
}

export class ApothecaryPanel {
  constructor({ getUser, getInfo, getEntity, send, bar, root = document.getElementById("brew-panel") }) {
    Object.assign(this, { getUser, getInfo, getEntity, send, bar, root });
    this.id = null; this.picked = []; this.brews = [];
    createIcons({ icons: { X }, root });
    this.part("[data-close]").onclick = () => this.close();
    this.part("[data-start]").onclick = () => this.start();
    setInterval(() => this.tick(), 500).unref?.();
  }
  part(name) { return this.root.querySelector(name); }
  get open() { return this.id !== null; }
  ask(...words) { if (this.open) this.send("CallNPC", { ObjectID: this.id, Key: brewKey(...words) }); }
  close() {
    if (!this.open) return;
    if (this.bar.active) this.ask("OFF");
    this.reset();
  }
  reset() { this.id = null; this.picked = []; this.root.hidden = true; }
  /// <summary>The list of medicines: the answer to a click on 炼药, and sent again when one is found out.</summary>
  receive(packet, id) {
    if (!packet.Key?.startsWith(BREWS_KEY)) return false;
    this.brews = readBrews(packet.Key);
    if (!this.open && id != null) { this.id = id; this.root.hidden = false; this.say("挑药材下罐，自己试方子。"); }
    this.render();
    return true;
  }
  say(text) { this.part("[data-says]").textContent = text; }
  hear(text) { if (this.open) this.say(text); }
  herbs() {
    const recipe = new Set(this.brews.flatMap((brew) => brew.herbs || []));
    return bagFor(this.getUser()?.Inventory, this.getInfo, (info) => info.Type === 16 && ([41, 42, 43].includes(info.Shape) || info.Name === "蛇胆" || recipe.has(info.Name)));
  }
  chosen() { const herbs = this.herbs(); return this.picked.map((name) => herbs.find(({ info }) => info.Name === name)).filter(Boolean); }
  start() {
    const chosen = this.chosen();
    if (!this.bar.active && brewAct(chosen).ready) this.ask(...chosen.map(({ slot }) => slot));
  }
  toggle(name) {
    if (this.bar.active) return;
    if (this.picked.includes(name)) this.picked = this.picked.filter((other) => other !== name);
    else if (this.picked.length < MOST) this.picked.push(name);
    else this.say(`药罐小，最多放 ${MOST} 味。`);
    this.render();
  }
  tick() {
    if (!this.open) return;
    const at = this.getUser()?.Location, npc = this.getEntity(this.id)?.Location;
    if (!at || !npc || Math.max(Math.abs(at.X - npc.X), Math.abs(at.Y - npc.Y)) > REACH) { this.reset(); return; }
    this.part("[data-start]").disabled = this.bar.active || !brewAct(this.chosen()).ready;
    this.root.classList.toggle("brewing", this.bar.active);
  }
  render() {
    if (!this.open) return;
    const herbs = this.herbs(), piles = new Map(); // a kind of herb may lie in several places
    for (const thing of herbs) {
      const pile = piles.get(thing.info.Name);
      if (pile) pile.count += thing.item.Count; else piles.set(thing.info.Name, { ...thing, count: thing.item.Count });
    }
    this.picked = this.picked.filter((name) => piles.has(name));
    this.part("[data-herbs]").replaceChildren(...[...piles.values()].map(({ item, info, count }) => {
      const button = document.createElement("button"), picture = document.createElement("img"), name = document.createElement("span"), much = document.createElement("small");
      button.type = "button"; picture.src = itemIcon(info); picture.alt = ""; name.textContent = info.Name; much.textContent = count;
      if (isRaw(info)) button.dataset.raw = "";
      button.setAttribute("aria-pressed", this.picked.includes(info.Name));
      button.append(picture, name, much);
      attachTip(button, item, info);
      button.onclick = () => this.toggle(info.Name);
      return button;
    }));
    if (!piles.size) this.part("[data-herbs]").textContent = "背包里没有药材，到谷里去采。";
    const act = brewAct(this.chosen());
    this.part("[data-start]").textContent = act.text;
    this.part("[data-count]").textContent = `方子 ${this.brews.filter((brew) => brew.herbs).length} / ${this.brews.length}`;
    this.part("[data-brews]").replaceChildren(...this.brews.map((brew) => {
      const row = document.createElement(brew.herbs ? "button" : "div"), title = document.createElement("strong"), text = document.createElement("span"), does = document.createElement("small");
      title.textContent = `${brew.name} · ${brew.kind}`; does.textContent = brewText(brew);
      text.textContent = brew.herbs ? brew.herbs.join(" + ") : brew.riddle;
      row.dataset.known = !!brew.herbs;
      row.append(title, does, text);
      if (brew.herbs) {
        row.type = "button"; row.title = "按方抓药";
        row.onclick = () => {
          if (this.bar.active) return;
          const missing = brew.herbs.filter((name) => !piles.has(name));
          this.picked = brew.herbs.filter((name) => piles.has(name));
          this.render();
          this.say(missing.length ? `还缺 ${missing.join("、")}` : "药齐了，下罐吧。");
        };
      }
      return row;
    }));
    this.tick();
  }
}
