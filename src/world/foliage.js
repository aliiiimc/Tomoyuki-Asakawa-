import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import {
  crest, HERO_PINES, FIGURE_POS, GARDEN_POS, HOUSE_POS, PATH_SAMPLES,
  PIER_POS, BENCH_POS, LANTERN_POSITIONS,
  terrainHeight, terrainNormal, shoreZ, BEACH_X_MAX, pathInfo, clamp, smoothstep,
} from './terrain.js';
import { waveHeightAt } from '../scene/ocean.js';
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
      idx.push(a, b, a + 1, b, b + 1, a + 1);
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

function withRank(geo, rankVal = 0) {
  const rk = new Float32Array(geo.attributes.position.count);
  rk.fill(rankVal);
  geo.setAttribute('aRank', new THREE.BufferAttribute(rk, 1));
  return geo;
}

// ---- High-Resolution 512px Botanical Atlases (Crisp Pine Needles, Ghibli Leaf Sprays, Flowers, Susuki)
function makePinePadAtlas() {
  const cols = 2, S = 512;
  const cv = document.createElement('canvas');
  cv.width = cols * S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  for (let c = 0; c < cols; c++) {
    const r = rng(501 + c * 97);
    ctx.save();
    ctx.translate(c * S + S / 2, S * 0.54);
    // Layered horizontal niwaki pine cloud-pad: dark interior base -> mid needles -> sunlit top needle fans
    for (let layer = 0; layer < 3; layer++) {
      const count = layer === 0 ? 110 : layer === 1 ? 150 : 120;
      for (let k = 0; k < count; k++) {
        const a = r() * Math.PI * 2;
        const d = Math.pow(r(), 0.65) * S * (0.37 - layer * 0.03);
        const x = Math.cos(a) * d * 1.18;
        const y = Math.sin(a) * d * 0.52 - layer * S * 0.035;
        const lum = (0.48 + layer * 0.24) * (0.82 + r() * 0.34);
        const R = Math.min(255, 28 * lum) | 0;
        const G = Math.min(255, 62 * lum) | 0;
        const B = Math.min(255, 44 * lum) | 0;
        ctx.strokeStyle = `rgb(${R},${G},${B})`;
        ctx.lineWidth = 2.0 + r() * 1.6;
        ctx.lineCap = 'round';
        // Upward-curving pine needle fan (5 needles radiating from fascicle)
        const baseAng = -Math.PI / 2 + (x / (S * 0.42)) * 0.85 + (r() - 0.5) * 0.5;
        for (let n = -2; n <= 2; n++) {
          const na = baseAng + n * 0.24 + (r() - 0.5) * 0.08;
          const nl = S * (0.058 + r() * 0.048);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(na) * nl, y + Math.sin(na) * nl);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return tex;
}

function makeLeafSprayAtlas() {
  const cols = 3, S = 384;
  const cv = document.createElement('canvas');
  cv.width = cols * S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  for (let c = 0; c < cols; c++) {
    const r = rng(811 + c * 43);
    ctx.save();
    ctx.translate(c * S + S / 2, S / 2);
    const leaves = c === 2 ? 125 : 165;
    for (let k = 0; k < leaves; k++) {
      const t = k / leaves;
      const a = r() * Math.PI * 2;
      const d = Math.pow(r(), 0.65) * S * 0.39;
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d * 0.86;
      const ang = a + (r() - 0.5) * 1.05;
      const rx = S * (0.034 + r() * 0.032);
      const ry = rx * (0.4 + r() * 0.22);
      const top = 1 - (y / (S * 0.42) * 0.5 + 0.5);
      const g = (0.52 + t * 0.48) * (0.76 + top * 0.42);
      const R = c === 2 ? 62 : 70;
      const G = c === 2 ? 108 : 124;
      const B = c === 2 ? 46 : 44;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = `rgb(${Math.min(255, R * g | 0)},${Math.min(255, G * g | 0)},${Math.min(255, B * g | 0)})`;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, -ry * 1.45, rx, 0);
      ctx.quadraticCurveTo(0, ry * 1.45, -rx, 0);
      ctx.fill();
      // Subtle painted central leaf vein
      ctx.strokeStyle = `rgba(${Math.min(255, (R + 35) * g | 0)},${Math.min(255, (G + 38) * g | 0)},${Math.min(255, (B + 20) * g | 0)},0.35)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.75, 0);
      ctx.lineTo(rx * 0.75, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return tex;
}

function makeFlowerAtlas() {
  const cols = 5, S = 192; // Cols 0..3 = wildflowers, Col 4 = Silvery-Gold Susuki Pampas Plume!
  const cv = document.createElement('canvas');
  cv.width = cols * S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const kinds = [
    { petal: '#faf6ee', heart: '#ebb834', n: 13, r: 0.21 }, // daisy
    { petal: '#f4d348', heart: '#d2961c', n: 5, r: 0.16 },  // buttercup
    { petal: '#efa8c5', heart: '#e2bc4a', n: 8, r: 0.22 },  // cosmos
    { petal: '#92b9ee', heart: '#f7ea9f', n: 5, r: 0.14 },  // forget-me-not
  ];
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(i * S, 0);
    const cx = S / 2, cy = S * 0.29;
    ctx.strokeStyle = '#3c6022';
    ctx.lineWidth = S * 0.025;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, S);
    ctx.quadraticCurveTo(cx + S * 0.05, S * 0.62, cx, cy);
    ctx.stroke();
    // Stem leaves
    ctx.fillStyle = '#4a722a';
    ctx.beginPath();
    ctx.ellipse(cx + S * 0.08, S * 0.7, S * 0.085, S * 0.026, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx - S * 0.07, S * 0.56, S * 0.075, S * 0.022, 0.5, 0, Math.PI * 2);
    ctx.fill();
    const k = kinds[i];
    for (let p = 0; p < k.n; p++) {
      const a = (p / k.n) * Math.PI * 2;
      ctx.fillStyle = k.petal;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * S * k.r * 0.56, cy + Math.sin(a) * S * k.r * 0.44, S * k.r * 0.48, S * k.r * 0.16, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = k.heart;
    ctx.beginPath();
    ctx.ellipse(cx, cy, S * k.r * 0.26, S * k.r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Col 4: Feathery Japanese Susuki (Miscanthus pampas plume) catching moon/golden light
  ctx.save();
  ctx.translate(4 * S, 0);
  const r = rng(991);
  ctx.strokeStyle = '#5c6638';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(S * 0.5, S);
  ctx.quadraticCurveTo(S * 0.48, S * 0.55, S * 0.56, S * 0.14);
  ctx.stroke();
  for (let i = 0; i < 48; i++) {
    const t = i / 48;
    const sy = S * (0.52 - t * 0.4);
    const sx = S * (0.49 + t * 0.07);
    const side = (i % 2 ? 1 : -1) * (0.3 + r() * 0.7);
    ctx.strokeStyle = `rgba(238, 228, 202, ${0.45 + r() * 0.45})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + side * S * 0.12, sy - S * 0.06, sx + side * S * 0.22 * (1 - t * 0.5), sy + S * 0.02);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return tex;
}

// ---- Shaders: Textured 3D Bark, Weathered Cedar Timber, Volumetric Crown Foliage, Multi-Blade Grass & Sculpted Granite
const barkVert = /* glsl */ `
attribute float aRank;
uniform float uTime, uWind, uPines;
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

// Volumetric 3D Crown Cluster Shader (shades the entire tree canopy as a cohesive 3D volume!)
const clusterVert = /* glsl */ `
${COMMON_UNIFORMS}
uniform float uCols, uPines, uUsePineMask, uAspectY;
attribute vec4 aData;  // x: scale, y: seed, z: atlas col, w: rank
attribute vec4 aCrown; // xyz: tree crown center, w: crown radius
attribute vec3 aTint;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vCrown;
varying vec3 vTint;
varying float vVis;
varying float vLocalY;
void main(){
  vec3 center = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  vec3 toCam = normalize(cameraPosition - center);
  vec3 right = normalize(cross(vec3(0., 1., 0.), toCam));
  vec3 up = normalize(cross(toCam, right));

  float rot = (aData.y - 0.5) * 0.45 + sin(uTime * (1.15 + aData.y * 0.5) + center.x * 0.16) * 0.07 * (0.35 + uWind);
  float cr = cos(rot), sr = sin(rot);
  vec2 q = vec2(position.x * cr - position.y * sr, (position.x * sr + position.y * cr) * uAspectY);
  float s = aData.x;
  float sway = uWind * (0.12 + 0.16 * uWind) * sin(uTime * (1.35 + aData.y * 0.6) + aData.y * 12.0 + center.x * 0.1);
  vec3 wp = center + right * (q.x * s + sway) + up * (q.y * s);

  vWorld = wp;
  vUv = vec2((position.x + 0.5 + aData.z) / uCols, position.y + 0.5);
  vCrown = aCrown;
  vTint = aTint;
  vLocalY = position.y + 0.5;
  vVis = uUsePineMask > 0.5 ? (aData.w <= uPines ? 1.0 : 0.0) : 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const clusterFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform sampler2D uMap;
uniform float uTranslucency, uDarkenNight;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vCrown;
varying vec3 vTint;
varying float vVis;
varying float vLocalY;
void main(){
  if (vVis < 0.5) discard;
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.34) discard;

  // Cohesive 3D canopy normal & interior ambient occlusion across the whole crown!
  vec3 crownOff = (vWorld - vCrown.xyz) / max(vCrown.w, 0.5);
  vec3 N = normalize(crownOff + vec3(0.0, 0.55 + (vLocalY - 0.5) * 0.45, 0.0));
  float crownRadial = clamp(length(crownOff), 0.0, 1.3);
  float canopyAO = mix(0.46, 1.06, smoothstep(0.05, 0.95, crownRadial * 0.65 + (crownOff.y * 0.5 + 0.5) * 0.55));

  vec3 V = normalize(cameraPosition - vWorld);
  vec3 albedo = t.rgb * vTint;
  albedo = mix(albedo, mix(uLand * 0.92, albedo * 0.52, 0.45), uDarkenNight * (1.0 - uSnow * 0.55));
  albedo = mix(albedo, vec3(0.85, 0.89, 0.94), uSnow * smoothstep(0.18, 0.82, N.y) * smoothstep(0.35, 0.75, vLocalY) * 0.72);

  vec3 col = painterlyLight(albedo, N, V, 0.78, uTranslucency, canopyAO);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Multi-blade Grass Tuft Shader (3 curved blades per instance = 96,000+ blades!)
const grassVert = /* glsl */ `
${COMMON_UNIFORMS}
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
  ) * (0.8 + aP.w * 0.45);

  // Traveling Ghibli coastal wind waves
  float gust = sin(uTime * 1.85 + aP.x * 0.085 + aP.z * 0.065) * 0.62
             + sin(uTime * 3.15 - aP.x * 0.20 + aP.z * 0.15) * 0.38;
  float windForce = (0.22 + uWind * 0.92) * (0.65 + 0.55 * gust);
  float lean = (0.16 + aP.w * 0.24) + windForce;
  vec3 p = aP.xyz + local;
  p.y *= 1.0 - h * 0.10 * clamp(windForce, 0.0, 1.2);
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

// 3D Cross-card Wildflowers & Susuki Pampas Plumes
const flowerVert = /* glsl */ `
${COMMON_UNIFORMS}
uniform float uCols;
attribute vec4 aData; // x: scale, y: seed, z: kind (0..4), w: yaw
attribute vec3 aPos;
varying vec2 vUv;
varying vec3 vWorld;
varying float vH;
varying float vKind;
void main(){
  float h = position.y;
  float cy = cos(aData.w), sy = sin(aData.w);
  vec3 lp = vec3(position.x * cy - position.z * sy, position.y, position.x * sy + position.z * cy) * aData.x;
  float swayAmt = aData.z > 3.5 ? (0.28 + uWind * 0.85) : (0.16 + uWind * 0.58);
  float sway = swayAmt * sin(uTime * (1.45 + aData.y * 0.65) + aPos.x * 0.13 + aPos.z * 0.11) * h * h;
  vec3 wp = aPos + lp + vec3(sway * 0.3, 0.0, sway * 0.14);
  vWorld = wp;
  vUv = vec2((uv.x + aData.z) / uCols, uv.y);
  vH = h;
  vKind = aData.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const flowerFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vWorld;
varying float vH;
varying float vKind;
void main(){
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.36) discard;
  vec3 V = normalize(cameraPosition - vWorld);
  float trans = vKind > 3.5 ? 1.15 : 0.78;
  vec3 col = painterlyLight(t.rgb, vec3(0.0, 1.0, 0.0), V, 0.65, trans, 0.82 + 0.18 * vH);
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

// Build a fast, lush 2-blade crossed botanical grass tuft geometry (4x faster rasterization!)
function buildGrassTuftGeometry() {
  const blades = [
    { dx: 0, dz: 0, yaw: 0.15, tilt: 0.08, h: 1.0, w: 0.115 },
    { dx: -0.06, dz: 0.04, yaw: 1.25, tilt: 0.16, h: 0.85, w: 0.105 },
  ];
  const geos = blades.map((b) => {
    const g = new THREE.PlaneGeometry(b.w, b.h, 1, 2);
    g.translate(0, b.h / 2, 0);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const vy = uv.getY(i);
      p.setX(i, p.getX(i) * (1 - vy * 0.88));
      p.setZ(i, p.getZ(i) + vy * vy * b.tilt);
    }
    g.rotateY(b.yaw);
    g.translate(b.dx, 0, b.dz);
    g.computeVertexNormals();
    return g;
  });
  return mergeGeos(geos);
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

function buildClusters(atlas, cols, items, { translucency = 0.55, usePineMask = false, darkenNight = 0, aspectY = 1.0 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const n = items.length;
  const mesh = new THREE.InstancedMesh(geo, null, n);
  const data = new Float32Array(n * 4);
  const crown = new Float32Array(n * 4);
  const tint = new Float32Array(n * 3);
  const m = new THREE.Matrix4();
  items.forEach((it, i) => {
    m.makeTranslation(it.pos[0], it.pos[1], it.pos[2]);
    mesh.setMatrixAt(i, m);
    data.set([it.scale, it.seed, it.col, it.rank ?? 0], i * 4);
    crown.set(it.crown, i * 4);
    tint.set(it.tint || [1, 1, 1], i * 3);
  });
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
  geo.setAttribute('aCrown', new THREE.InstancedBufferAttribute(crown, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.material = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uMap: { value: atlas },
      uCols: { value: cols },
      uTranslucency: { value: translucency },
      uUsePineMask: { value: usePineMask ? 1 : 0 },
      uDarkenNight: { value: darkenNight },
      uAspectY: { value: aspectY },
    },
    vertexShader: clusterVert,
    fragmentShader: clusterFrag,
    side: THREE.DoubleSide,
  });
  mesh.frustumCulled = false;
  return mesh;
}

export function createFoliage() {
  const group = new THREE.Group();
  const pineAtlas = makePinePadAtlas();
  const leafAtlas = makeLeafSprayAtlas();
  const flowerAtlas = makeFlowerAtlas();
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
    const pi = pathInfo(px, pz);
    if (hd < 15 || pi.dist < 5.5 || Math.hypot(px - 0, pz - 64) < 18) continue;
    const py = terrainHeight(px, pz);
    if (py < 4) continue;
    pinePlacements.push({ pos: [px, py - 0.3, pz], scale: 6.4 + rPine() * 5.2, hero: false });
  }

  const loneIdx = Math.floor(pinePlacements.length * 0.38);
  const pineWoodGeos = [];
  const pinePads = [];

  pinePlacements.forEach((p, idx) => {
    const rank = idx === loneIdx ? 0 : 0.1 + rPine() * 0.88;
    const H = p.scale;
    const base = new THREE.Vector3(...p.pos);
    const leanX = (rPine() - 0.58) * H * 0.25;
    const leanZ = (rPine() - 0.5) * H * 0.14;
    const trunkPts = [
      base,
      base.clone().add(new THREE.Vector3(leanX * 0.32, H * 0.28, leanZ * 0.3)),
      base.clone().add(new THREE.Vector3(leanX * 0.76 + (rPine() - 0.5) * H * 0.12, H * 0.62, leanZ * 0.7)),
      base.clone().add(new THREE.Vector3(leanX, H * 0.88, leanZ)),
    ];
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
        const g = 0.86 + rPine() * 0.22;
        pinePads.push({
          pos: pp.toArray(),
          scale: H * (0.24 + rPine() * 0.12),
          seed: rPine(),
          col: Math.floor(rPine() * 2),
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
        col: Math.floor(rPine() * 2),
        rank,
        crown: crownSpec,
        tint: [g * 0.94, g, g * 0.96],
      });
    }
  });

  const pineBarkMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uBarkMap: { value: barkTex }, uBarkTint: { value: new THREE.Color('#8e735c') }, uUsePineMask: { value: 1 }, uDarkenSilhouette: { value: 0.65 } },
    vertexShader: barkVert,
    fragmentShader: barkFrag,
  });
  const pineTrunksMesh = new THREE.Mesh(mergeGeos(pineWoodGeos), pineBarkMat);
  pineTrunksMesh.frustumCulled = false;
  group.add(pineTrunksMesh);
  // Horizontal niwaki cloud pads (aspectY = 0.68 gives authentic flat Japanese pine tiers!)
  group.add(buildClusters(pineAtlas, 2, pinePads, { translucency: 0.28, usePineMask: true, darkenNight: 0.56, aspectY: 0.68 }));

  // =========================================================================
  // 2. GRAND GARDEN TREE & INTERACTIVE WOODEN SWING
  // =========================================================================
  const rTree = rng(2025);
  const gY = terrainHeight(GARDEN_POS.x, GARDEN_POS.z);
  const tBase = new THREE.Vector3(GARDEN_POS.x, gY - 0.4, GARDEN_POS.z);
  const gardenWoodGeos = [];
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
    gardenWoodGeos.push(taperedTube(new THREE.CatmullRomCurve3([s, mid, e]), 10, i === 0 ? 0.30 : 0.25, 0.075, 8, 0, 3.0));
    if (i > 0) crownCenters.push(e.clone().add(new THREE.Vector3(0, 0.9, 0)));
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
  group.add(new THREE.Mesh(mergeGeos(gardenWoodGeos), oakBarkMat));

  const gardenLeaves = [];
  const gardenCrownSpec = [GARDEN_POS.x, gY + 10.2, GARDEN_POS.z, 7.2];
  for (const c of crownCenters) {
    for (let k = 0; k < 145; k++) {
      const v = new THREE.Vector3(rTree() - 0.5, rTree() - 0.5, rTree() - 0.5).normalize().multiplyScalar(Math.cbrt(rTree()) * 3.8);
      v.y *= 0.74;
      const p = c.clone().add(v);
      const g = 0.86 + rTree() * 0.28;
      gardenLeaves.push({
        pos: p.toArray(),
        scale: 1.6 + rTree() * 1.35,
        seed: rTree(),
        col: Math.floor(rTree() * 2),
        crown: gardenCrownSpec,
        tint: [g, g * 1.02, g * 0.94],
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
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, swingLen, 6), timberMat);
    rope.position.set(sx, -swingLen / 2, 0);
    const knot = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.018, 6, 10), darkTimberMat);
    knot.position.set(sx, -0.05, 0);
    swingGroup.add(rope, knot);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.075, 0.36), darkTimberMat);
  seat.position.set(0, -swingLen, 0);
  swingGroup.add(seat);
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
  const beachJoinY = terrainHeight(PIER_POS.x, PIER_Z1 + 3.2);
  const rampLen = 3.5;
  const rampAngle = Math.atan2(PIER_Y - beachJoinY, rampLen);
  const ramp = new THREE.BoxGeometry(PIER_W - 0.1, 0.09, rampLen);
  ramp.rotateX(rampAngle);
  ramp.translate(PIER_POS.x, (PIER_Y + beachJoinY) / 2, PIER_Z1 + rampLen / 2 - 0.15);
  pierGeos.push(ramp);

  // Hanging lantern post at the seaward tip of the pier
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
  const hVerts = [], hNrms = [], hUvs = [], hIdx = [];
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
      hNrms.push(v0 * 0.7, 0.5, (0.5 - u0) * 0.3);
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
  hullGeo.setAttribute('normal', new THREE.Float32BufferAttribute(hNrms, 3));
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

  // Thwart benches & resting oars inside the skiff + warm bow lantern
  for (const bz of [-0.9, 0.55]) {
    const th = new THREE.BoxGeometry(1.38, 0.05, 0.28);
    th.translate(0, 0.30, bz);
    boatGeos.push(th);
  }
  for (const side of [-1, 1]) {
    const oar = new THREE.CylinderGeometry(0.022, 0.028, 2.8, 6);
    oar.rotateX(Math.PI / 2 + 0.05);
    oar.rotateZ(side * 0.08);
    oar.translate(side * 0.48, 0.38, 0.1);
    boatGeos.push(oar);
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
  const wireVerts = [];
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
        if (by < 2.2) continue;
        const rad = 1.25 + rPath() * 1.45;
        const center = new THREE.Vector3(bx, by + rad * 0.55, bz);
        const shrubCrown = [center.x, center.y, center.z, rad * 1.15];
        const tufts = 7 + Math.floor(rPath() * 5);
        for (let k = 0; k < tufts; k++) {
          const v = new THREE.Vector3(rPath() - 0.5, (rPath() - 0.25) * 0.7, rPath() - 0.5).normalize().multiplyScalar(Math.cbrt(rPath()) * rad);
          const p = center.clone().add(v);
          const g = 0.78 + rPath() * 0.34;
          bushLeaves.push({
            pos: p.toArray(),
            scale: 1.45 + rPath() * 0.95,
            seed: rPath(),
            col: 2,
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

  group.add(buildClusters(leafAtlas, 3, [...gardenLeaves, ...bushLeaves], { translucency: 0.72, usePineMask: false, darkenNight: 0.14 }));

  if (poleWoodGeos.length) {
    const poleMat = new THREE.ShaderMaterial({
      uniforms: { ...U, uBarkMap: { value: barkTex }, uBarkTint: { value: new THREE.Color('#7a6552') }, uUsePineMask: { value: 0 }, uDarkenSilhouette: { value: 0.15 } },
      vertexShader: barkVert,
      fragmentShader: barkFrag,
    });
    group.add(new THREE.Mesh(mergeGeos(poleWoodGeos), poleMat));

    // Telegraph overhead wires + sagging coastal fence ropes
    for (let i = 0; i < poleTops.length - 1; i++) {
      const A = poleTops[i], B = poleTops[i + 1];
      for (const off of [-0.92, 0, 0.92]) {
        const pA = A.top.clone().add(new THREE.Vector3(A.rx * off, 0.06, A.rz * off));
        const pB = B.top.clone().add(new THREE.Vector3(B.rx * off, 0.06, B.rz * off));
        for (let k = 0; k < 14; k++) {
          const t0 = k / 14, t1 = (k + 1) / 14;
          const v0 = pA.clone().lerp(pB, t0); v0.y -= Math.sin(t0 * Math.PI) * 1.15;
          const v1 = pA.clone().lerp(pB, t1); v1.y -= Math.sin(t1 * Math.PI) * 1.15;
          wireVerts.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
        }
      }
    }
    for (let i = 0; i < fenceTops.length - 1; i++) {
      const pA = fenceTops[i], pB = fenceTops[i + 1];
      for (let k = 0; k < 8; k++) {
        const t0 = k / 8, t1 = (k + 1) / 8;
        const v0 = pA.clone().lerp(pB, t0); v0.y -= Math.sin(t0 * Math.PI) * 0.16;
        const v1 = pA.clone().lerp(pB, t1); v1.y -= Math.sin(t1 * Math.PI) * 0.16;
        wireVerts.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    group.add(new THREE.LineSegments(wg, new THREE.ShaderMaterial({
      uniforms: { ...U },
      vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `${COMMON_UNIFORMS}${NOISE}${SKY}${FOG} varying vec3 vWorld; void main(){ gl_FragColor = vec4(applyFog(vec3(0.11, 0.10, 0.09), vWorld), 1.0); }`,
    })));
  }

  // Carved Japanese Stone Lanterns (Tōrō) at LANTERN_POSITIONS
  const stoneMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uDetailMap: { value: detailTex } },
    vertexShader: stdVert,
    fragmentShader: rockFrag,
  });
  const lanternStoneGeos = [];
  const lanternCoreGeos = [];
  for (const [lx, ly, lz] of LANTERN_POSITIONS) {
    const baseFoot = new THREE.CylinderGeometry(0.28, 0.34, 0.18, 6);
    baseFoot.translate(lx, ly, lz);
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
    g.rotateY(rRock() * Math.PI * 2);
    g.translate(x, y, z);
    rockGeos.push(g);
  });
  const rocksMesh = new THREE.Mesh(mergeGeos(rockGeos), stoneMat);
  rocksMesh.frustumCulled = false;
  group.add(rocksMesh);

  // =========================================================================
  // 6. LUSH CROSSED BOTANICAL GRASS TUFTS (19,000 TUFTS = 38,000 CURVED BLADES)
  // =========================================================================
  const rGrass = rng(5050);
  const NB = 19000;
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
    } else {
      x = -165 + rGrass() * 250;
      z = 8 + rGrass() * 150;
    }
    const y = terrainHeight(x, z);
    if (y < 2.1) continue;
    const pi = pathInfo(x, z);
    if (pi.dist < 1.8) continue;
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
  const f1 = new THREE.PlaneGeometry(0.58, 0.88);
  f1.translate(0, 0.44, 0);
  const f2 = new THREE.PlaneGeometry(0.58, 0.88);
  f2.rotateY(Math.PI / 2);
  f2.translate(0, 0.44, 0);
  const crossFlowerGeo = mergeGeos([f1, f2]);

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
      if (pathInfo(fx, fz).dist < 2.1) continue;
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
    if (terrainNormal(sx, sz).y < 0.75) continue;
    flowerList.push([sx, sy - 0.05, sz, 1.05 + rFl() * 0.65, rFl(), 4, rFl() * Math.PI]);
  }

  const flGeo = new THREE.InstancedBufferGeometry();
  flGeo.index = crossFlowerGeo.index;
  flGeo.setAttribute('position', crossFlowerGeo.attributes.position);
  flGeo.setAttribute('uv', crossFlowerGeo.attributes.uv);
  const flPos = new Float32Array(flowerList.length * 3);
  const flData = new Float32Array(flowerList.length * 4);
  flowerList.forEach((f, i) => {
    flPos.set([f[0], f[1], f[2]], i * 3);
    flData.set([f[3], f[4], f[5], f[6]], i * 4);
  });
  flGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(flPos, 3));
  flGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(flData, 4));
  flGeo.instanceCount = flowerList.length;
  const flowersMesh = new THREE.Mesh(flGeo, new THREE.ShaderMaterial({
    uniforms: { ...U, uMap: { value: flowerAtlas }, uCols: { value: 5 } },
    vertexShader: flowerVert,
    fragmentShader: flowerFrag,
    side: THREE.DoubleSide,
  }));
  flowersMesh.frustumCulled = false;
  group.add(flowersMesh);

  // =========================================================================
  // 8. LONE SILHOUETTE FIGURE ON THE CREST (FOR GUNJŌ CINEMA MODE)
  // =========================================================================
  const figCv = document.createElement('canvas');
  figCv.width = 128; figCv.height = 128;
  const fctx = figCv.getContext('2d');
  fctx.fillStyle = '#fff';
  fctx.translate(64, 128);
  fctx.beginPath(); fctx.arc(0, -110, 8.5, 0, Math.PI * 2); fctx.fill();
  fctx.beginPath();
  fctx.moveTo(-13, -98); fctx.lineTo(13, -98); fctx.lineTo(19, -48); fctx.lineTo(-17, -46);
  fctx.closePath(); fctx.fill();
  fctx.fillRect(-10, -50, 7.5, 50);
  fctx.fillRect(3.5, -50, 7.5, 50);
  const figTex = new THREE.CanvasTexture(figCv);
  const figGeo = withRank(new THREE.PlaneGeometry(1.85, 1.85), 0);
  figGeo.translate(0, 0.925, 0);
  const figMesh = new THREE.Mesh(figGeo, new THREE.ShaderMaterial({
    uniforms: { ...U, uMap: { value: figTex }, uFigVis: { value: 0 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vWorld;
      void main(){
        vec3 c = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
        vec3 right = normalize(cross(vec3(0., 1., 0.), cameraPosition - c));
        vec3 wp = c + right * position.x + vec3(0., 1., 0.) * position.y;
        vWorld = wp; vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `
      ${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}
      uniform sampler2D uMap; uniform float uFigVis;
      varying vec2 vUv; varying vec3 vWorld;
      void main(){
        if (uFigVis < 0.02) discard;
        if (texture2D(uMap, vUv).a < 0.45) discard;
        vec3 col = applyFog(uLand * 0.65, vWorld);
        gl_FragColor = vec4(col, uFigVis);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
  }));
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
    pushSwing(impulse = 0.75) {
      swingState.vel += impulse;
      swingState.vel = clamp(swingState.vel, -1.6, 1.6);
    },
    update(dt, mood, elapsed, cameraPos, isExplore) {
      // Pendulum swing physics
      const windPush = (0.06 + mood.wind * 0.14) * Math.sin(elapsed * 0.95);
      const accel = -2.2 * swingState.angle - 0.36 * swingState.vel + windPush;
      swingState.vel += accel * dt;
      swingState.angle += swingState.vel * dt;
      swingGroup.rotation.x = swingState.angle;
      swingGroup.rotation.z = 0.025 * Math.sin(elapsed * 0.65) * (0.5 + mood.wind);

      // Buoyant rowboat pitching & rolling with real ocean Gerstner waves!
      const wyC = waveHeightAt(boatBaseX, boatBaseZ);
      const wyF = waveHeightAt(boatBaseX, boatBaseZ - 1.8);
      const wyR = waveHeightAt(boatBaseX + 0.8, boatBaseZ);
      boatGroup.position.y = Math.max(-0.5, wyC) + 0.06;
      boatGroup.rotation.x = Math.atan2(wyF - wyC, 1.8) * 0.55;
      boatGroup.rotation.z = Math.atan2(wyC - wyR, 0.8) * 0.5 + Math.sin(elapsed * 1.1) * 0.03;
      boatGroup.rotation.y = 0.18 + Math.sin(elapsed * 0.42) * 0.06;

      // Gunjo silhouette visibility
      const figDist = cameraPos ? Math.hypot(cameraPos.x - FIGURE_POS[0], cameraPos.z - FIGURE_POS[2]) : 50;
      const figFade = isExplore ? smoothstep(6, 18, figDist) : 1;
      figMesh.material.uniforms.uFigVis.value = mood.figure * figFade;
      figMesh.visible = figMesh.material.uniforms.uFigVis.value > 0.01;
    },
  };
}
