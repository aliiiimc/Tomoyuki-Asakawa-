import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import { createTerrainDetailTexture } from './textures.js';

// Single source of truth for the unified coastal island of Endless Tide:
// - Moonlit sandy bay to the west (x < -46)
// - The iconic diagonal cover hill with Japanese black pines rising to the east
// - Michi (道): a winding country path with telegraph poles climbing from beach -> garden -> coastal house
// - The Memory Garden on the elevated west meadow overlooking the bay
// - The Coastal House (The Room) on the high eastern terrace overlooking the pines and sea
// - Underwater seabed dropping softly into the Prussian Blue abyss toward -z

export const BEACH_X_MAX = -46;

// Iconic cover ridge endpoints (identical silhouette to the original album cover)
const P0 = new THREE.Vector3(-50, -2.2, -14);
const P1 = new THREE.Vector3(63, 46, 18);

export function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Shoreline Z coordinate for the curved sandy bay (open sea is z < shoreZ(x))
export function shoreZ(x) {
  return 30 + 9 * Math.sin(x * 0.011 + 0.6) + 4 * Math.sin(x * 0.037);
}

// Point along the iconic diagonal cover ridge u in [0, 1.35]
export function crest(u) {
  const p = new THREE.Vector3().lerpVectors(P0, P1, u);
  p.y += Math.sin(u * 17.0) * 0.85 + Math.sin(u * 41.0 + 1.3) * 0.3 - Math.pow(Math.max(0, 1 - u), 3) * 1.8;
  if (u > 1) p.y -= (u - 1) * (u - 1) * 170;
  return p;
}

// Hero pines on the cover crest
export const HERO_PINES = [
  { u: 0.58, scale: 9.2, variant: 1 },
  { u: 0.80, scale: 10.5, variant: 2 },
];

export function pineBase(u) {
  const c = crest(u);
  const y = Math.max(c.y - 0.35, terrainHeight(c.x, c.z + 0.6) - 0.2);
  return [c.x, y, c.z + 0.6];
}

// Winding country path (Michi, 道) polyline connecting Beach -> Garden -> House -> Hill Crest
const PATH_CTRL = [
  [-136, 44],  // Beach start
  [-120, 62],  // Dune rise
  [-102, 86],  // Lower misty lane
  [-86, 108],  // Approaching garden
  [-62, 118],  // Garden edge (view of grand tree & sea)
  [-32, 116],  // Upper meadow bend
  [0, 108],    // Misty ridge with telegraph poles
  [26, 94],    // Turning toward the house
  [44, 83],    // Coastal House entrance terrace
];

// Fine-sampled path for fast distance queries & smooth pole placement
export const PATH_SAMPLES = (() => {
  const curve = new THREE.CatmullRomCurve3(PATH_CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const pts = curve.getPoints(48);
  return pts.map((p) => [p.x, p.z]);
})();

export function pathInfo(x, z) {
  let minD2 = 1e9;
  let bestIdx = 0;
  for (let i = 0; i < PATH_SAMPLES.length; i++) {
    const dx = x - PATH_SAMPLES[i][0];
    const dz = z - PATH_SAMPLES[i][1];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) {
      minD2 = d2;
      bestIdx = i;
    }
  }
  return { dist: Math.sqrt(minD2), t: bestIdx / (PATH_SAMPLES.length - 1) };
}

// Key landmark coordinates (y filled lazily after terrainHeight is defined)
export const GARDEN_POS = { x: -72, z: 126 };
export const HOUSE_POS = { x: 46, z: 74, rotY: 0.34 }; // rotated slightly NW toward ocean & pines

// Ridge projection helper: projects (x, z) onto the P0->P1 line
const R_DX = P1.x - P0.x;
const R_DZ = P1.z - P0.z;
const R_LEN2 = R_DX * R_DX + R_DZ * R_DZ;
const R_LEN = Math.sqrt(R_LEN2);
// Outward seaward normal of the ridge (points toward -z, +x)
const R_NX = R_DZ / R_LEN;
const R_NZ = -R_DX / R_LEN;

// Deterministic gentle multi-octave value noise in JS for organic rolling ground
function h2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = h2(ix, iz), b = h2(ix + 1, iz), c = h2(ix, iz + 1), d = h2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// Unified analytical terrain height y(x, z)
export function terrainHeight(x, z) {
  // 1. Base coastal beach & underwater seabed
  const sz = shoreZ(x);
  const dShore = z - sz; // >0 inland, <0 out to sea

  let beachH;
  if (dShore < 0) {
    // Gentle sandy shallows sloping down into the Prussian blue deep
    const seaD = -dShore;
    beachH = -seaD * 0.085 - Math.pow(Math.max(0, seaD - 28), 1.38) * 0.065;
    beachH = Math.max(-92, beachH);
  } else {
    // Sandy beach rising into soft dunes & inland rolling meadow
    beachH = dShore * 0.072;
    if (dShore > 26) {
      const k = dShore - 26;
      beachH = 1.87 + Math.min(18, k * 0.145) + Math.sin(x * 0.025 + 0.5) * Math.cos(z * 0.022) * 2.2 * smoothstep(26, 70, dShore);
    }
  }

  // 2. The iconic diagonal cover hill & headland (rises on the east side)
  const rx = x - P0.x;
  const rz = z - P0.z;
  const u = (rx * R_DX + rz * R_DZ) / R_LEN2;
  // Perpendicular distance from ridge: >0 toward sea, <0 inland (toward viewer/+z)
  const perp = rx * R_NX + rz * R_NZ;

  let hillH = -95;
  if (u > -0.25 && u < 1.65) {
    const uc = clamp(u, 0, 1.35);
    const cr = crest(uc);
    const uFade = smoothstep(-0.22, 0.06, u) * (1 - smoothstep(1.08, 1.55, u));

    if (perp >= 0) {
      // Steep rocky cliff face dropping into the sea on the seaward side
      const cliffDrop = Math.exp(-Math.pow(perp / 12.5, 1.65));
      hillH = cr.y * cliffDrop - (1 - cliffDrop) * 28;
    } else {
      // Walkable gently rolling back-slope behind the crest (toward +z)
      const backD = -perp;
      const backSlope = Math.exp(-Math.pow(backD / 78, 1.55));
      // Keep the valley behind the cover camera (around x=0, z=64) lower so cover shot is pure
      const bowlDip = 9.5 * Math.exp(-((x - 2) * (x - 2) + (z - 62) * (z - 62)) / (2 * 28 * 28));
      hillH = cr.y * (0.28 + 0.72 * backSlope) - bowlDip;
    }
    hillH = hillH * uFade + (-30) * (1 - uFade);
  }

  // Smoothly blend hill headland with beach/seabed (hill dominates east of x=-48)
  let h = Math.max(beachH, hillH);
  // Smooth fillet where the beach meets the hill foot
  const fillet = Math.abs(beachH - hillH);
  if (fillet < 6) {
    const t = 1 - fillet / 6;
    h += t * t * 1.1;
  }

  // 3. Soft organic coastal micro-undulation (inland only, calm on beach & crest)
  const inlandMask = smoothstep(4, 24, dShore);
  if (inlandMask > 0.001) {
    const undul = (vnoise2(x * 0.032, z * 0.032) - 0.5) * 2.4 + (vnoise2(x * 0.09, z * 0.09) - 0.5) * 0.55;
    // Don't disturb the razor-clean cover ridge silhouette
    const awayFromCrest = smoothstep(4, 18, Math.abs(perp));
    h += undul * inlandMask * awayFromCrest;
  }

  // 4. Garden meadow gentle knoll (where the grand tree and swing stand)
  const gdx = x - GARDEN_POS.x;
  const gdz = z - GARDEN_POS.z;
  const gd2 = gdx * gdx + gdz * gdz;
  if (gd2 < 52 * 52) {
    const gk = Math.exp(-gd2 / (2 * 24 * 24));
    // Gentle mound rising cleanly to ~16.5m with panoramic view over the bay
    const targetG = 16.5 + 2.4 * Math.exp(-gd2 / (2 * 11 * 11));
    h = h * (1 - gk * 0.78) + targetG * (gk * 0.78);
  }

  // 5. Coastal House plateau (flat terrace at y = 32.5 looking NW over pines and sea)
  const hdx = x - HOUSE_POS.x;
  const hdz = z - HOUSE_POS.z;
  const hd = Math.hypot(hdx, hdz);
  if (hd < 24) {
    const hk = 1 - smoothstep(6.5, 22, hd);
    const terraceY = 32.2;
    h = h * (1 - hk) + terraceY * hk;
  }

  // 6. Keep the outer boundaries curving gently into the sea (peninsula feel)
  const edgeW = smoothstep(-280, -440, x);
  const edgeE = smoothstep(160, 320, x);
  const edgeS = smoothstep(185, 320, z);
  const islandDrop = Math.max(edgeW, edgeE, edgeS);
  if (islandDrop > 0) {
    h = h * (1 - islandDrop) + (-24) * islandDrop;
  }

  return h;
}

export function terrainNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.65;
  const hL = terrainHeight(x - e, z);
  const hR = terrainHeight(x + e, z);
  const hD = terrainHeight(x, z - e);
  const hU = terrainHeight(x, z + e);
  return out.set(hL - hR, 2 * e, hD - hU).normalize();
}

export function beachEye(x, dz = 6, eye = 1.65) {
  const z = shoreZ(x) + dz;
  return [x, Math.max(0.4, terrainHeight(x, z)) + eye, z];
}

export const FIGURE_POS = (() => {
  const c = crest(0.35);
  return [c.x, terrainHeight(c.x, c.z + 0.8), c.z + 0.8];
})();

export const HOUSE_FLOOR_Y = terrainHeight(HOUSE_POS.x, HOUSE_POS.z) + 0.55;
export const GARDEN_Y = terrainHeight(GARDEN_POS.x, GARDEN_POS.z);

export const PIER_POS = { x: -124, z: shoreZ(-124) };
export const BENCH_POS = (() => {
  const c = crest(0.46);
  const bx = c.x + 1.5, bz = c.z + 4.2;
  return { x: bx, y: terrainHeight(bx, bz), z: bz, rotY: 0.22 };
})();

// Shared stone lantern (tōrō) positions along Michi, Garden & House terrace
export const LANTERN_POSITIONS = (() => {
  const list = [];
  for (let i = 5; i < PATH_SAMPLES.length - 3; i += 8) {
    const [px, pz] = PATH_SAMPLES[i];
    const [nx, nz] = PATH_SAMPLES[Math.min(PATH_SAMPLES.length - 1, i + 1)];
    const tx = nx - px, tz = nz - pz;
    const tl = Math.hypot(tx, tz) || 1;
    const rx = -tz / tl, rz = tx / tl;
    const side = list.length % 2 === 0 ? 1 : -1;
    const lx = px + rx * side * 2.5;
    const lz = pz + rz * side * 2.5;
    const ly = terrainHeight(lx, lz);
    if (ly > 2.0) list.push([lx, ly, lz]);
  }
  list.push([GARDEN_POS.x + 9.5, terrainHeight(GARDEN_POS.x + 9.5, GARDEN_POS.z - 5), GARDEN_POS.z - 5]);
  list.push([HOUSE_POS.x - 3.8, terrainHeight(HOUSE_POS.x - 3.8, HOUSE_POS.z + 6.0), HOUSE_POS.z + 6.0]);
  return list.slice(0, 8);
})();

// Named landmarks for player fast-travel & spatial orientation
export const LANDMARKS = [
  { id: 'beach', label: 'The Beach & Pier', jp: '浜辺と桟橋', pos: [-114, terrainHeight(-114, shoreZ(-114) + 9) + 1.7, shoreZ(-114) + 9], yaw: 0.22, pitch: -0.02 },
  { id: 'hill', label: 'Pine Hill', jp: '松の丘', pos: [12, terrainHeight(12, 14) + 1.7, 14], yaw: 0.25, pitch: -0.08 },
  { id: 'path', label: 'Michi Path', jp: '道', pos: [-96, terrainHeight(-96, 94) + 1.7, 94], yaw: -0.95, pitch: 0.03 },
  { id: 'garden', label: 'The Garden', jp: '庭', pos: [-56, terrainHeight(-56, 118) + 1.7, 118], yaw: 1.05, pitch: 0.04 },
  { id: 'room', label: 'The Room', jp: '部屋', pos: [HOUSE_POS.x + 0.4, HOUSE_FLOOR_Y + 1.62, HOUSE_POS.z + 1.2], yaw: HOUSE_POS.rotY, pitch: -0.02 },
  { id: 'deep', label: 'The Deep', jp: '群青', pos: [-70, -18, -140], yaw: 0, pitch: -0.15 },
];

// Surface type for footsteps & wading audio
export function surfaceType(x, z, y) {
  if (y < 0.35) return 'water';
  const pi = pathInfo(x, z);
  if (pi.dist < 2.2) return 'path';
  const dShore = z - shoreZ(x);
  if (x < BEACH_X_MAX + 6 && dShore < 28) return 'sand';
  const n = terrainNormal(x, z);
  if (n.y < 0.72) return 'rock';
  return 'grass';
}

// GLSL twin of shoreZ & island mask for ocean surf and foam
export const SHORE_GLSL = /* glsl */ `
float shoreZf(float x){ return 30.0 + 9.0 * sin(x * 0.011 + 0.6) + 4.0 * sin(x * 0.037); }
float shoreMask(float x){ return smoothstep(${BEACH_X_MAX.toFixed(1)} + 10.0, ${BEACH_X_MAX.toFixed(1)} - 14.0, x); }
`;

// ---- Terrain Shader (High-Detail Tactile Multi-Biome Coastal Peninsula)
const terrainVert = /* glsl */ `
attribute vec4 aBiome; // x: sand, y: grass, z: rock, w: path
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBiome;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vBiome = aBiome;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const terrainFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
${SHORE_GLSL}
uniform float uWaveTime;
uniform sampler2D uDetailMap;
uniform vec3 uLanternSpots[8];
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBiome;

void main(){
  vec3 N = normalize(vNormal);
  vec3 toCam = cameraPosition - vWorld;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 1e-4);
  vec2 xz = vWorld.xz;

  // Macro painterly brush variation + crisp multi-scale procedural detail map
  float nBig = fbm(xz * 0.032);
  float nMed = fbm3(xz * 0.16);
  float detailFade = smoothstep(140.0, 12.0, camDist);

  // Sample 4-channel detail map (R=sand/pebbles, G=rock strata, B=clover/moss, A=cobble flagstones)
  vec2 uvSand = xz * 0.24;
  vec2 uvRock = vec2(xz.x * 0.11 + xz.y * 0.09, vWorld.y * 0.16 + xz.y * 0.04);
  vec2 uvGrass = xz * 0.20;
  vec2 uvPath = xz * 0.30;

  float dSand = texture2D(uDetailMap, uvSand).r;
  float dSandX = texture2D(uDetailMap, uvSand + vec2(0.008, 0.0)).r;
  float dSandZ = texture2D(uDetailMap, uvSand + vec2(0.0, 0.008)).r;

  float dRock = texture2D(uDetailMap, uvRock).g * 0.68 + texture2D(uDetailMap, xz * 0.09).g * 0.32;
  float dRockX = texture2D(uDetailMap, uvRock + vec2(0.006, 0.0)).g;
  float dRockY = texture2D(uDetailMap, uvRock + vec2(0.0, 0.006)).g;

  float dMoss = texture2D(uDetailMap, uvGrass).b * 0.65 + texture2D(uDetailMap, uvGrass * 0.37).b * 0.35;

  float dStone = texture2D(uDetailMap, uvPath).a;
  float dStoneX = texture2D(uDetailMap, uvPath + vec2(0.008, 0.0)).a;
  float dStoneZ = texture2D(uDetailMap, uvPath + vec2(0.0, 0.008)).a;

  float sd = xz.y - shoreZf(xz.x);

  // 1. Coastal Sand (wind-carved micro-ripples, shell flecks & wet tide swash)
  vec3 sandDry = mix(vec3(0.24, 0.215, 0.18), vec3(0.37, 0.33, 0.265), nBig);
  sandDry *= 0.82 + 0.36 * dSand;
  // Tiny sunlit shell/quartz glints in dry sand
  float shell = smoothstep(0.86, 0.96, dSand) * (1.0 - smoothstep(25.0, 55.0, camDist));
  sandDry += vec3(0.22, 0.20, 0.17) * shell;
  float swash = 2.6 + 2.0 * sin(uWaveTime * 0.9 + xz.x * 0.05);
  float wetBand = smoothstep(swash + 3.4, swash - 1.2, sd) * smoothstep(-3.0, 2.6, vWorld.y);
  vec3 sandCol = sandDry * mix(1.0, 0.42, wetBand);

  // 2. Botanical Meadow & Coastal Turf (velvety clover, moss cushions & warm golden-olive earth)
  vec3 grassDeep = mix(uLand * 1.45 + vec3(0.03, 0.068, 0.036), vec3(0.10, 0.175, 0.072), 0.58);
  vec3 grassLush = vec3(0.21, 0.315, 0.115);
  vec3 grassWarm = vec3(0.34, 0.305, 0.14);
  vec3 grassCol = mix(grassDeep, grassLush, smoothstep(0.22, 0.78, nBig * 0.65 + dMoss * 0.35));
  grassCol = mix(grassCol, grassWarm, smoothstep(0.56, 0.84, nMed) * 0.52);
  grassCol *= 0.80 + 0.40 * dMoss;

  // 3. Sculpted Stratified Cliff Granite (chiselled rock crevices, quartz veins & mossy ledges)
  vec3 rockDark = vec3(0.065, 0.078, 0.088);
  vec3 rockLight = vec3(0.25, 0.265, 0.27);
  vec3 rockCol = mix(rockDark, rockLight, smoothstep(0.15, 0.85, dRock * 0.72 + nMed * 0.28));
  rockCol = mix(rockCol, vec3(0.12, 0.19, 0.095), smoothstep(0.66, 0.90, N.y) * dMoss * 0.72);
  float rockWet = smoothstep(2.8, 0.2, vWorld.y);
  rockCol *= mix(1.0, 0.40, rockWet);

  // 4. Michi Country Path (warm earth + hand-laid worn flagstones & mossy borders)
  float stoneMask = smoothstep(0.46, 0.60, dStone) * smoothstep(0.15, 0.55, vBiome.w);
  vec3 earthCol = mix(vec3(0.25, 0.21, 0.16), vec3(0.37, 0.31, 0.23), dMoss);
  vec3 slabCol = mix(vec3(0.32, 0.33, 0.33), vec3(0.46, 0.45, 0.42), dStone);
  vec3 pathCol = mix(earthCol, slabCol, stoneMask * 0.85);
  float puddle = vBiome.w * (1.0 - stoneMask) * smoothstep(0.48, 0.68, nMed) * uRain;

  // Blend biomes smoothly
  vec3 albedo = sandCol * vBiome.x + grassCol * vBiome.y + rockCol * vBiome.z;
  albedo = mix(albedo, pathCol, vBiome.w);

  // Preserve deep Whistlerian silhouette on the seaward cover ridge in dark moods
  float ridgeDark = smoothstep(-28.0, 20.0, xz.x) * smoothstep(42.0, 10.0, xz.y) * smoothstep(2.0, 18.0, vWorld.y);
  albedo = mix(albedo, mix(uLand * 1.15, albedo * 0.54, 0.58), ridgeDark * 0.48);

  // Underwater seabed tinting
  if (vWorld.y < 0.0){
    vec3 seabed = mix(vec3(0.08, 0.11, 0.12), vec3(0.02, 0.05, 0.08), smoothstep(0.0, -25.0, vWorld.y));
    albedo = mix(albedo, seabed, smoothstep(0.0, -4.0, vWorld.y));
  }

  // Winter snow accumulation (settles on grass/rocks and between path flagstones)
  float snowMask = uSnow * smoothstep(0.35, 0.82, N.y) * smoothstep(0.8, 4.5, vWorld.y) * (1.0 - stoneMask * 0.55);
  albedo = mix(albedo, vec3(0.83, 0.87, 0.92), snowMask * 0.88);

  // Crisp 3D normal bump mapping from detail textures!
  vec2 sandGrad = vec2(dSand - dSandX, dSand - dSandZ) * 1.45 * (1.0 - wetBand * 0.65);
  vec2 rockGrad = vec2(dRock - dRockX, dRock - dRockY) * 2.4;
  vec2 stoneGrad = vec2(dStone - dStoneX, dStone - dStoneZ) * 2.1 * vBiome.w;
  vec2 grassGrad = vec2(dMoss - 0.5) * 0.35;
  vec2 bump = (sandGrad * vBiome.x + grassGrad * vBiome.y + rockGrad * vBiome.z) * (1.0 - vBiome.w) + stoneGrad;
  N = normalize(N + vec3(bump.x, 0.0, bump.y) * (0.35 + 0.65 * detailFade));

  // Micro-crevice ambient occlusion (deepens rock fissures and stone joints!)
  float microAO = mix(1.0, 0.55 + 0.45 * dRock, vBiome.z * 0.75) * mix(1.0, 0.78 + 0.22 * dStone, vBiome.w * 0.6);
  float ao = (0.72 + 0.28 * smoothstep(-4.0, 16.0, vWorld.y)) * microAO;
  float rough = mix(0.88, 0.20, max(wetBand * vBiome.x, max(puddle, rockWet * vBiome.z)));

  vec3 col = painterlyLight(albedo, N, V, rough, 0.0, ao);

  // Warm golden light pools cast onto the path & grass beneath stone lanterns (tōrō)!
  float flicker = 0.93 + 0.07 * sin(uTime * 4.8) * sin(uTime * 3.1);
  for (int i = 0; i < 8; i++){
    vec3 lp = uLanternSpots[i] + vec3(0.0, 1.3, 0.0);
    vec3 toL = lp - vWorld;
    float d2 = dot(toL, toL);
    if (d2 < 85.0){
      float att = exp(-d2 * 0.085) / (1.0 + d2 * 0.14);
      float ndl = max(dot(N, normalize(toL)), 0.0) * 0.7 + 0.3;
      col += albedo * vec3(1.45, 0.92, 0.42) * att * ndl * 1.35 * flicker;
    }
  }

  // Wet sand & path rain puddles mirror the moon & sky
  float mirrorAmt = max(wetBand * vBiome.x * 0.88, puddle * 0.92);
  if (mirrorAmt > 0.01 && vWorld.y > -0.2){
    vec3 R = reflect(-V, normalize(vec3(N.x * 0.25, 1.0, N.z * 0.25)));
    float spec = pow(max(dot(R, uMoonDir), 0.0), 75.0);
    col += uWaterLight * spec * mirrorAmt * 1.25;
    col = mix(col, skyGradient(R) * 0.78, mirrorAmt * 0.28);
  }

  // Underwater caustic shimmer on shallow seabed
  if (vWorld.y < 0.1 && vWorld.y > -35.0){
    float caust = vnoise(xz * 0.24 + uTime * 0.22) * vnoise(xz * 0.33 - uTime * 0.18 + 3.7);
    caust = pow(caust, 1.6) * 1.9 * exp(-max(-vWorld.y, 0.0) * 0.05);
    col += (uWaterLight * 0.35 + uFogColor * 0.5) * caust * (0.35 + 0.65 * uUnderwater);
  }

  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createTerrain() {
  const NX = 220;
  const NZ = 195;
  const X0 = -440, X1 = 300;
  const Z0 = -220, Z1 = 310;

  const geo = new THREE.PlaneGeometry(1, 1, NX, NZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const biomes = new Float32Array(pos.count * 4);
  const nTmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5;
    const v = pos.getZ(i) + 0.5;
    const x = X0 + u * (X1 - X0);
    const z = Z0 + v * (Z1 - Z0);
    const y = terrainHeight(x, z);
    pos.setXYZ(i, x, y, z);

    terrainNormal(x, z, nTmp);
    const slopeRock = smoothstep(0.84, 0.56, nTmp.y);
    const dShore = z - shoreZ(x);
    const sandW = smoothstep(BEACH_X_MAX + 14, BEACH_X_MAX - 10, x) * (1 - smoothstep(14, 34, dShore));
    const shoreSand = (1 - smoothstep(1.2, 4.0, y)) * smoothstep(-6, 0.5, y) * 0.6;
    let sand = clamp(Math.max(sandW, shoreSand) * (1 - slopeRock), 0, 1);
    let rock = clamp(slopeRock + (x > BEACH_X_MAX - 4 && y < 3.5 && y > -4 ? 0.55 : 0), 0, 1);
    let grass = Math.max(0, 1 - sand - rock);
    const sum = sand + grass + rock || 1;
    sand /= sum;
    grass /= sum;
    rock /= sum;

    const pi = pathInfo(x, z);
    let path = 1 - smoothstep(1.4, 3.1, pi.dist);
    const hd = Math.hypot(x - HOUSE_POS.x, z - HOUSE_POS.z);
    path = Math.max(path, (1 - smoothstep(5.5, 8.5, hd)) * 0.75);

    biomes.set([sand, grass, rock, path], i * 4);
  }

  geo.setAttribute('aBiome', new THREE.BufferAttribute(biomes, 4));
  geo.computeVertexNormals();

  const lanternUniform = LANTERN_POSITIONS.map((p) => new THREE.Vector3(...p));
  while (lanternUniform.length < 8) lanternUniform.push(new THREE.Vector3(0, -500, 0));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uDetailMap: { value: createTerrainDetailTexture() },
      uLanternSpots: { value: lanternUniform },
    },
    vertexShader: terrainVert,
    fragmentShader: terrainFrag,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
