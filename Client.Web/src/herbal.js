// 《本草》: what of the book's herbs the character has found. The server keeps it and answers [@HERBAL] with a timer
// whose key carries the finds, a bit to a number (Server/MirObjects/Herbalist.cs).
import { createIcons, X } from "lucide";
import { herbal, loadHerbal, readFinds } from "./herbs.js";
import { TEAS, icon } from "./item-icon.js";

export const BOOK_KEY = "herbal:";
const GROWING = "正在长的";
const WHERE = { 林: "深草树林里", 草: "草坡上", 荒: "沙土荒滩", 水: "水边", 崖: "山崖脚下", 树: "大树底下", 峰: "没有路的雪峰上，要用轻功", 野: "野外" };
const WHEN = { 常: "随时都有", 雨: "下雨时才长", 雾: "起雾时才长", 晴: "晴天才长", 夜: "夜里才看得见", 露: "下雨下雪不能采，起雾多得一份" };
const MAPS = { 0: "比奇省", 1: "沃玛森林", 2: "毒蛇山谷", 3: "盟重", 4: "封魔谷", 5: "苍月岛" }; // those of Envir/Herbs.txt
const RARE = ["", "常见", "少见", "珍稀"];

/// <summary>The words about one herb: what the book has, and where it grows for those that do.</summary>
export function herbLines(herb, field, mapName = (map) => MAPS[map] || map) {
  const lines = [[herb.kind, herb.warmth && `性${herb.warmth}`, herb.tastes && `味${[...herb.tastes].join("、")}`, herb.poison || "无毒"].filter(Boolean).join(" · ")];
  if (field) lines.push(`${RARE[field.rare]} · ${field.maps.map(mapName).join("、")}，${WHERE[field.where] || `茶园在 ${field.where.split(",").slice(0, 2).join(", ")} 一带`} · ${WHEN[field.when]}`);
  return lines;
}

export class HerbalPanel {
  constructor({ send, getUser, root = document.getElementById("herbal-panel") }) {
    Object.assign(this, { send, getUser, root });
    this.kind = GROWING; this.chosen = null;
    createIcons({ icons: { X }, root });
    this.part("[data-close]").onclick = () => this.close();
    this.loaded = loadHerbal().then(() => { if (!root.hidden) this.render(); }, (error) => console.warn("herbal", error));
  }
  part(name) { return this.root.querySelector(name); }
  toggle() { if (this.root.hidden) this.show(); else this.close(); }
  show() {
    this.root.hidden = false;
    this.send("CallNPC", { ObjectID: this.getUser().ObjectID, Key: "[@HERBAL]" });
    this.render();
  }
  close() { this.root.hidden = true; }
  reset() { this.close(); herbal.found = new Set(); }
  receive(packet) {
    if (!packet.Key?.startsWith(BOOK_KEY)) return false;
    herbal.found = readFinds(packet.Key.slice(BOOK_KEY.length));
    if (!this.root.hidden) this.render();
    return true;
  }
  render() {
    const { list, field, found } = herbal;
    const kinds = [GROWING, ...new Set(list.map((herb) => herb.kind))];
    const of = (kind) => list.filter((herb) => (kind === GROWING ? field.has(herb.name) : herb.kind === kind));
    const growing = of(GROWING);
    this.part("[data-count]").textContent = `已录 ${growing.filter((herb) => found.has(herb.number)).length} / ${growing.length} 味 · 全书 ${list.length} 味`;
    this.part("[data-kinds]").replaceChildren(...kinds.map((kind) => {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = kind;
      button.setAttribute("aria-pressed", kind === this.kind);
      button.onclick = () => { this.kind = kind; this.chosen = null; this.render(); };
      return button;
    }));
    const herbs = of(this.kind);
    if (!herbs.includes(this.chosen)) this.chosen = herbs.find((herb) => found.has(herb.number)) || herbs[0] || null;
    this.part("[data-herbs]").replaceChildren(...herbs.map((herb) => {
      const button = document.createElement("button"), name = document.createElement("span");
      button.type = "button"; name.textContent = herb.name;
      button.dataset.state = found.has(herb.number) ? "found" : field.has(herb.name) ? "unseen" : "asleep";
      if (field.has(herb.name)) {
        const image = document.createElement("img");
        image.src = icon(TEAS[`鲜${herb.name}`] || herb.number); image.alt = ""; image.loading = "lazy";
        button.append(image);
      }
      button.append(name);
      button.setAttribute("aria-pressed", herb === this.chosen);
      button.onclick = () => {
        this.part("[aria-pressed='true'][data-state]")?.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-pressed", "true");
        this.chosen = herb; this.describe();
      };
      return button;
    }));
    this.describe();
  }
  describe() {
    const herb = this.chosen, page = this.part("[data-page]");
    if (!herb) { page.replaceChildren(); return; }
    const grows = herbal.field.get(herb.name), say = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const state = herbal.found.has(herb.number) ? "已采到" : grows ? "还没采到" : "这一味还没有在世上长出来";
    page.replaceChildren(say("h3", herb.name), say("small", state), ...herbLines(herb, grows).map((line) => say("p", line)), say("blockquote", herb.says));
  }
}
