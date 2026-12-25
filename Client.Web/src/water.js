// Water. The classic rivers and seas are still pictures: a handful of blue tiles laid over and
// over, and shore pieces with the same blue painted in. This runs over the finished ground,
// takes what is blue for water, keeps only its broad colour (how deep it is) and draws a moving
// surface in its place, so tiles and shore pieces join without a seam.
import { defaultFilterVert, Filter, GlProgram, RenderTexture } from "pixi.js";
import { NOISE, noiseSampler } from "./noise.js";
import { SHORE_ART } from "./shore-art.js";

const shore = new Set(Object.entries(SHORE_ART).flatMap(([library, runs]) =>
  runs.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `${library}:${a + i}`))));
/// <summary>Whether a map object has water painted into it, and so belongs with the ground.</summary>
export const isShore = (library, index) => shore.has(`${library}:${index}`);

/// <summary>Whether a ground tile is water: the river, the sea, and the sea's shallows. Counted from 0.</summary>
export const isWetTile = (library, index) => library === "Map/WemadeMir2/Tiles" &&
  ((index >= 1800 && index <= 1823) || (index >= 3000 && index <= 3023) || (index >= 6230 && index <= 7899));

/// <summary>The vertices of a filter that fills a picture of its own, whatever its size.</summary>
export const wholeTarget = `#version 300 es
in vec2 aPosition;
out vec2 vTextureCoord;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
void main() {
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
  vTextureCoord = aPosition * uOutputFrame.zw * uInputSize.zw;
}`;
/// <summary>Shrinks a picture. Filters that look far about them look at this: spots that lie wide apart in a
/// large picture are slow to read, whatever is done with them.</summary>
export const shrink = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
void main() {
  // The size of one spot of the small picture, measured in the large one.
  vec2 spot = vec2(dFdx(vTextureCoord.x), dFdy(vTextureCoord.y));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    vec2 at = (vec2(i % 4, i / 4) - 1.5) * 0.25;
    sum += texture(uTexture, clamp(vTextureCoord + at * spot, uInputClamp.xy, uInputClamp.zw));
  }
  finalColor = sum / 16.0;
}`;

// The shape of the water is by far the most work, and it is smooth: it is worked out on a picture half
// as wide and high. Height, slope across and down, and the net of light.
const waves = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;
uniform highp float uTime;
uniform sampler2D uBed;
${NOISE}
// Swell, waves and ripples, each drifting its own way.
float surface(vec2 p) {
  vec2 bend = vec2(noise(p * 0.011 + uTime * 0.05), noise(p * 0.011 + 40.0 - uTime * 0.04)) * 26.0;
  p += bend;
  float h = noise(p * vec2(0.016, 0.034) + uTime * vec2(0.16, 0.10)) * 0.46;
  h += noise(p * vec2(0.040, 0.082) + uTime * vec2(-0.22, 0.26)) * 0.31;
  h += noise(p * vec2(0.093, 0.175) + uTime * vec2(0.42, 0.31)) * 0.16;
  h += noise(p * vec2(0.21, 0.36) + uTime * vec2(-0.6, 0.5)) * 0.07;
  return h;
}
// The bright net the sun throws on a shallow bottom.
float net(vec2 p) {
  vec2 q = p * 0.045 + vec2(noise(p * 0.03 + uTime * 0.25), noise(p * 0.03 + 9.0 - uTime * 0.22)) * 1.6;
  float a = abs(noise(q + uTime * 0.12) - 0.5), b = abs(noise(q * 1.35 - uTime * 0.10 + 17.0) - 0.5);
  return pow(1.0 - min(1.0, min(a, b) * 3.4), 2.2);
}
void main() {
  if (texture(uBed, vTextureCoord * uInputSize.xy / uOutputFrame.zw).a < 0.001) { finalColor = vec4(0.5); return; } // dry land
  vec2 p = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z * vec2(1.0, 1.35);
  float h = surface(p);
  vec2 slope = vec2(surface(p + vec2(5.0, 0.0)) - h, surface(p + vec2(0.0, 5.0)) - h) * 5.0;
  finalColor = vec4(h, slope * 0.25 + 0.5, net(p));
}`;

const wetness = `
// How blue a colour is: dry sand is under 0, the open river near 0.45.
float blue(vec3 c) { return c.b - c.r; }
float wet(vec3 c) { return smoothstep(0.09, 0.30, blue(c)) * smoothstep(-0.16, -0.05, c.b - c.g); }`;
// What lies all about is smooth as well, and looked for in small pictures too.
const lookout = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uFew;      // the picture, shrunk
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;
${wetness}
vec3 around(float a, float r) {
  return texture(uFew, (vTextureCoord * uInputSize.xy + vec2(cos(a), sin(a) * 0.75) * r * uWorld.z) / uOutputFrame.zw).rgb;
}`;
const bed = `${lookout}
void main() {
  vec3 here = around(0.0, 0.0);
  vec4 sum = vec4(here, 1.0) * wet(here);
  for (int i = 0; i < 16; i++) {
    vec3 c = around(float(i) * 0.7854 + 0.25, i < 8 ? 26.0 : 10.0);
    sum += vec4(c, 1.0) * wet(c);
  }
  finalColor = vec4(sum.rgb / max(sum.a, 0.001), sum.a / 17.0);
}`;
// The old shallows are dithered and the old water has white lines on it: averaged, both are gone.
// The dither is a chequerboard, so each corner looked at is a block of two pixels by two.
const soft = `${lookout}
void main() {
  vec2 px = uWorld.z * uInputSize.zw;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float n = float(i);
    vec2 at = mod(floor(vec2(n, n / 2.0)), 2.0) + mod(floor(vec2(n / 4.0, n / 8.0)), 2.0) * 5.0 - 3.0;
    sum += texture(uTexture, clamp(vTextureCoord + at * px, uInputClamp.xy, uInputClamp.zw)).rgb;
  }
  float dry = 0.0;
  for (int i = 0; i < 8; i++) dry = max(dry, smoothstep(0.02, -0.08, blue(around(float(i) * 0.7854 + 0.3, 26.0))));
  finalColor = vec4(sum / 16.0, dry);
}`;

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;   // where the world's corner is on screen, and its scale
uniform highp float uTime;
uniform highp vec3 uBoats;   // the screen's size, and 1 if there are boats on it
uniform sampler2D uBed;      // the colour of the water all about, and how much of it there is
uniform sampler2D uSoft;     // the colour just here, averaged, and whether dry land is near
uniform sampler2D uWaves;    // height, slope and light, from the small picture
uniform sampler2D uWake;     // foam, swell and shade that boats leave
uniform sampler2D uMirror;   // the boats upside down

${NOISE}
${wetness}
void main() {
  vec4 here = texture(uTexture, vTextureCoord);
  vec2 world = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z;
  vec2 px = uWorld.z * uInputSize.zw;                       // one world pixel, in the picture
  vec2 small = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
  vec4 bed = texture(uBed, small);
  if (bed.a < 0.01) { finalColor = here; return; }
  vec4 under = texture(uSoft, small);
  vec3 soft = under.rgb;
  float depth = blue(soft) * smoothstep(-0.16, -0.05, soft.b - soft.g);
  float water = smoothstep(-0.03, 0.10, depth) * smoothstep(0.02, 0.22, bed.a * 1.85);
  // Averages spill over an edge, onto a bridge say: this very spot has to be wet as well, or lie
  // in open water, where the old white lines are.
  float open = smoothstep(0.85, 1.0, bed.a) * smoothstep(0.16, 0.26, depth);
  if (open < 1.0) {
    vec3 spot = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float n = float(i);
      vec2 at = mod(floor(vec2(n, n / 2.0)), 2.0) - 0.5;
      spot += texture(uTexture, clamp(vTextureCoord + at * px, uInputClamp.xy, uInputClamp.zw)).rgb * 0.25;
    }
    water *= max(smoothstep(-0.05, 0.08, blue(spot)), open);
  }
  if (water < 0.01) { finalColor = here; return; }
  vec3 base = bed.rgb;

  vec2 p = world * vec2(1.0, 1.35);
  vec4 shape = texture(uWaves, small);
  float h = shape.r;
  vec2 slope = (shape.gb - 0.5) * 4.0;
  vec3 wake = vec3(0.0);
  vec2 at = (vTextureCoord * uInputSize.xy + uOutputFrame.xy) / uBoats.xy, step1 = 2.0 * uWorld.z / uBoats.xy;
  if (uBoats.z > 0.5) {
    wake = texture(uWake, at).rgb;
    vec2 rise = vec2(texture(uWake, at + vec2(step1.x, 0.0)).g - texture(uWake, at - vec2(step1.x, 0.0)).g,
      texture(uWake, at + vec2(0.0, step1.y)).g - texture(uWake, at - vec2(0.0, step1.y)).g);
    slope += rise * 5.0;
    h += wake.g * 0.25;
  }
  float deep = smoothstep(0.12, 0.42, depth) * smoothstep(0.52, 0.26, base.g);
  // Paint blue is no colour for water: towards slate and green, darker where it is deep.
  float grey = dot(base, vec3(0.3, 0.59, 0.11));
  vec3 body = mix(vec3(grey) * vec3(0.62, 1.05, 1.22), base, 0.40);
  body *= mix(1.10, 0.76, deep) * (0.86 + 0.28 * noise(world * 0.0045 + uTime * 0.01));
  float light = 0.74 + 0.52 * h;
  vec3 color = body * light;
  float facing = 0.5 + slope.x * 0.55 - slope.y * 0.85;
  color += vec3(0.20, 0.27, 0.30) * smoothstep(0.45, 1.15, facing) * mix(0.45, 1.0, deep); // sky
  color *= 1.0 - 0.30 * smoothstep(0.55, -0.10, facing);                                   // backs of waves
  if (uBoats.z > 0.5) {
    color *= 1.0 - 0.42 * min(wake.b, 1.0);
    // The waves pull a reflection about, the more the farther it lies from what it shows.
    vec4 image = texture(uMirror, at + slope * vec2(5.0, 3.0) * uWorld.z / uBoats.xy);
    color = mix(color, image.rgb / max(image.a, 0.01) * vec3(0.62, 0.72, 0.78) * light, image.a * 0.46);
  }
  if (facing > 0.78) {
    float glint = smoothstep(0.78, 1.10, facing) * smoothstep(0.30, 0.62,
      noise(mat2(0.8, 0.6, -0.6, 0.8) * world * 0.17 + h * 3.0 + uTime * vec2(0.7, -0.5))
      * noise(mat2(0.6, -0.8, 0.8, 0.6) * world * 0.31 - h * 4.0 - uTime * vec2(0.4, 0.8)));
    color += vec3(1.0, 0.96, 0.86) * glint * 0.34;
  }
  // Shallow water is clear: a wet bottom, with the net of light moving over it.
  vec3 bottom = soft * vec3(0.80, 0.95, 0.98) * (0.86 + 0.28 * h);
  bottom += vec3(0.80, 0.90, 0.74) * shape.a * 0.09 * smoothstep(0.02, 0.14, depth);
  color = mix(bottom, color, smoothstep(0.06, 0.36, depth) * 0.95);
  // Foam runs up the shore and slips back.
  if (depth < 0.22 && under.a > 0.0) {                      // not over a dark spot out at sea
    float reach = 0.045 + 0.035 * sin(uTime * 0.9 + noise(world * 0.012) * 9.0);
    float band = smoothstep(reach - 0.04, reach, depth) * smoothstep(reach + 0.13, reach + 0.01, depth) * under.a;
    float lace = noise(p * 0.10 + slope + uTime * 0.2) * 0.55 + noise(p * 0.26 - uTime * 0.25) * 0.45;
    color = mix(color, vec3(0.88, 0.92, 0.90), band * smoothstep(0.38, 0.66, lace) * 0.62);
  }
  if (wake.r > 0.02) {
    float churn = noise(p * 0.17 + slope * 0.6 - uTime * 0.3) * 0.5 + noise(p * 0.42 + uTime * 0.5) * 0.32 + noise(p * 0.95) * 0.18;
    float much = min(wake.r, 0.85);
    color = mix(color, color * 1.10 + vec3(0.05, 0.12, 0.13), min(1.0, much * 1.3));      // air under the surface
    float white = smoothstep(0.92 - much * 0.80, 1.30 - much * 0.80, churn + 0.22) * smoothstep(0.03, 0.25, much);
    color = mix(color, vec3(0.88, 0.94, 0.95), white * 0.85);
  }
  color = mix(here.rgb, color, water);
  finalColor = vec4(color * here.a, here.a);
}`;

/// <summary>Textures by name, as a filter's resources want them.</summary>
export const samplers = (pictures) => Object.fromEntries(Object.entries(pictures)
  .flatMap(([key, { source }]) => [[key, source], [`${key}Sampler`, source.style]]));
const uniforms = () => ({
  uWorld: { value: new Float32Array(3), type: "vec3<f32>" },
  uTime: { value: 0, type: "f32" },
  uBoats: { value: new Float32Array([1, 1, 0]), type: "vec3<f32>" },
});

export class WaterFilter extends Filter {
  constructor({ wakePicture, mirrorPicture }) {
    const [uWaves, uFew, uBed, uSoft] = [0, 1, 2, 3].map(() => RenderTexture.create({ width: 16, height: 16, scaleMode: "linear" }));
    super({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: "water" }),
      resources: { waterUniforms: uniforms(), ...noiseSampler(),
        ...samplers({ uWaves, uBed, uSoft, uWake: wakePicture, uMirror: mirrorPicture }) },
      resolution: "inherit",
    });
    // Each small picture, and how much smaller than the finest of them it is.
    this.small = [["few", shrink, uFew, 2], ["bed", bed, uBed, 2, { uFew }], ["waves", waves, uWaves, 1, { uBed }], ["soft", soft, uSoft, 1, { uFew }]]
      .map(([name, source, target, times, pictures = {}]) => ({ target, times, filter: new Filter({
        glProgram: GlProgram.from({ vertex: wholeTarget, fragment: source, name }),
        resources: { waterUniforms: uniforms(), ...(source === waves ? noiseSampler() : {}), ...samplers(pictures) },
        resolution: "inherit",
      }) }));
  }
  /// <summary>Tells the surface where the world is on screen and what time it is.</summary>
  move(x, y, scale, now) {
    this.scale = scale;
    for (const filter of [this, ...this.small.map((part) => part.filter)]) {
      const { uniforms } = filter.resources.waterUniforms;
      uniforms.uWorld[0] = x; uniforms.uWorld[1] = y; uniforms.uWorld[2] = scale;
      uniforms.uTime = (now / 1000) % 3600;
    }
  }
  /// <summary>Whether to look at the pictures of the boats, which are as large as the screen.</summary>
  boats(screen, any) {
    const { uBoats } = this.resources.waterUniforms.uniforms;
    uBoats[0] = Math.ceil(screen.width); uBoats[1] = Math.ceil(screen.height); uBoats[2] = any ? 1 : 0;
  }
  apply(manager, input, output, clear) {
    // The finest has about three spots to every four of the game's own pixels: the water has no more detail.
    const grid = Math.max(2, 0.75 * this.scale * input.source.resolution);
    for (const { target, times, filter } of this.small) {
      const width = Math.ceil(input.source.pixelWidth / grid / times), height = Math.ceil(input.source.pixelHeight / grid / times);
      if (target.width !== width || target.height !== height) target.resize(width, height);
      manager.applyFilter(filter, input, target, true);
    }
    manager.applyFilter(this, input, output, clear);
  }
}
