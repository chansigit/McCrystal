import { requirementText } from "./inventory.js";

const RANGES = [["攻击", "MinDC", "MaxDC"], ["魔法", "MinMC", "MaxMC"], ["道术", "MinSC", "MaxSC"],
  ["防御", "MinAC", "MaxAC"], ["魔御", "MinMAC", "MaxMAC"]];
const SINGLES = { Luck: "幸运", Accuracy: "准确", Agility: "敏捷", AttackSpeed: "攻速", HP: "生命", MP: "魔力",
  Strong: "强度", Holy: "神圣", Freezing: "冰冻", PoisonAttack: "毒攻", MagicResist: "魔法躲避", PoisonResist: "中毒躲避",
  HealthRecovery: "生命恢复", SpellRecovery: "魔法恢复", PoisonRecovery: "中毒恢复", CriticalRate: "暴击率", CriticalDamage: "暴击伤害",
  BagWeight: "背包负重", HandWeight: "腕力", WearWeight: "穿戴负重" };
const CLASSES = ["战士", "法师", "道士", "刺客", "弓箭手"];
const POTION = 13;
const signed = (value) => (value > 0 ? `+${value}` : String(value));

/// <summary>What an item gives: its own stats with whatever was added to this one.</summary>
export function itemLines(item, info) {
  if (!item || !info) return [];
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
  if (info.Type === POTION && info.Shape >= 3) lines.push(`持续 ${info.Durability} 分钟`);
  else if (item.MaxDura > 1) lines.push(`持久 ${(item.CurrentDura / 1000).toFixed(1)}/${(item.MaxDura / 1000).toFixed(1)}`);
  if (item.Count > 1) lines.push(`数量 ${item.Count}`);
  if (info.Weight) lines.push(`重量 ${info.Weight}`);
  const classes = CLASSES.filter((_, i) => info.RequiredClass & (1 << i));
  // Warrior, wizard and taoist together are everyone in 1.76.
  if (classes.length && (info.RequiredClass & 7) !== 7) lines.push(`职业 ${classes.join("、")}`);
  if (info.RequiredGender === 1 || info.RequiredGender === 2) lines.push(info.RequiredGender === 1 ? "男性" : "女性");
  if (info.RequiredAmount) lines.push(requirementText(info));
  return lines;
}

const tips = new WeakMap();
let box = null, shown = null;
function hide() { shown = null; if (box) box.hidden = true; }
function show(event) {
  const element = event.target.closest?.(".slot, .inspect-slot"), tip = element && tips.get(element);
  if (!tip || event.buttons) return hide();
  if (shown !== element) {
    const name = document.createElement("strong"); name.textContent = tip.info.Name;
    box.replaceChildren(name, ...itemLines(tip.item, tip.info).map((text) => {
      const line = document.createElement("div"); line.textContent = text; return line;
    }));
    shown = element; box.hidden = false;
  }
  // Beside the pointer, turned back at the right and bottom edges of the window.
  const { offsetWidth: w, offsetHeight: h } = box;
  box.style.left = `${Math.max(4, event.clientX + 16 + w > innerWidth ? event.clientX - w - 12 : event.clientX + 16)}px`;
  box.style.top = `${Math.max(4, Math.min(event.clientY + 12, innerHeight - h - 4))}px`;
}
/// <summary>Shows the item's stats while the pointer is on its cell.</summary>
export function attachTip(element, item, info) {
  if (!item || !info) return;
  if (!box) {
    box = document.createElement("div"); box.className = "ground-item-tooltip item-tip"; box.hidden = true;
    document.body.append(box);
    document.addEventListener("pointermove", show);
    document.addEventListener("pointerdown", hide);
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    // A window closed or redrawn from the keyboard takes its cell away without a pointer event.
    setInterval(() => { if (shown && !shown.offsetParent) hide(); }, 200);
  }
  tips.set(element, { item, info });
  element.removeAttribute("title"); // the browser's own box would cover this one
}
