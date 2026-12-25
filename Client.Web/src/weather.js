// Rain, snow and fog. The server says what the weather is (WeatherSetting on the map packets
// and S.MapWeather); here it comes on and goes off by degrees. Two passes draw it: one over the
// ground, for what the weather does to it, and one over the scene, for what is in the air.
import { defaultFilterVert, Filter, Geometry, GlProgram, Mesh, RenderTexture, Shader, UniformGroup } from "pixi.js";
import { NOISE, noiseSampler } from "./noise.js";

const FOG = 1, SNOW = 32, RAIN = 64, LIGHT = 1024, HEAVY = 2048;

/// <summary>How much rain, snow and fog a WeatherSetting stands for, each from 0 to 1.</summary>
export function amounts(setting) {
  const force = setting & HEAVY ? 1 : setting & LIGHT ? 0.3 : 0.62;
  return { rain: setting & RAIN ? force : 0, snow: setting & SNOW ? force : 0, fog: setting & FOG ? 1 : 0 };
}

/// <summary>What the weather is called, or "" when there is none.</summary>
export function weatherName(setting) {
  const size = setting & HEAVY ? "大" : setting & LIGHT ? "小" : "中";
  return [setting & RAIN && `${size}雨`, setting & SNOW && `${size}雪`, setting & FOG && "雾"].filter(Boolean).join(" ");
}

/// <summary>The colour that darkens the things standing on wet ground as much as the ground itself.</summary>
// Many of them have a piece of the ground painted in, which must not stand out from it.
export const wetTint = (wet) => [0.76, 0.78, 0.82].reduce((all, c) => all * 256 + Math.round(255 * (1 - wet * (1 - c))), 0);

const approach = (from, to, step) => from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/// <summary>The weather as it is seen now: on its way from what it was to what it is to be.</summary>
export class Sky {
  constructor() { this.rain = this.snow = this.fog = this.wet = this.cover = this.flash = 0; this.target = amounts(0); this.nextFlash = Infinity; }
  /// <summary>Takes new weather. On arriving at a map it has been going on for a while already.</summary>
  set(setting, arrived, now) {
    this.setting = setting;
    this.target = amounts(setting);
    const { rain, snow, fog } = this.target;
    if (arrived) Object.assign(this, { rain, snow, fog, wet: Math.min(1, rain * 1.5), cover: snow * 0.85, flash: 0 });
    this.nextFlash = rain === 1 ? now + 6000 + Math.random() * 12000 : Infinity;
  }
  step(now) {
    const seconds = Math.min(0.25, Math.max(0, (now - (this.last ?? now)) / 1000));
    this.last = now;
    this.rain = approach(this.rain, this.target.rain, seconds / 9);
    this.snow = approach(this.snow, this.target.snow, seconds / 12);
    this.fog = approach(this.fog, this.target.fog, seconds / 15);
    // The ground is slower: it takes a minute or two to turn white, and as long to thaw.
    this.wet = approach(this.wet, Math.min(1, this.rain * 1.5), seconds / (this.rain > 0 ? 20 : 60));
    this.cover = approach(this.cover, this.snow, seconds / (this.snow > this.cover ? 90 : this.rain > 0 ? 25 : 75));
    if (now >= this.nextFlash) {
      this.flashAt = now; this.nextFlash = now + 9000 + Math.random() * 20000;
      this.onThunder?.(400 + Math.random() * 2200);
    }
    // Lightning flickers: a stroke, and a weaker one after it.
    const age = now - (this.flashAt ?? -1e9);
    this.flash = age < 90 ? 1 - age / 120 : age < 160 ? 0.1 : age < 480 ? 0.7 * (1 - (age - 160) / 320) : 0;
  }
  get inAir() { return this.rain > 0 || this.snow > 0 || this.fog > 0 || this.flash > 0; }
  get onGround() { return this.wet > 0.005 || this.cover > 0.005; }
}

const HASH = `
highp float hash(highp vec2 p) {
  highp vec3 q = fract(vec3(mod(p, 4096.0).xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

// Snow lies in patches first and joins up; it stays off water, and thin in the shade and in
// cracks, which leaves a roof its tiles and a tree its leaves. Where it lies first does not change,
// so that is painted once, on a square that repeats, and only looked up: a town has many roofs.
const SQUARE = 1024;
const patches = `
in highp vec2 vAt;
out vec4 finalColor;
${HASH}
// Noise with so many squares to a side that its far edge meets its near one.
float tiled(highp vec2 p, float cells, float salt) {
  p *= cells;
  highp vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  highp vec2 a = mod(i, cells) + salt, b = mod(i + 1.0, cells) + salt;
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}
void main() {
  float lie = tiled(vAt, 16.0, 0.0) * 0.42 + tiled(vAt, 53.0, 90.0) * 0.30 + tiled(vAt, 215.0, 300.0) * 0.17;
  float relief = tiled(vAt + 0.6 / 35.0, 35.0, 700.0) - tiled(vAt + vec2(0.52, 0.68) / 35.0, 35.0, 700.0); // of two places close by
  finalColor = vec4(lie, relief * 2.0 + 0.5, 0.0, 1.0);
}`;
const SNOW_LIES = `
uniform sampler2D uPatches;
vec3 snowed(vec3 color, highp vec2 p, float cover, float water) {
  float grey = dot(color, vec3(0.3, 0.59, 0.11));
  vec2 patchy = texture(uPatches, p / ${SQUARE}.0).rg;
  float lie = patchy.x + (0.5 - grey) * 0.28 + 0.05;
  float deep = cover * 1.18;
  float snow = smoothstep(lie - 0.16, lie + 0.20, deep) * smoothstep(0.0, 0.08, deep) * (1.0 - water);
  float relief = (patchy.y - 0.5) * 0.5;
  vec3 white = vec3(0.80, 0.84, 0.90) * (0.93 + 0.32 * relief + 0.07 * hash(floor(p * vec2(1.5, 1.0)))) * (0.78 + 0.50 * grey);
  return mix(color, white, snow * 0.86 * mix(0.22, 1.0, smoothstep(0.05, 0.34, grey)));
}
`;

const ground = `
in highp vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;
uniform highp float uTime;
uniform highp vec3 uGround;   // rain falling, wetness, snow lying
${HASH}${NOISE}${SNOW_LIES}
// Rings where drops land: in each square of a grid one drop at a time, each time elsewhere.
float drops(highp vec2 p, float share) {
  highp vec2 cell = floor(p);
  float beat = uTime * 1.7 + hash(cell + 7.0) * 9.0, turn = floor(beat), age = fract(beat);
  highp vec2 key = cell + turn * vec2(17.0, 31.0);
  if (hash(key + 3.0) > share) return 0.0;
  highp vec2 to = fract(p) - 0.3 - 0.4 * vec2(hash(key), hash(key + 51.0));
  float r = length(to);
  float ring = smoothstep(0.035, 0.0, abs(r - age * 0.26)) * (1.0 - age);
  return ring + smoothstep(0.05, 0.0, r) * smoothstep(0.18, 0.0, age) * 1.6;
}
void main() {
  vec4 color = texture(uTexture, vTextureCoord);
  highp vec2 at = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z;
  highp vec2 p = at * vec2(1.0, 1.5);
  float water = smoothstep(0.08, 0.17, color.b - color.r);
  // Wet earth is darker, as is everything that stands on it (wetTint), and shines where the rain stands in it.
  float wet = uGround.y * (1.0 - water);
  // Each part is worked out only where it shows: all of them at once are too much for a large window.
  float pool = 0.0;
  if (wet > 0.0) {
    color.rgb = mix(color.rgb, color.rgb * vec3(0.76, 0.78, 0.82), wet);
    pool = smoothstep(0.60, 0.72, noise(p * 0.011) * 0.7 + noise(p * 0.037 + 5.0) * 0.3) * wet;
    color.rgb = mix(color.rgb, color.rgb * 0.55 + vec3(0.17, 0.21, 0.25), pool * 0.62);
  }
  if (uGround.x > 0.0) {
    float splash = drops(p / 34.0, uGround.x) + drops(p / 27.0 + 13.7, uGround.x * 0.8);
    color.rgb += vec3(0.75, 0.84, 0.92) * splash * (0.16 + 0.22 * max(pool, water)) * step(0.001, uGround.x);
  }
  if (uGround.z > 0.0 && water < 1.0) color.rgb = snowed(color.rgb, p, uGround.z, water);
  finalColor = vec4(min(color.rgb, 1.0) * color.a, color.a);
}`;

const airVertex = `
in vec2 aPosition;
out highp vec2 vAt;
void main() { gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0); vAt = vec2(aPosition.x, 1.0 - aPosition.y); }`;

const air = `
in highp vec2 vAt;
out vec4 finalColor;
uniform highp vec2 uScreen;
uniform highp vec3 uWorld;
uniform highp float uTime;
uniform highp vec4 uAir;      // rain, snow, fog, lightning
${HASH}
// Worked out, not looked up as elsewhere: this covers the screen, and asks for little of it.
highp float noise(highp vec2 p) {
  highp vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// One sheet of rain: slanted columns, in each of them drops one above the other.
float sheet(highp vec2 p, highp vec2 size, float speed, float share) {
  p.x += p.y * 0.17;
  float column = floor(p.x / size.x);
  p.y = p.y / size.y - uTime * speed * (0.85 + 0.3 * hash(vec2(column, 3.0))) + hash(vec2(column, 9.0)) * 40.0;
  highp vec2 key = vec2(column, floor(p.y));
  if (hash(key) > share) return 0.0;
  float x = abs(fract(p.x / size.x) - 0.25 - 0.5 * hash(key + 4.0)) * size.x, y = fract(p.y);
  float length = 0.32 + 0.3 * hash(key + 8.0);
  return smoothstep(0.95, 0.15, x) * smoothstep(0.0, length, y) * smoothstep(length + 0.06, length, y);
}
// One sheet of snow: a flake to a square, falling and swinging.
float flakes(highp vec2 p, float size, float speed, float radius, float share, float salt) {
  p.y -= uTime * speed;
  p.x += sin(uTime * 0.35 + salt) * 26.0 - uTime * speed * 0.28;
  p /= size;
  highp vec2 key = floor(p) + salt * 17.0;
  if (hash(key) > share) return 0.0;
  float swing = uTime * (0.8 + hash(key + 2.0)) + hash(key + 5.0) * 6.28;
  highp vec2 to = fract(p) - vec2(0.3 + 0.4 * hash(key + 3.0) + 0.12 * sin(swing), 0.3 + 0.4 * hash(key + 6.0) + 0.05 * cos(swing * 1.3));
  float r = radius * (0.6 + 0.6 * hash(key + 11.0)) / size;
  return smoothstep(r, r * 0.35, length(to));
}
void main() {
  highp vec2 screen = vAt * uScreen;
  highp vec2 at = (screen - uWorld.xy) / uWorld.z;       // the same place in the world, so it does not follow the player
  vec3 color = vec3(0.0);                                 // colour already multiplied by alpha
  float alpha = 0.0;
  if (uAir.x > 0.0) {
    float gloom = uAir.x * 0.18;
    color = vec3(0.10, 0.13, 0.17) * gloom; alpha = gloom;
    float haze = uAir.x * uAir.x * 0.16 * (0.6 + 0.8 * noise(at * 0.006 + vec2(-uTime * 0.5, uTime * 0.9)));
    color = color * (1.0 - haze) + vec3(0.60, 0.66, 0.72) * haze; alpha = alpha + haze - alpha * haze;
    float s = sheet(at * 1.0, vec2(15.0, 175.0), 6.2, 0.12 + 0.55 * uAir.x) * 0.36
      + sheet(at * 1.45 + 300.0, vec2(13.0, 165.0), 6.6, 0.12 + 0.65 * uAir.x) * 0.25
      + sheet(at * 2.1 + 900.0, vec2(12.0, 150.0), 7.0, uAir.x * 0.8) * 0.16;
    s *= 0.62 + 0.38 * uAir.x;
    color = color * (1.0 - s) + vec3(0.80, 0.87, 0.94) * s; alpha = alpha + s - alpha * s;
  }
  if (uAir.y > 0.0) {
    float haze = uAir.y * uAir.y * 0.22 * (0.55 + 0.9 * noise(at * 0.005 + vec2(uTime * 0.25, -uTime * 0.35)));
    color = color * (1.0 - haze) + vec3(0.80, 0.84, 0.89) * haze; alpha = alpha + haze - alpha * haze;
    float share = 0.10 + 0.62 * uAir.y;
    float s = flakes(at, 74.0, 92.0, 3.6, share * 0.8, 1.0) * 0.95 + flakes(at * 1.0 + 200.0, 52.0, 70.0, 2.6, share, 2.0) * 0.85
      + flakes(at + 500.0, 36.0, 52.0, 1.8, share, 3.0) * 0.7 + flakes(at + 800.0, 25.0, 38.0, 1.2, share, 4.0) * 0.55;
    s = min(s, 0.95);
    color = color * (1.0 - s) + vec3(0.96, 0.97, 1.0) * s; alpha = alpha + s - alpha * s;
  }
  if (uAir.z > 0.0) {
    highp vec2 p = at * vec2(0.0021, 0.0034), drift = vec2(uTime * 0.018, uTime * 0.006);
    float bank = noise(p - drift) * 0.5 + noise(p * 2.3 - drift * 2.1 + 7.0) * 0.28 + noise(p * 5.1 - drift * 3.7) * 0.14 + noise(p * 11.0 - drift * 6.0) * 0.08;
    // It is thinner close by, or nothing could be fought in it.
    float distance = length((vAt - vec2(0.5, 0.47)) * vec2(uScreen.x / uScreen.y, 1.0));
    float fog = uAir.z * clamp(0.16 + 0.62 * smoothstep(0.28, 0.72, bank) + 0.34 * smoothstep(0.12, 0.85, distance), 0.0, 0.86) * mix(0.55, 1.0, smoothstep(0.05, 0.45, distance));
    color = color * (1.0 - fog) + vec3(0.70, 0.74, 0.76) * fog; alpha = alpha + fog - alpha * fog;
  }
  float flash = uAir.w * 0.42;
  color = color * (1.0 - flash) + vec3(0.86, 0.90, 1.0) * flash; alpha = alpha + flash - alpha * flash;
  finalColor = vec4(color, alpha);
}`;

/// <summary>Paints where snow lies first.</summary>
export function paintPatches(renderer) {
  const target = RenderTexture.create({ width: SQUARE, height: SQUARE, resolution: 1, scaleMode: "linear", addressMode: "repeat" });
  const geometry = new Geometry({ attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) }, indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]) });
  const mesh = new Mesh({ geometry, shader: Shader.from({ gl: { vertex: airVertex, fragment: patches, name: "patches" }, resources: {} }) });
  renderer.render({ container: mesh, target });
  mesh.destroy();
  return target;
}

/// <summary>Rain and snow on the ground. Goes after the water, which it can tell by its colour.</summary>
export class GroundWeather extends Filter {
  constructor(patches) {
    super({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment: ground, name: "ground-weather" }),
      resources: { groundUniforms: {
        uWorld: { value: new Float32Array(3), type: "vec3<f32>" }, uTime: { value: 0, type: "f32" },
        uGround: { value: new Float32Array(3), type: "vec3<f32>" },
      }, uPatches: patches.source, uPatchesSampler: patches.source.style, ...noiseSampler() },
      resolution: "inherit",
    });
  }
  move(sky, x, y, scale, now) {
    const { uniforms } = this.resources.groundUniforms;
    uniforms.uWorld.set([x, y, scale]); uniforms.uTime = (now / 1000) % 3600;
    uniforms.uGround.set([sky.rain, sky.wet, sky.cover]);
  }
}

/// <summary>What falls and drifts between the scene and the eye: one rectangle over the screen.</summary>
export class Air extends Mesh {
  constructor() {
    const geometry = new Geometry({ attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) }, indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    super({ geometry, shader: Shader.from({
      gl: { vertex: airVertex, fragment: air, name: "air" },
      resources: { airUniforms: {
        uScreen: { value: new Float32Array(2), type: "vec2<f32>" }, uWorld: { value: new Float32Array(3), type: "vec3<f32>" },
        uTime: { value: 0, type: "f32" }, uAir: { value: new Float32Array(4), type: "vec4<f32>" },
      } },
    }) });
  }
  move(sky, screen, x, y, scale, now) {
    const { uniforms } = this.shader.resources.airUniforms;
    uniforms.uScreen.set([screen.width, screen.height]); uniforms.uWorld.set([x, y, scale]);
    uniforms.uTime = (now / 1000) % 3600;
    uniforms.uAir.set([sky.rain, sky.snow, sky.fog, sky.flash]);
  }
}

// Houses, walls, trees and the banks of the river are pictures standing among the players, so no
// one pass can snow on them. While snow lies each is drawn by this instead, which works it out
// from the place in the world exactly as the ground does: many have ground painted in.
const thingVertex = `
in vec2 aPosition;
out vec2 vUV;
out highp vec2 vScreen;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vec3 at = uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4((uProjectionMatrix * at).xy, 0.0, 1.0);
  vUV = aPosition; vScreen = at.xy;
}`;
const thing = `
in vec2 vUV;
in highp vec2 vScreen;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uColor;
uniform highp vec3 uWorld;
uniform highp float uCover;
${HASH}${SNOW_LIES}
void main() {
  vec4 color = texture(uTexture, vUV);
  if (color.a < 0.004) discard;
  highp vec2 at = (vScreen - uWorld.xy) / uWorld.z;
  finalColor = vec4(snowed(color.rgb / color.a, at * vec2(1.0, 1.5), uCover, 0.0) * color.a, color.a) * uColor;
}`;

/// <summary>Snow on the things that stand in the world.</summary>
export class SnowOnThings {
  constructor(patches) {
    this.patches = patches;
    this.uniforms = new UniformGroup({ uWorld: { value: new Float32Array(3), type: "vec3<f32>" }, uCover: { value: 0, type: "f32" } });
    this.shaders = new WeakMap();
  }
  move(cover, x, y, scale) {
    this.uniforms.uniforms.uWorld.set([x, y, scale]); this.uniforms.uniforms.uCover = cover;
  }
  shader(texture) {
    let shader = this.shaders.get(texture);
    if (!shader) this.shaders.set(texture, shader = Shader.from({
      gl: { vertex: thingVertex, fragment: thing, name: "snow-on-things" },
      resources: { uTexture: texture.source, uSampler: texture.source.style, snowUniforms: this.uniforms,
        uPatches: this.patches.source, uPatchesSampler: this.patches.source.style },
    }));
    return shader;
  }
  /// <summary>The mesh to draw in a sprite's place, given the one from the frame before.</summary>
  twin(sprite, mesh) {
    this.square ??= new Geometry({ attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) }, indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    const shader = this.shader(sprite.texture);
    mesh ??= new Mesh({ geometry: this.square, shader });
    if (mesh.shader !== shader) mesh.shader = shader;
    mesh.position.copyFrom(sprite.position);
    mesh.scale.set(sprite.texture.width * sprite.scale.x, sprite.texture.height * sprite.scale.y);
    mesh.tint = sprite.tint;
    if (mesh.zIndex !== sprite.zIndex) mesh.zIndex = sprite.zIndex;
    return mesh;
  }
}
