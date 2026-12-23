// Which sounds a spell makes, as [variant] of file M<spell>-<variant>. Native plays them from
// three places in Client/MirObjects/PlayerObject.cs: the start of the cast (1645-2230), the
// end of it when the spell leaves the hand (2835-3400), and where it lands.
const id = (spell, variant) => 20000 + spell * 10 + variant;
// No sound until the spell leaves the hand.
const SILENT_START = new Set([36, 40, 47, 53, 68, 69, 71, 76, 80, 81, 83]);
const RELEASE = new Map([
  ...[31, 33, 34, 35, 38, 39, 41, 44, 45, 46, 50, 52, 61, 63, 64, 70, 73, 75].map((spell) => [spell, 1]),
  ...[36, 40, 47, 53, 68, 69, 71, 80, 83].map((spell) => [spell, 0]),
]);
const IMPACT = new Map([[31, 2], [34, 2], [41, 2], [45, 2], [64, 2], [68, 1], [69, 1], [71, 1], [76, 0], [81, 0]]);
// 狮子吼 is a voice: the woman's is the next file.
const VOICED = new Set([9]);
const RELEASE_MS = 400;
// The server lands a spell 500 ms after the cast and 50 ms later for each cell it crosses.
const LAND_MS = 500, CELL_MS = 50;

/// <summary>The sounds of one cast, each with its delay in milliseconds.</summary>
export function castSounds(spell, { gender = 0, cast = true, distance = 0 } = {}) {
  if (!(spell > 0)) return [];
  const sounds = [];
  const starts = !SILENT_START.has(spell);
  if (starts) sounds.push({ sound: id(spell, VOICED.has(spell) && gender === 1 ? 1 : 0), delay: 0 });
  if (!cast) return sounds;
  if (RELEASE.has(spell)) sounds.push({ sound: id(spell, RELEASE.get(spell)), delay: starts ? RELEASE_MS : 0 });
  if (IMPACT.has(spell)) sounds.push({ sound: id(spell, IMPACT.get(spell)), delay: LAND_MS + CELL_MS * distance });
  return sounds;
}
// The sword arts ride on a swing (PlayerObject.cs:1536-1572) and add their sound to the weapon's.
export function swingSound(spell, gender = 0) {
  if (spell === 2) return id(2, gender === 1 ? 1 : 0);
  if (spell === 8) return id(8, 1);
  return [3, 4, 6, 10].includes(spell) ? id(spell, 0) : null;
}
