export function itemUseSound(packet, info) {
  if (!packet.Success || packet.Grid !== 1 || !info) return null;
  // MirItemCell.UseItem plays the item's own sound; 10107 is eating, and a potion is not eaten.
  if (info.Type === 27) return 10107;
  return info.Type === 13 || info.Type === 17 ? itemGainSound(info) : null;
}
export function itemGainSound(info) {
  return ({ 1: 10111, 2: 10112, 4: 10116, 5: 10115, 6: 10114, 7: 10113,
    10: 10117, 13: 10108 })[info?.Type] ?? 10118;
}
