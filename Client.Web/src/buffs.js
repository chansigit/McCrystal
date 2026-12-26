// The buff strip, ported from BuffDialog (Client/MirScenes/Dialogs/BuffDialog.cs).
//
// Shared/Enums.cs BuffType: [Chinese name, BuffDialog.BuffImage index, extra line].
// An index of 20000 or more would mean MagIcon and 10000 or more Prguse2; no buff in the
// table uses either range today, so every icon here is a BuffIcon frame.
export const BUFFS = new Map(Object.entries({
  1: ["时空紊乱", 261], 2: ["隐身", 17, "多数怪物看不见你"], 3: ["体迅风", 60], 4: ["轻身步", 67],
  5: ["血龙剑法", 76], 6: ["幽灵盾", 13], 7: ["神圣战甲术", 14], 8: ["风身术", 68],
  9: ["无极真气", 35], 10: ["护身气幕", 50], 11: ["剑气爆", 49], 12: ["诅咒术", 45],
  13: ["月影术", 65, "远处的玩家和怪物看不见你"], 14: ["烈火身", 70, "多数怪物看不见你，可以移动"],
  15: ["气流术", 96], 16: ["吸血地闪", 100], 17: ["毒魔闪", 102], 18: ["天务", 7],
  19: ["精神状态", 199], 20: ["先天气功", 57], 21: ["深延术", 73], 22: ["血龙水", 0],
  23: ["金刚不坏", 80], 24: ["魔法盾", 30], 25: ["元素屏障", 0],
  53: ["犀牛祭司的诅咒", 217], 57: ["失明", 226, "视野缩小"],
  100: ["游戏管理员", 173], 101: ["茶香", 182, "喝了一碗好茶"], 102: ["经验加成", 260], 103: ["爆率加成", 162],
  104: ["金币加成", 168], 105: ["负重加成", 235], 106: ["变身", 241, "外观已改变"], 107: ["夫妻", 201],
  108: ["徒弟", 248, "技能熟练度增长加倍"], 109: ["师傅", 248], 110: ["行会", 203], 111: ["监禁", 0],
  112: ["休息加成", 240], 113: ["技能加成", 200], 114: ["隐身戒指", 17, "多数怪物看不见你"],
  115: ["新人加成", 182],
  200: ["攻击药水", 249], 201: ["魔法药水", 165], 202: ["道术药水", 250], 203: ["攻速药水", 170],
  204: ["体力药水", 161], 205: ["魔力药水", 169], 206: ["防御药水", 166], 207: ["魔御药水", 158],
  208: ["饱餐", 252, "吃了火上烤的肉"], 209: ["背包扩容", 235],
}).map(([type, row]) => [Number(type), row]));

const STAT_LABELS = {
  MinAC: "最小防御", MaxAC: "最大防御", MinMAC: "最小魔御", MaxMAC: "最大魔御",
  MinDC: "最小攻击", MaxDC: "最大攻击", MinMC: "最小魔法", MaxMC: "最大魔法",
  MinSC: "最小道术", MaxSC: "最大道术", Accuracy: "准确", Agility: "敏捷", HP: "生命", MP: "魔力",
  AttackSpeed: "攻击速度", Luck: "幸运", BagWeight: "背包负重", HandWeight: "手持负重",
  WearWeight: "穿戴负重", MagicResist: "魔法躲避", PoisonResist: "中毒躲避",
  HealthRecovery: "生命恢复", SpellRecovery: "魔法恢复", PoisonRecovery: "中毒恢复",
  CriticalRate: "暴击率", CriticalDamage: "暴击伤害", MaxACRatePercent: "最大防御",
  MaxMACRatePercent: "最大魔御", MaxDCRatePercent: "最大攻击", MaxMCRatePercent: "最大魔法",
  MaxSCRatePercent: "最大道术", AttackSpeedRatePercent: "攻击速度", HPRatePercent: "生命",
  MPRatePercent: "魔力", ExpRatePercent: "经验", ItemDropRatePercent: "物品爆率",
  GoldDropRatePercent: "金币掉落", SkillGainMultiplier: "技能熟练度", LoverExpRatePercent: "夫妻经验",
  MentorDamageRatePercent: "师徒伤害", MentorExpRatePercent: "师徒经验", DamageReductionPercent: "伤害减免",
  EnergyShieldPercent: "回血几率", EnergyShieldHPGain: "回血量", ManaPenaltyPercent: "耗魔",
  TeleportManaPenaltyPercent: "传送耗魔",
};

export function buffName(type) { return BUFFS.get(type)?.[0] ?? `状态 ${type}`; }
export function buffIcon(type) { return BUFFS.get(type)?.[1] ?? 0; }

export function duration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  if (h) return `${h} 小时 ${m} 分`;
  return m ? `${m} 分 ${s} 秒` : `${s} 秒`;
}
// What fits under a 28px icon.
export function shortDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total >= 3600) return `${Math.floor(total / 3600)}h`;
  return total >= 60 ? `${Math.floor(total / 60)}m` : `${total}s`;
}

// GameScene.AddBuff turns the remaining time on the wire into a deadline, except for a
// paused buff, whose ExpireTime stays "remaining"; PauseBuff converts between the two
// (Client/MirScenes/GameScene.cs:5177, 5285). Both fields are kept apart here.
export function remaining(buff, now) {
  if (buff.Infinite) return Infinity;
  return Math.max(0, buff.Paused ? buff.left : buff.deadline - now);
}

export function buffText(buff, now) {
  const lines = [buffName(buff.Type)];
  const note = BUFFS.get(buff.Type)?.[2];
  if (note) lines.push(note);
  // The gateway writes every stat, zeroes included.
  for (const [key, amount] of Object.entries(buff.Stats || {})) {
    if (!amount) continue;
    const label = STAT_LABELS[key] || key;
    const unit = key.includes("Percent") ? "%" : key.includes("Multiplier") ? " 倍" : "";
    lines.push(`${label} ${amount > 0 ? "+" : ""}${amount}${unit}`);
  }
  if (buff.Paused) lines.push("计时已暂停");
  else if (buff.Infinite) lines.push("持续有效");
  else lines.push(`剩余 ${duration(remaining(buff, now))}`);
  if (buff.Caster) lines.push(`施放者：${buff.Caster}`);
  return lines.join("\n");
}

export class BuffBar {
  constructor(getUser, root = document.getElementById("buff-bar"), clock = () => performance.now()) {
    this.getUser = getUser; this.root = root; this.clock = clock;
    this.buffs = new Map(); this.nodes = new Map(); this.timer = null;
  }
  /// <summary>GMOptions.Superman, which the server carries in the GameMaster buff.</summary>
  superman() { return !!((this.buffs.get(100)?.Values?.[0] || 0) & 4); }
  reset() {
    this.buffs.clear();
    this.render();
  }
  receive(type, p) {
    const own = this.getUser()?.ObjectID;
    if (own == null) return;
    const now = this.clock();
    if (type === "AddBuff") {
      const buff = p?.Buff;
      if (!buff || buff.ObjectID !== own) return;
      // A refreshed buff keeps its place: Map.set on an existing key does not reorder.
      this.buffs.set(buff.Type, { ...buff, left: buff.ExpireTime, deadline: now + buff.ExpireTime });
    } else if (type === "RemoveBuff") {
      if (p?.ObjectID !== own || !this.buffs.delete(p.Type)) return;
    } else if (type === "PauseBuff") {
      const buff = p?.ObjectID === own ? this.buffs.get(p.Type) : null;
      if (!buff || buff.Paused === p.Paused) return;
      if (p.Paused) buff.left = Math.max(0, buff.deadline - now);
      else buff.deadline = now + buff.left;
      buff.Paused = p.Paused;
    } else return;
    this.render();
  }
  render() {
    if (!this.root) return;
    for (const [type, node] of this.nodes) if (!this.buffs.has(type)) { node.remove(); this.nodes.delete(type); }
    // Native puts the newest buff first.
    for (const type of this.buffs.keys()) if (!this.nodes.has(type)) {
      const node = this.node(type);
      this.nodes.set(type, node);
      this.root.prepend(node);
    }
    this.root.hidden = this.buffs.size === 0;
    this.tick();
    // Only a running clock needs a timer.
    const running = [...this.buffs.values()].some((buff) => !buff.Infinite && !buff.Paused);
    if (running && !this.timer) this.timer = setInterval(() => this.tick(), 500);
    if (!running && this.timer) { clearInterval(this.timer); this.timer = null; }
  }
  node(type) {
    const node = document.createElement("div");
    node.className = type === 208 ? "buff meal" : "buff"; node.tabIndex = 0; node.setAttribute("role", "img");
    const icon = document.createElement("img");
    icon.alt = "";
    // Without the art the first character of the name still says which buff this is.
    icon.onerror = () => { icon.hidden = true; node.dataset.initial = buffName(type)[0]; };
    icon.src = `/assets/frame?library=BuffIcon&index=${buffIcon(type)}`;
    const time = document.createElement("small");
    node.append(icon, time);
    node.timeLabel = time;
    return node;
  }
  // Removal stays the server's to announce: an expired buff shows 0s until S.RemoveBuff.
  tick() {
    const now = this.clock();
    for (const [type, node] of this.nodes) {
      const buff = this.buffs.get(type), left = remaining(buff, now), text = buffText(buff, now);
      node.title = text;
      node.setAttribute("aria-label", text.replaceAll("\n", "，"));
      node.timeLabel.textContent = buff.Paused ? "暂停" : left === Infinity ? "" : shortDuration(left);
      // BuffDialog.Process blinks the icon once five seconds or less remain.
      node.classList.toggle("ending", !buff.Paused && Math.round(left / 1000) <= 5);
    }
  }
}
