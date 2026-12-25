// Draws the boats: sheets of pictures made by Tools/BoatArt, and what the water shows of them. The wakes
// and the reflections go into two pictures of their own as large as the screen, which the water filter reads.
import { Assets, Container, Rectangle, RenderTexture, Sprite, Texture } from "pixi.js";
import { glide, headingOf, leaveWake, swell, wakeSpots } from "./sailing.js";

const DECK = 4; // how high the floor is above the water, in pixels

function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d"), light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) light.addColorStop(i / 8, `rgba(255,255,255,${(Math.cos(Math.PI * i / 8) + 1) / 2})`);
  context.fillStyle = light;
  context.fillRect(0, 0, 64, 64);
  return Texture.from(canvas);
}

export class Boats {
  constructor() {
    this.boats = new Map(); // by ObjectID
    this.wakes = new Container();
    this.mirrors = new Container();
    this.wakePicture = RenderTexture.create({ width: 16, height: 16, scaleMode: "linear" });
    this.mirrorPicture = RenderTexture.create({ width: 16, height: 16, scaleMode: "linear" });
  }
  /// <summary>Gets the pictures, once.</summary>
  load() {
    return this.loading ??= (async () => {
      const place = await (await fetch("boat/boat.json")).json();
      const cut = async (name) => {
        const { source } = await Assets.load({ src: `boat/${name}.webp` });
        const wide = source.width / place.across, high = source.height / Math.ceil(place.headings / place.across);
        return Array.from({ length: place.headings }, (_, i) => new Texture({ source,
          frame: new Rectangle(i % place.across * wide, Math.floor(i / place.across) * high, wide, high) }));
      };
      const [back, front, mirror] = await Promise.all(["boat", "front", "mirror"].map(cut));
      this.spot = softSpot();
      this.art = { place, back, front, mirror };
    })().catch((error) => { this.loading = null; console.warn("boats", error); });
  }
  /// <summary>Where a boat is now, given where the server's steps would have it.</summary>
  sail(id, target, direction, now) {
    let boat = this.boats.get(id);
    if (boat?.time === now) return boat;
    const next = glide(boat, target, direction, now);
    if (next !== boat) { next.marks = []; this.boats.set(id, next); }
    boat = next;
    boat.swell = swell(now, id % 97, boat.turn);
    leaveWake(boat.marks, boat, now);
    return boat;
  }
  /// <summary>How much higher whoever is aboard stands than on the ground, in pixels.</summary>
  static lift(boat) { return boat.swell.lift - DECK; }
  /// <summary>Puts one of the two pictures of a boat in place: all of it, or what is in front of whoever is aboard.</summary>
  show(sprite, boat, side) {
    const { place } = this.art;
    sprite.texture = this.art[side][headingOf(boat.bearing, place.headings)];
    sprite.anchor.set(-place.x / place.width, -place.y / place.height);
    sprite.setSize(place.width, place.height);
    sprite.position.set(boat.x * 48 + 24, boat.y * 32 + 16 + boat.swell.lift);
    sprite.rotation = boat.swell.lean;
  }
  /// <summary>Paints the wakes and reflections of the boats still about. False if there are none.</summary>
  paint(renderer, screen, x, y, scale, now) {
    for (const [id, boat] of this.boats) if (now - boat.time > 200) this.boats.delete(id);
    if (!this.boats.size || !this.art) return false;
    const wide = Math.ceil(screen.width), high = Math.ceil(screen.height);
    for (const picture of [this.wakePicture, this.mirrorPicture])
      if (picture.width !== wide || picture.height !== high) picture.resize(wide, high);
    let used = 0;
    const { place, mirror } = this.art, mirrors = [];
    for (const boat of this.boats.values()) {
      for (const spot of wakeSpots(boat.marks, boat, now)) {
        let sprite = this.wakes.children[used];
        if (!sprite) {
          sprite = this.wakes.addChild(new Sprite(this.spot));
          sprite.anchor.set(0.5);
          sprite.blendMode = "add";
        }
        used++;
        sprite.visible = true;
        sprite.position.set(spot.x, spot.y);
        sprite.setSize(spot.r * 2, spot.r * 4 / 3);
        const part = (value) => Math.round(Math.max(0, Math.min(1, value)) * 255);
        sprite.tint = part(spot.foam) << 16 | part(spot.swell) << 8 | part(spot.shade);
      }
      const sprite = this.mirrors.children[mirrors.length] ?? this.mirrors.addChild(new Sprite());
      mirrors.push(sprite);
      sprite.visible = true;
      sprite.texture = mirror[headingOf(boat.bearing, place.headings)];
      sprite.anchor.set(-place.x / place.width, -place.y / place.height);
      sprite.setSize(place.width, place.height);
      sprite.position.set(boat.x * 48 + 24, boat.y * 32 + 16 - boat.swell.lift);
      sprite.rotation = -boat.swell.lean;
    }
    for (let i = used; i < this.wakes.children.length; i++) this.wakes.children[i].visible = false;
    for (let i = mirrors.length; i < this.mirrors.children.length; i++) this.mirrors.children[i].visible = false;
    for (const scene of [this.wakes, this.mirrors]) { scene.position.set(x, y); scene.scale.set(scale); }
    renderer.render({ container: this.wakes, target: this.wakePicture, clearColor: [0, 0, 0, 1] });
    renderer.render({ container: this.mirrors, target: this.mirrorPicture, clearColor: [0, 0, 0, 0] });
    return true;
  }
}
