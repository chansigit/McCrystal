// The railway: the line of Envir/Railway.txt, which the server runs its cars on (Server/MirEnvir/Railway.cs).
// Everything is in cells; a cell across and a cell down are the same length on the ground, though not on the screen.
import { motionPosition } from "./movement.js";

export const CAR = "轨道车";
const SHARE = 0.25; // how far apart the points of the curve are
const END = 1.75; // how far the track goes on past a car that stands at a stop
const LOOP = 11, RAMP = 6, ASIDE = 0.95; // half the length of the double track in the middle, of each end of it, and how far out it goes

/// <summary>C#'s Math.Round, which takes a half to the even side.</summary>
const round = (v) => { const low = Math.floor(v); return v - low === 0.5 ? low + (low & 1 ? 1 : 0) : Math.round(v); };
export function readRailway(text) {
  const line = { map: null, bends: [], stops: [], bridge: null };
  for (const row of text.split(/\r?\n/)) {
    const [word, ...rest] = row.trim().split(/\s+/);
    if (word === "map") line.map = rest[0];
    if (word === "track") for (let i = 0; i + 1 < rest.length; i += 2) line.bends.push({ X: Number(rest[i]), Y: Number(rest[i + 1]) });
    if (word === "stop") line.stops.push({ name: rest[0], X: Number(rest[1]), Y: Number(rest[2]) });
    if (word === "bridge") line.bridge = [Number(rest[0]), Number(rest[1])];
  }
  return line.map && line.bends.length > 1 ? line : null;
}
/// <summary>The cells nobody can walk on, as Railway.Line has them.</summary>
export function railCells(bends) {
  const cells = [bends[0]];
  for (let i = 1; i < bends.length; i++) {
    const a = bends[i - 1], b = bends[i], n = Math.max(Math.abs(b.X - a.X), Math.abs(b.Y - a.Y));
    for (let k = 1; k <= n; k++) cells.push({ X: a.X + round((b.X - a.X) * k / n), Y: a.Y + round((b.Y - a.Y) * k / n) });
  }
  return cells;
}
/// <summary>The line with its bends rounded: points a quarter of a cell apart, from the middles of the cells.</summary>
export function railCurve(bends) {
  // A bend is rounded over a third of what is on either side of it, so a long straight is cut up first.
  const points0 = [[bends[0].X + 0.5, bends[0].Y + 0.5]];
  bends.slice(1).forEach(({ X, Y }, i) => {
    const { X: x, Y: y } = bends[i], n = Math.ceil(Math.hypot(X - x, Y - y) / 10);
    for (let k = 1; k <= n; k++) points0.push([x + (X - x) * k / n + 0.5, y + (Y - y) * k / n + 0.5]);
  });
  let points = points0;
  for (let turn = 0; turn < 4; turn++) {
    const next = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      if (i > 1) next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < points.length - 1) next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(points.at(-1));
    points = next;
  }
  const curve = [points[0]];
  let left = SHARE;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1];
    for (;;) {
      const dx = points[i][0] - x, dy = points[i][1] - y, far = Math.hypot(dx, dy);
      if (far < left) { left -= far; break; }
      x += dx * left / far; y += dy * left / far;
      curve.push([x, y]); left = SHARE;
    }
  }
  return curve;
}

export class Railway {
  constructor({ bends, stops, bridge }) {
    this.bends = bends; this.stops = stops;
    this.cells = railCells(bends); this.curve = railCurve(bends); this.bridge = bridge;
    this.length = (this.curve.length - 1) * SHARE;
    this.keys = new Set(this.cells.map(({ X, Y }) => `${X},${Y}`));
    const middle = this.cells[this.cells.length >> 1];
    this.middle = this.nearest(middle.X + 0.5, middle.Y + 0.5);
    this.cars = new Map(); // by ObjectID
  }
  on(at) { return !!at && this.keys.has(`${at.X},${at.Y}`); }
  /// <summary>How far along the line the point nearest to a place is.</summary>
  nearest(x, y) {
    let best = 0, least = Infinity;
    this.curve.forEach(([a, b], i) => { const far = (a - x) ** 2 + (b - y) ** 2; if (far < least) { least = far; best = i; } });
    return best * SHARE;
  }
  /// <summary>How far to the side of the line the track is at a place where it is double.</summary>
  aside(s) {
    const t = Math.max(0, Math.min(1, (LOOP + RAMP - Math.abs(s - this.middle)) / RAMP));
    return ASIDE * t * t * (3 - 2 * t);
  }
  /// <summary>A place on the line, so far to the right of it as one goes from the first stop to the second, and the way it runs there.</summary>
  at(s, right = 0) {
    const i = s / SHARE, k = Math.max(0, Math.min(this.curve.length - 2, Math.floor(i))), t = i - k; // straight on past the ends
    const [a, b] = [this.curve[k], this.curve[k + 1]], [from, to] = [this.curve[Math.max(0, k - 2)], this.curve[Math.min(this.curve.length - 1, k + 3)]];
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]), dx = (to[0] - from[0]) / far, dy = (to[1] - from[1]) / far;
    return { x: a[0] + (b[0] - a[0]) * t - dy * right, y: a[1] + (b[1] - a[1]) * t + dx * right, dx, dy };
  }
  /// <summary>Where a car is. It runs smoothly after the server's steps, on the right of the two tracks.</summary>
  roll(car, now) {
    let it = this.cars.get(car.ObjectID);
    if (it?.time === now) return it;
    const step = motionPosition(car, now), target = this.nearest(step.X + 0.5, step.Y + 0.5);
    if (!it || Math.abs(target - it.s) > 9 || now - it.time > 1000) { it = { s: target, v: 0, turn: 0, way: 1, time: now }; this.cars.set(car.ObjectID, it); }
    for (let left = Math.min(0.2, (now - it.time) / 1000); left > 1e-6;) {
      const part = Math.min(left, 0.01);
      left -= part;
      it.v += ((target - it.s) * 36 - it.v * 12) * part;
      it.s += it.v * part;
      it.turn += spokes(it.v) * part;
    }
    it.time = now;
    const [dx, dy] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][car.Direction || 0], here = this.at(it.s);
    it.way = dx * here.dx + dy * here.dy < 0 ? -1 : 1;
    Object.assign(it, this.at(it.s, it.way * this.aside(it.s)));
    it.high = !!this.bridge && it.x > this.bridge[0] - 1 && it.x < this.bridge[1] + 1;
    return it;
  }
  forget(now) { for (const [id, car] of this.cars) if (now - car.time > 1000) this.cars.delete(id); }
}
/// <summary>Which of so many pictures, which go half way round from north to south, shows a car on a line that runs this way.</summary>
export const carPicture = (dx, dy, ways) => ((Math.round(Math.atan2(dx, -dy) / Math.PI * ways) % ways) + ways) % ways;
/// <summary>How many spokes of a wheel go by in a second. At full speed they would only flicker, so it stays below that.</summary>
export const spokes = (v) => 11 * Math.tanh(v * 8 / (2 * Math.PI * 0.25) / 11);
/// <summary>Which of the pictures of its wheels a car shows: they are of rolling the way the picture faces, which may be the way it came.</summary>
export function wheelPicture({ dx, dy, turn }, ways, phases) {
  const n = Math.round(Math.atan2(dx, -dy) / Math.PI * ways), ahead = n >= 0 && n < ways ? turn : -turn;
  return ((Math.floor(ahead * phases) % phases) + phases) % phases;
}
/// <summary>Where in a car somebody stands, in cells along it and across.</summary>
export const SEATS = [[0, 0], [-0.55, 0.12], [0.55, -0.12], [-0.28, -0.2], [0.28, 0.2], [0.8, 0.1]];

/// <summary>The corners of a strip along part of the line, for a mesh, in pixels: two to a point, and the picture twice as long as a cell.</summary>
export function strip(rail, from, to, side) {
  const positions = [], uvs = [], indices = [];
  for (let s = from, n = 0; s <= to + 1e-6; s += 0.5, n++) {
    for (const v of [0, 1]) {
      const { x, y } = rail.at(s, side * rail.aside(s) + (v * 2 - 1));
      positions.push(x * 48, y * 32);
      uvs.push(s / 2, v);
    }
    if (n) indices.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2);
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
}
/// <summary>The strips the track is made of: up to the bridge and past it, and the second track of the middle.</summary>
export function strips(rail) {
  const parts = [], reach = LOOP + RAMP, out = [rail.middle - reach, rail.middle + reach];
  let from = -END;
  if (rail.bridge) {
    const [a, b] = rail.bridge.map((x) => { let s = 0; while (s < rail.length && rail.at(s).x < x) s += SHARE; return s; });
    parts.push(strip(rail, from, a + 0.5, 1));
    from = b - 0.5;
  }
  parts.push(strip(rail, from, rail.length + END, 1), strip(rail, out[0], out[1], -1));
  return parts;
}
