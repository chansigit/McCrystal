// Digging at a rock wall: with a pickaxe in hand, clicking a closed cell next to the player
// swings at it until the player does something else (Client/MirScenes/GameScene.cs, AutoHit).

// HumanObject.RefreshStats gives an unhasted swing this long, and refuses an earlier one.
export function mineInterval(level = 0) {
  return 1400 - Math.min(370, level * 14);
}

export function holdsPickaxe(user, info) {
  const weapon = user?.Equipment?.[0];
  return !!weapon && !!info?.CanMine && weapon.CurrentDura > 0 && !user.RidingMount && !user.Dead;
}

/// <summary>An axe to cut trees with: a weapon of this Effect (Server/MirEnvir/Woods.cs).</summary>
export function holdsAxe(user, info) {
  const weapon = user?.Equipment?.[0];
  return !!weapon && info?.Type === 1 && info.Effect === 50 && weapon.CurrentDura > 0 && !user.RidingMount && !user.Dead;
}

// [library, start, count, duration], the shape world.addSpellEffect takes. S.MapEffect is
// only ever sent for a hit on rock; Value is the way the miner faces (GameScene.cs:5131).
export const MINE_EFFECT = 12, MINE_SOUND = 10091;
export function mineHitEffect(value = 0) {
  return ["Effect", value * 8, 3, 240];
}
