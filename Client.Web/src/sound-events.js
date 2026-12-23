// MonsterObject.PlayPopupSound: these rise with a sound of their own.
const POPUP = { 68: 5, 69: 5, 290: 5, 291: 5, 79: 6 };
// MonsterObject.PlayRangeSound: the monsters whose ranged attack does not sound like their claws.
const OWN_RANGE_SOUND = new Set([
  67, 75, 77, 86, 90, 93, 99, 100, 101, 102, 113, 134, 159, 163, 179, 184, 200, 202, 211, 219,
  220, 223, 229, 238, 239, 240, 241, 242, 249, 250, 252, 253, 254, 255, 256, 257, 258, 259, 260,
  262, 263, 264, 265, 271, 279, 284, 295, 299, 302, 306, 308, 311, 315, 316, 320, 324, 329, 330,
  334, 337, 339, 366, 368, 371, 372, 900, 902,
]);
const FRAME = 100;

/// <summary>What a monster's attack sounds like: ids, each with its delay in ms.</summary>
// An attack has a voice at its start and, a few frames in, the swing itself (PlaySwingSound).
// Most monsters have no swing in the sound folder, and then it stays silent, as in native.
export function monsterAttackSounds(actor, type = 0, ranged = false) {
  if (actor?.kind !== "monster" || !Number.isInteger(actor.Image) || actor.Image < 0) return [];
  const base = actor.Image * 10;
  const voice = type ? 5 + type : ranged && OWN_RANGE_SOUND.has(actor.Image) ? 5 : 1;
  const sounds = [{ sound: base + voice, delay: 0 }];
  if (ranged ? type === 0 : type < 2) sounds.push({ sound: base + 4, delay: (ranged ? 2 : 3) * FRAME });
  return sounds;
}

// PlayStruckSound, the same for players and monsters: SoundList.StruckShort and the five after
// it, by the shape of the weapon that hit. Bare hands and monsters add nothing.
const WEAPON_HITS = new Map([
  [10060, [1, 12, 6, 10, 17, 22, 27, 30, 36, 39]],
  [10061, [0, 23, 28, 40]],
  [10062, [2, 8, 11, 15, 18, 20, 25, 31, 33, 34, 37, 41]],
  [10063, [3, 5, 7, 9, 13, 19, 24, 26, 29, 32, 35]],
  [10064, [4, 14, 16, 38]],
  [10065, [21]],
].flatMap(([sound, shapes]) => shapes.map((shape) => [shape, sound])));
export function weaponHitSound(attacker) {
  return attacker?.kind === "monster" ? null : WEAPON_HITS.get(attacker?.Weapon) ?? null;
}

export function actorSound(actor, event) {
  if (!actor) return null;
  if (actor.kind === "monster" && Number.isInteger(actor.Image) && actor.Image >= 0) {
    if (event === "show" && POPUP[actor.Image]) return actor.Image * 10 + POPUP[actor.Image];
    const offsets = { show: 0, attack: 1, struck: 2, die: 3 };
    return Object.hasOwn(offsets, event) ? actor.Image * 10 + offsets[event] : null;
  }
  if (actor.kind === "player") {
    if (event === "die") return actor.Gender === 1 ? 10145 : 10144;
    if (event === "struck") return actor.Gender === 1 ? 10139 : 10138;
  }
  return null;
}

export function audible(actor, user) {
  return !!actor?.Location && !!user?.Location &&
    Math.max(Math.abs(actor.Location.X - user.Location.X), Math.abs(actor.Location.Y - user.Location.Y)) <= 12;
}
