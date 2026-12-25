// Cliffs and houses have the old ground painted in at their feet. That part is made see-through,
// so that the ground that is really there, and the shadows on it, show instead.
import { ImageSource, Texture } from "pixi.js";
import { isOpenGround, isRoughGround } from "./ground.js";
import { FOOTING_ART, GROUND_KINDS } from "./footing-art.js";

const TILES = "Map/WemadeMir2/Tiles", STEP = 4;
const CODES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const kinds = new Map(Object.entries(GROUND_KINDS).flatMap(([kind, tiles]) => tiles
  .filter((tile) => isOpenGround(TILES, tile) || isRoughGround(TILES, tile)).map((tile) => [tile, kind])));
const libraries = new Map();

function heightsOf(library, index) {
  if (!FOOTING_ART[library]) return undefined;
  if (!libraries.has(library)) libraries.set(library, new Map(FOOTING_ART[library].split(" ").map((entry) => {
    const [strip, found] = entry.split(":");
    return [+strip, new Map(found.split(",").map((part) => {
      const [kind, codes] = part.split("=");
      return [kind, [...codes].map((code) => CODES.indexOf(code) * STEP)];
    }))];
  })));
  return libraries.get(library).get(index);
}

/// <summary>How high the old ground reaches at the foot of a strip standing at x, y, for each four pixels
/// across, or null. Only as far as the same ground really lies there: elsewhere it has to stay.</summary>
export function footing(map, library, index, x, y, high) {
  const found = heightsOf(library, index);
  if (!found) return null;
  const kindAt = (cx, cy) => {
    if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height || map.cells[cy * map.width + cx][3] >= 0) return undefined;
    const tile = map.cells[(cy & ~1) * map.width + (cx & ~1)];
    return map.libraries[tile[0]] === TILES ? kinds.get(tile[1]) : undefined;
  };
  const across = found.values().next().value.length, heights = [];
  for (let i = 0; i < across; i++) {
    let top = 0;
    for (let up = 0; ; up++) {
      const height = found.get(kindAt(x + Math.floor(i * STEP / 48), y - up))?.[i] || 0;
      if (height > up * 32) top = Math.min(height, up * 32 + 32);
      if (height <= up * 32 + 32) break;
    }
    heights.push(top >= high - STEP ? high + 32 : top); // nothing but ground: no edge at the top
  }
  return heights.some((height) => height >= STEP * 2) ? heights : null;
}

/// <summary>How much of a strip to take away, 0 to 1, so many pixels across and up from its bottom.</summary>
export function cutAt(heights, x, up) {
  const at = Math.max(0, Math.min(heights.length - 1, x / STEP - 0.5)), i = Math.floor(at);
  const height = heights[i] + ((heights[i + 1] ?? heights[i]) - heights[i]) * (at - i);
  return height <= 0 ? 0 : Math.max(0, Math.min(1, (height - up) / Math.min(10, height * 0.5)));
}

/// <summary>A copy of a strip's picture without its foot.</summary>
export function withoutFoot(texture, heights, scale) {
  const { width, height } = texture, canvas = new OffscreenCanvas(width, height), pen = canvas.getContext("2d");
  pen.drawImage(texture.source.resource, 0, 0);
  const high = Math.min(height, Math.ceil(Math.max(...heights) / scale)), mask = new ImageData(width, high);
  for (let y = 0; y < high; y++) for (let x = 0; x < width; x++)
    mask.data[(y * width + x) * 4 + 3] = 255 * cutAt(heights, (x + 0.5) * scale, (high - y - 0.5) * scale);
  const cut = new OffscreenCanvas(width, high);
  cut.getContext("2d").putImageData(mask, 0, 0);
  pen.globalCompositeOperation = "destination-out";
  pen.drawImage(cut, 0, height - high);
  return new Texture({ source: new ImageSource({ resource: canvas, scaleMode: texture.source.scaleMode }) });
}
