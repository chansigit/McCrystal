/// <summary>
/// The tops of city walls people walk on (Envir/Ramparts.txt). The picture of a wall stands on the row of its foot,
/// so whoever is on top of it has to be drawn as if they stood there too, or the wall would hide them.
/// </summary>
export function readRamparts(text) {
  const maps = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [what, map, ...numbers] = line.trim().split(/\s+/);
    const [x, from, to, foot] = numbers.map(Number);
    if (what !== "顶" || !(foot >= to)) continue;
    if (!maps.has(map)) maps.set(map, new Map());
    for (let y = from; y <= to; y++) maps.get(map).set(`${x},${y}`, foot);
  }
  return maps;
}

/// <summary>How many pixels nearer to the viewer something at a place counts: none on the ground.</summary>
export function raised(tops, x, y) {
  const foot = tops?.get(`${Math.round(x)},${Math.round(y)}`);
  return foot === undefined ? 0 : (foot - y) * 32;
}
