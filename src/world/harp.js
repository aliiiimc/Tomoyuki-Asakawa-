import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { COMMON_UNIFORMS, FOG, NOISE, SKY } from '../gl/chunks.js';
import { modeller, BARK, CLOTH, GLAZE, LACQUER, METAL, PAINT, TIMBER } from './kit.js';
import { craftMaterial } from './craft.js';
import { STAGE } from './lagoon.js';

// A concert harp on the moon deck, seen in profile through the ring. Forty
// strings, each of them real: it can be swept with a finger or a mouse.
export const STRINGS = 40;
const SCALE = 1.1, V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const BASE = V(-0.24, 0.25), SHOULDER = V(0.40, 1.30);
const NECK = new THREE.CatmullRomCurve3([V(0.47, 1.40), V(0.39, 1.485), V(0.24, 1.47), V(0.06, 1.445), V(-0.10, 1.50), V(-0.24, 1.655), V(-0.35, 1.765), V(-0.42, 1.80)]);

function neckAt(x) {
  let a = 0, b = 1;
  for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (NECK.getPoint(m).x > x) a = m; else b = m; }
  return NECK.getPoint((a + b) / 2);
}
const lines = Array.from({ length: STRINGS }, (_, i) => {
  const s = i / (STRINGS - 1), foot = BASE.clone().lerp(SHOULDER, Math.pow(s, 0.94)), head = neckAt(foot.x - 0.035 * (1 - s));
  return { foot, head: head.add(V(0, -0.045 + 0.012 * (1 - s))) };
});

function body() {
  const m = modeller(47), WOOD = [0.36, 0.155, 0.062], GILT = [0.95, 0.64, 0.24], SPRUCE = [0.78, 0.60, 0.38];
  const along = SHOULDER.clone().sub(BASE), L = along.length(), dir = along.clone().normalize(), out = V(dir.y, -dir.x);
  // The sound box: half a shell behind a flat table, wide at the foot.
  const low = BASE.clone().addScaledVector(dir, -0.09), high = SHOULDER.clone().addScaledVector(dir, 0.13);
  const wide = (v) => 0.215 - 0.115 * v, deep = (v) => 0.165 - 0.085 * v;
  m.ink(WOOD, LACQUER).sheet(16, 18, (u, v) => { const a = (u - 0.5) * Math.PI, p = low.clone().lerp(high, v); p.addScaledVector(out, Math.cos(a) * deep(v)); return [p.x, p.y, Math.sin(a) * wide(v), u, v * L]; });
  m.ink(SPRUCE, TIMBER).sheet(6, 18, (u, v) => { const p = low.clone().lerp(high, v).addScaledVector(out, -0.006); return [p.x, p.y, (2 * u - 1) * wide(v) * 0.985, u * 0.4 + 3, v * L]; });
  for (const v of [0, 1]) { const p = low.clone().lerp(high, v); m.ink(WOOD, LACQUER).sheet(14, 1, (u, k) => { const a = (u - 0.5) * Math.PI, q = p.clone().addScaledVector(out, Math.cos(a) * deep(v) * k); return [q.x, q.y, Math.sin(a) * wide(v) * (k * 0.999 + 0.001)]; }); }
  // Gilded lines and a few painted leaves on the table; five ports at the back.
  m.ink(GILT, METAL);
  for (const s of [-1, 1]) m.tube(Array.from({ length: 9 }, (_, i) => { const v = i / 8, p = low.clone().lerp(high, v).addScaledVector(out, -0.009); return [p.x, p.y, s * wide(v) * 0.90]; }), 0.0032, 0.0032, 5, 20);
  m.tube([low.clone().addScaledVector(out, -0.010).toArray(), high.clone().addScaledVector(out, -0.010).toArray()].map((p) => p), 0.006, 0.005, 5, 10);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const v = 0.06 + i * 0.045, p = low.clone().lerp(high, v).addScaledVector(out, -0.012); m.add(new THREE.SphereGeometry(1, 8, 5).scale(0.004, 0.030 - i * 0.002, 0.009), p.x, p.y, s * (0.05 + 0.016 * i), 0, s * 0.9, -0.55); }
  m.ink([0.02, 0.012, 0.008], PAINT);
  for (let i = 0; i < 5; i++) { const v = 0.18 + i * 0.16, p = low.clone().lerp(high, v).addScaledVector(out, deep(v) * 1.003); m.add(new THREE.CircleGeometry(1, 16).scale(0.020, 0.052, 1), p.x, p.y, 0, Math.PI / 2, 0, 0); }
  // Foot, feet and the seven pedals.
  m.ink(WOOD, LACQUER).box(0.60, 0.13, 0.44, -0.18, 0.115, 0, 0, 0, 0, 0.03).box(0.66, 0.035, 0.49, -0.18, 0.045, 0, 0, 0, 0, 0.014).box(0.50, 0.05, 0.36, -0.20, 0.20, 0, 0, 0, 0, 0.02);
  m.ink(GILT, METAL).box(0.605, 0.012, 0.445, -0.18, 0.165, 0, 0, 0, 0, 0.004);
  for (const [x, z] of [[-0.45, -0.2], [-0.45, 0.2], [0.09, -0.2], [0.09, 0.2]]) m.orb(0.034, x, 0.026, z, 1.2, 0.8, 1.2, 8);
  for (let i = 0; i < 7; i++) { const a = -0.95 + i * 0.317; m.tube([[0.08, 0.10, Math.sin(a) * 0.16], [0.15 + Math.cos(a) * 0.06, 0.115 + 0.012 * (i % 3), Math.sin(a) * 0.21], [0.19 + Math.cos(a) * 0.07, 0.10 + 0.012 * (i % 3), Math.sin(a) * 0.235]], 0.009, 0.013, 6, 6); }
  // The column: fluted, gilded, with a crown of leaves.
  m.ink(GILT, METAL).at(-0.42, 0, 0, () => {
    m.sheet(48, 1, (u, v) => { const a = u * Math.PI * 2, f = 0.036 * (1 - 0.13 * Math.abs(Math.sin(a * 6))) * (1 - 0.12 * v); return [Math.cos(a) * f, 0.34 + v * 1.24, Math.sin(a) * f]; });
    m.turn([[0.085, 0.20], [0.088, 0.225], [0.060, 0.245], [0.066, 0.27], [0.047, 0.30], [0.052, 0.325], [0.037, 0.345]], 0, 0, 0, 24);
    m.turn([[0.034, 1.565], [0.048, 1.585], [0.036, 1.61], [0.045, 1.66], [0.060, 1.73], [0.066, 1.79], [0.058, 1.815], [0.066, 1.84], [0.050, 1.87], [0.028, 1.90], [0.030, 1.925], [0.014, 1.965], [0, 1.985]], 0, 0, 0, 24);
    for (const [y, n, s] of [[1.66, 8, 1], [1.735, 8, 1.15], [0.285, 7, 1.1]]) for (let i = 0; i < n; i++) m.at(0, y, 0, () => m.sheet(2, 4, (u, v) => { const a = 2 * u - 1; return [a * 0.017 * s * Math.sin(v * 2.6 + 0.35), v * 0.075 * s, 0.040 + 0.030 * v * v * s - 0.004 * a * a]; }), { ry: i * 2 * Math.PI / n + y });
  });
  // The neck: a swept board, brass plates and forty tuning pins.
  const N = 34, ring = (t) => { const p = NECK.getPoint(t), d = NECK.getTangent(t), n = V(-d.y, d.x), h = 0.052 + 0.020 * Math.sin(t * 3) + 0.018 * t; return [p, n, h]; };
  m.ink(WOOD, LACQUER).sheet(12, N, (u, v) => { const [p, n, h] = ring(v), a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = Math.pow(c ** 6 + s ** 6, -1 / 6); return [p.x + n.x * c * q * h, p.y + n.y * c * q * h, s * q * 0.026]; });
  for (const z of [-1, 1]) m.ink([0.80, 0.55, 0.22], METAL).sheet(2, N, (u, v) => { const [p, n, h] = ring(0.04 + 0.90 * v), k = -0.72 + u * 1.0; return [p.x + n.x * k * h, p.y + n.y * k * h, z * 0.0275]; });
  m.ink([0.70, 0.68, 0.64], METAL);
  for (const { head } of lines) m.rod(0.0042, 0.0042, 0.094, head.x, head.y + 0.055, 0, 0, Math.PI / 2, 0, 6).rod(0.0028, 0.0028, 0.05, head.x + 0.002, head.y + 0.012, 0.012, 0, Math.PI / 2, 0, 5);
  return m.build();
}

const stringVert = /* glsl */ `
${COMMON_UNIFORMS}
attribute vec3 aFoot, aHead, aHue;
attribute float aIndex;
uniform vec2 uPluck[${STRINGS}]; // when, how hard
varying vec3 vWorld, vHue;
varying vec3 vLine; // across, along, how wide it swings
varying float vGlow;
void main(){
  vec2 pl = uPluck[int(aIndex + 0.5)];
  float age = max(uTime - pl.x, 0.0), low = 1.0 - aIndex / ${(STRINGS - 1).toFixed(1)};
  float ring = pl.y * exp(-age * mix(2.6, 0.95, low));
  float s = position.y;
  vec3 a = (modelMatrix * vec4(aFoot, 1.0)).xyz, b = (modelMatrix * vec4(aHead, 1.0)).xyz, p = mix(a, b, s);
  // The eye never sees the string itself while it sounds, only where it has been.
  float swing = ring * (0.006 + 0.013 * low) * (sin(3.14159 * s) + 0.35 * sin(9.42478 * s) * exp(-age * 3.0));
  float dist = distance(p, cameraPosition), fine = max(0.0011 + 0.0011 * low, dist * 0.00052);
  vec3 side = normalize(cross(b - a, cameraPosition - p));
  float w = fine + abs(swing);
  p += side * position.x * w;
  vWorld = p;
  vHue = aHue;
  vLine = vec3(position.x, s, fine / w);
  vGlow = ring;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const stringFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld, vHue, vLine;
varying float vGlow;
void main(){
  float edge = smoothstep(1.0, 0.82, abs(vLine.x));
  // A vibrating string is brightest where it turns back.
  float turnback = 0.35 + 0.65 * pow(abs(vLine.x), 5.0);
  float seen = mix(turnback, 1.0, smoothstep(0.5, 1.0, vLine.z)) * mix(0.30, 1.0, vLine.z);
  vec3 light = uSkyTop * 0.4 + uSkyMid * 0.35 + uSkyHorizon * 0.35 + (uMoonColor * 0.5 + uGlow * 0.4) * uSunPower * (0.4 + 0.6 * uMoonVisible);
  vec3 col = vHue * light * 1.15 + mix(vec3(0.35, 0.85, 1.0), vec3(1.0, 0.82, 0.5), uSun) * vGlow * 1.7;
  gl_FragColor = vec4(applyFog(col, vWorld), edge * clamp(seen + vGlow * 0.35, 0.0, 1.0));
}
`;

export function createHarp() {
  const group = new THREE.Group();
  group.name = 'Water garden · harp';
  group.position.set(STAGE.x + 0.05, STAGE.y, STAGE.z + 0.1);
  group.scale.setScalar(SCALE);
  const wood = new THREE.Mesh(body(), craftMaterial());
  wood.name = 'Harp · body';
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
  for (let i = 0; i <= 14; i++) { pos.push(-1, i / 14, 0, 1, i / 14, 0); if (i < 14) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const inst = (name, size, of) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(lines.flatMap(of)), size));
  inst('aFoot', 3, (l) => l.foot.toArray());
  inst('aHead', 3, (l) => l.head.toArray());
  // As on every harp, C is red and F is blue, so that a hand can find its way.
  inst('aHue', 3, (_, i) => (i % 7 === 0 ? [0.95, 0.16, 0.12] : i % 7 === 3 ? [0.14, 0.20, 0.55] : [0.98, 0.93, 0.82]));
  inst('aIndex', 1, (_, i) => [i]);
  g.instanceCount = STRINGS;
  const uPluck = { value: lines.map(() => new THREE.Vector2(-100, 0)) };
  const strings = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uPluck }, vertexShader: stringVert, fragmentShader: stringFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  strings.name = 'Harp · strings';
  strings.frustumCulled = false;
  strings.renderOrder = 3;
  group.add(wood, strings);
  group.updateMatrixWorld(true);

  const foot = lines.map((l) => group.localToWorld(l.foot.clone())), head = lines.map((l) => group.localToWorld(l.head.clone()));
  const a = V(0, 0), b = V(0, 0);
  // Screen-space test: which strings does the segment from p to q cross?
  function screen(i, camera) {
    a.copy(foot[i]).project(camera); b.copy(head[i]).project(camera);
    return a.z < 1 && b.z < 1;
  }
  return {
    group,
    middle: (i) => foot[i].clone().lerp(head[i], 0.5),
    pluck(i, strength = 0.8) { uPluck.value[i].set(U.uTime.value, Math.min(1.2, strength)); },
    /** Strings crossed between two pointer positions, in the order the finger meets them. */
    sweep(p, q, camera) {
      const hits = [];
      for (let i = 0; i < STRINGS; i++) {
        if (!screen(i, camera)) continue;
        const rx = q.x - p.x, ry = q.y - p.y, sx = b.x - a.x, sy = b.y - a.y, d = rx * sy - ry * sx;
        if (Math.abs(d) < 1e-9) continue;
        const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / d, u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / d;
        if (t > 0 && t <= 1 && u > -0.04 && u < 1.04) hits.push([t, i]);
      }
      return hits.sort((m, n) => m[0] - n[0]).map((h) => h[1]);
    },
    /** The string under a single touch, if one is near enough. */
    nearest(p, camera, reach = 0.035) {
      let best = -1, least = reach;
      for (let i = 0; i < STRINGS; i++) {
        if (!screen(i, camera)) continue;
        const k = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
        const d = Math.hypot((p.x - a.x - (b.x - a.x) * k) * camera.aspect, p.y - a.y - (b.y - a.y) * k);
        if (d < least) { least = d; best = i; }
      }
      return best;
    },
  };
}
