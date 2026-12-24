// The classic trees are single pictures sawn into 48-pixel strips, one strip to a map cell,
// each drawn on its own. A map never says "tree", so the trees are found by their strips and
// drawn whole: a new picture from Tools/TreeArt that sways, over a shadow that does not.
// The strips stay in the scene, marked, so the player can go back to them at any time.

const LIBRARY = "Map/WemadeMir2/Objects";

// `offsets`: how many rows each strip stands below the middle one, on nearly every copy.
// `foot`: the trunk's foot, in pixels from the top left corner of the middle strip's cell.
export const KINDS = [
  { name: "maple", first: 1376, offsets: [-3, 0, 0, 0, 0, 0, -1, -1, -1], foot: [8, -139], variants: 3 },
];

const ART = new Map();
for (const kind of KINDS) kind.offsets.forEach((_, strip) => ART.set(kind.first + strip, { kind, strip }));

/// <summary>Which strip of which tree a cell's front picture is, or undefined.</summary>
export const treeStrip = (library, index) => library === LIBRARY ? ART.get(index) : undefined;

/// <summary>A steady number from 0 to 1 for a place, so a tree is the same on every visit.</summary>
export function chance(x, y, salt = 0) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/// <summary>Puts strips back together. Takes [{x, y, index}] and returns the trees, each with its strips.</summary>
// A few copies were laid a row out, or lost a strip to a neighbour, so each strip is looked for
// near its place, and a tree missing under half of its strips is still a tree.
export function findTrees(strips) {
  const at = new Map(), taken = new Set(), trees = [];
  for (const strip of strips) at.set(`${strip.index}:${strip.x},${strip.y}`, strip);
  for (const start of strips) {
    const { kind, strip: k } = ART.get(start.index);
    if (taken.has(start)) continue;
    const middle = kind.offsets.length >> 1;
    const x = start.x + middle - k, y = start.y - kind.offsets[k] + kind.offsets[middle];
    const found = [];
    kind.offsets.forEach((offset, i) => {
      for (const slip of [0, 1, -1, 2, -2, 3, -3]) {
        const strip = at.get(`${kind.first + i}:${x + i - middle},${y + offset - kind.offsets[middle] + slip}`);
        if (strip && !taken.has(strip)) { found.push(strip); return; }
      }
    });
    if (found.length * 2 < kind.offsets.length) continue;
    for (const strip of found) taken.add(strip);
    trees.push({ kind, x, y, strips: found });
  }
  return trees;
}

/// <summary>A found tree's picture, place, size and shade.</summary>
export function plantTree({ kind, x, y }) {
  const size = 0.92 + chance(x, y, 1) * 0.2, shade = 0.88 + chance(x, y, 2) * 0.12;
  const level = Math.round(shade * 255);
  // Some trees are a little yellower than others.
  const blue = Math.round(level * (0.86 + chance(x, y, 3) * 0.14));
  return {
    art: `${kind.name}-${1 + Math.floor(chance(x, y) * kind.variants)}`,
    x: x * 48 + kind.foot[0], y: y * 32 + kind.foot[1], size,
    tint: (level << 16) | (level << 8) | blue, phase: chance(x, y, 4) * Math.PI * 2,
  };
}

/// <summary>How far the wind pushes a point, in pixels. `height` is 0 at the foot and 1 at the top.</summary>
export function sway(now, tree, height, side) {
  const h = Math.max(0, Math.min(1, height)), t = now / 1000;
  // Gusts cross the map from the west, so neighbours lean one after another.
  const gust = 0.6 + 0.4 * Math.sin(t * 0.31 - tree.x / 900);
  const lean = Math.sin(t * 1.15 - tree.x / 260 + tree.phase * 0.35) * 4.5 * gust * h * h;
  const flutter = Math.min(1, h * 2.5) * gust;
  return [lean + Math.sin(t * 2.7 + side * 7 + h * 5 + tree.phase) * 1.1 * flutter,
    Math.sin(t * 2.2 + side * 9 - h * 4 + tree.phase) * 0.8 * flutter];
}

/// <summary>Whether a tree's crown hides somebody standing at a place.</summary>
export function covers(tree, rect, point) {
  if (point.y >= tree.y) return false;                   // in front of the trunk
  // The picture's corners are empty: an ellipse is nearer to a crown than its box.
  const rx = rect.width / 2, ry = rect.height / 2;
  return ((point.x - rect.x - rx) / rx) ** 2 + ((point.y - rect.y - ry) / ry) ** 2 < 0.9;
}
