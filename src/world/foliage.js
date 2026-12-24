import * as THREE from 'three';
import { canopy, meadow, PINE, SAKURA, LEAF, AJISAI } from './botany.js';
import { createGrassField } from './grassField.js';
import { onLayers, SHADOW, MIRROR } from '../render/layers.js';
import { coastalCraft, memoryFigure, obstacleField } from './coastalCraft.js';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import {
  crest, HERO_PINES, FIGURE_POS, GARDEN_POS, HOUSE_POS, PATH_SAMPLES,
  PIER_POS, BENCH_POS, LANTERN_POSITIONS,
  terrainHeight, terrainNormal, coastHeight, shoreZ, BEACH_X_MAX, pathInfo, clamp, smoothstep,
} from './terrain.js';
import { waveHeightAt } from '../scene/ocean.js';
import { nearGarden } from './lagoon.js';
import { createBarkTexture, createCedarWoodTexture, createTerrainDetailTexture } from './textures.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Merge indexed BufferGeometries sharing position/normal/uv (+ optional float aRank)
function mergeGeos(list) {
  let vCount = 0;
  let iCount = 0;
  const hasRank = list.length > 0 && list[0].attributes.aRank;
  for (const g of list) {
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const rank = hasRank ? new Float32Array(vCount) : null;
  const idx = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  for (const g of list) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const t = g.attributes.uv;
    pos.set(p.array, vo * 3);
    nrm.set(n.array, vo * 3);
    if (t) uv.set(t.array, vo * 2);
    if (hasRank) rank.set(g.attributes.aRank.array, vo);
    if (g.index) {
      const a = g.index.array;
      for (let k = 0; k < a.length; k++) idx[io + k] = a[k] + vo;
      io += a.length;
    } else {
      for (let k = 0; k < p.count; k++) idx[io + k] = vo + k;
      io += p.count;
    }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (hasRank) out.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// Tapered 3D organic branch tube with proper bark UV tiling & root flare
function taperedTube(curve, segs, rStart, rEnd, radialSegs = 8, rankVal = null, uvLen = 3.0) {
  const frames = curve.computeFrenetFrames(segs, false);
  const ring = radialSegs + 1;
  const vCount = (segs + 1) * ring;
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const idx = [];
  const pt = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, pt);
    const flare = t < 0.16 ? 1 + Math.pow(1 - t / 0.16, 2) * 0.48 : 1;
    const rad = (rStart + (rEnd - rStart) * Math.pow(t, 0.85)) * flare;
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Slight organic bark lobe fluting near base
      const flute = 1 + (t < 0.35 ? (1 - t / 0.35) * 0.08 * Math.sin(a * 5) : 0);
      n.set(ca * N.x + sa * B.x, ca * N.y + sa * B.y, ca * N.z + sa * B.z).normalize();
      const k = i * ring + j;
      pos[k * 3] = pt.x + n.x * rad * flute;
      pos[k * 3 + 1] = pt.y + n.y * rad * flute;
      pos[k * 3 + 2] = pt.z + n.z * rad * flute;
      nrm[k * 3] = n.x;
      nrm[k * 3 + 1] = n.y;
      nrm[k * 3 + 2] = n.z;
      uv[k * 2] = (j / radialSegs) * 2.0;
      uv[k * 2 + 1] = t * uvLen;
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ring + j;
      const b = (i + 1) * ring + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (rankVal !== null) {
    const rk = new Float32Array(vCount);
    rk.fill(rankVal);
    g.setAttribute('aRank', new THREE.BufferAttribute(rk, 1));
  }
  g.setIndex(idx);
  return g;
}

const barkVert = /* glsl */ `
${COMMON_UNIFORMS}
attribute float aRank;
uniform float uPines;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vVis;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float sway = uWind * 0.055 * sin(uTime * 1.15 + wp.x * 0.12 + wp.z * 0.1);
  wp.x += sway * clamp(uv.y * 0.35, 0.0, 1.8);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vVis = aRank <= uPines ? 1.0 : 0.0;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const barkFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform sampler2D uBarkMap;
uniform vec3 uBarkTint;
uniform float uUsePineMask, uDarkenSilhouette;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vVis;
void main(){
  if (uUsePineMask > 0.5 && vVis < 0.5) discard;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);

  // Sample high-res plated bark texture + bump normal perturbation
  vec3 tex = texture2D(uBarkMap, vUv).rgb;
  float hX = texture2D(uBarkMap, vUv + vec2(0.01, 0.0)).r;
  float hY = texture2D(uBarkMap, vUv + vec2(0.0, 0.01)).r;
  N = normalize(N + vec3((tex.r - hX) * 1.8, (tex.r - hY) * 1.2, (tex.r - hX) * 1.4));

  vec3 albedo = tex * uBarkTint;
  // Mossy cushions near root bases & north-facing sides
  float moss = smoothstep(0.52, 0.84, fbm3(vWorld.xz * 0.8 + vWorld.y * 0.35)) * smoothstep(0.05, 0.78, N.y);
  albedo = mix(albedo, vec3(0.13, 0.21, 0.11), moss * 0.38);
  // Keep cover-hill pine trunks cohesive in silhouette at night while still textured up close
  float camD = length(cameraPosition - vWorld);
  albedo = mix(albedo, mix(uLand * 1.1, albedo * 0.55, 0.45), uDarkenSilhouette * smoothstep(8.0, 45.0, camD));
  albedo = mix(albedo, vec3(0.84, 0.88, 0.92), uSnow * smoothstep(0.45, 0.88, N.y) * 0.72);

  vec3 col = painterlyLight(albedo, N, V, 0.84, 0.0, 0.65 + 0.35 * tex.r);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const grassVert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
uniform vec3 uEye;
attribute vec4 aP;  // xyz root, w seed
attribute vec2 aAH; // x: yaw angle, y: height
varying float vH;
varying vec3 vWorld;
varying float vSeed;
void main(){
  float h = uv.y; // 0..1 along blade height
  float c = cos(aAH.x), s = sin(aAH.x);
  vec3 local = vec3(
    position.x * c - position.z * s,
    position.y * aAH.y * (1.0 - 0.22 * uSnow),
    position.x * s + position.z * c
  ) * (0.8 + aP.w * 0.45) * smoothstep(0.5, 4.0, distance(aP.xyz, uEye));

  vec2 w = windAt(aP.xz);
  float windForce = 1.25 * w.x + 0.16 * w.y;
  float lean = (0.16 + aP.w * 0.24) + windForce;
  vec3 p = aP.xyz + local;
  p.y -= local.y * h * 0.10 * clamp(windForce, 0.0, 1.2);
  p.x += h * h * lean * 0.42 * aAH.y;
  p.z += h * h * (lean * 0.16 + sin(aP.w * 19.0) * 0.14) * aAH.y;

  vH = h;
  vWorld = p;
  vSeed = aP.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const grassFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
varying float vH;
varying vec3 vWorld;
varying float vSeed;
void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 base = vec3(0.055, 0.105, 0.042);
  vec3 mid = mix(vec3(0.18, 0.29, 0.10), vec3(0.26, 0.34, 0.12), vSeed);
  vec3 tip = mix(vec3(0.36, 0.48, 0.17), vec3(0.62, 0.53, 0.24), vSeed * 0.72);
  vec3 albedo = mix(base, mid, smoothstep(0.0, 0.5, vH));
  albedo = mix(albedo, tip, smoothstep(0.45, 1.0, vH));
  albedo = mix(albedo, vec3(0.86, 0.89, 0.94), uSnow * vH * 0.78);
  vec3 N = normalize(vec3(0.14 * sin(vSeed * 20.0), 1.0, 0.14 * cos(vSeed * 20.0)));
  vec3 col = painterlyLight(albedo, N, V, 0.74, 0.95 * vH, 0.48 + 0.52 * vH);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Sculpted Coastal Granite Boulders & Carved Stone Lantern Shader (uses detail map G/B!)
const stdVert = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const rockFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform sampler2D uDetailMap;
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 rUv = vec2(vWorld.x * 0.24 + vWorld.z * 0.18, vWorld.y * 0.28 + vWorld.z * 0.12);
  float cr = texture2D(uDetailMap, rUv).g;
  float crX = texture2D(uDetailMap, rUv + vec2(0.008, 0.0)).g;
  float crY = texture2D(uDetailMap, rUv + vec2(0.0, 0.008)).g;
  float mossTex = texture2D(uDetailMap, vWorld.xz * 0.35).b;

  N = normalize(N + vec3((cr - crX) * 2.2, (cr - crY) * 1.4, (cr - crX) * 1.8));
  vec3 rock = mix(vec3(0.075, 0.09, 0.10), vec3(0.26, 0.275, 0.28), cr * 0.75 + mossTex * 0.25);
  // Velvety green moss on upper rock faces
  rock = mix(rock, vec3(0.13, 0.22, 0.10), smoothstep(0.52, 0.86, N.y) * smoothstep(0.38, 0.76, mossTex) * smoothstep(1.2, 3.5, vWorld.y) * 0.75);
  float wet = smoothstep(2.3, 0.15, vWorld.y);
  rock *= mix(1.0, 0.38, wet);
  rock = mix(rock, vec3(0.84, 0.88, 0.93), uSnow * smoothstep(0.42, 0.85, N.y) * smoothstep(1.1, 2.8, vWorld.y) * 0.85);

  vec3 col = painterlyLight(rock, N, V, mix(0.84, 0.22, wet), 0.0, 0.58 + 0.42 * cr);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Weathered Cedar Timber Shader (for Pier, Rowboat, Lookout Bench & Rope Posts)
const timberFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform sampler2D uWoodMap;
uniform vec3 uTint;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 tex = texture2D(uWoodMap, vUv).rgb;
  vec3 albedo = tex * uTint;
  // Dark wet barnacle/sea-spray stain near sea level
  float wet = smoothstep(1.4, 0.05, vWorld.y);
  albedo *= mix(1.0, 0.42, wet);
  albedo = mix(albedo, vec3(0.85, 0.88, 0.93), uSnow * smoothstep(0.48, 0.88, N.y) * smoothstep(0.8, 1.8, vWorld.y) * 0.82);
  vec3 col = painterlyLight(albedo, N, V, mix(0.76, 0.24, wet), 0.0, 0.88);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const lanternCoreFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld;
varying vec2 vUv;
void main(){
  float flicker = 0.9 + 0.1 * sin(uTime * 5.0 + vWorld.x * 2.5) * sin(uTime * 3.2 + vWorld.z * 2.0);
  // Delicate wooden lattice bars on the fire-box paper window
  float frame = smoothstep(0.06, 0.1, abs(fract(vUv.x * 6.0) - 0.5)) * smoothstep(0.06, 0.1, abs(vUv.y - 0.5));
  vec3 warm = mix(vec3(0.18, 0.14, 0.1), vec3(1.65, 1.08, 0.52) * flicker, frame);
  gl_FragColor = vec4(applyFog(warm, vWorld), 1.0);
}
`;

// Each sedge blade folds along a raised midrib, ending at a single tip.
function buildGrassTuftGeometry() {
  const pos = [], uv = [], idx = [];
  for (const [a, h, w] of [[.21, 1, .039], [2.38, .78, .036], [4.32, .86, .030]]) {
    const c = Math.cos(a), s = Math.sin(a);
    const i = pos.length / 3;
    const pt = (x, y, z, u) => {
      pos.push(x*c - z*s, y*h, x*s + z*c);
      uv.push(u, y);
    };
    pt(-w, 0, 0, 0); pt(w, 0, 0, 1);
    pt(0, .41, .069, .5); pt(.02, 1, .20, .5);
    idx.push(i, i+2, i+1, i, i+3, i+2, i+1, i+2, i+3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function makeRockGeometry(seed, radiusX, radiusY, radiusZ) {
  const r = rng(seed);
  const g = new THREE.IcosahedronGeometry(1, 3);
  const pos = g.attributes.position;
  const ox = r() * 10, oy = r() * 10, oz = r() * 10;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Angular chiselled granite planes + organic erosion
    const n = Math.sin(x * 2.5 + ox) * Math.cos(y * 2.3 + oy) * Math.sin(z * 2.7 + oz) * 0.24
            + Math.sin(x * 5.6 - oz) * Math.cos(z * 5.2 + ox) * 0.085;
    const facet = Math.round((x * 0.6 + y * 0.8) * 3.0) * 0.04;
    const f = 1 + n + facet;
    if (y > 0.32) y = 0.32 + (y - 0.32) * 0.62;
    pos.setXYZ(i, x * f * radiusX, y * f * radiusY, z * f * radiusZ);
  }
  g.computeVertexNormals();
  return g;
}

export function createFoliage({ lowPower = false } = {}) {
  const group = new THREE.Group();
  const obstacles = obstacleField();
  const barkTex = createBarkTexture();
  const woodTex = createCedarWoodTexture();
  const detailTex = createTerrainDetailTexture();

  // =========================================================================
  // 1. SCULPTED 3D JAPANESE BLACK PINES (KURO-MATSU) WITH PLATED BARK & ROOTS
  // =========================================================================
  const rPine = rng(1993);
  const pinePlacements = [];
  let u = 0.08;
  while (u < 0.96) {
    if (u > 0.31 && u < 0.40) {
      u += 0.03;
      continue;
    }
    const nearHero = HERO_PINES.some((h) => Math.abs(h.u - u) < 0.035);
    if (!nearHero) {
      const c = crest(u);
      const zOff = 0.5 + (rPine() - 0.5) * 1.4;
      const y = terrainHeight(c.x, c.z + zOff);
      pinePlacements.push({ pos: [c.x, y - 0.3, c.z + zOff], scale: 4.6 + rPine() * 3.8 + u * 2.8, hero: false });
    }
    u += 0.038 + rPine() * 0.068;
  }
  for (const h of HERO_PINES) {
    const c = crest(h.u);
    pinePlacements.push({ pos: [c.x, terrainHeight(c.x, c.z + 0.6) - 0.3, c.z + 0.6], scale: h.scale, hero: true });
  }
  for (let i = 0; i < 24; i++) {
    const px = -12 + rPine() * 115;
    const pz = 22 + rPine() * 78;
    const hd = Math.hypot(px - HOUSE_POS.x, pz - HOUSE_POS.z);
    const pi = pathInfo(px, pz, true);
    if (hd < 15 || pi.dist < 5.5 || Math.hypot(px - 0, pz - 64) < 18) continue;
    if (coastHeight(px, pz) < 4) continue;
    const py = terrainHeight(px, pz);
    pinePlacements.push({ pos: [px, py - 0.3, pz], scale: 6.4 + rPine() * 5.2, hero: false });
  }

  const loneIdx = Math.floor(pinePlacements.length * 0.38);
  const allPineWood = [], allPinePads = [];

  pinePlacements.forEach((p, idx) => {
    const rank = idx === loneIdx ? 0 : 0.1 + rPine() * 0.88;
    const H = p.scale;
    // The lagoon was opened later: where it runs, the pine is drawn from the
    // same seeds and left out, so that the cover ridge keeps its silhouette.
    const felled = nearGarden(p.pos[0], p.pos[2]) || pathInfo(p.pos[0], p.pos[2]).dist < 3.2;
    const pineWoodGeos = felled ? [] : allPineWood, pinePads = felled ? [] : allPinePads;
    const base = new THREE.Vector3(...p.pos);
    const leanX = (rPine() - 0.58) * H * 0.25;
    const leanZ = (rPine() - 0.5) * H * 0.14;
    const trunkPts = [
      base,
      base.clone().add(new THREE.Vector3(leanX * 0.32, H * 0.28, leanZ * 0.3)),
      base.clone().add(new THREE.Vector3(leanX * 0.76 + (rPine() - 0.5) * H * 0.12, H * 0.62, leanZ * 0.7)),
      base.clone().add(new THREE.Vector3(leanX, H * 0.88, leanZ)),
    ];
    if (!felled) obstacles.add(trunkPts[1].x, trunkPts[1].z, base.y, base.y + H, H * .052, rank);
    const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
    pineWoodGeos.push(taperedTube(trunkCurve, 10, H * 0.048, H * 0.012, 7, rank, 4.0));

    // Exposed gnarled surface roots on larger coastal pines
    if (H > 7.2) {
      for (let r = 0; r < 3; r++) {
        const ra = (r / 3) * Math.PI * 2 + rPine();
        const rc = new THREE.CatmullRomCurve3([
          base.clone().add(new THREE.Vector3(Math.cos(ra) * H * 0.025, H * 0.08, Math.sin(ra) * H * 0.025)),
          base.clone().add(new THREE.Vector3(Math.cos(ra) * H * 0.12, H * 0.02, Math.sin(ra) * H * 0.12)),
          base.clone().add(new THREE.Vector3(Math.cos(ra) * H * 0.20, -H * 0.05, Math.sin(ra) * H * 0.20)),
        ]);
        pineWoodGeos.push(taperedTube(rc, 4, H * 0.024, H * 0.007, 5, rank, 1.2));
      }
    }

    const crownCenter = trunkPts[2].clone().lerp(trunkPts[3], 0.55);
    const crownSpec = [crownCenter.x, crownCenter.y, crownCenter.z, H * 0.42];
    const numBranches = 6 + Math.floor(rPine() * 3);

    for (let b = 0; b < numBranches; b++) {
      const frac = 0.42 + (b / numBranches) * 0.52;
      const bStart = trunkCurve.getPointAt(clamp(frac, 0.35, 0.96));
      const ang = b * 2.39996 + rPine() * 0.65;
      const bLen = H * (0.30 + rPine() * 0.22) * (1.18 - frac * 0.46);
      const bEnd = bStart.clone().add(new THREE.Vector3(Math.cos(ang) * bLen, bLen * (0.12 + rPine() * 0.16), Math.sin(ang) * bLen));
      const bMid = bStart.clone().lerp(bEnd, 0.52).add(new THREE.Vector3(0, bLen * 0.15, 0));
      pineWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([bStart, bMid, bEnd]), 5, H * 0.02 * (1.1 - frac * 0.4), H * 0.006, 5, rank, 2.0));

      const padCount = 4 + Math.floor(rPine() * 3);
      for (let k = 0; k < padCount; k++) {
        const off = new THREE.Vector3((rPine() - 0.5) * bLen * 0.85, (rPine() - 0.3) * bLen * 0.22, (rPine() - 0.5) * bLen * 0.85);
        const pp = bEnd.clone().add(off);
        if (off.length() > H * .072) {
          const fork = bEnd.clone().lerp(pp,.5);
          fork.y -= H * .018;
          pineWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([bEnd, fork, pp]), 2, .048, .014, 4, rank, .65));
        }
        const g = 0.86 + rPine() * 0.22;
        pinePads.push({
          pos: pp.toArray(),
          scale: H * (0.24 + rPine() * 0.12),
          seed: rPine(),
          variant: Math.floor(rPine() * 2),
          rank,
          crown: crownSpec,
          tint: [g * 0.94, g, g * 0.96],
        });
      }
    }
    for (let k = 0; k < 6; k++) {
      const pp = trunkPts[3].clone().add(new THREE.Vector3((rPine() - 0.5) * H * 0.32, (rPine() - 0.2) * H * 0.12, (rPine() - 0.5) * H * 0.32));
      const g = 0.9 + rPine() * 0.18;
      pinePads.push({
        pos: pp.toArray(),
        scale: H * (0.25 + rPine() * 0.12),
        seed: rPine(),
        variant: Math.floor(rPine() * 2),
        rank,
        crown: crownSpec,
        tint: [g * 0.94, g, g * 0.96],
      });
    }
  });

  // Leave the cover ridge alone. Small, irregular windbreaks on the two
  // capes and the far rim frame the return walk without filling every meadow.
  // Their branches share the existing trunk batch, and use the light fan mesh.
  const groves = [
    [-247, 96, 6], [-211, 139, 9], [-183, 92, 5], [-156, 164, 7],
    [-104, 161, 5], [-46, 178, 7], [3, 167, 6], [56, 145, 6],
    [115, 128, 8],
  ];
  const farPads = [], farBases = [], rGrove = rng(1967);
  for (const [cx, cz, count] of groves) {
    let n = 0;
    for (let i = 0; i < count * 4 && n < count; i++) {
      const a = rGrove() * Math.PI * 2, radius = Math.sqrt(rGrove());
      const x = cx + 19 * radius * Math.cos(a), z = cz + 11 * radius * Math.sin(a);
      const y = terrainHeight(x,z);
      if (y < 4 || terrainNormal(x,z).y < .77 || pathInfo(x,z).dist < 5) continue;
      if (farBases.some((p) => Math.hypot(p.x - x, p.z - z) < 4.4)) continue;
      n++;
      const h = 4.2 + 5.4 * rGrove(), rank = .12 + .68 * rGrove();
      const base = new THREE.Vector3(x, y - .28, z);
      const tip = new THREE.Vector3(x - h * .16, y + h, z + .34);
      const elbow = base.clone().lerp(tip,.49);
      elbow.x += .48;
      const stem = new THREE.CatmullRomCurve3([base, elbow, tip]);
      allPineWood.push(taperedTube(stem, 5, .042*h, .009*h, 5, rank));
      farBases.push(base);
      obstacles.add(x, z, base.y, tip.y, .052*h, rank);
      const crown = [tip.x, tip.y - h * .22, tip.z, h * .45];
      for (let b = 0; b < 5; b++) {
        const az = a + b * 2.4, len = h * (.34 - .052 * b);
        const origin = stem.getPointAt(.5 + b * .105);
        const end = origin.clone().add(new THREE.Vector3(Math.sin(az)*len, len*.32, Math.cos(az)*len));
        allPineWood.push(taperedTube(new THREE.CatmullRomCurve3([origin,end]), 2, .013*h, .043, 4, rank));
        farPads.push({ pos:end.toArray(), scale:h*(.39 + .16*rGrove()), seed:rGrove(), crown, rank, tint:[.89,.92,.95] });
      }
      farPads.push({ pos:tip.toArray(), scale:h*.46, seed:rGrove(), crown, rank, tint:[.98,1,.94] });
    }
  }
  if (farPads.length) {
    const forest = canopy(farPads, PINE, true);
    forest.name = 'Cape groves';
    group.add(forest);
  }

  const pineBarkMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uBarkMap: { value: barkTex }, uBarkTint: { value: new THREE.Color('#8e735c') }, uUsePineMask: { value: 1 }, uDarkenSilhouette: { value: 0.65 } },
    vertexShader: barkVert,
    fragmentShader: barkFrag,
  });
  const pineTrunksMesh = new THREE.Mesh(mergeGeos(allPineWood), pineBarkMat);
  group.add(pineTrunksMesh);
  group.add(canopy(allPinePads, PINE, lowPower));

  // =========================================================================
  // 2. GRAND GARDEN TREE & INTERACTIVE WOODEN SWING
  // =========================================================================
  const rTree = rng(2025);
  const gY = terrainHeight(GARDEN_POS.x, GARDEN_POS.z);
  const tBase = new THREE.Vector3(GARDEN_POS.x, gY - 0.4, GARDEN_POS.z);
  const gardenWoodGeos = [];
  obstacles.add(tBase.x + .2, tBase.z, tBase.y, gY + 8, .99);
  const mainTrunk = new THREE.CatmullRomCurve3([
    tBase,
    tBase.clone().add(new THREE.Vector3(0.42, 2.8, 0.16)),
    tBase.clone().add(new THREE.Vector3(-0.26, 5.8, -0.2)),
    tBase.clone().add(new THREE.Vector3(0.32, 9.2, 0.0)),
  ]);
  gardenWoodGeos.push(taperedTube(mainTrunk, 18, 0.96, 0.36, 12, 0, 5.0));

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const rCurve = new THREE.CatmullRomCurve3([
      tBase.clone().add(new THREE.Vector3(Math.cos(a) * 0.48, 1.35, Math.sin(a) * 1.35 * 0.35)),
      tBase.clone().add(new THREE.Vector3(Math.cos(a) * 1.55, 0.42, Math.sin(a) * 1.55)),
      tBase.clone().add(new THREE.Vector3(Math.cos(a) * 2.75, -0.35, Math.sin(a) * 2.75)),
    ]);
    gardenWoodGeos.push(taperedTube(rCurve, 7, 0.34, 0.08, 7, 0, 2.0));
  }

  const SWING_OFFSET = new THREE.Vector3(4.8, 6.4, -1.6);
  const swingAnchor = new THREE.Vector3(GARDEN_POS.x + SWING_OFFSET.x, gY + SWING_OFFSET.y, GARDEN_POS.z + SWING_OFFSET.z);
  const boughs = [
    [SWING_OFFSET.x + 1.5, SWING_OFFSET.y + 0.3, SWING_OFFSET.z - 0.4],
    [-5.5, 8.2, 1.2], [3.6, 10.0, -4.5], [-3.5, 10.8, -3.8],
    [5.8, 9.6, 2.4], [-1.2, 12.4, 3.2], [1.2, 13.2, -1.2], [-5.8, 10.2, -2.2],
  ];
  const crownCenters = [];
  boughs.forEach(([dx, dy, dz], i) => {
    const startT = i === 0 ? 0.56 : 0.52 + rTree() * 0.35;
    const s = mainTrunk.getPointAt(startT);
    const e = new THREE.Vector3(GARDEN_POS.x + dx, gY + dy, GARDEN_POS.z + dz);
    const mid = s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, i === 0 ? 0.45 : 1.15, 0));
    // The live bough goes through both hangers. Do not leave the ropes
    // attached to an approximate Bézier midpoint several centimetres away.
    const joints = [s, mid];
    if (!i) {
      for (const x of [-.42,.42]) joints.push(swingAnchor.clone().add(new THREE.Vector3(x * Math.cos(.25), .06, -x * Math.sin(.25))));
    }
    joints.push(e);
    gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3(joints), i ? 10 : 18, i === 0 ? 0.30 : 0.25, 0.075, 8, 0, 3.0));
    if (i > 0) crownCenters.push(e);
  });
  crownCenters.push(
    new THREE.Vector3(GARDEN_POS.x, gY + 12.4, GARDEN_POS.z),
    new THREE.Vector3(GARDEN_POS.x + 2.4, gY + 10.5, GARDEN_POS.z - 1.2),
    new THREE.Vector3(GARDEN_POS.x + 3.8, gY + 8.6, GARDEN_POS.z - 1.4)
  );

  const oakBarkMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uBarkMap: { value: barkTex }, uBarkTint: { value: new THREE.Color('#a68b71') }, uUsePineMask: { value: 0 }, uDarkenSilhouette: { value: 0.1 } },
    vertexShader: barkVert,
    fragmentShader: barkFrag,
  });

  // The upper canopy continues above the main stem.
  for (const c of crownCenters.slice(-3)) {
    const base = mainTrunk.getPointAt(.86);
    gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([base, base.clone().lerp(c, .52), c]), 6, .156, .058, 6, 0, 2));
  }
  const gardenLeaves = [];
  const gardenCrownSpec = [GARDEN_POS.x, gY + 10.2, GARDEN_POS.z, 7.2];
  for (const c of crownCenters) {
    for (let k = 0; k < (lowPower ? 72 : 112); k++) {
      const v = new THREE.Vector3(rTree() - 0.5, rTree() - 0.5, rTree() - 0.5).normalize().multiplyScalar(Math.cbrt(rTree()) * 3.8);
      v.y *= 0.74;
      const p = c.clone().add(v);
      const g = 0.86 + rTree() * 0.28;
      if (k % 7 === 0) {
        const fork = c.clone().lerp(p, .58);
        fork.y -= .28;
        gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([c, fork, p]), 3, .082, .026, 4, 0, .7));
      }
      gardenLeaves.push({
        pos: p.toArray(),
        scale: 1.6 + rTree() * 1.35,
        seed: rTree(),
        variant: Math.floor(rTree() * 2),
        crown: gardenCrownSpec,
        tint: [g, g * (0.86 + 0.16 * rTree()), g * (0.93 + 0.08 * rTree())],
      });
    }
  }

  // Timber material for swing, pier, rowboat, lookout bench & fence posts
  const timberMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uWoodMap: { value: woodTex }, uTint: { value: new THREE.Color('#9c846c') } },
    vertexShader: stdVert,
    fragmentShader: timberFrag,
  });
  const darkTimberMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uWoodMap: { value: woodTex }, uTint: { value: new THREE.Color('#69533f') } },
    vertexShader: stdVert,
    fragmentShader: timberFrag,
  });

  // Empty wooden swing with rope knots & iron rings
  const swingGroup = new THREE.Group();
  swingGroup.position.copy(swingAnchor);
  const swingLen = Math.max(3.6, swingAnchor.y - terrainHeight(swingAnchor.x, swingAnchor.z) - 0.95);
  for (const sx of [-0.42, 0.42]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, swingLen + .12, 6), timberMat);
    rope.position.set(sx, -swingLen / 2, 0);
    const knot = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.023, 6, 10), darkTimberMat);
    knot.position.set(sx, -0.05, 0);
    swingGroup.add(rope, knot);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.075, 0.36), darkTimberMat);
  seat.position.set(0, -swingLen, 0);
  swingGroup.add(seat);
  swingGroup.rotation.order = "YXZ";
  swingGroup.rotation.y = 0.25;
  group.add(swingGroup);

  const swingState = { angle: 0.08, vel: 0 };
  const swingSeatWorld = new THREE.Vector3(swingAnchor.x, swingAnchor.y - swingLen, swingAnchor.z);

  // =========================================================================
  // 3. WALKABLE TIMBER COASTAL PIER, MOORED ROWBOAT & LOOKOUT BENCH
  // =========================================================================
  // Pier extending seaward (-z) from (PIER_POS.x, PIER_POS.z + 5) to (PIER_POS.x, PIER_POS.z - 16)
  const PIER_Z0 = PIER_POS.z - 16.0;
  const PIER_Z1 = PIER_POS.z + 5.2;
  const PIER_Y = 1.48;
  const PIER_W = 2.5;
  const pierGeos = [];

  // Individual weathered cedar deck planks with gaps so moonlight glints below!
  for (let z = PIER_Z1; z >= PIER_Z0; z -= 0.34) {
    const g = new THREE.BoxGeometry(PIER_W + ((Math.sin(z * 7) * 0.05)), 0.075, 0.27);
    g.translate(PIER_POS.x, PIER_Y, z);
    pierGeos.push(g);
  }
  // Longitudinal stringer beams under deck
  for (const sx of [-0.95, 0.95]) {
    const g = new THREE.BoxGeometry(0.16, 0.22, PIER_Z1 - PIER_Z0);
    g.translate(PIER_POS.x + sx, PIER_Y - 0.14, (PIER_Z0 + PIER_Z1) / 2);
    pierGeos.push(g);
  }
  // Barnacle-stained timber pilings driven into the seabed + diagonal cross-braces + mooring bollards
  for (let z = PIER_Z1 - 0.8; z >= PIER_Z0 + 0.4; z -= 3.4) {
    for (const sx of [-1.08, 1.08]) {
      const bedY = terrainHeight(PIER_POS.x + sx, z) - 0.6;
      const postH = (PIER_Y + 0.68) - bedY;
      obstacles.add(PIER_POS.x + sx, z, bedY, PIER_Y + .68, .13);
      const p = new THREE.CylinderGeometry(0.12, 0.14, postH, 8);
      p.translate(PIER_POS.x + sx, bedY + postH / 2, z);
      pierGeos.push(p);
    }
    // Cross-brace
    const brace = new THREE.BoxGeometry(2.1, 0.09, 0.09);
    brace.rotateZ(0.32);
    brace.translate(PIER_POS.x, PIER_Y - 0.65, z);
    pierGeos.push(brace);
  }
  // Entry ramp connecting beach sand smoothly up onto the pier deck
  const rampLen = 3.5;
  const beachJoinY = terrainHeight(PIER_POS.x, PIER_Z1 + rampLen);
  const rampAngle = Math.atan2(PIER_Y - beachJoinY, rampLen);
  const ramp = new THREE.BoxGeometry(PIER_W - 0.1, 0.09, Math.hypot(rampLen, PIER_Y - beachJoinY));
  ramp.rotateX(rampAngle);
  ramp.translate(PIER_POS.x, (PIER_Y + beachJoinY) / 2, PIER_Z1 + rampLen / 2);
  pierGeos.push(ramp);

  // Hanging lantern post at the seaward tip of the pier
  obstacles.add(PIER_POS.x - 1.05, PIER_Z0 + .45, PIER_Y, PIER_Y + 2.3, .08);
  const tipPost = new THREE.CylinderGeometry(0.065, 0.08, 2.3, 7);
  tipPost.translate(PIER_POS.x - 1.05, PIER_Y + 1.15, PIER_Z0 + 0.45);
  pierGeos.push(tipPost);
  const tipArm = new THREE.BoxGeometry(0.65, 0.07, 0.07);
  tipArm.translate(PIER_POS.x - 0.78, PIER_Y + 2.22, PIER_Z0 + 0.45);
  pierGeos.push(tipArm);

  const coreMat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: stdVert, fragmentShader: lanternCoreFrag });
  const pierLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 6), coreMat);
  pierLantern.position.set(PIER_POS.x - 0.52, PIER_Y + 2.04, PIER_Z0 + 0.45);
  group.add(pierLantern);
  group.add(new THREE.Mesh(mergeGeos(pierGeos), timberMat));

  // Moored wooden Japanese coastal skiff / rowboat bobbing gently on the waves beside the pier!
  const boatGroup = new THREE.Group();
  const boatBaseX = PIER_POS.x + 4.4;
  const boatBaseZ = PIER_Z0 + 2.2;
  boatGroup.position.set(boatBaseX, 0.05, boatBaseZ);
  const boatGeos = [];
  // Sculpted wooden hull (curved gunwales, flat bottom, tapered bow & stern)
  const hullSegU = 18, hullSegV = 8;
  const hVerts = [], hUvs = [], hIdx = [];
  const gunwales = [[], []];
  for (let i = 0; i <= hullSegU; i++) {
    const u0 = i / hullSegU; // 0 = stern, 1 = pointed bow
    const z = (0.5 - u0) * 4.4;
    const beam = Math.sin(Math.pow(u0, 0.68) * Math.PI) * 0.92;
    const sheer = Math.pow(Math.abs(u0 - 0.45) * 2, 2) * 0.24;
    for (let j = 0; j <= hullSegV; j++) {
      const v0 = (j / hullSegV) * 2 - 1; // -1 left gunwale .. 0 keel .. +1 right gunwale
      const x = Math.sign(v0) * Math.pow(Math.abs(v0), 0.75) * beam;
      const y = Math.pow(Math.abs(v0), 1.7) * 0.58 + sheer - 0.14;
      hVerts.push(x, y, z);
      if (j === 0 || j === hullSegV) gunwales[j === 0 ? 0 : 1].push(new THREE.Vector3(x, y, z));
      hUvs.push(u0 * 2, (v0 + 1) * 0.5);
    }
  }
  for (let i = 0; i < hullSegU; i++) {
    for (let j = 0; j < hullSegV; j++) {
      const a = i * (hullSegV + 1) + j;
      const b = (i + 1) * (hullSegV + 1) + j;
      hIdx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hVerts, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hUvs, 2));
  hullGeo.setIndex(hIdx);
  hullGeo.computeVertexNormals();
  const hullMesh = new THREE.Mesh(hullGeo, new THREE.ShaderMaterial({
    uniforms: { ...U, uWoodMap: { value: woodTex }, uTint: { value: new THREE.Color('#7d6148') } },
    vertexShader: stdVert,
    fragmentShader: timberFrag,
    side: THREE.DoubleSide,
  }));
  boatGroup.add(hullMesh);
  const rails = gunwales.map((points) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 23, .049, 6));
  boatGroup.add(new THREE.Mesh(mergeGeos(rails), timberMat));

  // The hawser follows the port gunwale, not the sea surface. Reuse the
  // original tube and update only its 65 vertices, not a new mesh per frame.
  const mooring = new THREE.Vector3(PIER_POS.x + .98, PIER_Y + .16, PIER_Z0 + 2.6);
  const cleat = gunwales[0][7];
  const start = cleat.clone().add(boatGroup.position);
  const sag = mooring.clone().lerp(start, .5);
  sag.y -= .43;
  const line = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(mooring,sag,start), 12, .021, 4);
  const { position: ropePos, uv: ropeUV } = line.attributes;
  const origin = ropePos.clone();
  const offset = new THREE.Vector3();
  const hawser = new THREE.Mesh(line,timberMat);
  hawser.frustumCulled = false;
  group.add(hawser);

  // Thwart benches & resting oars inside the skiff + warm bow lantern
  for (const [bz, width] of [[-.64,.99],[.55,1.58]]) {
    const th = new THREE.BoxGeometry(width, 0.05, 0.25);
    th.translate(0, 0.30, bz);
    boatGeos.push(th);
  }
  for (const side of [-1, 1]) {
    const oar = new THREE.CylinderGeometry(0.022, 0.028, 2.8, 6);
    oar.rotateX(Math.PI / 2 + 0.05);
    oar.rotateZ(side * 0.08);
    oar.translate(side * 0.294, 0.38, 0.1);
    const blade = new THREE.BoxGeometry(.12, .045, .53).rotateX(.05);
    blade.translate(side * .294, .31, 1.49);
    boatGeos.push(oar, blade);
  }
  const bowPost = new THREE.CylinderGeometry(0.025, 0.03, 0.65, 6);
  bowPost.translate(0, 0.58, -1.85);
  boatGeos.push(bowPost);
  boatGroup.add(new THREE.Mesh(mergeGeos(boatGeos), darkTimberMat));

  const boatLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.19, 6), coreMat);
  boatLantern.position.set(0, 0.84, -1.85);
  boatGroup.add(boatLantern);
  group.add(boatGroup);

  // Pine Hill Lookout Bench (facing the cover sea view!)
  const benchGroup = new THREE.Group();
  benchGroup.position.set(BENCH_POS.x, BENCH_POS.y, BENCH_POS.z);
  benchGroup.rotation.y = BENCH_POS.rotY;
  const bGeos = [];
  for (const sx of [-.66, -.33, 0, .33, .66]) {
    obstacles.add(BENCH_POS.x + sx * Math.cos(BENCH_POS.rotY), BENCH_POS.z - sx * Math.sin(BENCH_POS.rotY),
      BENCH_POS.y - .4, BENCH_POS.y + .89, .26);
  }
  for (const sx of [-0.72, 0.72]) {
    const leg1 = new THREE.BoxGeometry(0.08, 0.46, 0.08); leg1.translate(sx, 0.22, -0.18);
    const leg2 = new THREE.BoxGeometry(0.08, 0.88, 0.08); leg2.rotateX(0.12); leg2.translate(sx, 0.42, 0.20);
    bGeos.push(leg1, leg2);
  }
  for (const sz of [-0.14, 0.02, 0.18]) {
    const slat = new THREE.BoxGeometry(1.75, 0.045, 0.13); slat.translate(0, 0.46, sz);
    bGeos.push(slat);
  }
  for (const sy of [0.66, 0.82]) {
    const back = new THREE.BoxGeometry(1.75, 0.11, 0.038); back.rotateX(0.12); back.translate(0, sy, 0.23);
    bGeos.push(back);
  }
  benchGroup.add(new THREE.Mesh(mergeGeos(bGeos), darkTimberMat));
  group.add(benchGroup);
  const benchSeatWorld = new THREE.Vector3(BENCH_POS.x, BENCH_POS.y + 0.92, BENCH_POS.z);

  // =========================================================================
  // 4. COASTAL SHRUBS, TELEGRAPH POLES, FENCES & CARVED STONE LANTERNS (TŌRŌ)
  // =========================================================================
  const rPath = rng(3030);
  const bushLeaves = [];
  const poleWoodGeos = [];
  const poleTops = [];
  const fenceTops = [];

  for (let i = 2; i < PATH_SAMPLES.length - 2; i++) {
    const [px, pz] = PATH_SAMPLES[i];
    const [nx, nz] = PATH_SAMPLES[Math.min(PATH_SAMPLES.length - 1, i + 1)];
    const tx = nx - px, tz = nz - pz;
    const tl = Math.hypot(tx, tz) || 1;
    const rx = -tz / tl, rz = tx / tl;

    // Volumetric painterly coastal shrubs
    for (const side of [-1, 1]) {
      if (rPath() < 0.58) {
        const d = 3.2 + rPath() * 6.5;
        const bx = px + rx * side * d;
        const bz = pz + rz * side * d;
        if (Math.hypot(bx - GARDEN_POS.x, bz - GARDEN_POS.z) < 12) continue;
        if (Math.hypot(bx - HOUSE_POS.x, bz - HOUSE_POS.z) < 12) continue;
        const by = terrainHeight(bx, bz);
        if (by < 2.2 || pathInfo(bx,bz).dist < 3.7) continue;
        const rad = .78 + rPath() * .86;
        const base = new THREE.Vector3(bx, by - .24, bz);
        const center = new THREE.Vector3(bx, by + rad * 0.49, bz);
        gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([base, center]), 2, .09, .055, 5, 0, .52));
        const shrubCrown = [center.x, center.y, center.z, rad * 1.15];
        // One bush in three is a hydrangea, blue on this acid, salty ground.
        const ajisai = rPath() < 0.36;
        const tufts = 7 + Math.floor(rPath() * 5);
        for (let k = 0; k < tufts; k++) {
          const v = new THREE.Vector3(rPath() - 0.5, (rPath() - 0.25) * 0.7, rPath() - 0.5).normalize().multiplyScalar(Math.cbrt(rPath()) * rad);
          const p = center.clone().add(v);
          const g = 0.78 + rPath() * 0.34;
          gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([base, center.clone().lerp(p,.5), p]), 3, .042, .012, 4, 0, .42));
          bushLeaves.push({
            pos: p.toArray(),
            scale: 1.18 + rPath() * 0.67,
            seed: rPath(),
            variant: 2,
            cell: ajisai ? AJISAI : LEAF,
            crown: shrubCrown,
            tint: [g * 0.92, g, g * 0.9],
          });
        }
      }
    }

    // Wooden coastal rope-posts along the scenic upper seaward curve of Michi
    if (i >= 16 && i <= 34 && i % 2 === 0) {
      const fx = px - rx * 2.15;
      const fz = pz - rz * 2.15;
      const fy = terrainHeight(fx, fz);
      obstacles.add(fx, fz, fy - .2, fy + .92, .08);
      const postCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(fx, fy - 0.2, fz),
        new THREE.Vector3(fx, fy + 0.92, fz),
      ]);
      poleWoodGeos.push(taperedTube(postCurve, 3, 0.075, 0.065, 6, 0, 1.0));
      fenceTops.push(new THREE.Vector3(fx, fy + 0.80, fz));
    }

    // Telegraph poles with insulators & crossbars
    if (i % 6 === 3 && i < PATH_SAMPLES.length - 4) {
      const dx = px + rx * 3.4;
      const dz = pz + rz * 3.4;
      const dy = terrainHeight(dx, dz);
      if (dy > 2.2) {
        obstacles.add(dx, dz, dy - .3, dy + 8.8, .152);
        const lean = (rPath() - 0.5) * 0.22;
        const pCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(dx, dy - 0.3, dz),
          new THREE.Vector3(dx + lean * 0.5, dy + 4.5, dz),
          new THREE.Vector3(dx + lean, dy + 8.8, dz),
        ]);
        poleWoodGeos.push(taperedTube(pCurve, 6, 0.145, 0.10, 7, 0, 4.0));
        const top = new THREE.Vector3(dx + lean, dy + 8.2, dz);
        const bar = new THREE.CatmullRomCurve3([
          top.clone().add(new THREE.Vector3(rx * -1.08, 0, rz * -1.08)),
          top.clone().add(new THREE.Vector3(rx * 1.08, 0, rz * 1.08)),
        ]);
        poleWoodGeos.push(taperedTube(bar, 2, 0.055, 0.055, 5, 0, 1.0));
        poleTops.push({ top, rx, rz });
      }
    }
  }

  group.add(new THREE.Mesh(mergeGeos(gardenWoodGeos), oakBarkMat));
  group.add(canopy(gardenLeaves, SAKURA, lowPower));
  group.add(canopy(bushLeaves, LEAF, lowPower));

  if (poleWoodGeos.length) {
    const poleMat = new THREE.ShaderMaterial({
      uniforms: { ...U, uBarkMap: { value: barkTex }, uBarkTint: { value: new THREE.Color('#7a6552') }, uUsePineMask: { value: 0 }, uDarkenSilhouette: { value: 0.15 } },
      vertexShader: barkVert,
      fragmentShader: barkFrag,
    });
    group.add(new THREE.Mesh(mergeGeos(poleWoodGeos), poleMat));

  }

  // Carved Japanese Stone Lanterns (Tōrō) at LANTERN_POSITIONS
  const stoneMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uDetailMap: { value: detailTex } },
    vertexShader: stdVert,
    fragmentShader: rockFrag,
  });
  coastalCraft(group, {
    wood: timberMat, dark: darkTimberMat, stone: stoneMat, paper: coreMat,
    merge: mergeGeos, obstacles, pierY: PIER_Y, pierStart: PIER_Z0, poleTops, fenceTops,
  });
  const lanternStoneGeos = [];
  const lanternCoreGeos = [];
  for (const [lx, ly, lz] of LANTERN_POSITIONS) {
    obstacles.add(lx, lz, ly - .35, ly + 1.81, .28);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const frame = new THREE.CylinderGeometry(.022, .022, .32, 5);
      frame.translate(lx + Math.sin(a) * .164, ly + 1.3, lz + Math.cos(a) * .164);
      lanternStoneGeos.push(frame);
    }
    const baseFoot = new THREE.CylinderGeometry(0.28, 0.36, 0.54, 6);
    baseFoot.translate(lx, ly - .18, lz);
    const shaft = new THREE.CylinderGeometry(0.11, 0.15, 0.95, 8);
    shaft.translate(lx, ly + 0.56, lz);
    const chudai = new THREE.CylinderGeometry(0.28, 0.18, 0.14, 6);
    chudai.translate(lx, ly + 1.08, lz);
    const core = new THREE.CylinderGeometry(0.16, 0.16, 0.30, 6);
    core.translate(lx, ly + 1.30, lz);
    const kasa = new THREE.ConeGeometry(0.46, 0.26, 6);
    kasa.translate(lx, ly + 1.56, lz);
    const hoju = new THREE.SphereGeometry(0.075, 8, 6);
    hoju.scale(1, 1.35, 1);
    hoju.translate(lx, ly + 1.74, lz);
    lanternStoneGeos.push(baseFoot, shaft, chudai, kasa, hoju);
    lanternCoreGeos.push(core);
  }
  group.add(new THREE.Mesh(mergeGeos(lanternStoneGeos), stoneMat));
  group.add(new THREE.Mesh(mergeGeos(lanternCoreGeos), coreMat));

  // =========================================================================
  // 5. SCULPTED COASTAL GRANITE BOULDERS & SEA ROCKS
  // =========================================================================
  const rRock = rng(4040);
  const rockGeos = [];
  const rockSpecs = [
    [-49, -6, 4.5, 2.8, 3.8], [-55, 6, 3.4, 2.1, 3.0], [-44, -18, 5.2, 3.5, 4.5],
    [-34, -22, 6.0, 3.6, 5.2], [-18, -16, 4.6, 2.8, 4.2], [6, -12, 5.8, 3.8, 4.8],
    [32, -8, 6.5, 4.2, 5.5], [-162, shoreZ(-162) - 4, 3.8, 2.2, 3.2], [-172, shoreZ(-172) + 2, 2.6, 1.5, 2.4],
    [-210, shoreZ(-210) - 8, 5.2, 3.0, 4.6],
  ];
  for (let i = 0; i < 32; i++) {
    const x = -195 + rRock() * 265;
    const z = shoreZ(x) - 10 + rRock() * 26;
    if (Math.abs(x - PIER_POS.x) < 18) continue;
    const s = 1.0 + rRock() * 2.4;
    rockSpecs.push([x, z, s * (0.9 + rRock() * 0.5), s * (0.55 + rRock() * 0.35), s * (0.85 + rRock() * 0.5)]);
  }
  rockSpecs.forEach(([x, z, rx, ry, rz], i) => {
    const g = makeRockGeometry(700 + i * 19, rx, ry, rz);
    const y = terrainHeight(x, z) + ry * 0.22;
    obstacles.add(x, z, y - ry, y + ry * .8, (rx + rz) * .445);
    g.rotateY(rRock() * Math.PI * 2);
    g.translate(x, y, z);
    rockGeos.push(g);
  });
  const rocksMesh = new THREE.Mesh(mergeGeos(rockGeos), stoneMat);
  rocksMesh.frustumCulled = false;
  group.add(rocksMesh);

  // =========================================================================
  // 6. FOLDED SEDGE BLADES
  // =========================================================================
  const rGrass = rng(5050);
  const NB = lowPower ? 7800 : 16400;
  const tuftGeo = buildGrassTuftGeometry();
  const bg = new THREE.InstancedBufferGeometry();
  bg.index = tuftGeo.index;
  bg.setAttribute('position', tuftGeo.attributes.position);
  bg.setAttribute('uv', tuftGeo.attributes.uv);
  const aP = new Float32Array(NB * 4);
  const aAH = new Float32Array(NB * 2);
  let placed = 0;
  let attempts = 0;
  while (placed < NB && attempts < NB * 3.5) {
    attempts++;
    let x, z;
    if (placed < NB * 0.48) {
      const a = rGrass() * Math.PI * 2;
      const d = Math.sqrt(rGrass()) * 60;
      x = GARDEN_POS.x + Math.cos(a) * d;
      z = GARDEN_POS.z + Math.sin(a) * d * 0.85;
    } else if (placed < NB * 0.72) {
      // Dense verge along both sides of Michi so the path feels lushly framed!
      const idx = Math.floor(rGrass() * PATH_SAMPLES.length);
      const [px, pz] = PATH_SAMPLES[idx];
      const a = rGrass() * Math.PI * 2;
      const d = 1.95 + rGrass() * 11.0;
      x = px + Math.cos(a) * d;
      z = pz + Math.sin(a) * d;
    } else if (placed > NB * .89 && farBases.length) {
      const p = farBases[Math.floor(rGrass() * farBases.length)];
      x = p.x + (rGrass() - .5) * 17;
      z = p.z + (rGrass() - .5) * 15;
    } else {
      x = -165 + rGrass() * 250;
      z = 8 + rGrass() * 150;
    }
    const y = terrainHeight(x, z);
    if (y < 2.1) continue;
    const pi = pathInfo(x, z);
    if (pi.dist < 1.8 || Math.hypot(x - swingAnchor.x, z - swingAnchor.z) < 2.55) continue;
    if (Math.hypot(x - HOUSE_POS.x, z - HOUSE_POS.z) < 7.6) continue;
    if (x < BEACH_X_MAX && z - shoreZ(x) < 17) continue;
    const n = terrainNormal(x, z);
    if (n.y < 0.76) continue;

    const inGarden = Math.hypot(x - GARDEN_POS.x, z - GARDEN_POS.z) < 42;
    const h = inGarden ? 0.30 + rGrass() * 0.44 : 0.34 + rGrass() * 0.56;
    aP.set([x, y - 0.04, z, rGrass()], placed * 4);
    aAH.set([rGrass() * Math.PI, h], placed * 2);
    placed++;
  }
  bg.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4));
  bg.setAttribute('aAH', new THREE.InstancedBufferAttribute(aAH, 2));
  bg.instanceCount = placed;
  const grassMesh = new THREE.Mesh(bg, new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: grassVert,
    fragmentShader: grassFrag,
    side: THREE.DoubleSide,
  }));
  grassMesh.frustumCulled = false;
  group.add(grassMesh);

  // =========================================================================
  // 7. 3D WILDFLOWERS & SILVERY-GOLD SUSUKI PAMPAS PLUMES
  // =========================================================================
  const rFl = rng(6060);
  const flowerList = [];
  // Wildflower drifts in the Garden
  for (let patch = 0; patch < 62; patch++) {
    const a = rFl() * Math.PI * 2;
    const d = Math.sqrt(rFl()) * 44;
    const cx = GARDEN_POS.x + Math.cos(a) * d;
    const cz = GARDEN_POS.z + Math.sin(a) * d * 0.85;
    const kind = Math.floor(rFl() * 4);
    const count = 24 + Math.floor(rFl() * 48);
    for (let k = 0; k < count; k++) {
      const ka = rFl() * Math.PI * 2, kd = Math.sqrt(rFl()) * (2.5 + rFl() * 5.0);
      const fx = cx + Math.cos(ka) * kd, fz = cz + Math.sin(ka) * kd;
      if (pathInfo(fx, fz).dist < 2.1 || Math.hypot(fx - swingAnchor.x, fz - swingAnchor.z) < 2.55) continue;
      const fy = terrainHeight(fx, fz);
      if (fy < 3.5) continue;
      flowerList.push([fx, fy - 0.04, fz, 0.65 + rFl() * 0.55, rFl(), rFl() < 0.82 ? kind : Math.floor(rFl() * 4), rFl() * Math.PI]);
    }
  }
  // Swaying silvery-gold Susuki pampas plumes (col = 4) along dunes, Michi & Pine Hill
  for (let i = 0; i < 1900; i++) {
    let sx, sz;
    if (i < 950) {
      const idx = Math.floor(rFl() * PATH_SAMPLES.length);
      const [px, pz] = PATH_SAMPLES[idx];
      const a = rFl() * Math.PI * 2, d = 2.4 + rFl() * 9.0;
      sx = px + Math.cos(a) * d;
      sz = pz + Math.sin(a) * d;
    } else {
      sx = -155 + rFl() * 215;
      sz = 16 + rFl() * 95;
    }
    const sy = terrainHeight(sx, sz);
    if (sy < 2.5 || pathInfo(sx, sz).dist < 2.2 || Math.hypot(sx - HOUSE_POS.x, sz - HOUSE_POS.z) < 8.5) continue;
    if (terrainNormal(sx, sz).y < 0.75 || Math.hypot(sx - swingAnchor.x, sz - swingAnchor.z) < 2.55) continue;
    flowerList.push([sx, sy - 0.05, sz, .81 + rFl() * .47, rFl(), 4, rFl() * Math.PI]);
  }

  const flowers = meadow(flowerList, lowPower);
  group.add(flowers);
  onLayers(group, SHADOW, MIRROR);
  // Blades and petals are too fine for either view; the swell hides them.
  for (const m of [grassMesh, ...flowers.children]) { m.layers.disable(SHADOW); m.layers.disable(MIRROR); }
  const field = createGrassField({ lowPower });
  group.add(field.group);

  // A lone, fully modelled silhouette for Gunjō.
  const figMesh = memoryFigure(mergeGeos);
  figMesh.position.set(...FIGURE_POS);
  group.add(figMesh);

  // Walkable wooden pier height query for player controller
  function getPierFloorHeight(x, z) {
    if (Math.abs(x - PIER_POS.x) > PIER_W / 2 + 0.1) return null;
    if (z >= PIER_Z0 - 0.1 && z <= PIER_Z1) return PIER_Y + 0.04;
    if (z > PIER_Z1 && z <= PIER_Z1 + rampLen) {
      const f = (z - PIER_Z1) / rampLen;
      return (PIER_Y + 0.04) * (1 - f) + beachJoinY * f;
    }
    return null;
  }

  return {
    group,
    swingPos: swingSeatWorld,
    benchPos: benchSeatWorld,
    getPierFloorHeight,
    resolveCollision: obstacles.resolveCollision,
    pushSwing(impulse = 0.75) {
      swingState.vel += impulse;
      swingState.vel = clamp(swingState.vel, -1.6, 1.6);
    },
    field,
    update(dt, mood, elapsed, cameraPos, isExplore) {
      if (cameraPos) field.update(cameraPos);
      if (cameraPos) {
        for (const patch of flowers.children) {
          patch.visible = patch.boundingSphere.distanceToPoint(cameraPos) < (lowPower ? 68 : 104);
        }
      }

      // Pendulum swing physics
      const windPush = (0.06 + mood.wind * 0.14) * Math.sin(elapsed * 0.95);
      const accel = -2.2 * swingState.angle - 0.36 * swingState.vel + windPush;
      swingState.vel += accel * dt;
      swingState.angle += swingState.vel * dt;
      swingGroup.rotation.x = swingState.angle;
      swingGroup.rotation.z = 0.025 * Math.sin(elapsed * 0.65) * (0.5 + mood.wind);

      swingSeatWorld.copy(seat.position).applyQuaternion(swingGroup.quaternion).add(swingAnchor);

      // Buoyant rowboat pitching & rolling with real ocean Gerstner waves!
      const wyC = waveHeightAt(boatBaseX, boatBaseZ);
      const wyF = waveHeightAt(boatBaseX, boatBaseZ - 1.8);
      const wyR = waveHeightAt(boatBaseX + 0.8, boatBaseZ);
      boatGroup.position.y = Math.max(-0.5, wyC) + 0.06;
      boatGroup.rotation.x = Math.atan2(wyF - wyC, 1.8) * 0.55;
      boatGroup.rotation.z = Math.atan2(wyR - wyC, 0.8) * 0.5 + Math.sin(elapsed * 1.1) * 0.03;
      boatGroup.rotation.y = 0.18 + Math.sin(elapsed * 0.42) * 0.06;

      offset.copy(cleat).applyQuaternion(boatGroup.quaternion).add(boatGroup.position).sub(start);
      for (let i = 0; i < ropePos.count; i++) {
        const k = ropeUV.getX(i);
        ropePos.setXYZ(i, origin.getX(i) + k * offset.x, origin.getY(i) + k * offset.y, origin.getZ(i) + k * offset.z);
      }
      ropePos.needsUpdate = true;

      // Gunjo silhouette visibility
      const figDist = cameraPos ? Math.hypot(cameraPos.x - FIGURE_POS[0], cameraPos.z - FIGURE_POS[2]) : 50;
      const figFade = isExplore ? smoothstep(6, 18, figDist) : 1;
      figMesh.material.uniforms.uFigVis.value = mood.figure * figFade;
      figMesh.visible = figMesh.material.uniforms.uFigVis.value > 0.01;
    },
  };
}
