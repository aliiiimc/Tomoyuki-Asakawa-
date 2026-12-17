import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import { createTerrainDetailTexture } from './textures.js';
import { createStoneGeometry } from './groundStones.js';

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

// Small paths are also used to clear the undergrowth, place the stepping stones
// and trigger footfalls. Leave the 49 master samples intact for the film cuts.
export const TRAILS = [
  PATH_SAMPLES,
  [[-124, shoreZ(-124) + 8.4], [-128, 41], [-136, 44]],
  [[-58, 118.3], [-61.5, 120.3], [-65, 122.4], [-67.2, 124.4]],
  [[44, 83], [46.8, 82.2], [48.1, 80.0]],
  [[32.3, 90.3], [34, 85], [33, 78], [30, 70], [24, 62], [20, 52],
    [18, 39], [12, 28], [12, 14], [8, 8], [3.5, 5.25]],
];

// Project onto the segments, not just the sparse waypoints. The old nearest-
// point distance left holes every 4–5 m in both the path and its soundscape.
const segments = TRAILS.flatMap((points, trail) => points.slice(1).map(([x1, z1], i) => {
  const [x, z] = points[i];
  const dx = x1 - x, dz = z1 - z;
  return { x, z, dx, dz, inv: 1 / (dx * dx + dz * dz), i, trail };
}));

export function pathInfo(x, z) {
  let minD2 = Infinity;
  let t = 0, trail = 0;
  for (const s of segments) {
    const dx = x - s.x, dz = z - s.z;
    const k = clamp((dx * s.dx + dz * s.dz) * s.inv, 0, 1);
    const a = dx - s.dx * k, b = dz - s.dz * k;
    const d2 = a * a + b * b;
    if (d2 < minD2) {
      minD2 = d2;
      trail = s.trail;
      t = (s.i + k) / (TRAILS[trail].length - 1);
    }
  }
  return { dist: Math.sqrt(minD2), t, trail };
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

// A single continuous relief, including the places a swimmer can reach. Each
// skerry grows out of the shelf; its exposed part is not a separate prop.
const SKERRIES = [
  // x, z, radii, summit above mean sea level
  [-253, -6, 23, 16, 8], [-235, -10, 10, 8, 4.5], [-269, 8, 12, 11, 3],
  [-88, 0, 10, 7, 2.2], [-81, 3, 6, 6, 3.8],
  [116, 2, 21, 12, 10], [130, 11, 14, 11, 5.5], [144, 19, 11, 8, 3],
  [-98, -181, 26, 38, -28], [-40, -196, 24, 48, -32],
  [-66, -250, 48, 35, -56], [22, -110, 40, 25, -24],
];

function smoothMax(a, b, span) {
  const w = Math.max(0, 1 - Math.abs(a - b) / span);
  return Math.max(a, b) + span * 0.25 * w * w;
}

function sculpt(x, z) {
  const d = z - shoreZ(x);
  const broad = vnoise2(x * 0.026, z * 0.026) - 0.5;
  const fine = vnoise2(x * 0.106 + 2.3, z * 0.096) - 0.5;
  const folded = Math.sin(x * 0.091 + z * 0.056 + broad * 4.0);
  const deep = -94 + 11 * broad + 3 * fine + 4 * folded;

  // The west is a sheltered beach with a low-tide bar, windward faces and
  // grass-covered dune hollows. Pin the wet strand to the ocean's shoreZ.
  let h;
  if (d < 0) {
    const shelf = Math.max(0, -d - 28);
    h = d * 0.085 - Math.pow(shelf, 1.38) * 0.065;
    h += (0.31 * Math.sin(d * 0.37 + 3 * broad) + 0.13 * fine) * smoothstep(2, 9, -d);
    h = smoothMax(h + smoothstep(35, 95, -d) * (10 * broad + 1.7 * fine), deep, 12);
  } else {
    const inland = smoothstep(5, 27, d);
    const dune = inland * (1 - smoothstep(30, 66, d)) * (1 - smoothstep(-180, -138, x));
    const wind = Math.sin(d * 0.22 + x * 0.064 + 3.2 * broad);
    h = Math.min(26, d) * 0.072 + clamp((d - 26) * 0.145, 0, 18);
    h += dune * (1.28 * wind + 0.29 * Math.sin(2 * d * 0.22 + 3 * broad) + 1.15);
    h += inland * (2.4 * broad + 0.58 * fine);
    // A rolling western cape and a second skyline behind the garden, instead
    // of the former flat rectangular extension of the garden lawn.
    const cape = Math.max(1 - smoothstep(-205, -130, x), smoothstep(99, 149, x)) * smoothstep(35, 74, d);
    const upland = smoothstep(134, 180, z);
    h += Math.max(cape, upland) * (10 + 13 * broad + 4 * folded + 1.7 * fine);
  }

  const rx = x - P0.x, rz = z - P0.z;
  const u = (rx * R_DX + rz * R_DZ) / R_LEN2;
  const perp = rx * R_NX + rz * R_NZ;
  if (u > -0.22 && u < 1.55 && perp < 48) {
    const crestY = crest(clamp(u, 0, 1.35)).y;
    const ridge = smoothstep(-0.22, 0.06, u) * (1 - smoothstep(1.08, 1.55, u));
    let hill;
    if (perp >= 0) {
      // Jointed rock: scallop the silhouette in plan, then cut four shelves
      // across the fall line. The crest and its two hero pines stay in place.
      const split = vnoise2(u * 27 + 0.5 * broad, perp * 0.15);
      const ribs = 0.62 * Math.cos(u * 53 + broad * 4.7) + 1.6 * (split - 0.5)
        + 0.31 * Math.sin(u * 142 + 2.3 * fine + 0.25 * perp);
      const f = smoothstep(0, 7, perp);
      const lip = (perp - f * (3.1 * ribs + 3.1 * fine + 1.6 * folded)) / 14;
      const drop = Math.exp(-Math.pow(Math.max(0, lip), 1.72));
      hill = (crestY + 28) * drop - 28;
      const seam = hill * 0.68 + x * 0.12 + broad * 3;
      hill += f * (0.82 * Math.sin(seam) + 1.7 * fine);
    } else {
      const back = -perp;
      const slope = Math.exp(-Math.pow(back / 78, 1.55));
      const bowl = 9.5 * Math.exp(-((x - 2) ** 2 + (z - 62) ** 2) / 1568);
      hill = crestY * (0.28 + 0.72 * slope) + smoothstep(2, 23, back) * (1.8 * broad + fine - bowl);
    }
    // Dissolve into the *local* seabed, not a fixed -30 m plane. There is
    // no vertical discontinuity at either end of the headland.
    const weight = ridge * smoothstep(-67, -45, x) * (1 - smoothstep(25, 48, perp));
    h += (smoothMax(h, hill, 5) - h) * weight;
  }

  const gd2 = (x - GARDEN_POS.x) ** 2 + (z - GARDEN_POS.z) ** 2;
  const knoll = 0.78 * Math.exp(-gd2 / 1152);
  h += (16.5 + 2.4 * Math.exp(-gd2 / 242) - h) * knoll;
  const hd = Math.hypot(x - HOUSE_POS.x, z - HOUSE_POS.z);
  h += (32.2 - h) * (1 - smoothstep(8, 36, hd));

  // Erode the outer peninsula with a gently warped elliptical contour. Keep
  // the bay untouched; all three other coasts return to water before the
  // walking limits. Two coves break up the southern skyline from the sea.
  const radius = Math.hypot((x + 52) * 0.448, (z - 109) * (z < 109 ? 0.44 : 1));
  const coves = 16 * Math.exp(-((x + 111) ** 2) / 600) + 12 * Math.exp(-((x - 31) ** 2) / 1050);
  const rim = 106 - radius + 40 * (1 - smoothstep(60, 95, radius)) + 13 * broad + 3 * fine + 4 * folded - coves * smoothstep(145, 194, z);
  h = -smoothMax(-h, -rim * (0.74 + 0.18 * folded), 6);
  h = smoothMax(h, deep, 12);

  for (const [cx, cz, w, l, summit] of SKERRIES) {
    if (Math.abs(x - cx) > w || Math.abs(z - cz) > l) continue;
    const r2 = ((x - cx) / w) ** 2 + ((z - cz) / l) ** 2;
    if (r2 >= 1) continue;
    const cuts = vnoise2(x * 0.21 + 17, z * 0.087) - 0.5;
    const wall = r2 * (0.42 + 0.32 * broad + 0.48 * fine + 0.38 * cuts) + 1.1 * r2 * r2;
    const rock = summit - (summit < 0 ? 82 : 25) * wall + 3.8 * cuts + 3.4 * fine + 1.6 * folded;
    h += (smoothMax(h, rock, 2) - h) * (1 - smoothstep(0.72, 1, r2));
  }
  return h;
}

// Non-uniform spacing puts most triangles along the walk and the cliffs.
// A shared lattice (not a second approximate height function) keeps footsteps,
// vegetation, surf depth and rendering on the same surface at every quality.
function axis(start, bands) {
  const values = [start];
  for (const [end, steps] of bands) {
    for (let i = 1; i <= steps; ++i) values.push(start + (end - start) * i / steps);
    start = end;
  }
  return new Float32Array(values);
}
const XS = axis(-510, [[-280, 24], [-154, 47], [-62, 62], [100, 162], [216, 42], [380, 16]]);
const ZS = axis(-600, [[-255, 32], [-78, 36], [-28, 17], [32, 75], [139, 90], [245, 36], [360, 12]]);
const NX = XS.length, NZ = ZS.length;
const HEIGHTS = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) {
  for (let i = 0; i < NX; i++) HEIGHTS[j * NX + i] = sculpt(XS[i], ZS[j]);
}

function interval(axis, x) {
  let low = 0, high = axis.length - 1;
  while (high - low > 1) {
    const mid = (high + low) >>> 1;
    if (x < axis[mid]) high = mid;
    else low = mid;
  }
  return low;
}

// Interpolate the same diagonal used in createGroundGeometry, not the bilinear
// patch between four vertices (which can miss a steep ledge by metres).
export function terrainHeight(x, z) {
  const i = interval(XS, x), j = interval(ZS, z);
  const u = clamp((x - XS[i]) / (XS[i + 1] - XS[i]), 0, 1);
  const v = clamp((z - ZS[j]) / (ZS[j + 1] - ZS[j]), 0, 1);
  const k = i + j * NX;
  const b = HEIGHTS[k + 1], c = HEIGHTS[k + NX];
  if (u + v < 1) return HEIGHTS[k] * (1 - u - v) + b * u + c * v;
  return HEIGHTS[k + NX + 1] * (u + v - 1) + b * (1 - v) + c * (1 - u);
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
    // Place the last lantern opposite the uphill fork so the walking line stays clear.
    const side = list.length % 2 === 0 || i === 45 ? 1 : -1;
    const lx = px + rx * side * 2.5;
    const lz = pz + rz * side * 2.5;
    const ly = terrainHeight(lx, lz);
    if (ly > 2.0) list.push([lx, ly, lz]);
  }
  list.push([GARDEN_POS.x + 10.6, terrainHeight(GARDEN_POS.x + 10.6, GARDEN_POS.z - 3.1), GARDEN_POS.z - 3.1]);
  list.push([HOUSE_POS.x - 3.8, terrainHeight(HOUSE_POS.x - 3.8, HOUSE_POS.z + 6.0), HOUSE_POS.z + 6.0]);
  return list.slice(0, 8);
})();

// Named landmarks for player fast-travel & spatial orientation
export const LANDMARKS = [
  { id: 'beach', label: 'The Beach & Pier', jp: '浜辺と桟橋', pos: [-114, terrainHeight(-114, shoreZ(-114) + 9) + 1.7, shoreZ(-114) + 9], yaw: 0.57, pitch: -0.04 },
  { id: 'hill', label: 'Pine Hill', jp: '松の丘', pos: [12, terrainHeight(12, 14) + 1.7, 14], yaw: 0.78, pitch: -0.15 },
  { id: 'path', label: 'Michi Path', jp: '道', pos: [-96, terrainHeight(-96, 94) + 1.7, 94], yaw: -2.55, pitch: 0.06 },
  { id: 'garden', label: 'The Garden', jp: '庭', pos: [-56, terrainHeight(-56, 118) + 1.7, 118], yaw: 2.09, pitch: 0.04 },
  { id: 'room', label: 'The Room', jp: '部屋', pos: [HOUSE_POS.x + 0.4, HOUSE_FLOOR_Y + 1.62, HOUSE_POS.z + 1.2], yaw: HOUSE_POS.rotY, pitch: -0.02 },
  { id: 'deep', label: 'The Deep', jp: '群青', pos: [-70, -18, -140], yaw: 0, pitch: -0.15 },
];

function sandCover(x, z, y) {
  const bay = (1 - smoothstep(BEACH_X_MAX - 10, BEACH_X_MAX + 14, x)) * (1 - smoothstep(14, 34, z - shoreZ(x)));
  const strand = (1 - smoothstep(1.2, 4.2, y)) * smoothstep(-6, 0.4, y);
  return Math.max(bay * smoothstep(-32, -8, y), strand * 0.88);
}

// Surface type for footsteps & wading audio
export function surfaceType(x, z, y) {
  if (y < 0.35) return 'water';
  const pi = pathInfo(x, z);
  if (pi.dist < (pi.trail ? 1.1 : 2.2)) return 'path';
  const n = terrainNormal(x, z);
  if (n.y < 0.72) return 'rock';
  return sandCover(x, z, y) > 0.4 ? 'sand' : 'grass';
}

// GLSL twin of shoreZ & island mask for ocean surf and foam
export const SHORE_GLSL = /* glsl */ `
float shoreZf(float x){ return 30.0 + 9.0 * sin(x * 0.011 + 0.6) + 4.0 * sin(x * 0.037); }
float shoreMask(float x){ return 1.0 - smoothstep(${BEACH_X_MAX.toFixed(1)} - 14.0, ${BEACH_X_MAX.toFixed(1)} + 10.0, x); }
`;

// ---- Terrain Shader (High-Detail Tactile Multi-Biome Coastal Peninsula)
const terrainVert = /* glsl */ `
#ifdef INLAID_STONE
attribute vec3 aMineral;
varying vec3 vMineral;
#else
attribute float aSkyAccess;
attribute vec4 aBiome; // x: sand, y: grass, z: rock, w: path
#endif
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBiome;
varying float vSkyAccess;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  #ifdef INLAID_STONE
    vBiome = vec4(0.0, 0.0, 1.0, 0.0);
    vSkyAccess = 1.0;
    vMineral = aMineral;
  #else
    vBiome = aBiome;
    vSkyAccess = aSkyAccess;
  #endif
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
#ifdef INLAID_STONE
varying vec3 vMineral;
#endif
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vBiome;
varying float vSkyAccess;

void main(){
  vec3 N = normalize(vNormal);
  vec3 toCam = cameraPosition - vWorld;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 1e-4);
  vec2 xz = vWorld.xz;

  // Macro painterly brush variation + crisp multi-scale procedural detail map
  float nBig = fbm(xz * 0.032);
  float nMed = fbm3(xz * 0.16);
  float detailFade = 1.0 - smoothstep(12.0, 140.0, camDist);

  // Sample 4-channel detail map (R=sand/pebbles, G=rock strata, B=clover/moss, A=cobble flagstones)
  vec2 uvSand = xz * 0.24;
  // Tilt the beds into the hillside, using world height to keep the
  // strata continuous across adjacent rock faces.
  float bed = vWorld.y + xz.x * 0.18 + xz.y * 0.09 + nBig * 5.0 + nMed * 1.6;
  vec2 uvRock = vec2(dot(xz, vec2(0.065, 0.057)), bed * 0.073) + 0.25 * vec2(nMed, nBig);
  vec2 uvGrass = xz * 0.20;
  vec2 uvPath = xz * 0.30;

  float dSand = texture2D(uDetailMap, uvSand).r;
  float dSandX = texture2D(uDetailMap, uvSand + vec2(0.008, 0.0)).r;
  float dSandZ = texture2D(uDetailMap, uvSand + vec2(0.0, 0.008)).r;

  float grainRock = texture2D(uDetailMap, uvRock).g;
  float dRock = grainRock * 0.54 + texture2D(uDetailMap, uvRock.yx * vec2(0.38, -0.61) + 0.17).g * 0.46;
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
  float wetBand = (1.0 - smoothstep(swash - 1.2, swash + 3.4, sd)) * smoothstep(-1.3, 0.15, vWorld.y);
  wetBand = max(wetBand, (1.0 - smoothstep(0.04, 0.47, vWorld.y)) * smoothstep(-1.3, 0.0, vWorld.y));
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
  float veins = sin(1.12 * bed + nMed * 2.4 + nBig * 7.0);
  float cleavage = smoothstep(0.81, 0.99, veins) * (0.55 + 0.45 * nMed);
  float slate = smoothstep(0.22, 0.90, 0.39 * dRock + 0.35 * nMed + 0.26 * nBig + 0.064 * veins);
  vec3 rockCol = mix(rockDark, rockLight, slate);
  rockCol = mix(rockCol, vec3(0.31, 0.265, 0.215), 0.26 * cleavage);
  rockCol *= 0.78 + 0.25 * vSkyAccess - 0.10 * smoothstep(0.76, 1.0, -veins);
  rockCol = mix(rockCol, vec3(0.12, 0.19, 0.095), smoothstep(0.66, 0.90, N.y) * dMoss * 0.72);
  float rockWet = 1.0 - smoothstep(0.2, 2.8, vWorld.y);
  rockCol *= mix(1.0, 0.40, rockWet);

  // 4. Michi Country Path (warm earth + hand-laid worn flagstones & mossy borders)
  float stoneMask = smoothstep(0.46, 0.60, dStone) * smoothstep(0.15, 0.55, vBiome.w);
  vec3 earthCol = mix(vec3(0.25, 0.21, 0.16), vec3(0.37, 0.31, 0.23), dMoss);
  vec3 slabCol = mix(vec3(0.32, 0.33, 0.33), vec3(0.46, 0.45, 0.42), dStone);
  vec3 pathCol = mix(earthCol, slabCol, stoneMask * 0.18);
  float puddle = vBiome.w * (1.0 - stoneMask) * smoothstep(0.48, 0.68, nMed) * uRain;

  // Blend biomes smoothly
  vec3 albedo = sandCol * vBiome.x + grassCol * vBiome.y + rockCol * vBiome.z;
  float pathWeight = smoothstep(0.09, 0.88, vBiome.w + (dMoss - 0.5) * 0.3);
  albedo = mix(albedo, pathCol, pathWeight);

  #ifdef INLAID_STONE
    albedo = vMineral * (0.68 + 0.26 * dRock + 0.16 * dSand) * (1.0 - 0.42 * rockWet);
  #endif

  // Preserve deep Whistlerian silhouette on the seaward cover ridge in dark moods
  float ridgeDark = smoothstep(-28.0, 20.0, xz.x) * (1.0 - smoothstep(10.0, 42.0, xz.y)) * smoothstep(2.0, 18.0, vWorld.y);
  albedo = mix(albedo, mix(uLand * 1.15, albedo * 0.54, 0.58), ridgeDark * 0.48);

  // Underwater seabed tinting
  if (vWorld.y < 0.0){
    vec3 seabed = mix(vec3(0.08, 0.11, 0.12), vec3(0.02, 0.05, 0.08), smoothstep(0.0, 25.0, -vWorld.y));
    albedo = mix(albedo, seabed * (0.85 + 0.65 * nMed), 0.57 * smoothstep(0.0, 5.0, -vWorld.y));
  }

  // Winter snow accumulation (settles on grass/rocks and between path flagstones)
  float snowMask = uSnow * smoothstep(0.35, 0.82, N.y) * smoothstep(0.8, 4.5, vWorld.y) * (1.0 - stoneMask * 0.55);
  albedo = mix(albedo, vec3(0.83, 0.87, 0.92), snowMask * 0.88);

  // Crisp 3D normal bump mapping from detail textures!
  vec2 sandGrad = vec2(dSand - dSandX, dSand - dSandZ) * 1.45 * (1.0 - wetBand * 0.65);
  vec2 rockGrad = vec2(grainRock - dRockX, grainRock - dRockY) * 1.18;
  vec2 stoneGrad = vec2(dStone - dStoneX, dStone - dStoneZ) * 0.58 * vBiome.w;
  vec2 grassGrad = vec2(dMoss - 0.5) * 0.35;
  vec2 bump = (sandGrad * vBiome.x + grassGrad * vBiome.y + rockGrad * vBiome.z) * (1.0 - vBiome.w) + stoneGrad;
  N = normalize(N + vec3(bump.x, 0.0, bump.y) * (0.35 + 0.65 * detailFade));

  // Micro-crevice ambient occlusion (deepens rock fissures and stone joints!)
  float microAO = mix(1.0, 0.55 + 0.45 * dRock, vBiome.z * 0.75) * mix(1.0, 0.78 + 0.22 * dStone, vBiome.w * 0.6);
  float ao = (0.72 + 0.28 * smoothstep(-4.0, 16.0, vWorld.y)) * microAO * vSkyAccess;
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
  float mirrorAmt = max(wetBand * vBiome.x * 0.68, puddle * 0.92) * smoothstep(-0.45, 0.08, vWorld.y);
  if (mirrorAmt > 0.001){
    vec3 R = reflect(-V, normalize(vec3(N.x * 0.25, 1.0, N.z * 0.25)));
    float spec = pow(max(dot(R, uMoonDir), 0.0), 75.0);
    col += uWaterLight * spec * mirrorAmt * 1.25;
    col = mix(col, skyGradient(R) * 0.78, mirrorAmt * 0.28);
  }

  // Underwater caustic shimmer on shallow seabed
  if (vWorld.y < 0.0 && vWorld.y > -40.0){
    float caust = vnoise(xz * 0.24 + uTime * 0.22) * vnoise(xz * 0.33 - uTime * 0.18 + 3.7);
    caust = pow(caust, 1.6) * 1.9 * exp(-max(-vWorld.y, 0.0) * 0.05);
    caust *= smoothstep(0.0, 0.45, -vWorld.y) * (1.0 - smoothstep(28.0, 40.0, -vWorld.y));
    col += (uWaterLight * 0.35 + uFogColor * 0.5) * caust * (0.35 + 0.65 * uUnderwater);
  }

  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Indexed, watertight triangle surface: one mesh from the back of the island
// down to the dive floor. No overlapping tiles, skirts or camera-dependent seams.
export function createGroundGeometry() {
  const positions = new Float32Array(NX * NZ * 3);
  const indices = new Uint32Array((NX - 1) * (NZ - 1) * 6);
  let offset = 0;
  for (let j = 0; j < NZ; ++j) {
    for (let i = 0; i < NX; ++i) {
      const k = j * NX + i;
      positions[k * 3] = XS[i];
      positions[k * 3 + 1] = HEIGHTS[k];
      positions[k * 3 + 2] = ZS[j];
      if (i + 1 < NX && j + 1 < NZ) {
        indices[offset++] = k;
        indices[offset++] = k + NX;
        indices[offset++] = k + 1;
        indices[offset++] = k + 1;
        indices[offset++] = k + NX;
        indices[offset++] = k + NX + 1;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  const biomes = new Float32Array(NX * NZ * 4);
  const occlusion = new Float32Array(NX * NZ);
  const normal = geo.attributes.normal;
  for (let k = 0; k < HEIGHTS.length; k++) {
    const i = k % NX, j = Math.floor(k / NX);
    const x = XS[i], z = ZS[j], y = HEIGHTS[k];
    const rock = 1 - smoothstep(0.58, 0.88, normal.getY(k));
    const sand = sandCover(x, z, y) * (1 - rock);
    const wetRock = (1 - sand) * (1 - smoothstep(-3, 5, y));
    const granite = Math.max(rock, wetRock);
    biomes[4 * k] = sand;
    biomes[4 * k + 1] = 1 - granite - sand;
    biomes[4 * k + 2] = granite;
    if (x > -144 && x < 57 && z > 0 && z < 130) {
      const { dist, trail } = pathInfo(x, z);
      const path = trail ? 1 - smoothstep(0.45, 1.75, dist) : 1 - smoothstep(1.35, 2.9, dist);
      const hd = Math.hypot(x - HOUSE_POS.x, z - HOUSE_POS.z);
      biomes[4 * k + 3] = Math.max(path, (1 - smoothstep(5.5, 8.5, hd)) * 0.75);
    }

    // Concave folds between outcrops get less sky bounce. Bake once, in
    // metres rather than texels, so the ledges read even in overcast moods.
    let occluded = 0;
    if (i > 1 && i < NX - 2 && j > 1 && j < NZ - 2) {
      const dx = (HEIGHTS[k + 2] - y) / (XS[i + 2] - x) + (HEIGHTS[k - 2] - y) / (x - XS[i - 2]);
      const dz = (HEIGHTS[k + 2 * NX] - y) / (ZS[j + 2] - z) + (HEIGHTS[k - 2 * NX] - y) / (z - ZS[j - 2]);
      occluded = clamp((dx + dz) * 0.24, 0, 0.53);
    }
    occlusion[k] = 1 - occluded;
  }
  geo.setAttribute('aBiome', new THREE.BufferAttribute(biomes, 4));
  geo.setAttribute('aSkyAccess', new THREE.BufferAttribute(occlusion, 1));
  return geo;
}

export function createTerrain({ lowPower = false } = {}) {
  const geo = createGroundGeometry();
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
  mesh.name = 'Michi · coast and seabed';
  const stones = new THREE.Mesh(
    createStoneGeometry(TRAILS, terrainHeight, shoreZ, lowPower),
    new THREE.ShaderMaterial({
      defines: { INLAID_STONE: 1 },
      uniforms: mat.uniforms,
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
    }),
  );
  stones.name = 'Michi · stepping stones and shingle';
  mesh.add(stones);
  return mesh;
}
