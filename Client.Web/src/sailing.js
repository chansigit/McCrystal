// Boats. Nobody can walk on water, so whoever stands on it is in one: the server keeps no
// other mark of it (HumanObject.Afloat) and neither does this client.

// The two seas of the classic Tiles library, as Map.IsWaterTile on the server but counted
// from 0. The ground is drawn two cells by two, so a cell's tile is on the even one.
const isWaterTile = (index) => (index >= 1800 && index <= 1804) || (index >= 3000 && index <= 3004);
export function waterCells({ width, height, cells }) {
  let found = false;
  const water = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const tile = cells[(y & ~1) * width + (x & ~1)];
      if (cells[y * width + x][6] && tile[0] === 0 && isWaterTile(tile[1])) water[y * width + x] = found = 1;
    }
  return found ? water : null;
}

// Half the hull from bow to stern, in cells: forward, then sideways.
const HALF = [[1.45, 0], [1.05, 0.27], [0.45, 0.42], [-0.35, 0.44], [-0.95, 0.36], [-1.2, 0.2]];
const HULL = [...HALF, ...HALF.slice(1).reverse().map(([u, v]) => [u, -v])];
/// <summary>The hull's outline on screen around the middle of its cell, facing one of the eight ways.</summary>
export function hull(direction, scale = 1) {
  const angle = direction * Math.PI / 4, forward = [Math.sin(angle), -Math.cos(angle)];
  return HULL.map(([u, v]) => ({
    x: (forward[0] * u - forward[1] * v) * scale * 48,
    y: (forward[1] * u + forward[0] * v) * scale * 32,
  }));
}
const RAIL = 9, KEEL = 7; // the rail above the water line and the planks below it, in pixels
const flat = (points, dy) => points.flatMap(({ x, y }) => [x, y + dy]);
// The planks of one side of the boat: the far side is drawn before whoever sits in it, the near
// side after, so the legs are inside.
function planks(g, points, near) {
  points.map((a, i) => [a, points[(i + 1) % points.length]])
    .filter(([a, b]) => (a.y + b.y > 0) === near)
    .sort((p, q) => p[0].y + p[1].y - q[0].y - q[1].y)
    .forEach(([a, b]) => {
      g.poly([a.x, a.y - RAIL, b.x, b.y - RAIL, b.x * 0.9, b.y * 0.9 + KEEL, a.x * 0.9, a.y * 0.9 + KEEL])
        .fill(near ? 0x6b4423 : 0x3f2813);
      if (near) g.moveTo(a.x * 0.96, a.y * 0.96).lineTo(b.x * 0.96, b.y * 0.96).stroke({ color: 0x4a2d15, width: 1 });
      g.moveTo(a.x, a.y - RAIL).lineTo(b.x, b.y - RAIL).stroke({ color: 0xa9764a, width: 3, cap: "round" });
    });
}
export function drawBoatBack(g, direction) {
  const outline = hull(direction);
  g.poly(flat(hull(direction, 1.12), KEEL)).fill({ color: 0xcfe8f2, alpha: 0.25 }); // foam
  planks(g, outline, false);
  g.poly(flat(hull(direction, 0.9), -1)).fill(0x55361b);
  for (const along of [-0.62, 0.62]) { // thwarts
    const angle = direction * Math.PI / 4, f = [Math.sin(angle), -Math.cos(angle)];
    const at = (v) => [(f[0] * along - f[1] * v) * 48, (f[1] * along + f[0] * v) * 32 - 4];
    g.moveTo(...at(-0.32)).lineTo(...at(0.32)).stroke({ color: 0x8a5d35, width: 5 });
  }
}
export function drawBoatFront(g, direction) { planks(g, hull(direction), true); }
/// <summary>How far the swell lifts a boat, in pixels.</summary>
export function swell(now, id = 0) { return Math.round(Math.sin(now / 700 + id) * 1.5); }
