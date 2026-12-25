// The ground. The classic tiles are 96 by 64 pixels of noise: enlarged they are a blur, and every
// tile shows its edges. Two filters run over them.
// Open ground (grass, sand, earth) keeps only the broad colour of the old tiles, so every path and
// border stays where it was, and gets blades of grass and grains of sand from pictures that go on
// from tile to tile. What stands out in a tile, a crack or a kerb, is kept.
// Tiles of water go the same way, so that a beach has no edge, but what is blue is left alone.
// Paving and rock keep the old picture: its noise is averaged away, it gets the grain of stone, and the steps in
// brightness between tiles are smoothed. The pictures are made by Tools/GroundArt.
import { Assets, defaultFilterVert, Filter, GlProgram, Matrix, RenderTexture } from "pixi.js";
import { NOISE, noiseSampler } from "./noise.js";
import { isWetTile, samplers, shrink, wholeTarget } from "./water.js";

const OPEN = [
  [0, 8], [10, 13], [15, 23], [25, 33], [49, 73], [80, 83], [103, 204], [230, 272], [275, 388], [400, 433],
  [435, 443], [475, 558], [565, 568], [575, 585], [587, 648], [700, 823], [850, 873], [900, 923],
  [950, 973], [1000, 1022], [1050, 1072], [1100, 1123], [1400, 1423], [1427, 1429], [1435, 1436],
  [1450, 1476], [1483, 1484], [1491, 1491], [1497, 1522], [1530, 1531], [1540, 1541], [1543, 1545],
  [1550, 1578], [1581, 1581], [1584, 1585], [1589, 1589], [1592, 1593], [1596, 1596], [1600, 1604],
  [1610, 1611], [1613, 1613], [1625, 1627], [1631, 1641], [1644, 1645], [1647, 1647], [1655, 1655],
  [1657, 1658], [1678, 1680], [1682, 1682], [1685, 1688], [1692, 1697], [1699, 1749], [1755, 1758],
  [1765, 1766], [1772, 1772], [1775, 1794], [1796, 1799], [1825, 1829], [1831, 1837], [1840, 1846],
  [1849, 1849], [2150, 2173], [2200, 2204], [2255, 2265], [2300, 2323], [2350, 2373], [2500, 2531],
  [2534, 2536], [2540, 2541], [2547, 2549], [2750, 2773], [2784, 2792], [2828, 2828], [2837, 2840],
  [2849, 2849], [3325, 3748], [4725, 4828], [4830, 4840], [4875, 4885], [4887, 4899], [4927, 4928],
  [4930, 4999],
];
const open = new Set(OPEN.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)));
/// <summary>Whether a ground tile is grass, sand or earth, rather than paving, rock or water. Counted from 0.</summary>
export const isOpenGround = (library, index) => library === "Map/WemadeMir2/Smtiles" ||
  (library === "Map/WemadeMir2/Tiles" && open.has(index));

// Sand and earth with something in it worth keeping: cracks, rubble, bones. They end at the edge of a tile.
const ROUGH = [[586, 586], [2050, 2073], [3775, 3778], [4680, 4698], [5225, 5249]];
/// <summary>Whether a ground tile is rough: its picture stays, but runs out into the open ground around it.</summary>
export const isRoughGround = (library, index) => library === "Map/WemadeMir2/Tiles" &&
  ROUGH.some(([a, b]) => index >= a && index <= b);

/// <summary>Whether a tile belongs with the open ground: that, rough ground, and the water beside it.</summary>
export const goesWithOpenGround = (library, index) => isOpenGround(library, index) || isRoughGround(library, index) ||
  isWetTile(library, index);

// The river banks: strips of sand, gravel and water that lie flat, among the pictures of things that stand.
const BANK = [[62, 73], [709, 715], [727, 728], [732, 760], [771, 771], [776, 777], [781, 1026], [3001, 3067],
  [7010, 7010], [7012, 7012], [7014, 7014]];
const bank = new Set(BANK.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)));
/// <summary>Whether a map object is a piece of river bank, and so ground like any other.</summary>
export const isBank = (library, index) => library === "Map/WemadeMir2/Objects" && bank.has(index);

const head = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
uniform highp vec3 uWorld;   // where the world's corner is on screen, and its scale
${NOISE}
float grey(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec4 look(vec2 off) { return texture(uTexture, clamp(vTextureCoord + off, uInputClamp.xy, uInputClamp.zw)); }
// A picture that repeats, taken from two places by turns so that it is not seen to.
vec3 grain(sampler2D picture, vec2 world, vec2 size) {
  vec2 uv = world / size;
  float other = smoothstep(0.42, 0.58, noise(world * vec2(0.011, 0.0165)));
  return other <= 0.0 ? textureLod(picture, uv, 0.0).rgb * 3.0
    : other >= 1.0 ? textureLod(picture, uv + vec2(0.37, 0.61), 0.0).rgb * 3.0
    : mix(textureLod(picture, uv, 0.0).rgb, textureLod(picture, uv + vec2(0.37, 0.61), 0.0).rgb, other) * 3.0;
}`;

// The broad colour of the ground: each spot blurred with what lies up to 13 world pixels around it.
// It is worked out on a picture a quarter as wide and high, as every spot of it looks at 24 others.
const FAR = 4;
const wide = `${head}
uniform sampler2D uFew;      // that small picture
vec4 about(vec2 off) { return texture(uFew, (vTextureCoord * uInputSize.xy + off * uWorld.z) / uOutputFrame.zw); }`;
const broad = `${wide}
void main() {
  vec4 far = vec4(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0) * 13.0;
    far += about(vec2(cos(a), sin(a) * 0.8) * r);
  }
  finalColor = far / 24.0;
}`;

// What the dry spots within 34 world pixels look like, and what the wet ones do; and how many there are.
const shoreSide = (weight) => `${wide}
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = 0; i < 40; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 40.0) * 34.0;
    vec4 c = about(vec2(cos(a), sin(a) * 0.8) * r);
    float wet = smoothstep(-0.02, 0.24, c.b - c.r);
    sum += vec4(c.rgb, 1.0) * c.a * ${weight};
    all += c.a;
  }
  finalColor = vec4(sum.rgb / max(sum.a, 0.0001), sum.a / max(all, 0.001));
}`;

// The same for grass: the colour of what is grass within 32 world pixels and how much of it there is, and the
// colour of what is not, with how much grass there is within 150.
const LEAFY = `
float leafy(vec3 c) {
  return smoothstep(-0.13, 0.04, (c.g - c.r) / max(grey(c), 0.05)) * smoothstep(-0.16, -0.28, (c.b - c.r) / max(grey(c), 0.05));
}`;
const lawn = `${wide}${LEAFY}
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = 0; i < 40; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 40.0) * 32.0;
    vec4 c = about(vec2(cos(a), sin(a) * 0.8) * r);
    sum += vec4(c.rgb, 1.0) * c.a * leafy(c.rgb);
    all += c.a;
  }
  finalColor = vec4(sum.rgb / max(sum.a, 0.001), sum.a / max(all, 0.001));
}`;
const bare = `${wide}${LEAFY}
void main() {
  vec4 sum = vec4(0.0);
  vec2 wide = vec2(0.0);
  for (int i = 0; i < 48; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 48.0);
    vec2 way = vec2(cos(a), sin(a) * 0.8) * r;
    vec4 c = about(way * 40.0), d = about(way * 150.0);
    sum += vec4(c.rgb, 1.0) * c.a * (0.002 + (1.0 - leafy(c.rgb)) * smoothstep(-0.02, -0.08, c.b - c.r));
    wide += vec2(leafy(d.rgb), 1.0) * d.a;
  }
  finalColor = vec4(sum.rgb / max(sum.a, 0.0001), wide.x / max(wide.y, 0.001));
}`;

const inside = `${wide}
uniform sampler2D uRough;
void main() {
  float sum = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 20.0) * 30.0;
    sum += texture(uRough, clamp((vTextureCoord * uInputSize.xy + vec2(cos(a), sin(a) * 0.8) * r * uWorld.z) / uOutputFrame.zw, 0.0, 1.0)).a;
  }
  finalColor = vec4(sum / 20.0);
}`;

const openGround = `${head}
uniform sampler2D uLawn;
uniform sampler2D uBare;
uniform float uBanks;        // 1 where the map has river banks
uniform sampler2D uDry;
uniform sampler2D uWet;
uniform sampler2D uBank;     // where the banks' own pictures lie
uniform float uRoughs;       // 1 where the map has rough ground
uniform sampler2D uRough;    // where that lies
uniform sampler2D uInside;   // and how much of it there is within 30 world pixels
uniform sampler2D uFar;      // the broad colour, from the small picture
uniform sampler2D uGrass;
uniform sampler2D uSand;
uniform sampler2D uEarth;
void main() {
  vec4 here = texture(uTexture, vTextureCoord);
  // Nothing here, or open water.
  bool banks = uBanks > 0.5 && texture(uBank, vTextureCoord * uInputSize.xy / uOutputFrame.zw).a > 0.5;
  if (here.a < 0.01 || (!banks && here.b - here.r > 0.16)) { finalColor = here; return; }
  vec2 world = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z;
  vec2 px = uWorld.z * uInputSize.zw;                       // one world pixel, in the picture
  vec4 near = here;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5708 + 0.4;
    near += look(vec2(cos(a), sin(a)) * 1.6 * px);
  }
  vec4 far = texture(uFar, vTextureCoord * uInputSize.xy / uOutputFrame.zw);
  near.rgb /= max(near.a, 0.001);
  far.rgb /= max(far.a, 0.001);
  // The old banks are the same few teeth over and over. Only where water and land lie is taken from
  // them, a broad share of each, and the line between is drawn anew, bent this way and that.
  float shore = 0.0;         // 0 dry, 1 open water, the water's edge a little under half
  vec4 dry = vec4(0.0), wet = vec4(0.0);
  if (banks) {
    vec2 bend = vec2(noise(world * 0.021), noise(world * 0.021 + 70.0)) - 0.5
      + (vec2(noise(world * 0.06 + 20.0), noise(world * 0.06 + 90.0)) - 0.5) * 0.35;
    vec2 uv = clamp((vTextureCoord + bend * vec2(44.0, 30.0) * px) * uInputSize.xy / uOutputFrame.zw, 0.0, 1.0);
    dry = texture(uDry, uv); wet = texture(uWet, uv);
    shore = wet.a <= 0.0 ? 0.0 : wet.a >= 1.0 ? 1.0
      : clamp(wet.a + (noise(world * vec2(0.09, 0.13)) - 0.5) * 0.10 * smoothstep(0.0, 0.2, wet.a) * smoothstep(1.0, 0.8, wet.a), 0.0, 1.0);
    if (shore > 0.99) { finalColor = vec4(wet.rgb * here.a, here.a); return; }
    // Gravel beside the water was painted grey blue: up here it would be a puddle.
    float beside = max(smoothstep(0.02, 0.25, shore), smoothstep(0.0, 0.03, wet.a) * smoothstep(-0.15, -0.07, far.b - far.r));
    far.rgb = mix(far.rgb, dry.rgb, beside);
    float gone = max(beside, smoothstep(0.0, 0.1, shore));
    near.rgb = mix(near.rgb, far.rgb, gone);
    here.rgb = mix(here.rgb, far.rgb * here.a, gone);
  }
  else if (uBanks > 0.5 && here.b - here.r < -0.05 * here.a) {
    // Beside a quay the water ends at the edge of a tile, and must not colour the sand next to it.
    vec2 uv = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
    float by = smoothstep(0.0, 0.03, texture(uWet, uv).a);
    far.rgb = mix(far.rgb, texture(uDry, uv).rgb, by);
    near.rgb = mix(near.rgb, here.rgb / here.a, by);
  }
  float level = max(grey(far.rgb), 0.02);
  float leaf = (far.g - far.r) / level, leafNear = (near.g - near.r) / max(grey(near.rgb), 0.02);
  float out1 = abs(grey(near.rgb) - level) / level;

  // The old lawns are cut out along the tiles. Theirs is only the place: the edge is drawn anew, in tufts.
  vec2 at = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
  vec2 sway = (vec2(noise(world * 0.018 + 5.0), noise(world * 0.018 + 45.0)) - 0.5) * vec2(46.0, 32.0) * px;
  vec4 lawn = texture(uLawn, clamp(at + sway * uInputSize.xy / uOutputFrame.zw, 0.0, 1.0)), bare = texture(uBare, at);
  // Grass is trodden short in small patches and along the edges, and tall only well inside a meadow.
  float tall = smoothstep(0.82, 0.995, bare.a);
  vec3 blades = grain(uGrass, world, vec2(576.0, 384.0)), turf = grain(uGrass, world * 2.3, vec2(576.0, 384.0));
  vec3 grass = mix(mix(vec3(0.94), turf, 0.52), blades, tall);
  float fringe = smoothstep(0.0, 0.15, lawn.a) * smoothstep(1.0, 0.80, lawn.a);
  float tuft = (noise(world * vec2(0.050, 0.075)) - 0.5) * 0.42 + (noise(world * vec2(0.15, 0.22)) - 0.5) * 0.34
    + (grey(turf) - 1.0) * 0.22;
  float blue = (far.b - far.r) / level;
  float green = smoothstep(0.30, 0.62, lawn.a + tuft * fringe) * smoothstep(-0.16, -0.28, blue);   // shallows are green too
  // Short grass lets the earth through here and there.
  green *= 1.0 - (1.0 - tall) * 0.55 * smoothstep(0.50, 0.80, noise(world * vec2(0.085, 0.125) + 30.0) * 0.7 + (1.2 - grey(turf)) * 0.45);
  vec3 soil = vec3(1.0);
  if (green < 1.0) {
    float pale = smoothstep(0.30, 0.52, level);
    vec2 size = vec2(384.0, 256.0);
    soil = pale >= 1.0 ? grain(uSand, world, size) : pale <= 0.0 ? grain(uEarth, world, size)
      : mix(grain(uEarth, world, size), grain(uSand, world, size), pale);
  }
  // Light and dark, fresh and dry, over a few steps.
  float patch1 = noise(world * vec2(0.0070, 0.0105)) * 0.6 + noise(world * vec2(0.021, 0.0315) + 50.0) * 0.4 - 0.5;
  vec3 leaves = mix(far.rgb, lawn.rgb, smoothstep(0.98, 0.80, lawn.a) * step(0.01, lawn.a));
  vec3 dirt = mix(far.rgb, bare.rgb, smoothstep(0.0, 0.10, lawn.a));
  vec3 meadow = leaves * grass * (1.10 + 0.24 * patch1) * vec3(0.97 + 0.12 * patch1, 1.0, 1.0);
  vec3 color = mix(dirt * soil * (1.0 + 0.16 * patch1), meadow, green);
  float keep = smoothstep(mix(0.24, 0.40, green), mix(0.42, 0.62, green), out1);
  keep = max(keep, smoothstep(0.16, 0.30, abs(leafNear - leaf)) * (1.0 - green * 0.5));
  keep *= 1.0 - smoothstep(0.02, 0.15, lawn.a) * smoothstep(0.99, 0.85, lawn.a);   // nor the old edge of a lawn
  // Water is left as it is, for the water filter: only the dry side of a beach is ground.
  keep = max(keep, smoothstep(-0.20, -0.06, blue));
  if (uRoughs > 0.5) {
    // Rough ground keeps its picture, from a little inside its edge on; the edge itself wanders.
    float inside = texture(uInside, clamp(at + sway * 0.7 * uInputSize.xy / uOutputFrame.zw, 0.0, 1.0)).a;
    inside += tuft * 0.5 * smoothstep(0.0, 0.3, inside) * smoothstep(1.0, 0.7, inside);
    keep = max(keep * step(texture(uRough, at).a, 0.5), smoothstep(0.45, 0.95, inside) * smoothstep(0.4, 0.6, texture(uRough, at).a));
  }
  color = mix(color, here.rgb / here.a, keep);
  if (shore > 0.0) {
    color *= mix(vec3(1.0), vec3(0.76, 0.74, 0.72), smoothstep(0.26, 0.40, shore));      // wet sand
    float under = smoothstep(0.38, 0.90, shore);
    color = mix(color, wet.rgb, under) + vec3(0.0, 0.10, 0.11) * under * (1.0 - under) * 4.0 * 0.6;
  }
  finalColor = vec4(min(color, 1.0) * here.a, here.a);
}`;

const paving = `${head}
uniform sampler2D uStone;
void main() {
  vec4 here = texture(uTexture, vTextureCoord);
  if (here.a < 0.01) { finalColor = here; return; }
  vec2 world = (vTextureCoord * uInputSize.xy + uOutputFrame.xy - uWorld.xy) / uWorld.z;
  vec2 px = uWorld.z * uInputSize.zw;
  // The old noise is averaged away, but only among spots that are alike: joints and edges stay.
  vec3 color = here.rgb, wide = here.rgb;
  float total = 1.0;
  for (int i = 0; i < 10; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 10.0) * 2.8;
    vec4 there = look(vec2(cos(a), sin(a) * 0.85) * r * px);
    vec3 c = there.a < 0.5 ? here.rgb : there.rgb;          // nothing lies there, or open ground
    vec3 d = c - here.rgb;
    float w = exp(-dot(d, d) / (0.004 + 0.05 * dot(here.rgb, here.rgb)));
    color += c * w; total += w; wide += c;
  }
  color /= total;
  color += (color - wide / 11.0) * 0.45;
  // Next to a seam, half of the step between the two sides is taken off each.
  vec2 cell = vec2(96.0, 64.0), at = mod(world, cell);
  vec2 far = min(at, cell - at);
  vec2 side = vec2(at.x < 48.0 ? -1.0 : 1.0, at.y < 32.0 ? -1.0 : 1.0);
  vec4 across = look(vec2(side.x * (far.x * 2.0 + 0.4), 0.0) * px);
  vec4 above = look(vec2(0.0, side.y * (far.y * 2.0 + 0.4)) * px);
  color = mix(color, across.rgb, 0.5 * across.a * smoothstep(2.6, 0.0, far.x));
  color = mix(color, above.rgb, 0.5 * above.a * smoothstep(2.6, 0.0, far.y));
  vec3 stone = grain(uStone, world, vec2(300.0, 200.0));
  color *= mix(vec3(1.0), stone, 0.9) * (0.94 + 0.12 * noise(world * vec2(0.012, 0.018)));
  finalColor = vec4(clamp(color, 0.0, here.a), here.a);
}`;

class GroundFilter extends Filter {
  constructor(name, fragment, pictures, vertex = defaultFilterVert) {
    super({
      glProgram: GlProgram.from({ vertex, fragment, name }),
      resources: {
        groundUniforms: { uWorld: { value: new Float32Array(3), type: "vec3<f32>" }, uBanks: { value: 0, type: "f32" },
          uRoughs: { value: 0, type: "f32" } },
        ...(fragment.includes("uNoise") ? noiseSampler() : {}),
        ...samplers(pictures),
      },
      resolution: "inherit",
    });
  }
  /// <summary>Tells the filter where the world is on screen.</summary>
  move(x, y, scale) {
    const { uniforms } = this.resources.groundUniforms;
    uniforms.uWorld[0] = x; uniforms.uWorld[1] = y; uniforms.uWorld[2] = scale;
  }
}

class OpenGroundFilter extends GroundFilter {
  constructor(pictures) {
    const [uFew, uFar, uLawn, uBare, uDry, uWet, uBank, uRough, uInside] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(() => RenderTexture.create({ width: 16, height: 16, scaleMode: "linear" }));
    super("open-ground", openGround, { ...pictures, uFar, uLawn, uBare, uDry, uWet, uBank, uRough, uInside });
    this.bankPicture = uBank;
    this.roughPicture = uRough;
    const small = (name, fragment) => new GroundFilter(name, fragment, fragment === shrink ? {} : { uFew }, wholeTarget);
    // Each small picture, and how many of the world's pixels one spot of it covers: the wider the blur, the more.
    this.small = [[small("few", shrink), uFew, 1], [small("broad-ground", broad), uFar, 2], [small("lawn", lawn), uLawn, 4], [small("bare", bare), uBare, 6]];
    this.banks = [[small("dry-side", shoreSide("(0.01 + smoothstep(-0.05, -0.17, c.b - c.r))")), uDry, 2], [small("wet-side", shoreSide("wet")), uWet, 2]];
    this.rough = [[new GroundFilter("inside", inside, { uRough }, wholeTarget), uInside, 3]];
  }
  /// <summary>Every small picture's filter.</summary>
  get parts() { return [...this.small, ...this.banks, ...this.rough].map(([filter]) => filter); }
  move(x, y, scale) {
    super.move(x, y, scale);
    this.scale = scale;
    for (const filter of this.parts) filter.move(x, y, scale);
  }
  /// <summary>Notes where the river banks and the rough ground lie, or that there are none. Painted before the ground is.</summary>
  mark(renderer, banks, rough, ...place) {
    const { uniforms } = this.resources.groundUniforms;
    uniforms.uBanks = banks ? 1 : 0;
    uniforms.uRoughs = rough ? 1 : 0;
    if (banks) this.outline(renderer, banks, this.bankPicture, ...place);
    if (rough) this.outline(renderer, rough, this.roughPicture, ...place);
  }
  outline(renderer, banks, target, x, y, scale, width, height) {
    const wide = Math.ceil(width / FAR), high = Math.ceil(height / FAR);
    if (target.width !== wide || target.height !== high) target.resize(wide, high);
    const across = wide / width, down = high / height;
    renderer.render({ container: banks, target, clearColor: [0, 0, 0, 0],
      transform: new Matrix(scale * across, 0, 0, scale * down, x * across, y * down) });
  }
  apply(manager, input, output, clear) {
    const { uBanks, uRoughs } = this.resources.groundUniforms.uniforms;
    for (const [filter, target, spot] of [...this.small, ...(uBanks ? this.banks : []), ...(uRoughs ? this.rough : [])]) {
      const by = Math.max(2, spot * this.scale * input.source.resolution);
      const width = Math.ceil(input.source.pixelWidth / by), height = Math.ceil(input.source.pixelHeight / by);
      if (target.width !== width || target.height !== height) target.resize(width, height);
      manager.applyFilter(filter, input, target, true);
    }
    manager.applyFilter(this, input, output, clear);
  }
}

/// <summary>Loads the pictures and makes both filters.</summary>
export async function loadGround() {
  const [uGrass, uSand, uEarth, uStone] = await Promise.all(["grass", "sand", "earth", "stone"].map(async (name) => {
    const texture = await Assets.load({ src: `/ground/${name}.webp` });
    texture.source.style.addressMode = "repeat";
    texture.source.style.scaleMode = "linear";
    texture.source.style.update();
    return texture;
  }));
  return { open: new OpenGroundFilter({ uGrass, uSand, uEarth }),
    paving: new GroundFilter("paving", paving, { uStone }) };
}
