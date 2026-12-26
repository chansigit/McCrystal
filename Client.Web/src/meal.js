// What a character has eaten. The server keeps it as one buff, whose Values are the item, its quality
// in hundredths and the seconds it lasts in all (Server/MirObjects/Cook.cs).
import { duration, remaining } from "./buffs.js";
import { qualityOf } from "./item-icon.js";

export const MEAL_BUFF = 208;
/// <summary>The minutes the best of each dish lasts, as in the pack's Envir/Cooking.txt.</summary>
export const MINUTES = { 烤鸡肉: 10, 烤肉: 20, 烤白鹿肉: 30, 蒙顶茶: 30, 阳羡茶: 30, 瀑布仙茗: 30, 紫笋茶: 40 };
/// <summary>What a meal of some quality is worth of the best one: CookBook.Share.</summary>
export const share = (best, quality) => (best > 0 ? Math.max(1, Math.floor(best * quality + 0.5)) : 0);

// Regeneration is multiplied by a tenth for every point.
const GAINS = [["HealthRecovery", "回血", 10, "%"], ["SpellRecovery", "回蓝", 10, "%"], ["Accuracy", "准确"], ["Agility", "敏捷"], ["BagWeight", "负重"], ["MaxDC", "攻击上限"],
  ["MaxMC", "魔法上限"], ["MaxSC", "道术上限"], ["MaxAC", "防御上限"], ["MaxMAC", "魔御上限"]];
/// <summary>What some stats of a meal or a spice do, in words.</summary>
export const gains = (stats) => GAINS.filter(([stat]) => stats?.[stat])
  .map(([stat, label, times = 1, unit = ""]) => `${label} +${stats[stat] * times}${unit}`);
/// <summary>What a spice of a grade adds: to all the meat does, and to its quality (CookBook.Zest and Finish).</summary>
export const spiceLines = (info) => ["烤肉香料，长明灶上用", `烤肉效果 +${info.Effect * 30}%`, `烤肉品质 +${info.Effect}`, ...gains(info.Stats).map((gain) => `另加 ${gain}`)];
/// <summary>The heat of a wood's fire: Campfire.WoodHeat.</summary>
export const WOOD_HEAT = [80, 90, 100];

/// <summary>What eating a piece would do.</summary>
export function mealLines(item, info) {
  const quality = qualityOf(item), all = { ...item.AddedStats };
  for (const [stat, best] of Object.entries(info.Stats || {})) all[stat] = (all[stat] || 0) + share(best, quality);
  return [...gains(all), `饱腹 ${share(MINUTES[info.Name] || 1, quality)} 分钟`];
}

/// <summary>What a cup of tea would do.</summary>
export function teaLines(item, info) {
  const quality = qualityOf(item);
  return [...gains(Object.fromEntries(Object.entries(info.Stats || {}).map(([stat, best]) => [stat, share(best, quality)]))), `持续 ${share(MINUTES[info.Name] || 1, quality)} 分钟`];
}

/// <summary>What the panel shows of a meal, or of an empty stomach.</summary>
export function mealView(buff, now, nameOf = () => null) {
  const left = buff ? remaining(buff, now) : 0;
  if (!left) return { full: 0, feeling: "空腹", food: "没吃东西", effects: "不吃也没有坏处；吃火上烤的肉，回血回蓝更快，还能多背东西。一直吃，效果按吃下的肉平均算" };
  const [item, quality, seconds] = buff.Values || [], stats = buff.Stats || {};
  const full = Math.min(100, Math.ceil(left / 10 / (seconds || left / 1000)));
  return {
    full, feeling: full > 94 ? "吃饱了" : full > 66 ? "很饱" : full > 25 ? "半饱" : "快饿了",
    food: [`刚吃了${nameOf(item) || "火上烤的肉"}`, quality != null && `品质 ${(quality / 10).toFixed(1)}`, `还能顶 ${duration(left)}`].filter(Boolean).join(" · "),
    effects: gains(stats).join(" · "),
  };
}

export class MealPanel {
  constructor(getBuff, nameOf, root = document.getElementById("meal"), clock = () => performance.now()) {
    this.getBuff = getBuff; this.nameOf = nameOf; this.root = root; this.clock = clock;
    setInterval(() => { if (root.offsetParent) this.render(); }, 1000).unref?.();
  }
  render() {
    const view = mealView(this.getBuff(), this.clock(), this.nameOf), part = (name) => this.root.querySelector(name);
    part("strong").textContent = `饱腹 ${view.full}% · ${view.feeling}`;
    part("i").style.width = `${view.full}%`;
    part("[data-food]").textContent = view.food;
    part("[data-effects]").textContent = view.effects;
  }
}
