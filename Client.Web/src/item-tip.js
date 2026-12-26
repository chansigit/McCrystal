import { requirementText } from "./inventory.js";
import { WOOD_HEAT, mealLines, teaLines, spiceLines } from "./meal.js";
import { herbal } from "./herbs.js";
import { GRADES, foodGrade, isHerb, isLeaf, isMeal, isSpice, isTea, isTreated, isWood } from "./item-icon.js";

const RANGES = [["攻击", "MinDC", "MaxDC"], ["魔法", "MinMC", "MaxMC"], ["道术", "MinSC", "MaxSC"],
  ["防御", "MinAC", "MaxAC"], ["魔御", "MinMAC", "MaxMAC"]];
const SINGLES = { Luck: "幸运", Accuracy: "准确", Agility: "敏捷", AttackSpeed: "攻速", HP: "生命", MP: "魔力",
  Strong: "强度", Holy: "神圣", Freezing: "冰冻", PoisonAttack: "毒攻", MagicResist: "魔法躲避", PoisonResist: "中毒躲避",
  HealthRecovery: "生命恢复", SpellRecovery: "魔法恢复", PoisonRecovery: "中毒恢复", CriticalRate: "暴击率", CriticalDamage: "暴击伤害",
  BagWeight: "背包负重", HandWeight: "腕力", WearWeight: "穿戴负重" };
const CLASSES = ["战士", "法师", "道士", "刺客", "弓箭手"];
// Weapons that are tools as well, by Effect.
const TOOLS = { 50: "拿着它点大树可以砍柴", 51: "农具，武器铺收", 52: "农具，武器铺收" };
const POTION = 13, ORE = 14;
const signed = (value) => (value > 0 ? `+${value}` : String(value));

/// <summary>How worn an item is, or how good, for what does not wear: meat and ore.</summary>
export function wearText(item, info) {
  const food = foodGrade(item, info);
  if (food || info?.Type === ORE)
    return `品质 ${Math.floor(item.CurrentDura / 1000)}${food ? `（${GRADES[food]}）` : ""}`;
  return `持久 ${(item.CurrentDura / 1000).toFixed(1)}/${(item.MaxDura / 1000).toFixed(1)}`;
}

/// <summary>What an item gives: its own stats with whatever was added to this one.</summary>
export function itemLines(item, info) {
  if (!item || !info) return [];
  if (isMeal(info)) return [wearText(item, info), ...mealLines(item, info), `重量 ${info.Weight}`];
  if (isTea(info)) return [wearText(item, info), ...teaLines(item, info), "同时只有一种茶的茶劲", `重量 ${info.Weight}`];
  if (isLeaf(info)) return ["刚采的茶叶，还是湿的", "到火上焙干了才能喝，火要文，长明灶别添柴", `数量 ${item.Count}`, `重量 ${info.Weight}`];
  if (isWood(info)) return [`火力 ${WOOD_HEAT[info.Effect] ?? 100}%`, "双击在野外生火，每根烧 1 分钟", `数量 ${item.Count}`, `重量 ${info.Weight}`];
  if (isHerb(info)) {
    const herb = herbal.byName.get(info.Name);
    return [...(herb ? [`${herb.kind} · 性${herb.warmth} · 味${[...herb.tastes].join("、")}${herb.poison ? ` · ${herb.poison}` : ""}`] : []),
      ...(isSpice(info) ? spiceLines(info) : ["有毒，找白景琦用药炉炮制后才能入药"]), "毒蛇山谷西边水潭旁的白景琦收购", `数量 ${item.Count}`, `重量 ${info.Weight}`];
  }
  if (isTreated(info)) return ["炮制过，毒已去尽，可以配药", `数量 ${item.Count}`, `重量 ${info.Weight}`];
  if (isSpice(info)) return [...spiceLines(info), `数量 ${item.Count}`, `重量 ${info.Weight}`];
  const added = (stat) => item.AddedStats?.[stat] || 0;
  const total = (stat) => (info.Stats?.[stat] || 0) + added(stat);
  const lines = [];
  for (const [label, low, high] of RANGES) {
    if (!total(low) && !total(high)) continue;
    const extra = [added(low) && `下限 ${signed(added(low))}`, added(high) && `上限 ${signed(added(high))}`].filter(Boolean);
    lines.push(`${label} ${total(low)}-${total(high)}${extra.length ? `（${extra.join("，")}）` : ""}`);
  }
  for (const [stat, label] of Object.entries(SINGLES)) {
    if (!total(stat)) continue;
    lines.push(`${label} ${signed(total(stat))}${added(stat) && info.Stats?.[stat] ? `（附加 ${signed(added(stat))}）` : ""}`);
  }
  // A potion that raises a stat for a while keeps the minutes where others keep their wear.
  if (info.Type === POTION && info.Shape === 7 && info.Effect === 1) lines.push("解绿毒和红毒");
  else if (info.Type === POTION && info.Shape >= 3) lines.push(`持续 ${info.Durability} 分钟`);
  else if (item.MaxDura > 1) lines.push(wearText(item, info));
  if (item.Count > 1) lines.push(`数量 ${item.Count}`);
  if (info.Type === 1 && TOOLS[info.Effect]) lines.push(TOOLS[info.Effect]);
  if (info.Weight) lines.push(`重量 ${info.Weight}`);
  const classes = CLASSES.filter((_, i) => info.RequiredClass & (1 << i));
  // Warrior, wizard and taoist together are everyone in 1.76.
  if (classes.length && (info.RequiredClass & 7) !== 7) lines.push(`职业 ${classes.join("、")}`);
  if (info.RequiredGender === 1 || info.RequiredGender === 2) lines.push((info.RequiredGender === 1 ? "男" : "女") + (info.Type === 2 ? "装" : "性"));
  if (info.RequiredAmount) lines.push(requirementText(info));
  return lines;
}

const tips = new WeakMap();
let box = null, shown = null, pointer = null, waiting = false;
function hide() { shown = null; if (box) box.hidden = true; }
/// The item under a point: what is there now, for lists are drawn anew while the pointer rests on them.
function under({ x, y }) {
  for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) if (tips.has(e)) return e;
  return null;
}
function show() {
  waiting = false;
  const element = pointer && under(pointer), tip = element && tips.get(element);
  if (!tip) return hide();
  if (shown !== element) {
    const name = document.createElement("strong"); name.textContent = tip.info.Name;
    box.replaceChildren(name, ...itemLines(tip.item, tip.info).map((text) => {
      const line = document.createElement("div"); line.textContent = text; return line;
    }));
    shown = element; box.hidden = false;
  }
  // Beside the pointer, turned back at the right and bottom edges of the window.
  const { offsetWidth: w, offsetHeight: h } = box;
  box.style.left = `${Math.max(4, pointer.x + 16 + w > innerWidth ? pointer.x - w - 12 : pointer.x + 16)}px`;
  box.style.top = `${Math.max(4, Math.min(pointer.y + 12, innerHeight - h - 4))}px`;
}
/// <summary>Shows the item's stats while the pointer is on its cell.</summary>
export function attachTip(element, item, info) {
  if (!item || !info) return;
  if (!box) {
    box = document.createElement("div"); box.className = "ground-item-tooltip item-tip"; box.hidden = true;
    document.body.append(box);
    const leave = () => { pointer = null; hide(); };
    // Pressing, dragging and touching are not looking.
    document.addEventListener("pointermove", (e) => { if (e.buttons) leave(); else { pointer = { x: e.clientX, y: e.clientY }; show(); } }, true);
    document.addEventListener("pointerdown", leave, true);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    // Windows open, close and scroll under a pointer that does not move.
    setInterval(() => { if (pointer) show(); }, 200).unref?.(); // Node, in tests, would wait for it
  }
  tips.set(element, { item, info });
  // A cell that takes the place of the one looked at shows its item before the next picture.
  if (pointer && !waiting) { waiting = true; requestAnimationFrame(show); }
  element.removeAttribute("title"); // the browser's own box would cover this one
}
