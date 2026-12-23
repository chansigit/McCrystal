export const TEXT_SIZE = 8 * 96 / 72;
export const PLAYER_NAME_SIZE = 12;
export const ITEM_NAME_SIZE = 9;

export function nameTop(y, standingOffset, height, scale, gap = 4) {
  return Math.min(y - 40, y + (standingOffset ?? -40)) - height - gap / scale;
}

// ItemType 1 to 11: weapon, armour, helmet, necklace, bracelet, ring, amulet, belt, boots, stone.
export function isEquipment(entity) { return entity.ItemType >= 1 && entity.ItemType <= 11; }

// Native writes a player's guild on the line under the name (PlayerObject.DrawName).
export function nameText(entity) {
  const name = entity.Name || "";
  if (entity.kind === "monster") return name.replaceAll("_", "\n");
  return entity.kind !== "item" && entity.kind !== "npc" && entity.GuildName ? `${name}\n${entity.GuildName}` : name;
}
export function showName(entity, nameView, hovered) {
  if (entity.Hidden) return false;
  if (entity.kind === "item") return isEquipment(entity);
  if (hovered) return true;
  return nameView && !entity.Dead;
}

// A 2600 ms lockout used to sit here for monster images 0 and 1. It was a workaround
// for frames being driven off a shared wall clock, where a fresh swing could start
// mid-animation; every action now carries its own start timestamp, so the swing plays
// from frame zero each time and the lockout is gone. The action's own length, taken
// from the library's frame table, ends it instead of a hardcoded 600 ms.
export function beginAttackAnimation(entity, now, action = "Attack1") {
  entity.attackStartedAt = now;
  entity.attackAction = action;
  return true;
}

export function entityDepth(y, entity) {
  const layer = entity.kind === "item" ? 0 : entity.Dead ? 0.1 : 0.2;
  return y + 32 + layer + Math.abs(Number(entity.ObjectID) || 0) % 1000 / 1000000;
}

/// <summary>An item's depth, raised over any corpse whose picture covers it.</summary>
// Native leaves loot under the body that dropped it. Only corpses are passed over, so a
// living actor or a wall in front still hides an item as before.
export function itemDepth(depth, point, corpses) {
  for (const { x, y, width, height, z } of corpses)
    if (z >= depth && point.x > x - 12 && point.x < x + width + 12 && point.y > y - 12 && point.y < y + height + 12)
      depth = z + 0.03;
  return depth;
}

export function frameIndex(frame, direction, step) {
  return frame.start + direction * (frame.count + frame.skip) + (frame.reverse ? -step : step);
}

export function transitionFrame(entity, frame, now, ready) {
  if (ready) entity.visibilityStartedAt ??= now;
  const elapsed = entity.visibilityStartedAt == null ? 0 : now - entity.visibilityStartedAt;
  return { step: Math.min(frame.count - 1, Math.floor(elapsed / Math.max(50, frame.interval))),
    done: elapsed >= frame.count * Math.max(50, frame.interval) };
}

// WaterDragon's native DrawBlend overlay uses the same directional layout as its body.
export function hydraOverlay(index) {
  return index >= 0 && index < 400 ? index + 400 : null;
}

export function goldImage(amount) {
  if (amount < 100) return 112;
  if (amount < 200) return 113;
  if (amount < 500) return 114;
  if (amount < 1000) return 115;
  return 116;
}

export function npcIdleAction(entity, animations, now, random = Math.random) {
  const choices = animations?.Harvest ? ["Standing", "Harvest"] : ["Standing"];
  if (!entity.npcIdleAction || now >= (entity.npcIdleUntil || 0)) {
    entity.npcIdleAction = choices[Math.floor(random() * choices.length)];
    const frame = animations?.[entity.npcIdleAction] || animations?.Standing;
    entity.npcIdleStartedAt = now;
    entity.npcIdleUntil = now + Math.max(1, frame?.count || 1) * Math.max(50, frame?.interval || 500);
  }
  return entity.npcIdleAction;
}

// An HD override frame (Data/HD, built by Tools/SpriteHD) is exactly twice the
// size the manifest declares, and is the only thing that ever is -- so the texture's
// own dimensions say whether to halve the sprite's scale. Drawn at 0.5 the art keeps
// its cell and its anchor and gains one texture pixel per physical pixel on a Retina
// canvas, instead of one source pixel stretched over a 2x2 block.
export function assetScale(texture, frame) {
  if (!texture || !frame) return 1;
  return texture.width === frame.width * 2 && texture.height === frame.height * 2 ? 0.5 : 1;
}

// PlayerObject.GetNameColour is how 1.76 tells a player apart at a glance: Color.Red once
// PKPoints reaches 200 (红名), SaddleBrown while BrownTime runs (灰名), and green, blue or
// orange for the sides of a guild war. MapObject.NameColour starts as White, so white is
// "nothing to say" and the kind's own colour is the better answer.
const KIND_COLOURS = { monster: "#ffcf9c", npc: "#a5e7d0", player: "#f1f3e1", item: "#f1f3e1" };
export function nameColour(entity) {
  const given = entity?.NameColour;
  if (typeof given === "string" && /^#[0-9a-f]{6}$/i.test(given) && given.toLowerCase() !== "#ffffff")
    return given;
  return KIND_COLOURS[entity?.kind] || KIND_COLOURS.player;
}
