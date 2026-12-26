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

/// <summary>Moves a boat towards where the server has it. It gathers way, runs on a little and comes round
/// slowly, where a walker stops and turns at once. Everything is in cells and radians, north being 0.</summary>
export function glide(boat, target, direction, now) {
  const bearing = direction * Math.PI / 4;
  if (!boat || Math.hypot(target.X - boat.x, target.Y - boat.y) > 16 || now - boat.time > 1000)
    return { x: target.X, y: target.Y, vx: 0, vy: 0, bearing, turn: 0, time: now };
  // Two springs, each just stiff enough not to swing past. The first is soft: a boat runs on for a cell
  // or two, and the eight ways the server knows melt into one course.
  for (let left = Math.min(0.2, (now - boat.time) / 1000); left > 1e-6;) {
    const step = Math.min(left, 0.01);
    left -= step;
    boat.vx += ((target.X - boat.x) * 16 - boat.vx * 8) * step;
    boat.vy += ((target.Y - boat.y) * 16 - boat.vy * 8) * step;
    boat.x += boat.vx * step; boat.y += boat.vy * step;
    // Under way the bow points where the boat goes.
    const to = Math.hypot(boat.vx, boat.vy) > 0.9 ? Math.atan2(boat.vx, -boat.vy) : bearing;
    const off = Math.atan2(Math.sin(to - boat.bearing), Math.cos(to - boat.bearing));
    boat.turn += (off * 16 - boat.turn * 8) * step;
    boat.bearing += boat.turn * step;
  }
  boat.time = now;
  return boat;
}
/// <summary>The nearest of so many ways round a boat faces.</summary>
export const headingOf = (bearing, ways) => ((Math.round(bearing / (2 * Math.PI) * ways) % ways) + ways) % ways;
/// <summary>How far the swell lifts a boat, in pixels, and how far it leans, in radians.</summary>
export function swell(now, id = 0, turn = 0) {
  const t = now / 1000 + id * 1.7;
  return { lift: Math.sin(t * 1.45) * 1.7 + Math.sin(t * 2.3 + 1) * 0.8,
    lean: Math.sin(t * 1.1 + 0.6) * 0.016 + Math.sin(t * 1.9) * 0.007 + Math.max(-0.05, Math.min(0.05, turn * 0.022)) };
}

const LIFE = 3.4, APART = 8; // how long a wake lasts, in seconds, and how far apart its marks are, in pixels
const STERN = -1.6, BOW = 1.75;
/// <summary>Leaves a mark where a boat has gone and forgets the old ones. A mark knows the way across the wake
/// and how fast its arms part: a third of the boat's speed, whatever the boat.</summary>
export function leaveWake(marks, boat, now) {
  while (marks.length && now - marks[0].time > LIFE * 1000) marks.shift();
  const speed = Math.hypot(boat.vx * 48, boat.vy * 32);
  const f = [Math.sin(boat.bearing), -Math.cos(boat.bearing)], last = marks.at(-1);
  const x = boat.x * 48 + 24, y = boat.y * 32 + 16;
  if (speed < 14 || (last && Math.hypot(x - last.x, y - last.y) < APART)) return marks;
  marks.push({ x, y, time: now, speed, sternX: x + f[0] * STERN * 48, sternY: y + f[1] * STERN * 32,
    bowX: x + f[0] * BOW * 48, bowY: y + f[1] * BOW * 32, acrossX: -f[1], acrossY: f[0] * 32 / 48 });
  return marks;
}
/// <summary>The soft spots a wake is made of: where, how wide, and how much foam (red), swell (green) and shade (blue).</summary>
export function* wakeSpots(marks, boat, now) {
  for (const m of marks) {
    const age = (now - m.time) / 1000, strength = Math.min(1, m.speed / 150);
    const stay = 1 - age / LIFE;
    if (stay <= 0) continue;
    yield { x: m.sternX, y: m.sternY, r: 15 + age * 17, foam: 0.30 * strength * stay ** 1.6 / (1 + age * 0.6), swell: 0.05 * stay, shade: 0 };
    const out = 7 + age * m.speed * 0.34;
    for (const side of [-1, 1])
      yield { x: m.bowX + m.acrossX * side * out, y: m.bowY + m.acrossY * side * out, r: 12 + age * 5,
        foam: 0.34 * strength * Math.max(0, 1 - age / 2.2), swell: 0.40 * strength * stay, shade: 0 };
  }
  // Water laps at the hull even when it lies still, and lies in its shade.
  const f = [Math.sin(boat.bearing), -Math.cos(boat.bearing)], x = boat.x * 48 + 24, y = boat.y * 32 + 16;
  for (let i = 0; i <= 8; i++) {
    const u = STERN + (BOW - STERN) * i / 8, wide = 0.62 * Math.sqrt(Math.max(0.08, 1 - ((u - 0.1) / 2) ** 2));
    yield { x: x + f[0] * u * 48 + 11, y: y + f[1] * u * 32 - 4, r: 30, foam: 0, swell: 0, shade: 0.22 };
    for (const side of [-1, 1])
      yield { x: x + (f[0] * u - f[1] * side * wide) * 48, y: y + (f[1] * u + f[0] * side * wide) * 32, r: 8,
        foam: 0.26 + 0.10 * Math.sin(now / 420 + i * 1.9 + side), swell: 0.14, shade: 0 };
  }
}
