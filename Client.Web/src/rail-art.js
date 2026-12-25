// Draws the railway: pictures made by Tools/RailArt. The track lies on the ground, the bridge and the cars stand on it.
import { Assets, Container, Mesh, MeshGeometry, Rectangle, Sprite, Texture } from "pixi.js";
import { Railway, carPicture, readRailway, strips, wheelPicture } from "./railway.js";

export const FLOOR = 21; // how high the floor of a car is, in pixels
const OVER = 100000; // on the bridge a car is over everything that is on the ground
let line, art; // the line of this pack, and the pictures; both are got once

/// <summary>The railway of a map, or null when it has none.</summary>
export async function railwayOn(name) {
  line ??= fetch("/assets/railway").then(async (r) => (r.ok ? readRailway(await r.text()) : null)).catch(() => { line = null; return null; });
  const found = await line;
  return found?.map === name ? new Railway(found) : null;
}
export function loadRailArt() {
  return art ??= (async () => {
    const place = await (await fetch("rail/rail.json")).json();
    const cut = async (name, count = place.headings, across = place.across) => {
      const { source } = await Assets.load(`rail/${name}.webp`);
      const wide = source.width / across, high = source.height / Math.ceil(count / across);
      return Array.from({ length: count }, (_, i) => new Texture({ source,
        frame: new Rectangle(i % across * wide, Math.floor(i / across) * high, wide, high) }));
    };
    const { phases, across } = place.wheels;
    const [cart, front, wheels, track, bridge] = await Promise.all([cut("cart"), cut("front"), cut("wheels", place.headings * phases, across), Assets.load("rail/track.webp"), Assets.load("rail/bridge.webp")]);
    track.source.style.addressModeU = "repeat";
    track.source.autoGenerateMipmaps = true;
    track.source.updateMipmaps();
    return { place, cart, front, wheels, track, bridge };
  })().catch((error) => { art = null; console.warn("railway", error); return null; });
}
/// <summary>What of a railway never moves: the track, for the ground, and the bridge, for what stands on it.</summary>
export function layRailway(rail, { place, track, bridge }) {
  const bed = new Container(), over = new Container();
  for (const part of strips(rail)) bed.addChild(new Mesh({ geometry: new MeshGeometry(part), texture: track }));
  if (rail.bridge) {
    const y = rail.at(rail.nearest((rail.bridge[0] + rail.bridge[1]) / 2, 0)).y;
    const middle = rail.curve.find(([x]) => x > (rail.bridge[0] + rail.bridge[1]) / 2)?.[1] ?? y;
    for (let x = rail.bridge[0]; x < rail.bridge[1]; x += 2) {
      const bay = over.addChild(new Sprite(bridge));
      bay.position.set(x * 48, middle * 32 + place.bridge.y);
      bay.setSize(place.bridge.width, place.bridge.height);
      bay.cullable = true;
    }
  }
  over.zIndex = OVER;
  return { bed, over };
}
/// <summary>The depth of a car, and so of those in it.</summary>
export const carDepth = (car) => car.y * 32 + 16 + (car.high ? OVER + 100 : 0);
/// <summary>Puts one of the three pictures of a car in place: all of it, what is in front of those in it, or its wheels.</summary>
export function showCar(sprite, car, side, { place, ...sheets }, now) {
  const n = carPicture(car.dx, car.dy, place.headings), { phases, y, height } = place.wheels, half = place.headings / 2;
  if (side === "wheels") {
    // On the sheet the second half of the headings is beside the first. Wheels keep to the rails: no jolt.
    sprite.texture = sheets.wheels[(n % half * 2 + Math.floor(n / half)) * phases + wheelPicture(car, place.headings, phases)];
    sprite.position.set(car.x * 48 + place.cart.x, car.y * 32 + y);
    sprite.setSize(place.cart.width, height);
    return;
  }
  sprite.texture = sheets[side][n];
  const jolt = Math.min(1, Math.abs(car.v) / 5) * Math.sin(now / 47) * 0.5;
  sprite.position.set(car.x * 48 + place.cart.x, car.y * 32 + place.cart.y + jolt);
  sprite.setSize(place.cart.width, place.cart.height);
}
