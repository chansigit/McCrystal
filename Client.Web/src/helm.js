// Steering a boat the way 《海之乐章》 does: a click sets the course and the boat keeps to it by itself,
// the sails trim themselves, an anchor stops it, and the wind says how fast it goes.
import { MOVE_INTERVAL } from "./movement.js";
const STEP = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const TURN = Math.PI / 4;
/// <summary>The bearing of a way in cells: 0 is north, and it goes round with the clock.</summary>
export const bearingOf = (dx, dy) => Math.atan2(dx, -dy);
const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/// <summary>The wind at a time in ms: the bearing it blows towards, and its strength from 0 to 1. Everybody reckons
/// it from the clock, so it is the same for all without anyone being told. The server does too (SeaWind.cs), and lets
/// nobody go faster: change both together.</summary>
export function windAt(time) {
  const m = time / 60000;
  return { bearing: Math.sin(m / 17) * 1.9 + Math.sin(m / 41 + 2) * 2.6 + Math.sin(m / 7 + 1) * 0.35,
    strength: 0.62 + 0.25 * Math.sin(m / 11 + 0.5) + 0.13 * Math.sin(m / 4.3) };
}
/// <summary>What part of its best speed a boat makes on a bearing: all of it with the wind, about half against a strong one.</summary>
export function speedOn(bearing, wind) {
  return 1 - (1 - Math.cos(bearing - wind.bearing)) / 2 * 0.52 * wind.strength;
}
let ahead = 0;
/// <summary>Sets the clock by the server's: nobody's own need be right.</summary>
export function setClock(time) { if (Number.isFinite(time)) ahead = time - Date.now(); }
export const seaTime = () => Date.now() + ahead;
/// <summary>How long a stride in one of the eight directions takes, in ms.</summary>
export const strideTime = (direction, time = seaTime()) => {
  const [dx, dy] = STEP[direction];
  return MOVE_INTERVAL / speedOn(bearingOf(dx, dy), windAt(time));
};
const QUARTERS = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
/// <summary>A wind is named after where it comes from.</summary>
export const windName = ({ bearing }) => `${QUARTERS[((Math.round(bearing / TURN) + 4) % 8 + 8) % 8]}风`;
export const windForce = ({ strength }) => 1 + Math.round(strength * 6);

/// <summary>The bridges of Envir/SeaRoutes.txt, by map.</summary>
export function readBridges(text) {
  const maps = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [what, map, x, y, reach] = line.trim().split(/\s+/);
    if (what !== "桥" || reach === undefined) continue;
    if (!maps.has(map)) maps.set(map, []);
    maps.get(map).push({ X: Number(x), Y: Number(y), reach: Number(reach) });
  }
  return maps;
}
const within = (x, y, bridge, more = 0) => Math.max(Math.abs(x - bridge.X), Math.abs(y - bridge.Y)) <= bridge.reach + more;
export const nearBridge = (bridges, x, y, more = 0) => !!bridges?.some((bridge) => within(x, y, bridge, more));
/// <summary>How many cells a boat goes to come out behind a bridge at most so many ahead, or 0: SeaRoutes.Under on the server.</summary>
export function under(bridges, from, direction, ahead, water) {
  const [dx, dy] = STEP[direction];
  for (const bridge of bridges || []) {
    if (!within(from.X, from.Y, bridge, ahead)) continue;
    let bank = 0;
    for (let i = 1; i <= ahead + 2 * bridge.reach; i++) {
      const x = from.X + dx * i, y = from.Y + dy * i;
      if (water(x, y)) {
        if (!bank) continue;
        if (!joined(from.X + dx * (bank - 1), from.Y + dy * (bank - 1), x, y, bridge, water)) return i;
        break;
      }
      if (!bank && (bank = i) > ahead) break;
      if (!within(x, y, bridge)) break;
    }
  }
  return 0;
}
// The corner of a bank is no bridge: there the water goes round.
function joined(x, y, X, Y, bridge, water) {
  const seen = new Set([`${x},${y}`]), queue = [[x, y]];
  for (const [a, b] of queue) {
    if (a === X && b === Y) return true;
    for (const [dx, dy] of STEP) {
      const u = a + dx, v = b + dy, key = `${u},${v}`;
      if (seen.has(key) || !within(u, v, bridge, 4) || !water(u, v)) continue;
      seen.add(key); queue.push([u, v]);
    }
  }
  return false;
}

export class Helm {
  constructor() { this.anchor(); }
  get sailing() { return this.course !== null; }
  anchor() { this.course = null; this.landing = false; this.aside = 0; this.side = 0; this.last = -1; }
  /// <summary>Sets the course along a way in cells.</summary>
  /// <param name="landing">Whether to go ashore where the water ends.</param>
  steer(dx, dy, landing = false) {
    if (!dx && !dy) return;
    const course = bearingOf(dx, dy);
    this.landing = landing;
    if (this.course !== null && apart(course, this.course) < 0.01) return;
    this.course = course;
    this.line = null; this.aside = 0; this.side = 0; this.last = -1;
  }
  /// <summary>The next stride from a cell: { direction, cells }, or { land: direction } at the shore, or null when the way is shut.</summary>
  /// <param name="reach">(direction) => how many cells the boat can go that way, at most a stride.</param>
  next(at, reach) {
    if (this.course === null) return null;
    this.line ??= { X: at.X, Y: at.Y };
    // Nothing goes but eight ways, so the course is kept by taking turns between the two next to it,
    // whichever ends nearer the line.
    const sin = Math.sin(this.course), cos = -Math.cos(this.course);
    const off = (direction) => {
      const [dx, dy] = STEP[direction];
      return Math.abs((at.X + dx * 3 - this.line.X) * cos - (at.Y + dy * 3 - this.line.Y) * sin);
    };
    const near = [0, 1, 2, 3, 4, 5, 6, 7].map((direction) => ({ direction, turn: apart(direction * TURN, this.course) }))
      .filter(({ turn }) => turn < TURN - 1e-6 || turn < 1e-6).sort((a, b) => off(a.direction) - off(b.direction) || a.turn - b.turn);
    for (const { direction } of near) {
      const cells = reach(direction);
      if (!cells) continue;
      if (cells > 3) this.landing = false; // it was the bridge that was pointed at, and that is behind
      this.aside = 0; this.last = direction;
      return { direction, cells };
    }
    const ahead = ((Math.round(this.course / TURN) % 8) + 8) % 8;
    if (this.landing) return { land: ahead };
    // The way is shut: along the bank, on the side already taken if there is one, and not for ever.
    const sides = this.side ? [this.side, -this.side] : [1, -1];
    for (const turn of [1, 2])
      for (const side of sides) {
        const direction = (ahead + side * turn + 8) % 8;
        if (near.some((way) => way.direction === direction) || (this.last >= 0 && apart(direction * TURN, this.last * TURN) > Math.PI * 0.7)) continue;
        if (turn === 2 && this.aside >= 6) continue;
        const cells = reach(direction);
        if (!cells) continue;
        this.aside = turn === 2 ? this.aside + 1 : 0;
        this.side = side; this.last = direction;
        this.line = null; // the course goes on from wherever the bank lets go
        return { direction, cells };
      }
    return null;
  }
}
