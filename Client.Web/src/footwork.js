// 疾跑 and 轻功 (Server/MirObjects/Footwork.cs): keys of their own that can be changed, what is sent, and how it looks.
import { ALL_KEYS, keyName, slotForKey } from "./skills.js";
import { directionTo } from "./movement.js";
import { tileDistance } from "./combat.js";

export const STRIDE = 3, STRIDE_TIME = 300, HOP = 6, FARTHEST = 20;
export const airtime = (cells) => Math.min(2400, 400 + 45 * cells);
/// <summary>How high a leap goes, in pixels of the world.</summary>
export const height = (cells) => Math.min(230, 60 + 9 * cells);
export const ARTS = {
  sprint: { name: "疾跑", about: "按住往鼠标方向冲，越久越耗血", keys: "VNHJBYUO" },
  leap: { name: "轻功", about: "往鼠标方向跳，能翻墙过河，最远二十步，越远越耗血", keys: "BNHJVYUO" },
};
const STORE = "crystal-footwork";
const slot = (letter) => slotForKey({ code: `Key${letter}`, key: letter });

/// <summary>Each art's key: the player's choice, or the first of its usual ones that no skill has.</summary>
export function artKeys(chosen, magics) {
  const taken = new Set((magics || []).map((magic) => magic.Key).filter(Boolean)), keys = {};
  for (const name of Object.keys(ARTS)) if (chosen?.[name] != null) { keys[name] = chosen[name]; taken.add(chosen[name]); }
  for (const name of Object.keys(ARTS)) {
    if (keys[name] != null) continue;
    keys[name] = [...ARTS[name].keys].map(slot).find((key) => !taken.has(key)) || 0;
    taken.add(keys[name]);
  }
  return keys;
}

/// <summary>The direction to go and how far, from the pointer's cell; the way the player faces when it is on them or nowhere.</summary>
export function aim(user, cell) {
  const direction = cell ? directionTo(user.Location, cell) : -1;
  return direction < 0 ? { direction: user.Direction || 0, cells: HOP } : { direction, cells: Math.min(FARTHEST, tileDistance(user.Location, cell)) };
}

export class Footwork {
  constructor(getUser, send, storage = globalThis.localStorage) {
    this.getUser = getUser; this.send = send; this.storage = storage; this.held = null;
    try { this.chosen = JSON.parse(storage?.getItem(STORE)) || {}; } catch { this.chosen = {}; }
  }
  release() { this.held = null; }
  keys() { return artKeys(this.chosen, this.getUser()?.Magics); }
  /// <summary>The art on a key. A skill put there later has it.</summary>
  on(key) {
    if (!key || (this.getUser()?.Magics || []).some((magic) => magic.Key === key)) return null;
    const keys = this.keys();
    return Object.keys(ARTS).find((name) => keys[name] === key) || null;
  }
  choose(name, key) {
    for (const other of Object.keys(ARTS)) if (other !== name && key && this.keys()[other] === key) this.chosen[other] = 0;
    this.chosen[name] = key;
    this.storage?.setItem(STORE, JSON.stringify(this.chosen));
  }
  sprint(direction, cells) { return this.send("CallNPC", { ObjectID: this.getUser().ObjectID, Key: `[@SPRINT ${direction} ${cells}]` }); }
  leap(direction, cells) { return this.send("CallNPC", { ObjectID: this.getUser().ObjectID, Key: `[@LEAP ${direction} ${cells}]` }); }
  /// <summary>The rows of the skill window that show the two and change their keys.</summary>
  rows(freeKey) {
    const keys = this.keys();
    return Object.entries(ARTS).map(([name, art]) => {
      const row = document.createElement("div"), entry = document.createElement("div"), select = document.createElement("select");
      row.className = "skill-row"; entry.className = "skill-entry footwork"; select.className = "skill-key";
      const mark = document.createElement("b"), text = document.createElement("span"), title = document.createElement("strong"), about = document.createElement("small");
      mark.textContent = art.name[0]; title.textContent = art.name; about.textContent = art.about;
      text.append(title, about); entry.append(mark, text);
      select.setAttribute("aria-label", `${art.name} 的快捷键`);
      for (const key of [0, ...ALL_KEYS]) {
        const option = document.createElement("option");
        option.value = String(key); option.textContent = keyName(key) || "无";
        select.append(option);
      }
      select.value = String(keys[name]);
      select.onchange = () => { const key = Number(select.value); select.blur(); if (key) freeKey(key); this.choose(name, key); };
      row.append(entry, select);
      return row;
    });
  }
}

/// <summary>Where the body of a leaper is above the ground, 0 on it.</summary>
export function lift(object, now) {
  if (!object.leap) return 0;
  const t = (now - object.movedAt) / object.moveDuration;
  if (!(t < 1)) { object.leap = 0; return 0; }
  return object.leap * 4 * t * (1 - t);
}
/// <summary>How far a sprinter leans, in radians, the way they go; a leaper leans too, forward and then back.</summary>
export function lean(object, now) {
  const side = [0, 1, 1, 1, 0, -1, -1, -1][object.Direction || 0];
  if (object.leap) return side * 0.22 * (1 - 2 * Math.min(1, (now - object.movedAt) / object.moveDuration));
  return now < (object.sprintUntil || 0) ? side * 0.2 : 0;
}
