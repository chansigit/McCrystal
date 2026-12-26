// The herbs that grow wild. Envir/Herbal.txt is the grass volumes of 《本草纲目》, a line to a herb, and Envir/Herbs.txt
// tells which of them grow, where and when. The server (Server/MirEnvir/Herbs.cs) sends each plant as a decoration.
import { Assets, Sprite } from "pixi.js";

export const FIRST = 10000, STEP = 10000; // HerbPlant.First and Step
/// <summary>What a plant's Image says: the number of the herb and how rare it is. Null for any other decoration.</summary>
export function herbOf(image) {
  if (image < FIRST) return null;
  return { number: image % STEP, rare: Math.floor((image - FIRST) / STEP) + 1 };
}

const rows = (text) => text.split(/\r?\n/).filter((row) => row && !row.startsWith(";"));
export function readHerbal(text) {
  return rows(text).map((row) => row.split("|")).filter((p) => p.length >= 7 && Number(p[0]))
    .map(([number, name, kind, warmth, tastes, poison, ...says]) => ({ number: Number(number), name, kind, warmth, tastes, poison, says: says.join("|") }));
}
export function readField(text) {
  const field = new Map();
  for (const row of rows(text)) {
    const [name, map, , where, when, rare] = row.trim().split(/\s+/);
    if (!rare) continue;
    if (!field.has(name)) field.set(name, { maps: [], where, when, rare: Number(rare) });
    if (!field.get(name).maps.includes(map)) field.get(name).maps.push(map);
  }
  return field;
}
/// <summary>The finds the server sends, a bit to a number.</summary>
export function readFinds(code) {
  const bits = atob(code), found = new Set();
  for (let i = 0; i < bits.length * 8; i++) if (bits.charCodeAt(i >> 3) >> (i & 7) & 1) found.add(i);
  return found;
}

/// <summary>What the page knows of herbs: filled once, when the page opens.</summary>
export const herbal = { list: [], byName: new Map(), byNumber: new Map(), field: new Map(), found: new Set() };
export async function loadHerbal(get = fetch) {
  const [book, field] = await Promise.all(["herbal", "herbs"].map(async (name) => {
    const answer = await get(`/assets/${name}`);
    return answer.ok ? answer.text() : "";
  }));
  herbal.list = readHerbal(book);
  herbal.byName = new Map(herbal.list.map((herb) => [herb.name, herb]));
  herbal.byNumber = new Map(herbal.list.map((herb) => [herb.number, herb]));
  herbal.field = readField(field);
  return herbal;
}
export const picture = (number) => `herbs/${number}.webp`;

// A picture is 1.5 cells wide and high, and the foot of the plant is 0.24 of a cell's width from its lower edge (Tools/HerbArt).
export const SIZE = 72, FOOT = 60.5;
const textures = new Map();
export function herbTexture(name) {
  if (!textures.has(name)) {
    textures.set(name, null);
    Assets.load(picture(name)).then((texture) => textures.set(name, texture), (error) => console.warn("herb", error));
  }
  return textures.get(name);
}
export function herbSprite(texture, x, y, size = 1, flip = false) {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5, FOOT / SIZE);
  sprite.width = SIZE * size; sprite.height = SIZE * size;
  if (flip) sprite.scale.x *= -1;
  sprite.position.set(x, y);
  return sprite;
}

/// <summary>A number from nothing to 1 that is always the same for a cell.</summary>
export function chance(x, y, salt = 0) {
  let h = Math.imul(x + 7, 374761393) ^ Math.imul(y + 13, 668265263) ^ Math.imul(salt + 1, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/// <summary>The same, but alike for cells near each other, so that flowers stand in patches.</summary>
export function patch(x, y, salt, size = 9) {
  const i = Math.floor(x / size), j = Math.floor(y / size), f = x / size - i, g = y / size - j;
  const s = (t) => t * t * (3 - 2 * t), a = s(f), b = s(g);
  return (chance(i, j, salt) * (1 - a) + chance(i + 1, j, salt) * a) * (1 - b) + (chance(i, j + 1, salt) * (1 - a) + chance(i + 1, j + 1, salt) * a) * b;
}

/// <summary>The tiles that mark the snow on the heights (Tools/MapArt/valley.py): 2 for deep, 1 for thin. They are drawn as
/// the earth they lie on, and drifts with ragged edges over it.</summary>
export const snowTile = (index) => (index >= 4450 && index <= 4470 ? 2 : index >= 4550 && index <= 4554 ? 1 : 0);
export const underSnow = (index, x, y) => (snowTile(index) ? 350 + Math.floor(chance(x, y, 9) * 5) : index);

/// <summary>The maps whose ground gets wild flowers, grass and stones.</summary>
export const DRESSED = new Set(["2"]);
/// <summary>What dresses a cell, or null. kind: "wood", "grass", "bare", "shore", "beach" or "water".</summary>
export function dressing(kind, x, y) {
  const dice = chance(x, y, 1);
  if (kind === "water") return dice < 0.1 ? "lotus" : null;
  if (kind === "shore") return dice < 0.3 ? "reed" : dice < 0.4 ? "stone" : dice < 0.55 ? "grass" : null;
  if (kind === "beach") return dice < 0.12 ? "stone" : null;
  if (kind === "bare") return dice < 0.012 ? "stone" : dice < 0.035 ? "grass" : null;
  if (kind === "wood") return dice < 0.02 ? "fern" : dice < 0.07 ? "grass" : dice < 0.105 && patch(x, y, 5) > 0.55 ? "white" : null;
  const flower = ["white", "yellow", "violet"].find((_, i) => patch(x, y, 10 + i) > 0.68);
  if (flower && dice < 0.22) return flower;
  return dice > 0.93 ? "grass" : dice > 0.915 ? "tall" : null;
}
/// <summary>The tiles, by their even cell, on both sides of the edge of water: a pool dug in the ground has no pictures of a
/// bank, so its own tiles stand in for them and the ground filter draws a soft shore there.</summary>
export function pondEdge(map, water) {
  const edge = new Set(), wet = (x, y) => (x < 0 || y < 0 || x >= map.width || y >= map.height ? null : !!water?.[y * map.width + x]);
  for (let y = 0; y < map.height; y += 2) for (let x = 0; x < map.width; x += 2) {
    const here = wet(x, y);
    near: for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) {
      const there = wet(x + a, y + b);
      if (there !== null && there !== here) { edge.add(y * map.width + x); break near; }
    }
  }
  return edge;
}
/// <summary>What stands, so that one walks behind it; the rest lies in the ground.</summary>
export const STANDS = new Set(["reed", "tall"]);

/// <summary>The water that is sea, and no pond: wherever so many cells of it join up.</summary>
export function openSea(map, water, least = 3000) {
  const sea = new Uint8Array(map.width * map.height), seen = new Uint8Array(sea.length);
  for (let start = 0; start < sea.length; start++) {
    if (!water?.[start] || seen[start]) continue;
    const found = [start];
    seen[start] = 1;
    for (let i = 0; i < found.length; i++) {
      const x = found[i] % map.width, y = (found[i] - x) / map.width;
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const next = (y + b) * map.width + x + a;
        if (x + a < 0 || y + b < 0 || x + a >= map.width || y + b >= map.height || !water[next] || seen[next]) continue;
        seen[next] = 1; found.push(next);
      }
    }
    if (found.length >= least) for (const cell of found) sea[cell] = 1;
  }
  return sea;
}
/// <summary>Everything that dresses a map, for a scene index: map as map.js has it, water as sailing.js.</summary>
export function* dress(map, water, free) {
  const tile = (x, y) => map.cells[(y & ~1) * map.width + (x & ~1)][1];
  const wet = (x, y) => !!water?.[y * map.width + x], sea = openSea(map, water), salt = (x, y) => !!sea[y * map.width + x];
  for (let y = 2; y < map.height - 2; y++) for (let x = 2; x < map.width - 2; x++) {
    let kind;
    if (salt(x, y)) continue;
    const snow = snowTile(tile(x, y));
    if (snow && (snow === 2 || chance(x, y, 7) < 0.4)) {
      const size = (snow === 2 ? 2.7 : 1.3) * (0.8 + chance(x, y, 4) * 0.4), px = x * 48 + 24 + (chance(x, y, 2) - 0.5) * 30, py = y * 32 + 16 + (chance(x, y, 3) - 0.5) * 20;
      yield { key: `flora:${x},${y}`, plant: "snow", x: px, y: py + (FOOT - SIZE / 2) * size, size, flip: chance(x, y, 6) < 0.5,
        bounds: { x: px - SIZE / 2 * size, y: py - SIZE / 2 * size, width: SIZE * size, height: SIZE * size } };
    }
    if (snow) continue;
    if (wet(x, y)) {
      if (![[-1, 0], [1, 0], [0, -1], [0, 1]].every(([a, b]) => wet(x + a, y + b))) continue;
      kind = "water";
    } else if (!free(x, y)) continue;
    else if ([[-1, 0], [1, 0], [0, -1], [0, 1]].some(([a, b]) => wet(x + a, y + b))) kind = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([a, b]) => salt(x + a, y + b)) ? "beach" : "shore";
    else {
      const index = tile(x, y);
      kind = index >= 1450 && index < 1476 ? "wood" : index >= 950 && index < 974 ? "grass" : index < 350 || index >= 900 && index < 924 || index >= 2050 && index < 2074 ? "bare" : null;
    }
    const plant = kind && dressing(kind, x, y);
    if (!plant) continue;
    const px = x * 48 + 24 + (chance(x, y, 2) - 0.5) * 30, py = y * 32 + 18 + (chance(x, y, 3) - 0.5) * 18;
    yield { key: `flora:${x},${y}`, plant, x: px, y: py, size: 0.75 + chance(x, y, 4) * 0.4, flip: chance(x, y, 6) < 0.5,
      bounds: { x: px - 40, y: py - 62, width: 80, height: 76 } };
  }
}
