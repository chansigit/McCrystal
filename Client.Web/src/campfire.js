const COLOURS = [[0x6f6960, 0x9a9284], [0x5c574f, 0x857d70], [0x7a7166, 0xa79d8c], [0x66645f, 0x8f8c84]];
/// <summary>The picture of the butchers' hearth (Tools/FoodArt/hearth.py), from the middle of its cell, and the middle of its pit.</summary>
export const HEARTH = { file: "food/hearth.webp", x: -48, y: -56, width: 96, height: 80, pit: -19 };
const COUNT = 12, ACROSS = 21, DEEP = 11;

/// <summary>The rough stones around a campfire, from the back forwards: those behind the flame, or those before it.</summary>
export function fireStones(near) {
  const stones = [];
  for (let i = 0; i < COUNT; i++) {
    const angle = (i + 0.5) / COUNT * Math.PI * 2, wobble = (n) => ((i * 37 + n * 53) % 17) / 17 - 0.5;
    if (Math.sin(angle) > 0 !== near) continue;
    const x = Math.cos(angle) * ACROSS + wobble(1) * 1.5, y = Math.sin(angle) * DEEP + wobble(2);
    const size = 5.6 + wobble(3) * 1.6, height = size * (0.8 + wobble(4) * 0.2);
    // Seven corners, flat underneath.
    const corner = (k, scale, dx, dy) => {
      const a = k / 7 * Math.PI * 2 + wobble(5), reach = scale * (1 + ((i * 5 + k * 11) % 7 - 3) * 0.035);
      return [x + dx + Math.cos(a) * size * reach, y + dy + Math.min(Math.sin(a) * height * reach, height * 0.65)];
    };
    const shape = (scale, dx, dy) => Array.from({ length: 7 }, (_, k) => corner(k, scale, dx, dy)).flat();
    const [colour, light] = COLOURS[i % COLOURS.length];
    stones.push({ x, y, size, colour, light, outline: shape(1, 0, -height * 0.3), top: shape(0.62, -size * 0.12, -height * 0.55),
      inner: shape(0.45, -Math.cos(angle) * size * 0.45, -height * 0.3 - Math.sin(angle) * height * 0.35) });
  }
  return stones.sort((a, b) => a.y - b.y);
}
