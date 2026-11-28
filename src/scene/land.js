import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';

// The hill of the cover: a ridge descending diagonally into the sea, pines along its crest.
const P0 = new THREE.Vector3(-50, -2.5, -14);
const P1 = new THREE.Vector3(63, 46, 18);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// crest point at u in [0,1] (with gentle irregularity)
export function crest(u) {
  const p = new THREE.Vector3().lerpVectors(P0, P1, u);
  p.y += Math.sin(u * 17.0) * 0.9 + Math.sin(u * 41.0 + 1.3) * 0.35 - Math.pow(Math.max(0, 1 - u), 3) * 2.0;
  if (u > 1) p.y -= (u - 1) * (u - 1) * 190; // round the far end of the hill
  return p;
}

const landVert = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const landFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float grass = fbm3(vWorld.xz * 0.35) * 0.5 + 0.5;
  vec3 col = uLand * (0.55 + 0.6 * grass);
  col += uGlow * 0.004 * max(dot(n, uMoonDir), 0.0);
  col = mix(col, applyFog(col, vWorld), 0.6);
  gl_FragColor = vec4(col, 1.0);
}
`;

const U_MAX = 1.35;
function buildLand() {
  const NU = 180;
  const NV = 24;
  const verts = [];
  const idx = [];
  const toward = new THREE.Vector3(-0.27, 0, 0.96).normalize(); // from crest toward the viewer
  const r = rng(7);
  // land surface: crest -> toward the viewer, sloping gently down
  for (let i = 0; i <= NU; i++) {
    const u = (i / NU) * U_MAX;
    const c = crest(u);
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      const w = v * v * 140;
      const p = c.clone().addScaledVector(toward, w);
      p.y = c.y - Math.pow(v, 1.3) * (6 + u * 14) + (j > 0 ? (r() - 0.5) * 0.5 : 0);
      verts.push(p.x, p.y, p.z);
    }
  }
  const row = NV + 1;
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // cliff skirt: crest straight down below the water (seen from underwater too)
  const base = verts.length / 3;
  const away = toward.clone().multiplyScalar(-1);
  for (let i = 0; i <= NU; i++) {
    const c = crest((i / NU) * U_MAX);
    verts.push(c.x, c.y, c.z);
    const m = c.clone().addScaledVector(away, 6);
    verts.push(m.x, Math.min(c.y * 0.35, c.y - 6), m.z);
    const d = c.clone().addScaledVector(away, 30);
    verts.push(d.x, -90, d.z);
  }
  for (let i = 0; i < NU; i++) {
    for (let k = 0; k < 2; k++) {
      const a = base + i * 3 + k;
      const b = base + (i + 1) * 3 + k;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---- pines: billboards drawn procedurally (Japanese black pine silhouettes)
function drawPine(ctx, x0, size, seed) {
  const r = rng(seed);
  ctx.save();
  ctx.translate(x0 + size / 2, size);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  const H = size * (0.78 + r() * 0.16);
  const lean = (r() - 0.5) * 0.5 - 0.15;
  // trunk as a bent curve
  const pts = [];
  let x = 0;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    x += lean * size * 0.03 + Math.sin(t * 5 + r() * 2) * size * 0.006;
    pts.push([x, -t * H * 0.82]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = size * (0.035 - i * 0.0022);
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
    ctx.stroke();
  }
  // flat cloud-like foliage pads on branches
  const pads = 4 + Math.floor(r() * 3);
  for (let p = 0; p < pads; p++) {
    const t = 0.45 + (p / pads) * 0.55 + (r() - 0.5) * 0.06;
    const k = Math.min(pts.length - 1, Math.floor(t * 12));
    const [bx, by] = pts[k];
    const dir = p % 2 ? 1 : -1;
    const len = size * (0.12 + r() * 0.2) * (1.1 - t * 0.5);
    const ex = bx + dir * len;
    const ey = by - len * 0.25;
    ctx.lineWidth = size * 0.012;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo((bx + ex) / 2, by - len * 0.3, ex, ey);
    ctx.stroke();
    const pw = size * (0.13 + r() * 0.12) * (1.15 - t * 0.4);
    const ph = pw * (0.32 + r() * 0.12);
    for (let b = 0; b < 7; b++) {
      const ox = ex + (r() - 0.5) * pw * 1.1;
      const oy = ey - r() * ph * 0.7;
      ctx.beginPath();
      ctx.ellipse(ox, oy, pw * (0.35 + r() * 0.3), ph * (0.45 + r() * 0.3), 0, Math.PI, 0);
      ctx.fill();
    }
  }
  // crown
  const [tx, ty] = pts[pts.length - 1];
  for (let b = 0; b < 8; b++) {
    ctx.beginPath();
    ctx.ellipse(tx + (r() - 0.5) * size * 0.18, ty + (r() - 0.3) * size * 0.06, size * (0.07 + r() * 0.07), size * 0.05, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

function drawFigure(ctx, S) {
  ctx.fillStyle = '#fff';
  ctx.save();
  ctx.translate(S / 2, S);
  const h = S * 0.92;
  ctx.beginPath();
  ctx.arc(0, -h + S * 0.07, S * 0.065, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath(); // coat
  ctx.moveTo(-S * 0.1, -h + S * 0.16);
  ctx.lineTo(S * 0.1, -h + S * 0.16);
  ctx.lineTo(S * 0.15, -S * 0.38);
  ctx.lineTo(-S * 0.13, -S * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-S * 0.08, -S * 0.4, S * 0.06, S * 0.4);
  ctx.fillRect(S * 0.03, -S * 0.4, S * 0.06, S * 0.4);
  ctx.restore();
}

const billVert = /* glsl */ `
uniform float uTime, uWind, uPines, uFigure;
attribute vec4 aData; // x: scale, y: seed, z: variant (0..3, 4 = figure), w: rank
varying vec2 vUv;
varying vec3 vWorld;
varying float vVis;
void main(){
  vec3 center = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  vec3 toCam = cameraPosition - center;
  vec3 right = normalize(cross(vec3(0., 1., 0.), toCam));
  float s = aData.x;
  vec2 q = position.xy; // x in [-0.5, 0.5], y in [0, 1]
  float sway = uWind * (0.06 + 0.1 * uWind) * sin(uTime * (1.1 + aData.y * 0.6) + aData.y * 9.0) * q.y * q.y;
  vec3 wp = center + right * (q.x + sway - uWind * 0.08 * q.y * q.y) * s + vec3(0., 1., 0.) * q.y * s;
  vWorld = wp;
  vUv = vec2((q.x + 0.5 + min(aData.z, 4.0)) / 5.0, q.y);
  bool isFig = aData.z > 3.5;
  vVis = isFig ? uFigure : (aData.w <= uPines ? 1.0 : 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const billFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vWorld;
varying float vVis;
void main(){
  if (vVis < 0.01) discard;
  float a = texture2D(uMap, vUv).r;
  if (a < 0.45) discard;
  if (hash12(floor(gl_FragCoord.xy)) > vVis) discard; // dithered fade
  vec3 col = mix(uLand * 0.7, applyFog(uLand * 0.7, vWorld), 0.6);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createLand() {
  const group = new THREE.Group();
  const land = new THREE.Mesh(
    buildLand(),
    new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: landVert, fragmentShader: landFrag, side: THREE.DoubleSide })
  );
  land.frustumCulled = false;
  group.add(land);

  // atlas: 4 pine variants + figure
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S * 5;
  cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 4; i++) drawPine(ctx, i * S, S, 11 + i * 31);
  ctx.save();
  ctx.translate(4 * S, 0);
  drawFigure(ctx, S);
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const r = rng(99);
  const placements = [];
  // pines along the crest, thinning toward the water
  let u = 0.06;
  while (u < 0.97) {
    if (u > 0.31 && u < 0.4) {
      u += 0.03;
      continue;
    }
    const nearHero = HERO_PINES.some((h) => Math.abs(h.u - u) < 0.03);
    if (!nearHero) placements.push({ u, scale: 3.2 + r() * 3.6 + u * 2.5, variant: Math.floor(r() * 4) });
    u += 0.025 + r() * 0.07;
  }
  for (const h of HERO_PINES) placements.push({ u: h.u, scale: h.scale, variant: h.variant });
  const lone = Math.floor(placements.length * 0.42);
  const count = placements.length + 1;
  const mesh = new THREE.InstancedMesh(geo, null, count);
  const data = new Float32Array(count * 4);
  const m = new THREE.Matrix4();
  placements.forEach((p, i) => {
    const c = crest(p.u);
    c.z += 0.6; // a little on the viewer's side of the crest
    c.y -= 0.4;
    m.makeTranslation(c.x, c.y, c.z);
    mesh.setMatrixAt(i, m);
    data.set([p.scale, r(), p.variant, i === lone ? 0 : 0.1 + r() * 0.9], i * 4);
  });
  // the figure for "Prussian Blue": tiny, standing on the crest
  const fc = crest(0.35);
  fc.z += 0.8;
  fc.y -= 0.3;
  m.makeTranslation(fc.x, fc.y, fc.z);
  mesh.setMatrixAt(count - 1, m);
  data.set([1.85, 0.5, 4, 0], (count - 1) * 4);
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
  mesh.material = new THREE.ShaderMaterial({
    uniforms: { ...U, uMap: { value: tex } },
    vertexShader: billVert,
    fragmentShader: billFrag,
    side: THREE.DoubleSide,
  });
  mesh.frustumCulled = false;
  group.add(mesh);
  return group;
}

// two tall pines placed on purpose, for shots framed through their branches
export const HERO_PINES = [
  { u: 0.58, scale: 8.5, variant: 1 },
  { u: 0.8, scale: 9.5, variant: 2 },
];
export function pineBase(u) {
  const c = crest(u);
  return [c.x, c.y - 0.4, c.z + 0.6];
}

export const FIGURE_POS = (() => {
  const c = crest(0.35);
  return [c.x, c.y, c.z];
})();
