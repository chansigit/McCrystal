import { tileDistance } from "./combat.js";
import { directionTo } from "./movement.js";
import { TOGGLES, FLAMING_SWORD } from "./sword-arts.js";

// Spell values are the existing Shared/Enums.cs wire IDs.
export const skillModes = new Map([
  ...[7, 31, 33, 34, 36, 41, 44, 45, 47, 63, 64, 70, 76].map((id) => [id, "target"]),
  // 5 is 野蛮冲撞 and 37 瞬息移动: both are ordinary casts the server reads a direction or a
  // cell off, and both were missing from this table, which is the whole reason a warrior
  // could not dash and a wizard could not blink.
  ...[5, 35, 37, 38, 39, 40, 46, 50, 52, 68, 69, 71, 73, 83, 86].map((id) => [id, "ground"]),
  ...[9, 12, 13, 16, 17, 32, 42, 43, 48, 49, 51, 61, 65, 67, 72, 75, 78, 80].map((id) => [id, "self"]),
]);
// 攻杀剑术, 刺杀剑术, 半月弯刀 and 烈火剑法 never travel as a C.Magic -- they ride on the next
// swing instead -- so they are not a mode here. src/sword-arts.js is where they live.
export const MELEE_SKILLS = new Set([2, 3, 4, 8]);
export function manaCost(magic) { return magic.BaseCost + magic.Level * magic.LevelCost; }

// UserMagic.Key: 1..8 are native's F1..F8 and 9..16 its Ctrl+F1..F8, the two rows
// AssignKeyPanel offers (Client/MirScenes/Dialogs/MainDialogs.cs:3313-3330). 0 is unbound.
// A Mac needs Fn for those, so each also answers to a letter, the second row with Shift. Every
// other letter and digit has a number of its own from 101, and with Shift from 129; 17 to 100 are
// a hero's. The function keys keep working.
export const SKILL_KEYS = ["Q", "E", "R", "T", "F", "G", "Z", "X"];
export const MORE_KEYS = [..."1234567890WYUIOPASDHJKLCVBNM"];
const MORE = 101;
export const ALL_KEYS = [...Array(16).keys()].map((i) => i + 1)
  .concat([...Array(MORE_KEYS.length * 2).keys()].map((i) => i + MORE));
export function slotForKey(event) {
  if (event.metaKey || event.altKey) return 0;
  const f = /^F([1-8])$/.exec(event.code || event.key || "");
  if (f) return Number(f[1]) + (event.ctrlKey || event.shiftKey ? 8 : 0);
  if (event.ctrlKey) return 0;
  // The physical key, so neither Caps Lock, Shift nor a Chinese input method changes it.
  const name = /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(event.code || "")?.[1];
  if (!name) return 0;
  const first = SKILL_KEYS.indexOf(name);
  if (first >= 0) return first + 1 + (event.shiftKey ? 8 : 0);
  return MORE + MORE_KEYS.indexOf(name) + (event.shiftKey ? MORE_KEYS.length : 0);
}
export function keyName(key) {
  if (!ALL_KEYS.includes(key)) return "";
  const [keys, index] = key <= 16 ? [SKILL_KEYS, key - 1] : [MORE_KEYS, key - MORE];
  return index < keys.length ? keys[index] : `⇧${keys[index - keys.length]}`;
}
export function castError(user, magic, target, location, now, readyAt = 0) {
  if (!user || user.Dead) return "当前无法施法";
  if (!magic || !user.Magics.some((entry) => entry.Spell === magic.Spell)) return "尚未学会此技能";
  const mode = skillModes.get(magic.Spell);
  if (!mode) return MELEE_SKILLS.has(magic.Spell) ? "这是随攻击发动的剑术，用技能栏上的开关" : "此技能暂未接入";
  if (now < readyAt) return "技能冷却中";
  if (user.MP < manaCost(magic)) return "魔法不足";
  if (mode === "target" && (!target || target.Dead || target.Hidden || target.kind !== "monster")) return "请选择存活的怪物";
  if (!location || !Number.isInteger(location.X) || !Number.isInteger(location.Y)) return "目标位置无效";
  if (magic.Range && tileDistance(user.Location, location) > magic.Range) return "目标超出施法距离";
  return "";
}
// Help goes to the caster when the pointer is on nobody.
const HELPFUL = new Set([61, 74, 77, 84, 85]);
// Ground spells that hurt: 地狱火, 爆裂火焰, 火墙, 疾光电影, 冰咆哮 and their later kin. A dash, a
// blink and the group blessings go where the pointer is and never lock.
const AREA_ATTACKS = new Set([35, 38, 39, 40, 46, 50, 52, 83]);
export function isAttack(spell) { return skillModes.get(spell) === "target" || AREA_ATTACKS.has(spell); }
/// <summary>The direction sent with a cast, -1 when it is aimed at the caster's own cell.</summary>
// 瞬息移动 travels along it, so it takes the nearest of the eight on screen. For the rest any
// slant counts as a diagonal, which is what native sends (Functions.DirectionFromPoint).
export function castDirection(spell, from, to) {
  if (spell === 37) return directionTo(from, to);
  const dx = Math.sign(to.X - from.X), dy = Math.sign(to.Y - from.Y);
  return [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]].findIndex(([x,y]) => x === dx && y === dy);
}
/// <summary>Who and where a spell goes, from what the pointer is on; null when it has no aim.</summary>
// `locked` is the monster attacked before, which native keeps as MagicObject. Native only
// lets single-target spells fall back on it; here the area attacks do too.
export function castAim(spell, user, hovered, cell, locked) {
  const mode = skillModes.get(spell);
  if (mode === "self") return { target: user, point: user.Location };
  // 瞬息移动 goes over whoever is there, so only the ground pointed at counts.
  if (spell === 37) return cell ? { target: null, point: cell } : null;
  const at = (target) => ({ target, point: target.Location });
  const lock = isAttack(spell) && locked && !locked.Dead && !locked.Hidden ? locked : null;
  // A single-target attack only takes monsters, so a player in the way does not break the lock.
  if (hovered && !hovered.Dead && (mode !== "target" || hovered.kind === "monster")) return at(hovered);
  if (lock) return at(lock);
  if (mode === "ground") return cell ? { target: null, point: cell } : null;
  return HELPFUL.has(spell) ? at(user) : null;
}
/// <summary>野蛮冲撞 and 瞬息移动 need the ground under the caster (HumanObject.CastsInAir).</summary>
const MOVES_CASTER = new Set([5, 37]);
export class Skills {
  // `superman` says whether @SUPERMAN is on, where the server casts every 300 ms with no cooldown.
  constructor(getUser, send, world, stopMovement, lockAction, superman = () => false) {
    this.superman = superman;
    this.getUser = getUser; this.send = send; this.world = world;
    this.stopMovement = stopMovement; this.lockAction = lockAction;
    this.reset();
    this.ticker = setInterval(() => this.updateCooldowns(), 100);
    window.addEventListener("keydown", (event) => this.captureKey(event), { capture: true });
  }
  reset() {
    clearTimeout(this.timeout);
    this.queued = null; this.pending = null; this.binding = null; this.world.lockedID = null;
    this.readyAt = new Map(); this.lastCast = new Map();
    this.globalReadyAt = 0;
    document.getElementById("skill-status").textContent = "";
  }
  cancel() {
    this.queued = null;
    this.status("");
    this.render();
  }
  /// <summary>When a spell's own cooldown ends.</summary>
  spellReadyAt(spell) { return this.superman() ? 0 : this.readyAt.get(spell) || 0; }
  status(text) { document.getElementById("skill-status").textContent = text; }
  // GameScene.UseMagic: the key casts at once, at whatever the pointer is on.
  cast(spell) {
    const user = this.getUser(), magic = user?.Magics.find((entry) => entry.Spell === spell);
    if (!magic || !skillModes.has(spell) || this.pending) return;
    // A key pressed just before the last cast is over waits for it; an earlier one is dropped,
    // since a queued cast holds the player still.
    if (this.globalReadyAt - performance.now() > 500) return;
    const aim = castAim(spell, user, this.world.hoverTarget(), this.world.hoverCell(),
      // A monster clicked for melee since the last cast is the newer choice.
      this.world.entities.get(this.world.selectedID) || this.locked());
    if (!aim) { this.status(skillModes.get(spell) === "target" ? "请把鼠标指在目标上" : "请把鼠标指在地面上"); return; }
    // Said before anything stops, so a key held out of range or out of mana does not pin the player.
    const error = castError(user, magic, aim.target, aim.point, performance.now());
    if (error) { this.status(error); return; }
    this.status(""); this.world.preloadSpell(spell);
    this.stopMovement();
    this.queued = { spell, point: aim.point, targetID: aim.target?.ObjectID ?? 0 };
    if (aim.target?.kind === "monster" && isAttack(spell)) this.world.lockedID = aim.target.ObjectID;
  }
  /// <summary>The monster attack spells keep going to, until it dies or leaves sight.</summary>
  locked() {
    const target = this.world.entities.get(this.world.lockedID);
    if (target && !target.Dead) return target;
    this.world.lockedID = null;
    return null;
  }
  unlock() { this.world.lockedID = null; }
  /// <summary>Whether process() has something to do this moment; a runner goes on until then. In the air not what moves the caster.</summary>
  due(inAir = false) {
    if (this.pending) return true;
    return !!this.queued && performance.now() >= this.globalReadyAt && !(inAir && MOVES_CASTER.has(this.queued.spell));
  }
  process() {
    if (this.pending) return true;
    if (!this.queued) return false;
    if (performance.now() < this.globalReadyAt) return true;
    const user = this.getUser(), command = this.queued;
    const magic = user?.Magics.find((entry) => entry.Spell === command.spell);
    const target = command.targetID === user?.ObjectID ? user : this.world.entities.get(command.targetID);
    const location = command.targetID ? target?.Location : command.point;
    const error = castError(user, magic, target, location, performance.now(), this.spellReadyAt(command.spell));
    if (error) { this.status(error); this.queued = null; return true; }
    const direction = castDirection(command.spell, user.Location, location);
    this.pending = { ...command, direction: direction < 0 ? user.Direction : direction }; this.queued = null;
    this.globalReadyAt = performance.now() + (this.superman() ? 300 : 1800);
    this.status("施法中…");
    this.send("Magic", { ObjectID: user.ObjectID, Spell: magic.Spell, Direction: direction < 0 ? user.Direction : direction,
      TargetID: command.targetID, Location: location, SpellTargetLock: !!command.targetID });
    this.lockAction(this.superman() ? 300 : 650);
    this.timeout = setTimeout(() => { this.pending = null; this.status("未收到施法确认"); }, 5000);
    return true;
  }
  receive(type, p) {
    const user = this.getUser(); if (!user) return;
    if (type === "NewMagic" && !p.Hero) {
      const index = user.Magics.findIndex((magic) => magic.Spell === p.Magic.Spell);
      if (index < 0) user.Magics.push(p.Magic); else user.Magics[index] = p.Magic;
      this.render();
    } else if (type === "RemoveMagic") {
      if (!Number.isInteger(p.PlaceId) || p.PlaceId < 0 || p.PlaceId >= user.Magics.length) return;
      const removed = user.Magics.splice(p.PlaceId, 1)[0];
      if (removed?.Spell === this.queued?.spell) this.cancel();
      this.render();
    } else if (type === "MagicLeveled" && p.ObjectID === user.ObjectID) {
      const magic = user.Magics.find((entry) => entry.Spell === p.Spell);
      if (magic) { magic.Level = p.Level; magic.Experience = p.Experience; this.render(); }
    } else if (type === "MagicDelay" && p.ObjectID === user.ObjectID) {
      const magic = user.Magics.find((entry) => entry.Spell === p.Spell);
      if (magic) {
        magic.Delay = p.Delay;
        if (this.lastCast.has(p.Spell)) this.readyAt.set(p.Spell, this.lastCast.get(p.Spell) + Math.max(0, p.Delay));
      }
    } else if (type === "Magic" || type === "MagicCast") {
      const direction = this.pending?.spell === p.Spell ? this.pending.direction : null;
      if (this.pending?.spell === p.Spell) { clearTimeout(this.timeout); this.pending = null; }
      if (type === "Magic" && !p.Cast) { this.status("施法未成功，目标、状态或材料不满足条件"); return; }
      const magic = user.Magics.find((entry) => entry.Spell === p.Spell);
      const now = performance.now();
      if (direction != null) user.Direction = direction;
      this.lastCast.set(p.Spell, now); this.readyAt.set(p.Spell, now + Math.max(0, magic?.Delay || 0));
      user.castStartedAt = now; user.castUntil = now + 600;
      this.lockAction(this.superman() ? Math.max(0, this.globalReadyAt - now) : 600);
      this.status("");
      if (type === "Magic") {
        this.world.showCastSpell(p.Spell, user);
        this.world.showSpell(p.Spell, p.TargetID, p.Target);
      }
    }
  }
  // While a skill waits for its key every key press belongs to it, before the world sees it.
  captureKey(event) {
    if (this.binding == null) return;
    if (document.getElementById("skills-panel").hidden) { this.binding = null; return; }
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const magic = this.getUser()?.Magics.find((entry) => entry.Spell === this.binding);
    const slot = slotForKey(event), clear = ["Backspace", "Delete"].includes(event.key);
    if (!slot && !clear && event.key !== "Escape") {
      this.status("这个键不能用，请按字母或数字键，可加 Shift");
      return;
    }
    this.binding = null; this.status("");
    if (magic && (slot || clear)) this.assignKey(magic, slot);
    this.render();
  }
  bind(spell) {
    this.cancel();
    this.binding = spell;
    this.status("请按任意字母或数字键，可加 Shift；退格清除，Esc 取消");
    this.render();
  }
  // AssignKeyPanel offers F1..F8 as keys 1..8 and Ctrl+F1..F8 as 9..16
  // (Client/MirScenes/Dialogs/MainDialogs.cs:3313-3330). 17 and up belong to a hero,
  // which this client never spawns.
  keySelect(magic) {
    const select = document.createElement("select");
    select.className = "skill-key";
    select.title = `${magic.Name} 的快捷键`;
    select.setAttribute("aria-label", `${magic.Name} 的快捷键`);
    for (const key of [0, ...ALL_KEYS]) {
      const option = document.createElement("option");
      option.value = String(key); option.textContent = keyName(key) || "无";
      select.append(option);
    }
    select.value = String(keyName(magic.Key) ? magic.Key : 0);
    select.onchange = () => { select.blur(); this.assignKey(magic, Number(select.value)); };
    // A redraw would shut the open list, so one that was asked for meanwhile happens now.
    select.onblur = () => { if (this.stale) this.render(); };
    return select;
  }
  // MirConnection.MagicKey clears the key off whatever else was holding it
  // (Server/MirNetwork/MirConnection.cs:1543-1566), and AssignKeyPanel does the same
  // locally before sending, because the server answers with nothing.
  assignKey(magic, key) {
    const user = this.getUser();
    const old = magic.Key || 0;
    if (!user || key === old) return;
    if (key !== 0) for (const entry of user.Magics) if (entry.Key === key) entry.Key = 0;
    magic.Key = key;
    this.send("MagicKey", { Spell: magic.Spell, Key: key, OldKey: old });
    this.render();
  }
  /// <summary>A skill key held down casts again as soon as the skill is ready.</summary>
  repeat(number) {
    if (this.pending || this.queued) return;
    const magic = (this.getUser()?.Magics || []).find((entry) => entry.Key === number);
    if (!magic || TOGGLES.includes(magic.Spell) || performance.now() < Math.max(this.globalReadyAt, this.spellReadyAt(magic.Spell))) return;
    this.cast(magic.Spell);
  }
  /// <summary>Casts the skill on a key; false when the key has none and may do its other job.</summary>
  hotkey(number) {
    const magics = this.getUser()?.Magics || [];
    const magic = magics.find((entry) => entry.Key === number);
    if (magic && TOGGLES.includes(magic.Spell)) this.toggleArt(magic);
    else if (magic) this.cast(magic.Spell);
    return !!magic;
  }
  /// <summary>Flips 刺杀剑术 or 半月弯刀, or lights 烈火剑法, and says what came of it.</summary>
  toggleArt(magic) {
    const arts = this.swordArts, { Spell: spell, Name: name } = magic;
    if (!arts) return;
    if (spell === FLAMING_SWORD) {
      const wait = arts.flameWait();
      if (arts.active(spell)) this.status(`${name}已引燃，贴身砍一刀就会打出`);
      else if (manaCost(magic) >= this.getUser().MP) this.status("魔法不足");
      else if (wait > 0) this.status(`${name}还要等 ${Math.ceil(wait / 1000)} 秒`);
      else if (arts.toggle(spell)) this.status(`${name}引燃，贴身砍一刀就会打出`);
    } else if (arts.toggle(spell)) this.status(`${name}：${arts.active(spell) ? "开" : "关"}`);
    const label = document.getElementById("skill-status"), said = label.textContent;
    setTimeout(() => { if (label.textContent === said) this.status(""); }, 2500);
    this.render();
  }
  render() {
    this.stale = document.activeElement?.classList?.contains("skill-key") ?? false;
    if (this.stale) return;
    const grid = document.getElementById("skill-list"); grid.replaceChildren();
    if (this.footwork && this.getUser()) grid.append(...this.footwork.rows((key) => {
      const magic = this.getUser().Magics.find((entry) => entry.Key === key);
      if (magic) this.assignKey(magic, 0);
      setTimeout(() => this.render());
    }));
    for (const magic of this.getUser()?.Magics || []) {
      const button = document.createElement("button"); button.className = "skill-entry";
      button.type = "button";
      button.title = `${magic.Name} · MP ${manaCost(magic)} · 距离 ${magic.Range} · 点击后按键设置快捷键`;
      const icon = document.createElement("img"); icon.alt = "";
      icon.src = `/assets/frame?library=MagIcon2&index=${magic.Icon * 2}`;
      const name = document.createElement("strong"); name.textContent = magic.Name;
      const meta = document.createElement("small");
      const castable = skillModes.has(magic.Spell);
      const melee = MELEE_SKILLS.has(magic.Spell);
      const binding = this.binding === magic.Spell;
      button.classList.toggle("binding", binding);
      meta.textContent = binding ? "请按键…" : `Lv.${magic.Level} · MP ${manaCost(magic)}` +
        (castable || melee ? "" : " · 暂不可施放");
      const text = document.createElement("span"); text.append(name, meta);
      const cooldown = document.createElement("span"); cooldown.className = "skill-cooldown"; cooldown.dataset.spell = magic.Spell;
      button.append(icon, text, cooldown);
      const row = document.createElement("div"); row.className = "skill-row";
      const select = this.keySelect(magic);
      // 刺杀剑术 and 半月弯刀 are switches and 烈火剑法 is armed one swing at a time, so the
      // three of them get a button here; their hotkey does the same.
      const arts = this.swordArts;
      let toggle = null;
      if (arts && TOGGLES.includes(magic.Spell)) {
        toggle = document.createElement("button");
        toggle.type = "button"; toggle.className = "skill-toggle";
        const armed = arts.active(magic.Spell);
        toggle.setAttribute("aria-pressed", String(armed));
        toggle.textContent = magic.Spell === FLAMING_SWORD ? (armed ? "已引燃" : "引燃") : armed ? "开" : "关";
        toggle.title = magic.Spell === FLAMING_SWORD
          ? "烈火剑法：点一次燃一剑，耗魔由服务端扣"
          : `${magic.Name}：开着的时候自动附在下一次攻击上`;
        toggle.onclick = (event) => { event.stopPropagation(); this.toggleArt(magic); };
      }
      // Native's skill list opens AssignKeyPanel on click; it does not cast. Casting is
      // the hotkey (MainDialogs.cs:3292-3313).
      button.onclick = () => this.bind(magic.Spell);
      button.disabled = false;
      row.append(button, select);
      if (toggle) row.append(toggle);
      grid.append(row);
    }
    if (!grid.children.length) { const empty = document.createElement("p"); empty.textContent = "尚未学习技能"; grid.append(empty); }
    this.updateCooldowns();
  }
  updateCooldowns() {
    for (const label of document.querySelectorAll("[data-spell]")) {
      const remaining = Math.max(this.globalReadyAt, this.spellReadyAt(Number(label.dataset.spell))) - performance.now();
      label.textContent = remaining > 0 ? `${(remaining / 1000).toFixed(1)}s` : "";
    }
  }
}
