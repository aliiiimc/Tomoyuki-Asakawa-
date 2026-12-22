import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { U } from '../engine/uniforms.js';
import { COMMON_UNIFORMS, NOISE, SKY, FOG } from '../gl/chunks.js';
import { RANGES, decodeRanges } from './ranges.js';
import packed from '../data/ranges.js';

// The far shore. Two ranges hold the bay like a pair of hands; they part at
// the bearing of the moon so that the path of light still runs to an open
// horizon. To the left of it, alone, the cone Hokusai put behind his wave.
//
// Their relief was carved by water: tools/bake-mountains.mjs raises the land
// and lets rivers cut it, and the site ships the result. Here the GPU adds the
// ravines and the broken rock too small for that map, works out how much sky
// each slope sees, and the whole is drawn as one displaced ring.
const { R0, R1, PEAK, FUJI } = RANGES;

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const POLAR = /* glsl */ `
const float R0 = ${R0.toFixed(1)}, R1 = ${R1.toFixed(1)};
vec2 polarUV(vec2 p){ return vec2(atan(p.x, -p.y) * 0.15915494 + 0.5, (length(p) - R0) / (R1 - R0)); }
vec2 polarPos(vec2 uv){ float a = (uv.x - 0.5) * 6.28318531; return (R0 + (R1 - R0) * uv.y) * vec2(sin(a), -cos(a)); }
`;

const BASE = /* glsl */ `
uniform sampler2D uBase;
float baseTexel(ivec2 i){
  ivec2 s = textureSize(uBase, 0);
  return texelFetch(uBase, ivec2((i.x + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).r;
}
vec4 spline(float t){
  float a = 1.0 - t;
  return vec4(a * a * a, 3.0 * t * t * t - 6.0 * t * t + 4.0, 3.0 * a * a * a - 6.0 * a * a + 4.0, t * t * t) / 6.0;
}
float base(vec2 uv){
  vec2 p = uv * vec2(textureSize(uBase, 0)) - 0.5, f = fract(p);
  ivec2 i = ivec2(floor(p));
  vec4 u = spline(f.x), v = spline(f.y);
  float h = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) h += u[x] * v[y] * baseTexel(i + ivec2(x - 1, y - 1));
  return h;
}
`;

const heightFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
${NOISE}
${POLAR}
${BASE}
vec2 fujiAt(){ float a = radians(${FUJI.azimuth.toFixed(1)}); return ${FUJI.distance.toFixed(1)} * vec2(sin(a), -cos(a)); }
// Gullies: stripes that follow the fall line, blended between jittered cells,
// each octave bending into the one before it (after C. John and R. Johansen).
vec3 gullies(vec2 p, vec2 dir){
  vec2 c = floor(p), f = fract(p);
  vec3 sum = vec3(0.0);
  float w = 0.0;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++){
    vec2 o = vec2(float(i), float(j));
    vec2 v = f - o - (hash22(c + o) - 0.5) * 0.9;
    float k = exp(-2.0 * dot(v, v));
    float a = dot(v, dir) * 6.2831853;
    sum += k * vec3(cos(a), -sin(a) * dir);
    w += k;
  }
  return sum / w;
}
void main(){
  vec2 p = polarPos(vUv);
  float h = base(vUv);
  if (h < -24.0) { gl_FragColor = vec4(h, 0.0, 0.0, 1.0); return; }
  const float e = 14.0;
  vec2 g = vec2(base(polarUV(p + vec2(e, 0.0))) - h, base(polarUV(p + vec2(0.0, e))) - h) / e;
  float steep = length(g);
  float strength = smoothstep(0.10, 0.75, steep) * smoothstep(-10.0, 140.0, h);
  float cone = 1.0 - smoothstep(2300.0, 3300.0, length(p - fujiAt()));
  vec2 across = vec2(g.y, -g.x) / max(steep, 0.08);
  float amp = mix(20.0, 34.0, cone), freq = 1.0 / mix(150.0, 270.0, cone), cavity = 0.0, weight = 0.5;
  vec2 bend = vec2(0.0);
  for (int i = 0; i < 4; i++){
    vec2 dir = across + vec2(bend.y, -bend.x) * 0.62;
    vec3 k = gullies(p * freq + 7.7 * float(i), dir * min(1.0, 1.2 / max(length(dir), 0.1)));
    h += (k.x - 0.3) * amp * strength;
    cavity += k.x * weight;
    bend += k.yz * weight;
    amp *= 0.47;
    weight *= 0.62;
    freq *= 2.06;
  }
  gl_FragColor = vec4(h, cavity * strength, 0.0, 1.0);
}
`;

const reliefFrag = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
uniform vec2 uSize;
${POLAR}
varying vec2 vUv;
vec2 at(ivec2 i){
  ivec2 s = ivec2(uSize);
  return texelFetch(uHeight, ivec2((i.x + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).rg;
}
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 here = at(c);
  float r = R0 + (R1 - R0) * vUv.y;
  float da = 6.2831853 * r / uSize.x, dr = (R1 - R0) / uSize.y;
  float gA = (at(c + ivec2(1, 0)).x - at(c - ivec2(1, 0)).x) / (2.0 * da);
  float gR = (at(c + ivec2(0, 1)).x - at(c - ivec2(0, 1)).x) / (2.0 * dr);
  float a = (vUv.x - 0.5) * 6.2831853;
  vec2 out2 = vec2(sin(a), -cos(a)), along = vec2(cos(a), sin(a));
  vec2 g = gR * out2 + gA * along;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  gl_FragColor = vec4(here.x / ${PEAK.toFixed(1)}, n.x, n.z, here.y);
}
`;

// What a slope can see and what gathers on it: open sky, then how far the
// ground stands above its surroundings, near and far.
const coverFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
${POLAR}
${BASE}
float ground(vec2 p){
  vec2 uv = polarUV(p) * vec2(textureSize(uBase, 0)) - 0.5, f = fract(uv);
  ivec2 i = ivec2(floor(uv));
  return mix(mix(baseTexel(i), baseTexel(i + ivec2(1, 0)), f.x), mix(baseTexel(i + ivec2(0, 1)), baseTexel(i + ivec2(1, 1)), f.x), f.y);
}
void main(){
  vec2 p = polarPos(vUv);
  float h = base(vUv), sky = 0.0, near = 0.0, wide = 0.0;
  for (int d = 0; d < 12; d++){
    float a = float(d) * 0.52359878;
    vec2 way = vec2(cos(a), sin(a));
    float horizon = 0.0, reach = 28.0;
    for (int s = 0; s < 6; s++){
      float z = ground(p + way * reach);
      horizon = max(horizon, (z - h) / reach);
      if (s == 1) near += z;
      if (s == 3) wide += z;
      reach *= 2.0;
    }
    sky += 1.0 - horizon / sqrt(1.0 + horizon * horizon);
  }
  gl_FragColor = vec4(sky / 12.0, 0.5 + (h - near / 12.0) / 70.0, 0.5 + (h - wide / 12.0) / 260.0, 1.0);
}
`;

const vert = /* glsl */ `
uniform sampler2D uRelief;
varying vec3 vWorld;
varying vec2 vMap;
void main(){
  vMap = uv;
  float h = textureLod(uRelief, uv, 0.0).r * ${PEAK.toFixed(1)};
  vWorld = vec3(position.x, h, position.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${POLAR}
uniform sampler2D uRelief, uCover;
varying vec3 vWorld;
varying vec2 vMap;

// Value noise in space with its slope. In space, not on the map: a wall drawn
// from above would smear every grain of the rock down its face.
vec4 grainAt(vec3 x){
  vec3 i = floor(x), f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = hash13(i), b = hash13(i + vec3(1, 0, 0)), c = hash13(i + vec3(0, 1, 0)), d = hash13(i + vec3(1, 1, 0));
  float e = hash13(i + vec3(0, 0, 1)), g = hash13(i + vec3(1, 0, 1)), h = hash13(i + vec3(0, 1, 1)), k = hash13(i + vec3(1, 1, 1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = b + c + e + k - a - d - g - h;
  return vec4(
    a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
vec3 greyer(vec3 c, float k){ return mix(vec3(dot(c, vec3(0.25, 0.60, 0.15))), c, k); }

void main(){
  if (vWorld.y < -22.0) discard;
  vec4 m = texture2D(uRelief, vMap);
  vec4 cover = texture2D(uCover, vMap);
  float sky = cover.r, near = (cover.g - 0.5) * 2.0, wide = (cover.b - 0.5) * 2.0, cavity = m.a;
  vec3 N = vec3(m.g, 0.0, m.b);
  N.y = sqrt(max(1.0 - dot(N, N), 0.02));
  vec2 p = vWorld.xz;
  vec3 dv = vWorld - cameraPosition;
  float dist = length(dv);
  vec3 dir = dv / dist;
  float px = max(dist * length(dFdy(dir)), 0.5);

  // Broken rock, from buttresses down to the size of a pixel.
  float rough = 0.0, crack = 0.0, size = 118.0, weight = 0.34;
  vec3 slope = vec3(0.0);
  for (int i = 0; i < 6; i++){
    float seen = smoothstep(1.3, 3.2, size / px);
    if (seen <= 0.0) break;
    vec3 tall = vec3(1.0, i < 3 ? 0.42 : 0.85, 1.0) / size;
    vec4 n = grainAt(vWorld * tall + 19.7 * float(i));
    float v = 2.0 * n.x - 1.0, fold = sqrt(v * v + 0.012);
    rough += (0.42 - fold) * weight * seen;
    crack += (n.x - 0.5) * weight * seen;
    slope -= (2.0 * v / fold) * n.yzw * tall * size * weight * seen;
    size *= 0.47;
    weight *= 0.86;
  }
  float broad = fbm3(p * 0.0031 + 4.0), patchy = vnoise(p * 0.017 + vWorld.y * 0.02);

  float wall = 1.0 - smoothstep(0.56, 0.74, N.y + 0.10 * rough);
  float alt = vWorld.y + 210.0 * (broad - 0.46) + 34.0 * crack;

  // Stone: tilted beds, warm where it is weathered, dark where water runs.
  float bed = vWorld.y + dot(p, vec2(0.16, -0.11)) + 60.0 * broad;
  float strata = vnoise(vec2(bed * 0.045, broad * 3.0)) * 0.6 + vnoise(vec2(bed * 0.13, 7.0)) * 0.4 * smoothstep(3.0, 9.0, 24.0 / px);
  vec3 stone = mix(vec3(0.092, 0.097, 0.114), vec3(0.285, 0.262, 0.240), clamp(0.12 + 0.62 * strata + 0.55 * rough, 0.0, 1.0));
  stone *= 0.90 + 0.55 * crack;
  // Scree fans below the walls, then high pasture, then forest.
  vec3 scree = mix(vec3(0.215, 0.205, 0.195), vec3(0.300, 0.285, 0.262), patchy) * (0.92 + 0.35 * crack);
  vec3 pasture = mix(vec3(0.092, 0.118, 0.046), vec3(0.205, 0.180, 0.092), smoothstep(0.30, 0.72, broad + 0.5 * (patchy - 0.5)));
  float crowns = vnoise(vec2(p.x + p.y * 0.3, p.y * 0.6 + vWorld.y * 1.3) / 15.0);
  crowns = mix(0.5, crowns, smoothstep(1.2, 3.0, 15.0 / px));
  vec3 forest = mix(vec3(0.020, 0.046, 0.030), vec3(0.058, 0.096, 0.040), 0.62 * crowns + 0.38 * patchy);

  float open = smoothstep(-0.55, 0.10, -near) * smoothstep(0.60, 0.72, N.y);
  vec3 col = mix(pasture, scree, clamp(open * smoothstep(330.0, 620.0, alt), 0.0, 1.0));
  col = mix(col, stone, max(wall, smoothstep(560.0, 820.0, alt + 190.0 * near)));
  // Trees climb the spurs and leave the avalanche tracks bare.
  float treeline = 400.0 + 150.0 * wide - 95.0 * cavity + 120.0 * (patchy - 0.5) + 50.0 * (crowns - 0.5);
  float trees = smoothstep(46.0, -46.0, vWorld.y + 160.0 * (broad - 0.46) - treeline) * smoothstep(0.50, 0.60, N.y + 0.12 * (crowns - 0.5));
  col = mix(col, forest, trees);

  // Snow lies in the couloirs and on every ledge, and slides off the walls:
  // the grain of the rock itself draws its edge.
  float line = mix(640.0, -60.0, uSnow);
  float hold = (alt - line) / 330.0 - 0.55 * near - 0.62 * cavity + 1.5 * (N.y - 0.62) - 1.05 * rough;
  float edge = 0.05 + 0.012 * px;
  float snow = smoothstep(0.30 - edge, 0.30 + edge, hold) * smoothstep(0.36, 0.52, N.y + 0.16 * crack + 0.10 * uSnow);
  // Wind keeps the very edge of the crests half bare.
  snow *= smoothstep(line - 190.0, line + 60.0, alt) * (1.0 - 0.55 * smoothstep(0.30, 0.85, near) * (1.0 - uSnow));
  col = mix(col, vec3(0.80, 0.85, 0.93), snow * (1.0 - 0.55 * trees * (1.0 - crowns)));

  float bite = mix(mix(0.62, 0.95, wall), 0.16, snow);
  vec3 bump = slope + vec3(0.0, (crowns - 0.5) * 1.2 * trees, 0.0);
  N = normalize(N + (bump - N * dot(bump, N)) * bite);

  // The painter's licence: the light is brought round to the side, so the
  // ranges keep their folds even when the moon stands right behind them.
  vec3 L = normalize(mix(uMoonDir, vec3(uMoonDir.x < 0.2 ? 0.80 : -0.80, 0.50, 0.26), 0.62));
  float ndl = dot(N, L);
  float shade = 1.0;
  float rise = L.y / length(L.xz), reach = 42.0;
  vec2 way = normalize(L.xz);
  for (int i = 0; i < 9; i++){
    float h = textureLod(uRelief, polarUV(p + way * reach), 0.0).r * ${PEAK.toFixed(1)};
    shade = min(shade, 1.0 - smoothstep(-0.02, 0.07, (h - vWorld.y - 5.0) / reach - rise));
    reach *= 1.55;
  }
  // Clouds pass over the slopes as they do over the sea.
  shade *= 1.0 - 0.55 * uCloudCover * smoothstep(0.42, 0.68, vnoise(p * 0.00062 - uCloudTime * vec2(0.011, 0.004)));

  float cloudVeil = 1.0 - uCloudCover * 0.46 * (1.0 - uCloudBreak);
  vec3 source = (uMoonColor * 0.55 + uGlow * 0.50) * (0.40 + 0.85 * uMoonVisible) * uSunPower * cloudVeil;
  float lit = smoothstep(-0.04, 1.0, ndl) * (0.05 + 0.95 * shade);
  float hollow = sky * sky * (0.62 + 0.38 * clamp(0.6 - 0.5 * cavity + 0.9 * rough, 0.0, 1.0));
  vec3 ambient = mix(uSkyHorizon * 0.34 + uSkyMid * 0.16, uSkyTop * 0.52 + uSkyMid * 0.44, N.y * 0.5 + 0.5);
  // The bright side of the sky still models what the sun does not reach.
  float fill = clamp(dot(N, normalize(vec3(-L.x, 0.55, -L.z))), 0.0, 1.0);
  ambient = greyer(ambient, 0.66) * (0.30 + 0.80 * hollow) * (0.62 + 0.70 * fill);
  // Sunlit snow and rock across the valley warm the shadows.
  ambient += source * 0.10 * (1.0 - sky) * (0.5 + 0.5 * snow);
  col = col * (ambient + source * lit * 1.42);

  // Air: a thin veil that grows with distance, and a sea of mist lying on the
  // water which the ridges rise out of.
  float thick = uFogDensity / 0.0012;
  float veil = 1.0 - exp(-dist * 0.000040 * (0.35 + 0.65 * thick));
  float swirl = fbm3(p * 0.00092 + vec2(uCloudTime * 0.010, 0.0)) + 0.35 * vnoise(p * 0.0038 - uCloudTime * 0.021);
  float layer = exp(-max(vWorld.y, 0.0) / mix(48.0, 205.0, swirl));
  float mist = 1.0 - exp(-dist * 0.00022 * layer * (0.55 + 0.45 * thick));
  vec3 air = skyGradient(normalize(vec3(dir.x, max(dir.y * 0.45, 0.004), dir.z)));
  // Distance is blue before it is pale.
  col = mix(col, mix(air, uSkyMid * 0.80 + uSkyTop * 0.25, 0.45), veil);
  col = mix(col, air * 1.03, clamp(mist, 0.0, 1.0));
  // Low cloud hides the summits when the sky is closed.
  float ceiling = smoothstep(0.76, 1.0, uCloudCover) * (1.0 - uCloudBreak) * smoothstep(330.0, 800.0, vWorld.y + 260.0 * (swirl - 0.6));
  col = mix(col, mix(air, uSkyTop, 0.35) * (1.0 - 0.4 * uCloudDark), ceiling * 0.93);
  gl_FragColor = vec4(col, 1.0);
}
`;

// One ring of triangles, spent where they are seen: along each bearing the
// rows crowd onto the slopes that face the island and thin out behind crests.
function ringGeometry(heights, sectors, rings) {
  const { width: W, height: H } = RANGES;
  const radii = new Float32Array(sectors * (rings + 1));
  const weight = new Float32Array(H);
  for (let i = 0; i < sectors; i++) {
    const c = Math.round((i / sectors) * W) % W;
    let horizon = -1, total = 0;
    for (let j = 0; j < H; j++) {
      const h = heights[j * W + c], r = R0 + ((R1 - R0) * (j + 0.5)) / H;
      const next = heights[Math.min(H - 1, j + 1) * W + c];
      const angle = (h - 40) / r;
      const faces = h > -24 && angle > horizon - 0.012;
      horizon = Math.max(horizon, angle);
      total += weight[j] = h < -24 ? 0.05 : faces ? 0.5 + Math.abs(next - h) / 11 : 0.14;
    }
    for (let k = 0, j = 0, sum = 0; k <= rings; k++) {
      const goal = (k / rings) * total;
      while (j < H - 1 && sum + weight[j] < goal) sum += weight[j++];
      radii[i * (rings + 1) + k] = Math.min(1, (j + Math.min(1, (goal - sum) / weight[j])) / H);
    }
  }
  // Neighbouring bearings agree on their rows, or the triangles would shear.
  const even = new Float32Array(radii.length), wide = Math.max(2, Math.round(sectors / 190));
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k <= rings; k++) for (let i = 0; i < sectors; i++) {
      let sum = 0;
      for (let d = -wide; d <= wide; d++) sum += radii[((i + d + sectors) % sectors) * (rings + 1) + k];
      even[i * (rings + 1) + k] = sum / (2 * wide + 1);
    }
    radii.set(even);
  }

  const positions = new Float32Array((sectors + 1) * (rings + 1) * 3);
  const uvs = new Float32Array((sectors + 1) * (rings + 1) * 2);
  const index = new Uint32Array(sectors * rings * 6);
  for (let j = 0, k = 0; j <= rings; j++) {
    for (let i = 0; i <= sectors; i++, k++) {
      const v = radii[(i % sectors) * (rings + 1) + j], r = R0 + (R1 - R0) * v;
      const u = i / sectors, a = (u - 0.5) * Math.PI * 2;
      positions[3 * k] = Math.sin(a) * r;
      positions[3 * k + 2] = -Math.cos(a) * r;
      uvs[2 * k] = u;
      uvs[2 * k + 1] = v;
    }
  }
  for (let j = 0, k = 0; j < rings; j++) {
    for (let i = 0; i < sectors; i++) {
      const a = j * (sectors + 1) + i, b = a + sectors + 1;
      index[k++] = a; index[k++] = a + 1; index[k++] = b;
      index[k++] = b; index[k++] = a + 1; index[k++] = b + 1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export function createMountains(renderer, { lowPower = false } = {}) {
  const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
  const heights = decodeRanges(unzlibSync(bytes));
  const carved = new THREE.DataTexture(heights, RANGES.width, RANGES.height, THREE.RedFormat, THREE.FloatType);
  carved.needsUpdate = true;

  const w = lowPower ? 2048 : 4096, h = lowPower ? 512 : 1024;
  const map = (width, height, type, extra) => new THREE.WebGLRenderTarget(width, height, {
    type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...extra,
  });
  const soft = {
    wrapS: THREE.RepeatWrapping, generateMipmaps: true, anisotropy: lowPower ? 1 : 8,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  };
  const raw = map(w, h, THREE.FloatType);
  const relief = map(w, h, THREE.HalfFloatType, soft);
  const cover = map(w / 2, h / 2, THREE.UnsignedByteType, soft);
  const bake = new FullScreenQuad();
  const stage = (fragmentShader, uniforms, target) => {
    bake.material = new THREE.ShaderMaterial({ uniforms, vertexShader: quadVert, fragmentShader, depthTest: false });
    renderer.setRenderTarget(target);
    bake.render(renderer);
    bake.material.dispose();
  };
  stage(heightFrag, { uBase: { value: carved } }, raw);
  stage(reliefFrag, { uHeight: { value: raw.texture }, uSize: { value: new THREE.Vector2(w, h) } }, relief);
  stage(coverFrag, { uBase: { value: carved } }, cover);
  renderer.setRenderTarget(null);
  raw.dispose();
  carved.dispose();
  bake.dispose();

  const mesh = new THREE.Mesh(
    ringGeometry(heights, lowPower ? 768 : 1536, lowPower ? 64 : 118),
    new THREE.ShaderMaterial({
      uniforms: { ...U, uRelief: { value: relief.texture }, uCover: { value: cover.texture } },
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
    })
  );
  mesh.name = 'Tide • far ranges';
  mesh.frustumCulled = false;
  return mesh;
}
