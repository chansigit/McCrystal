// Noise for the shaders: one random number to a square of a grid, run smoothly from each to the next.
// The numbers lie in a picture, for the graphics card reads one spot between four of them faster than
// it can work out a single one, and the water alone wants dozens for every point.
import { BufferImageSource, Texture } from "pixi.js";

const SIDE = 256;
/// <summary>The random numbers, the same ones every time.</summary>
export function numbers() {
  const all = new Uint8Array(SIDE * SIDE * 4);
  let state = 0x9e3779b9;
  for (let i = 0; i < all.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    all[i] = state >>> 24;
  }
  return all;
}
let picture;
/// <summary>What a shader with NOISE in it needs among its resources.</summary>
export function noiseSampler() {
  picture ??= new Texture({ source: new BufferImageSource({ resource: numbers(), width: SIDE, height: SIDE,
    format: "rgba8unorm", alphaMode: "no-premultiply-alpha", scaleMode: "linear", addressMode: "repeat" }) });
  return { uNoise: picture.source, uNoiseSampler: picture.source.style };
}
/// <summary>noise(p), from 0 to 1.</summary>
export const NOISE = `
uniform sampler2D uNoise;
float noise(highp vec2 p) {
  highp vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / ${SIDE}.0).r;
}`;
