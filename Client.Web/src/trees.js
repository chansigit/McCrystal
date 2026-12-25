// The classic trees are single pictures sawn into 48-pixel strips, one strip to a map cell,
// each drawn on its own. A map never says "tree", so the trees are found by their strips and
// drawn whole: a new picture from Tools/TreeArt over a soft shadow. They stand still: warping
// a picture looks like something under water, not like leaves in the wind.
// The strips stay in the scene, marked, so the player can go back to them at any time.

const LIBRARY = "Map/WemadeMir2/Objects";

// `offsets`: how many rows each strip stands below the middle one, on nearly every copy.
// `foot`: the trunk's foot, in pixels from the top left corner of the middle strip's cell.
// `variants`: the pictures there are, by the seeds they grew from.
export const KINDS = [
  { name: "maple", first: 1376, offsets: [-3, 0, 0, 0, 0, 0, -1, -1, -1], foot: [8, -139], variants: [1, 2, 3, 4, 5] },
  { name: "ash", first: 1360, offsets: [-3, 0, 1, 0, 0, -1, -1], foot: [11, -158], variants: [1, 2, 3, 4] },
  { name: "elm", first: 1368, offsets: [0, 0, 0, 0, 1, 0, -1], foot: [23, -117], variants: [1, 2, 3, 4] },
  { name: "gum", first: 1386, offsets: [-2, -1, -1, 0, 0, 0, -1, -2], foot: [-20, -174], variants: [1, 2, 4, 5] },
  { name: "sapling", first: 1395, offsets: [-1, 0, 0, 0, -1], foot: [12, -98], variants: [1, 2, 3, 4] },
  { name: "chestnut", first: 1401, offsets: [-2, -2, -1, -1, 0, -1, -2, -2, -2, -3], foot: [-22, -188], variants: [1, 2, 3, 4] },
  { name: "oak", first: 1412, offsets: [-1, 0, 0, 0, -1, -1, 0, -1, -1, 0, -2, -1, -1, -8], foot: [-38, -162], variants: [1, 2, 3, 4] },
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

/// <summary>The cell of the trunk, for the strip that is the middle of a tree big enough to cut; null for all else.</summary>
// The server finds the trees in the same way: Server/MirEnvir/Woods.cs.
export function trunkOf(library, index, x, y) {
  const part = treeStrip(library, index);
  if (!part || part.kind.name === "sapling" || part.strip !== part.kind.offsets.length >> 1) return null;
  return { X: x + Math.floor(part.kind.foot[0] / 48), Y: y + Math.floor(part.kind.foot[1] / 32) };
}

/// <summary>Puts behind a tree what its strips were in front of: takes the things its crown lies over.</summary>
// A strip had the depth of its own cell, often a few rows below the trunk's foot, where the whole tree has
// its depth now so that players pass before and behind it rightly. A cliff between the two would cut it up.
export function putBehind(tree, strips, things) {
  const rows = new Map(strips.map((strip) => [strip.x, strip.y])), columns = [...rows.keys()];
  for (const thing of things) {
    if (thing.tree || thing.z < tree.y || strips.includes(thing)) continue;
    // The new crown can be wider than the old one was: there the nearest strip counts.
    const nearest = columns.reduce((a, b) => Math.abs(b - thing.x) < Math.abs(a - thing.x) ? b : a);
    if (thing.y <= rows.get(nearest)) thing.z = tree.y - 0.5 + thing.y / 1e4;
  }
}

/// <summary>A found tree's picture, place, size and shade.</summary>
export function plantTree({ kind, x, y }) {
  const size = 0.86 + chance(x, y, 1) * 0.28, level = 255 * (0.84 + chance(x, y, 2) * 0.16);
  // Some trees are a little yellower or bluer than others: a tint can only take colour away.
  const lean = chance(x, y, 3) * 2 - 1;
  const red = Math.round(level * (1 - 0.18 * Math.max(0, -lean))), blue = Math.round(level * (1 - 0.30 * Math.max(0, lean)));
  return {
    art: `${kind.name}-${kind.variants[Math.floor(chance(x, y) * kind.variants.length)]}`,
    x: x * 48 + kind.foot[0], y: y * 32 + kind.foot[1], size,
    tint: (red << 16) | (Math.round(level) << 8) | blue,
  };
}
