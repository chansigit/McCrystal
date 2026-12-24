// Water. The classic rivers and seas are still pictures: a handful of blue tiles laid over and
// over, and shore pieces with the same blue painted in. This runs over the finished ground,
// takes what is blue for water, keeps only its broad colour (how deep it is) and draws a moving
// surface in its place, so tiles and shore pieces join without a seam.
import { defaultFilterVert, Filter, GlProgram } from "pixi.js";
import { SHORE_ART } from "./shore-art.js";

const shore = new Set(Object.entries(SHORE_ART).flatMap(([library, runs]) =>
  runs.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `${library}:${a + i}`))));
/// <summary>Whether a map object has water painted into it, and so belongs with the ground.</summary>
export const isShore = (library, index) => shore.has(`${library}:${index}`);

/// <summary>Whether a ground tile is water: the river, the sea, and the sea's shallows. Counted from 0.</summary>
export const isWetTile = (library, index) => library === "Map/WemadeMir2/Tiles" &&
  ((index >= 1800 && index <= 1823) || (index >= 3000 && index <= 3023) || (index >= 6230 && index <= 7899));

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;   // where the world's corner is on screen, and its scale
uniform highp float uTime;

float hash(vec2 p) {
  p = mod(p, 1024.0);
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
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
// How blue a colour is: dry sand is under 0, the open river near 0.45.
float blue(vec3 c) { return c.b - c.r; }
float wet(vec3 c) { return smoothstep(0.09, 0.30, blue(c)) * smoothstep(-0.16, -0.05, c.b - c.g); }
vec3 around(float a, float r, vec2 px) {
  return texture(uTexture, clamp(vTextureCoord + vec2(cos(a), sin(a) * 0.75) * r * px, uInputClamp.xy, uInputClamp.zw)).rgb;
}

void main() {
  vec4 here = texture(uTexture, vTextureCoord);
  vec2 world = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z;
  vec2 px = uWorld.z * uInputSize.zw;                       // one world pixel, in the picture
  float far = 0.0;
  vec4 sum = vec4(here.rgb, 1.0) * wet(here.rgb);
  for (int i = 0; i < 8; i++) {
    vec3 c = around(float(i) * 0.7854 + 0.3, 26.0, px);
    float w = wet(c);
    far += w * 0.125; sum += vec4(c, 1.0) * w;
  }
  if (far + sum.a < 0.02) { finalColor = here; return; }
  // The old shallows are dithered and the old water has white lines on it: averaged, both are gone.
  // The dither is a chequerboard, so each corner looked at is a block of two pixels by two.
  vec3 soft = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float n = float(i);
    vec2 at = mod(floor(vec2(n, n / 2.0)), 2.0) + mod(floor(vec2(n / 4.0, n / 8.0)), 2.0) * 5.0 - 3.0;
    soft += texture(uTexture, clamp(vTextureCoord + at * px, uInputClamp.xy, uInputClamp.zw)).rgb;
  }
  soft /= 16.0;
  for (int i = 0; i < 8; i++) {
    vec3 c = around(float(i) * 0.7854 + 0.2, 10.0, px);
    float w = wet(c);
    sum += vec4(c, 1.0) * w;
  }
  float depth = blue(soft) * smoothstep(-0.16, -0.05, soft.b - soft.g);
  float water = smoothstep(-0.03, 0.10, depth) * smoothstep(0.02, 0.22, far + sum.a * 0.05);
  // Averages spill over an edge, onto a bridge say: this very spot has to be wet as well, or lie
  // in open water, where the old white lines are.
  vec3 spot = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float n = float(i);
    vec2 at = mod(floor(vec2(n, n / 2.0)), 2.0) - 0.5;
    spot += texture(uTexture, clamp(vTextureCoord + at * px, uInputClamp.xy, uInputClamp.zw)).rgb * 0.25;
  }
  water *= max(smoothstep(-0.05, 0.08, blue(spot)), smoothstep(0.85, 1.0, far) * smoothstep(0.16, 0.26, depth));
  if (water < 0.01) { finalColor = here; return; }
  vec3 base = sum.rgb / max(sum.a, 0.001);

  vec2 p = world * vec2(1.0, 1.35);
  float h = surface(p);
  vec2 slope = vec2(surface(p + vec2(5.0, 0.0)) - h, surface(p + vec2(0.0, 5.0)) - h) * 5.0;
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
  float glint = smoothstep(0.78, 1.10, facing) * smoothstep(0.66, 0.92, noise(world * 0.23 + uTime * vec2(0.9, -0.7)));
  color += vec3(1.0, 0.96, 0.86) * glint * 0.34;
  // Shallow water is clear: a wet bottom, with the net of light moving over it.
  vec3 bottom = soft * vec3(0.80, 0.95, 0.98) * (0.86 + 0.28 * h);
  bottom += vec3(0.80, 0.90, 0.74) * net(p) * 0.09 * smoothstep(0.02, 0.14, depth);
  color = mix(bottom, color, smoothstep(0.06, 0.36, depth) * 0.95);
  // Foam runs up the shore and slips back.
  float reach = 0.045 + 0.035 * sin(uTime * 0.9 + noise(world * 0.012) * 9.0);
  float band = smoothstep(reach - 0.04, reach, depth) * smoothstep(reach + 0.13, reach + 0.01, depth);
  float lace = noise(p * 0.10 + slope + uTime * 0.2) * 0.55 + noise(p * 0.26 - uTime * 0.25) * 0.45;
  color = mix(color, vec3(0.88, 0.92, 0.90), band * smoothstep(0.38, 0.66, lace) * 0.62);
  color = mix(here.rgb, color, water);
  finalColor = vec4(color * here.a, here.a);
}`;

export class WaterFilter extends Filter {
  constructor() {
    super({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment, name: "water" }),
      resources: { waterUniforms: {
        uWorld: { value: new Float32Array(3), type: "vec3<f32>" },
        uTime: { value: 0, type: "f32" },
      } },
      resolution: "inherit",
    });
  }
  /// <summary>Tells the surface where the world is on screen and what time it is.</summary>
  move(x, y, scale, now) {
    const { uniforms } = this.resources.waterUniforms;
    uniforms.uWorld[0] = x; uniforms.uWorld[1] = y; uniforms.uWorld[2] = scale;
    uniforms.uTime = (now / 1000) % 3600;
  }
}
