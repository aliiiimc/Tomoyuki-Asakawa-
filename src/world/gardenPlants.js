import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import { canopy, PINE, SAKURA, LEAF, AJISAI, MOMIJI, ICHO, TSUBAKI, UME } from './botany.js';
import { mendNormals, modeller, rng, BARK, PETAL } from './kit.js';
import { LAMPLIGHT, duskUniform, lampUniform } from './craft.js';
import { createStrandTexture } from './textures.js';
import { pathInfo, terrainHeight, terrainNormal } from './terrain.js';
import { CHERRY, GINKGO, INLET, ISLET, LAGOON, PLANKS, STAGE, WILLOW, shoreDistance } from './lagoon.js';
import { verandaLocal } from './gardenCraft.js';

const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---- Trees that keep to their own shore --------------------------------------
// A trunk, a few limbs reaching towards the light over the water, and pads of
// leaves laid along them. `flat` spreads the pads into layers, as a maple does.
function tree(m, pads, solid, { x, z, h, lean = [0, 0], limbs = 7, reach = 0.55, pad = 0.30, flat = 0.5, start = 0.34, girth = 0.042, seed, tint, dense = 5, rise = 0.32 }) {
  const r = rng(seed), y = terrainHeight(x, z), root = V(x, y - 0.3, z);
  const top = V(x + lean[0] * h, y + h * 0.86, z + lean[1] * h);
  const mid = root.clone().lerp(top, 0.45).add(V((r() - 0.5) * h * 0.14 - lean[0] * h * 0.12, 0, (r() - 0.5) * h * 0.14 - lean[1] * h * 0.12));
  const trunk = new THREE.CatmullRomCurve3([root, mid, top]);
  m.tube(trunk, (t) => h * girth * ((1 - t) ** 0.8 * 0.86 + 0.14) * (1 + 0.7 * Math.exp(-t * 16)), 0, 9, 14);
  for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + r(), l = h * 0.11; m.tube([[x + Math.cos(a) * h * 0.03, y + h * 0.045, z + Math.sin(a) * h * 0.03], [x + Math.cos(a) * l * 0.7, terrainHeight(x + Math.cos(a) * l * 0.7, z + Math.sin(a) * l * 0.7) + 0.04, z + Math.sin(a) * l * 0.7], [x + Math.cos(a) * l * 1.3, terrainHeight(x + Math.cos(a) * l, z + Math.sin(a) * l) - 0.15, z + Math.sin(a) * l * 1.3]], h * 0.018, h * 0.006, 6, 6); }
  solid(x, z, y - 0.4, y + h * 0.6, h * girth * 1.2);
  const crown = [x + lean[0] * h * 0.8, y + h * 0.66, z + lean[1] * h * 0.8, h * 0.62];
  const leaf = (p, s, k = 1) => { const g = (0.84 + 0.30 * r()) * k; pads.push({ pos: p.toArray(), scale: s, seed: r(), variant: Math.floor(r() * 3), flat, crown, tint: tint.map((c, i) => c * g * (i === 1 ? 0.9 + 0.2 * r() : 1)) }); };
  for (let i = 0; i < limbs; i++) {
    const t = start + (0.98 - start) * i / (limbs - 1), from = trunk.getPointAt(t), a = i * 2.39996 + seed, L = h * reach * (1.12 - 0.62 * t) * (0.8 + 0.4 * r());
    const dir = V(Math.cos(a) + lean[0] * 1.6, 0, Math.sin(a) + lean[1] * 1.6).normalize();
    const to = from.clone().addScaledVector(dir, L).add(V(0, L * rise * (0.6 + 0.6 * r()), 0));
    const bend = from.clone().lerp(to, 0.5).add(V(0, L * 0.14, 0));
    const limb = new THREE.CatmullRomCurve3([from, bend, to]);
    m.tube(limb, h * girth * 0.48 * (1.15 - 0.6 * t), h * 0.0045, 6, 7);
    for (let k = 0; k < dense; k++) {
      const q = 0.40 + 0.62 * (k + 0.5 * r()) / dense, p = limb.getPointAt(Math.min(1, q)), s = h * pad * (0.75 + 0.5 * r());
      const off = V((r() - 0.5) * L * 0.62, (r() - 0.35) * h * 0.13 * (1 - flat), (r() - 0.5) * L * 0.62), e = p.clone().add(off);
      if (off.length() > s * 0.35) m.tube([p.toArray(), p.clone().lerp(e, 0.5).add(V(0, -0.03 * h * 0.3, 0)).toArray(), e.toArray()], h * 0.0055, h * 0.0022, 4, 3);
      leaf(e, s);
    }
  }
  for (let k = 0; k < 4; k++) leaf(top.clone().add(V((r() - 0.5) * h * 0.26, r() * h * 0.10, (r() - 0.5) * h * 0.26)), h * pad * (0.8 + 0.4 * r()), 1.06);
}

/** A round shrub sitting on the ground. */
function bush(pads, x, z, s, seed, tint, cell) {
  const r = rng(seed), y = terrainHeight(x, z), crown = [x, y + s * 0.35, z, s * 1.2];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + seed, d = i ? s * 0.62 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, g = 0.85 + 0.3 * r();
    pads.push({ pos: [px, terrainHeight(px, pz) + s * (i ? 0.30 : 0.62), pz], scale: s * (0.95 + 0.35 * r()), seed: r(), variant: Math.floor(r() * 3), crown, tint: tint.map((c) => c * g), cell });
  }
}

// ---- Weeping branches: chains of blossom or of leaves, hung from their tips ---
const strandVert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
attribute vec4 aHang; // where it is held, and how long it is
attribute vec4 aSeed; // yaw, width, phase, column of the sheet
attribute vec2 aOut; // how far it leaps before it falls
varying vec3 vWorld, vNormal;
varying vec2 vUv;
varying float vDown, vTone;
void main(){
  float s = position.y, L = aHang.w;
  vec2 w = windAt(aHang.xz);
  // A long pendulum: the tip arrives late, and passes the middle on the way back.
  float t = uTime * (1.55 / sqrt(max(L, 0.5))) + aSeed.z * 6.283;
  float own = sin(t - s * 1.6), slow = sin(t * 0.43 + aSeed.z * 9.0);
  vec2 push = vec2(0.80, 0.36) * w.x * (0.34 + 0.10 * uWind) + vec2(0.05, -0.07) * own * (0.35 + 1.5 * w.x) + vec2(-0.05, 0.04) * slow;
  push += vec2(0.018) * w.y * s;
  float bend = pow(s, 1.55);
  vec3 p = aHang.xyz;
  // It leaves the bough outward, like water from a spout, then hangs.
  float arch = 1.0 - pow(1.0 - s, 3.0);
  p.xz += push * L * bend + aOut * arch;
  p.y -= L * mix(s * s, s, min(1.0, 0.35 + s)) * (1.0 - 0.42 * dot(push, push) * s) - 0.35 * length(aOut) * s * (1.0 - s) * (1.0 - s);
  float c = cos(aSeed.x), n = sin(aSeed.x), wide = aSeed.y * (1.0 - 0.42 * s);
  // Two ribbons at right angles, turning slowly on their stem.
  float twist = 0.5 * slow * s;
  vec2 side = mix(vec2(c, n), vec2(-n, c), step(0.5, position.z));
  side = mat2(cos(twist), sin(twist), -sin(twist), cos(twist)) * side;
  p.xz += side * position.x * wide;
  vWorld = p;
  vNormal = normalize(vec3(-side.y, 0.55, side.x) + vec3(push.x, 0.0, push.y));
  vUv = vec2(aSeed.w * 0.5 + 0.25 + position.x * 0.246, s * L * 0.62 / max(aSeed.y / 0.42, 0.5) + aSeed.z * 7.0);
  vDown = s;
  vTone = fract(aSeed.z * 53.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const strandFrag = /* glsl */ `
#define SHADOW_TAPS 4
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
${LAMPLIGHT}
uniform sampler2D uStrand;
varying vec3 vWorld, vNormal;
varying vec2 vUv;
varying float vDown, vTone;
void main(){
  vec4 tex = texture2D(uStrand, vUv, -0.4);
  float a = clamp((tex.a - 0.42 - 0.26 * smoothstep(0.72, 1.0, vDown)) / clamp(fwidth(tex.a), 0.07, 0.6) + 0.5, 0.0, 1.0);
  if (a < 0.3) discard;
  vec3 V = normalize(cameraPosition - vWorld), n = normalize(vNormal);
  if (dot(n, V) < 0.0) n = normalize(vec3(-n.x, n.y, -n.z));
  vec3 albedo = tex.rgb * (0.70 + 0.34 * vTone) * (0.72 + 0.34 * vDown);
  vec3 col = painterlyLight(albedo * vec3(1.10, 1.0, 1.0), n, V, 0.85, 1.15, 0.80 + 0.20 * vDown);
  col += albedo * lampLight(vWorld, n);
  gl_FragColor = vec4(applyFog(col, vWorld), a);
}
`;
function strands(list, texture) {
  const pos = [], idx = [], n = 9;
  for (const plane of [0, 1]) for (let i = 0; i <= n; i++) {
    const k = pos.length / 3;
    pos.push(-0.5, i / n, plane, 0.5, i / n, plane);
    if (i < n) idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new THREE.InstancedBufferGeometry(), hang = [], seed = [], leap = [];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  for (const s of list) { hang.push(s.x, s.y, s.z, s.length); seed.push(s.yaw, s.width, s.phase, s.column); leap.push(...s.out); }
  g.setAttribute('aHang', new THREE.InstancedBufferAttribute(new Float32Array(hang), 4));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
  g.setAttribute('aOut', new THREE.InstancedBufferAttribute(new Float32Array(leap), 2));
  g.instanceCount = list.length;
  const c = list.reduce((a, s) => a.add(V(s.x, s.y - s.length / 2, s.z)), V(0, 0, 0)).divideScalar(list.length);
  g.boundingSphere = new THREE.Sphere(c, Math.max(...list.map((s) => c.distanceTo(V(s.x, s.y, s.z)) + s.length)) + 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U, uStrand: { value: texture }, uLamps: lampUniform, uDusk: duskUniform },
    vertexShader: strandVert, fragmentShader: strandFrag, side: THREE.DoubleSide, alphaToCoverage: true,
  });
  material.userData.shadowFragment = 'uniform sampler2D uStrand; varying vec2 vUv; void main(){ if (texture2D(uStrand, vUv).a < 0.45) discard; gl_FragColor = vec4(1.0); }';
  return new THREE.Mesh(g, material);
}

/** A weeping tree: limbs that rise, arch over, and let their twigs down. */
function weeping(m, out, pads, solid, { x, z, h, lean, limbs, reach, count, width, column, seed, clear = 0.5 }) {
  const r = rng(seed), y = terrainHeight(x, z), fork = V(x + lean[0] * h * 0.5, y + h * 0.44, z + lean[1] * h * 0.5);
  m.tube(new THREE.CatmullRomCurve3([V(x, y - 0.4, z), V(x - lean[0] * h * 0.14, y + h * 0.20, z + 0.12), fork]), (t) => h * 0.052 * (1.05 - 0.42 * t) * (1 + 0.9 * Math.exp(-t * 14)), 0, 11, 16);
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + r(), l = h * 0.17, px = x + Math.cos(a) * l, pz = z + Math.sin(a) * l; m.tube([[x + Math.cos(a) * h * 0.04, y + h * 0.05, z + Math.sin(a) * h * 0.04], [x + Math.cos(a) * l * 0.6, terrainHeight(x + Math.cos(a) * l * 0.6, z + Math.sin(a) * l * 0.6) + 0.07, z + Math.sin(a) * l * 0.6], [px, terrainHeight(px, pz) - 0.2, pz]], h * 0.024, h * 0.008, 7, 7); }
  solid(x, z, y - 0.5, y + h * 0.5, h * 0.055);
  const arms = [];
  for (let i = 0; i < limbs; i++) {
    const a = i * 2.39996 + seed * 0.7, tier = i / limbs, L = h * reach * (0.72 + 0.5 * r()) * (1.12 - 0.62 * tier), d = V(Math.cos(a) + lean[0] * 1.3, 0, Math.sin(a) + lean[1] * 1.3).normalize();
    const up = h * (0.10 + 0.42 * tier + 0.08 * r());
    const arm = new THREE.CatmullRomCurve3([fork.clone().add(V(0, -h * 0.03 * (1 - tier), 0)), fork.clone().addScaledVector(d, L * 0.30).add(V(0, up * 0.80, 0)), fork.clone().addScaledVector(d, L * 0.72).add(V(0, up * 0.98, 0)), fork.clone().addScaledVector(d, L * 1.05).add(V(0, up * 0.60, 0))]);
    m.tube(arm, h * 0.022 * (1.1 - 0.4 * tier), h * 0.004, 7, 14);
    arms.push([arm, L]);
  }
  const crown = [fork.x, fork.y + h * 0.3, fork.z, h * 0.55];
  for (let i = 0; i < count; i++) {
    const [arm, L] = arms[i % limbs], t = 0.22 + 0.78 * Math.sqrt(r()), p = arm.getPointAt(t);
    p.x += (r() - 0.5) * L * 0.34; p.z += (r() - 0.5) * L * 0.34; p.y += (r() - 0.3) * 0.22;
    const ground = Math.max(0.05, terrainHeight(p.x, p.z)), room = p.y - ground - clear;
    if (room < 0.7) continue;
    // Outer boughs trail nearly to the grass; the heart of the crown is short
    // and dense, so that the whole tree falls like a fountain.
    const edge = Math.min(1, Math.hypot(p.x - fork.x, p.z - fork.z) / (h * reach)), a = Math.atan2(p.z - fork.z, p.x - fork.x) + (r() - 0.5) * 1.3, leap = h * (0.03 + 0.09 * r()) * (0.4 + 0.6 * edge);
    const fall = i % 3 === 0 ? 0.14 + 0.24 * r() : (0.24 + 0.74 * r() ** 0.8) * (0.45 + 0.55 * edge);
    out.push({ x: p.x, y: p.y, z: p.z, out: [Math.cos(a) * leap, Math.sin(a) * leap], length: Math.max(0.6, room * fall), yaw: r() * TAU, width: width * (0.8 + 0.5 * r()), phase: r(), column });
    if (pads && i % 4 === 0) { const g = 0.9 + 0.2 * r(); pads.push({ pos: [p.x, p.y + 0.12, p.z], scale: h * 0.088 * (0.7 + 0.6 * r()), seed: r(), variant: Math.floor(r() * 3), crown, tint: [g, g, g] }); }
  }
}

// ---- What grows in the shallows ----------------------------------------------
const reedVert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
attribute vec3 aColor;
varying vec3 vWorld, vNormal, vColor;
varying float vUp;
void main(){
  vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz, root = instanceMatrix[3].xyz;
  vec2 w = windAt(root.xz);
  float y = position.y, swing = (0.24 * w.x + 0.035 * w.y + 0.03 * sin(uTime * 0.9 + root.x * 3.0)) * y * y;
  p.xz += vec2(swing, swing * 0.42);
  p.y -= swing * swing * 0.3;
  vWorld = p;
  vNormal = normalize(mat3(instanceMatrix) * normal);
  vColor = aColor * (0.86 + 0.28 * fract(root.x * 7.7 + root.z * 3.1));
  vUp = y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const reedFrag = /* glsl */ `
#define SHADOW_TAPS 4
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
${LAMPLIGHT}
varying vec3 vWorld, vNormal, vColor;
varying float vUp;
void main(){
  vec3 n = normalize((gl_FrontFacing ? vNormal : -vNormal) + vec3(0.0, 0.55, 0.0)), V = normalize(cameraPosition - vWorld);
  float ao = 0.42 + 0.58 * smoothstep(0.0, 0.6, vUp);
  vec3 col = painterlyLight(vColor, n, V, 0.7, 0.9, ao) + vColor * lampLight(vWorld, n);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;
let reedMaterial;
function planted(geometry, places) {
  reedMaterial ??= new THREE.ShaderMaterial({ uniforms: { ...U, uLamps: lampUniform, uDusk: duskUniform }, vertexShader: reedVert, fragmentShader: reedFrag, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, reedMaterial, places.length), m = new THREE.Matrix4();
  places.forEach(([x, y, z, s, a], i) => mesh.setMatrixAt(i, m.compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a), V(s, s, s))));
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 0.6;
  return mesh;
}
const blade = (m, a, h, w, out, color, tip = color) => m.at(0, 0, 0, () => {
  m.ink([1, 1, 1], PETAL);
  const g = 5;
  for (let i = 0; i < g; i++) {
    const c = color.map((v, k) => v + (tip[k] - v) * (i / g));
    m.ink(c, PETAL).sheet(1, 1, (u, v) => { const t = (i + v) / g; return [(u - 0.5) * w * (1 - t ** 2.2), h * t, out * t * t + 0.03]; });
  }
}, { ry: a });

/** What stands in the water has stems that go down to the mud, however deep it is. */
function rootstock(m, n, depth) {
  m.ink([0.055, 0.105, 0.045], PETAL);
  for (let i = 0; i < n; i++) { const a = i * 2.4, q = 0.030 + 0.012 * (i % 3); m.tube([[Math.cos(a) * q * 0.7, -depth, Math.sin(a) * q * 0.7], [Math.cos(a) * q * 1.3, -depth / 2, Math.sin(a) * q * 1.3], [Math.cos(a) * q, 0.05, Math.sin(a) * q]], 0.009, 0.010, 4, 3); }
}

function iris() {
  const m = modeller(31);
  rootstock(m, 7, 0.95);
  for (let i = 0; i < 9; i++) blade(m, i * 2.4, 0.52 + 0.24 * ((i * 0.618) % 1), 0.034, 0.12 + 0.05 * (i % 3), [0.045, 0.12, 0.05], [0.16, 0.30, 0.10]);
  for (const [k, [x, z, h]] of [[0, [0.02, 0.0, 0.84]], [1, [-0.09, 0.06, 0.70]]]) {
    m.ink([0.09, 0.20, 0.06], PETAL).tube([[x * 0.3, 0, z * 0.3], [x * 0.8, h * 0.5, z * 0.8], [x, h, z]], 0.008, 0.006, 5, 4);
    for (let i = 0; i < 3; i++) {
      m.at(x, h, z, () => {
        // Three petals fall, with a flame of white and gold; three stand up.
        const fall = (u, v, w) => [(u - 0.5) * w * Math.sin(Math.min(1, v * 1.1 + 0.1) * 2.4), 0.045 * Math.sin(v * 2.4) - 0.085 * v * v, 0.012 + 0.115 * v];
        m.ink([0.26, 0.10, 0.60], PETAL).sheet(3, 5, (u, v) => fall(u, v, 0.095));
        m.ink([0.92, 0.80, 0.34], PETAL).sheet(1, 3, (u, v) => { const p = fall(0.5 + (u - 0.5) * 0.2, v * 0.55, 0.095); return [p[0], p[1] + 0.003, p[2]]; });
        m.ink([0.40, 0.20, 0.78], PETAL).at(0, 0, 0, () => m.sheet(2, 3, (u, v) => [(u - 0.5) * 0.045 * Math.sin(v * 2.7 + 0.2), 0.10 * v, 0.012 + 0.030 * Math.sin(v * 2.2)]), { ry: TAU / 6 });
      }, { ry: i * TAU / 3 + k });
    }
  }
  return m.build();
}
function cattail() {
  const m = modeller(32);
  rootstock(m, 8, 0.85);
  for (let i = 0; i < 11; i++) blade(m, i * 2.4, 1.05 + 0.5 * ((i * 0.618) % 1), 0.026, 0.20 + 0.10 * (i % 3), [0.05, 0.11, 0.045], [0.26, 0.30, 0.12]);
  for (const [x, z, h] of [[0.03, 0.02, 1.42], [-0.08, 0.05, 1.20], [0.06, -0.09, 1.30]]) {
    m.ink([0.16, 0.21, 0.08], PETAL).tube([[x * 0.4, 0, z * 0.4], [x, h, z]], 0.007, 0.004, 5, 4);
    m.ink([0.17, 0.085, 0.038], PETAL).tube([[x, h - 0.20, z], [x, h - 0.19, z], [x, h - 0.03, z], [x, h - 0.02, z]], (t) => (t < 0.05 || t > 0.95 ? 0.006 : 0.021), 0, 8, 10);
  }
  return m.build();
}
function fern() {
  const m = modeller(33);
  for (let i = 0; i < 8; i++) m.at(0, 0, 0, () => {
    for (let k = 1; k < 9; k++) for (const s of [-1, 1]) {
      const t = k / 9, y = 0.34 * Math.sin(t * 2.2), z = 0.06 + 0.42 * t, l = 0.12 * Math.sin(t * 2.7 + 0.25);
      m.ink([0.07 + 0.07 * t, 0.19 + 0.10 * t, 0.045], PETAL).sheet(1, 2, (u, v) => [s * (0.004 + v * l), y - v * v * 0.05, z + (u - 0.5) * 0.048 * (1 - v * 0.8) + v * 0.04]);
    }
  }, { ry: i * TAU / 8 + 0.2 * (i % 2) });
  return m.build();
}

// ---- Lotus --------------------------------------------------------------------
const lotusVert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
uniform float uOpen;
attribute vec4 aPlace; // xyz of the root on the water, size
attribute vec4 aSeed;  // height above water, yaw, seed, kind
attribute vec3 aPetal; // ring, angle, which part
varying vec3 vWorld, vNormal;
varying vec3 vPart;    // radial position, angle, part
varying float vSeed;
void main(){
  vec2 w = windAt(aPlace.xz);
  float lift = aSeed.x, s = aPlace.w, c = cos(aSeed.y), n = sin(aSeed.y);
  vec3 p = position, nn = normal;
  if (aPetal.z > 0.5 && aPetal.z < 1.5){
    // Petals turn on their base: wide open at noon, folded for the night.
    float open = clamp(uOpen * 1.15 - 0.12 * aSeed.z - 0.10 * (2.0 - aPetal.x), 0.0, 1.0) * step(0.12, fract(aSeed.z * 5.7));
    float a = mix(0.10 + 0.05 * aPetal.x, 0.42 + 0.44 * aPetal.x, open);
    float ca = cos(a), sa = sin(a);
    p.yz = mat2(ca, -sa, sa, ca) * p.yz;
    nn.yz = mat2(ca, -sa, sa, ca) * nn.yz;
    float cb = cos(aPetal.y), sb = sin(aPetal.y);
    p.xz = mat2(cb, sb, -sb, cb) * p.xz;
    nn.xz = mat2(cb, sb, -sb, cb) * nn.xz;
  }
  float nod = lift > 0.05 ? 0.10 * w.x + 0.06 * sin(uTime * (1.0 + 0.4 * aSeed.z) + aSeed.z * 40.0) * (0.4 + w.x) : 0.0;
  // A cup on its stem tilts as one leaf; a leaf on the water only breathes.
  float tilt = nod + (lift > 0.05 ? 0.16 * sin(aSeed.z * 50.0) : 0.0), ct = cos(tilt), st = sin(tilt);
  if (aPetal.z > 2.5) {
    // The stem comes up from the mud; it slackens under a leaf that floats.
    float v = p.y, slack = sin(v * 3.1416) * (lift > 0.05 ? 0.10 : 0.34);
    p.xz *= (lift > 0.05 ? 0.018 : 0.010) / max(s, 0.01);
    p.y = (v * (lift + 1.95) - 1.95) / s;
    p.x += (nod * 0.6 * max(p.y * s, 0.0) + slack * sin(aSeed.z * 31.0 + uTime * 0.21)) / s;
    p.z += slack * cos(aSeed.z * 47.0) / s;
  }
  else { p.xy = mat2(ct, st, -st, ct) * p.xy; nn.xy = mat2(ct, st, -st, ct) * nn.xy; p.y += lift / s; p.x += nod * 0.6 * lift / s; }
  p.xz = mat2(c, n, -n, c) * p.xz; nn.xz = mat2(c, n, -n, c) * nn.xz;
  vec3 wp = aPlace.xyz + p * s;
  wp.y += 0.012 * sin(uTime * 0.9 + aPlace.x * 1.3 + aPlace.z * 0.9) * (lift > 0.05 ? 0.0 : 1.0);
  // From below, a leaf lies under the bright ceiling, not hidden by it.
  if (lift < 0.05) wp.y -= 0.07 * uUnderwater;
  vWorld = wp;
  vNormal = normalize(nn);
  vPart = vec3(length(position.xz), atan(position.z, position.x), aPetal.z);
  vSeed = aSeed.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const lotusFrag = /* glsl */ `
#define SHADOW_TAPS 5
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
${LAMPLIGHT}
varying vec3 vWorld, vNormal;
varying vec3 vPart;
varying float vSeed;
void main(){
  vec3 V = normalize(cameraPosition - vWorld), n = normalize(vNormal);
  bool under = dot(n, V) < 0.0;
  if (under) n = -n;
  vec3 albedo; float thin = 0.55, rough = 0.5;
  if (vPart.z < 0.5){
    float vein = abs(fract(vPart.y * 21.0 / 6.2831853) - 0.5) * vPart.x;
    albedo = mix(vec3(0.050, 0.165, 0.085), vec3(0.120, 0.255, 0.100), smoothstep(0.2, 1.0, vPart.x + 0.25 * sin(vSeed * 40.0)));
    albedo = mix(albedo, vec3(0.24, 0.36, 0.16), (1.0 - smoothstep(0.0, 0.035, vein)) * 0.45);
    albedo = mix(albedo, vec3(0.30, 0.27, 0.10), smoothstep(0.93, 1.0, vPart.x) * (0.3 + 0.6 * step(0.7, vSeed)));
    if (under) albedo = albedo * 0.9 + vec3(0.05, 0.06, 0.02);
  } else if (vPart.z < 1.5){
    float t = vPart.x;
    albedo = mix(vec3(0.93, 0.86, 0.80), mix(vec3(0.90, 0.38, 0.52), vec3(0.95, 0.78, 0.80), step(0.62, vSeed)), smoothstep(0.15, 0.95, t));
    albedo *= 0.92 + 0.08 * sin(vPart.y * 60.0);
    thin = 0.95; rough = 0.8;
  } else if (vPart.z < 2.5) { albedo = mix(vec3(0.86, 0.60, 0.10), vec3(0.40, 0.48, 0.12), step(vPart.x, 0.09)); }
  else albedo = vec3(0.10, 0.19, 0.065);
  vec3 col = painterlyLight(albedo, n, V, rough, thin, 0.9);
  if (vPart.z < 0.5 && !under){
    // Water never wets a lotus: it gathers in beads that carry a point of sky.
    vec2 g = vWorld.xz * 13.0, cell = floor(g), o = fract(g) - 0.5 - (hash22(cell) - 0.5) * 0.5;
    float r = 0.06 + 0.13 * hash12(cell + 3.0), bead = (1.0 - smoothstep(r * 0.7, r, length(o))) * step(0.80, hash12(cell + 8.0)) * (1.0 - smoothstep(4.0, 14.0, distance(cameraPosition, vWorld)));
    vec3 R = reflect(-V, normalize(n + vec3(o.x, 0.0, o.y) * 3.0));
    col = mix(col, skyGradient(vec3(R.x, abs(R.y), R.z)) * 0.55 + (uMoonColor + uGlow) * pow(max(dot(R, uMoonDir), 0.0), 40.0) * 2.0, bead * 0.8);
  }
  col += albedo * lampLight(vWorld, n);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;
function lotusGeometry(kind) {
  const pos = [], part = [], idx = [];
  const grid = (nu, nv, at, tag) => { const k = pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv)); part.push(...tag); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } };
  if (kind === 'flower') {
    for (const [ring, count, size] of [[0, 6, 0.74], [1, 8, 0.92], [2, 9, 1.0]]) for (let i = 0; i < count; i++) {
      grid(3, 5, (u, v) => { const a = 2 * u - 1, w = 0.33 * Math.sin(Math.min(1, v * 1.02 + 0.06) * Math.PI) ** 0.62 * (1 - 0.25 * v); return [a * w * size, v * size * (1 - 0.05 * a * a), 0.05 + size * (0.14 * a * a - 0.10 * Math.sin(v * 2.9))]; }, [ring, i * TAU / count + ring * 0.4, 1]);
    }
    grid(12, 2, (u, v) => { const a = u * TAU, r = v < 0.4 ? 0.0 : 0.135; return [Math.cos(a) * r, v > 0.9 ? 0.02 : 0.17, Math.sin(a) * r]; }, [0, 0, 2]);
  } else {
    // Cup or raft: one closed leaf with a wavy rim, cut to the stem if it floats.
    const cup = kind === 'cup', gap = cup ? 0 : 0.20;
    grid(26, 5, (u, v) => { const a = gap + u * (TAU - 2 * gap), wave = 1 + (cup ? 0.05 * Math.sin(a * 5 + 1) + 0.03 * Math.sin(a * 11) : 0.012 * Math.sin(a * 9)); return [Math.cos(a) * v * wave, cup ? 0.34 * v * v + 0.075 * v * v * Math.sin(a * 4 + 2) - 0.02 : 0.012 + 0.028 * v ** 5, Math.sin(a) * v * wave]; }, [0, 0, 0]);
  }
  grid(5, 7, (u, v) => [Math.cos(u * TAU), v, Math.sin(u * TAU)], [0, 0, 3]);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPetal', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mendNormals(g);
}

export function gardenPlants(solid, { lowPower = false } = {}) {
  const group = new THREE.Group(), r = rng(1605);
  group.name = 'Water garden · plants';
  const wood = modeller(21).ink([0.62, 0.50, 0.42], BARK);
  const pads = { [PINE]: [], [SAKURA]: [], [LEAF]: [], [AJISAI]: [], [MOMIJI]: [], [ICHO]: [], [TSUBAKI]: [], [UME]: [] };

  // West: the few warm days of early winter, when the maples are still lit.
  const red = [1.0, 0.92, 0.9], amber = [1.18, 1.75, 0.9], gold = [1.05, 1.0, 1.0];
  for (const t of [
    { x: 93.4, z: 94.0, h: 6.8, lean: [0.26, -0.10], tint: red, seed: 3, limbs: 8 },
    { x: 91.6, z: 78.4, h: 6.0, lean: [0.24, 0.05], tint: amber, seed: 5 },
    { x: 83.4, z: 93.4, h: 7.6, lean: [0.12, -0.05], tint: red, seed: 8, limbs: 8 },
    { x: 78.6, z: 91.6, h: 6.6, lean: [0.18, -0.10], tint: amber, seed: 13 },
    { x: 78.4, z: 82.0, h: 6.8, lean: [0.20, 0.08], tint: red, seed: 21 },
    { x: 97.8, z: 70.6, h: 4.8, lean: [0.22, 0.12], tint: red, seed: 34 },
    { x: 71.0, z: 88.5, h: 7.4, lean: [0.12, 0], tint: amber, seed: 55 },
    { x: 96.6, z: 103.6, h: 4.6, lean: [0.18, -0.16], tint: amber, seed: 89 },
  ]) tree(wood, pads[MOMIJI], solid, { reach: 0.62, pad: 0.205, flat: 0.95, start: 0.26, rise: 0.20, dense: lowPower ? 5 : 9, ...t });
  for (const [x, z, h, seed] of [[GINKGO.x, GINKGO.z, 12.5, 4], [73.6, 79.4, 9.5, 14]]) tree(wood, pads[ICHO], solid, { x, z, h, seed, tint: gold, limbs: 13, reach: 0.36, pad: 0.185, flat: 0.1, start: 0.24, rise: 0.75, girth: 0.034, dense: lowPower ? 4 : 6 });

  // North: flowers that open in the cold, behind the stall and along the bar.
  for (const [i, [x, z, s]] of [[106.6, 53.4, 1.25], [113.4, 50.2, 1.05], [118.4, 48.4, 1.4], [122.6, 47.0, 0.95], [131.5, 46.2, 1.3], [138.4, 45.6, 1.05], [164.4, 47.6, 1.2], [168.8, 49.8, 0.9]].entries()) { bush(pads[TSUBAKI], x, z, s, 60 + i, [1, 1, 1]); solid(x, z, 0, 3.2, s * 0.8); }
  for (const t of [{ x: 109.4, z: 49.8, h: 5.4, seed: 7, lean: [0.10, 0.16] }, { x: 126.6, z: 46.0, h: 5.0, seed: 9, lean: [-0.08, 0.18] }, { x: 141.6, z: 54.8, h: 4.2, seed: 11, lean: [-0.16, 0.12] }]) tree(wood, pads[UME], solid, { tint: [1, 0.98, 0.98], limbs: 8, reach: 0.58, pad: 0.20, flat: 0.3, rise: 0.45, dense: lowPower ? 4 : 6, ...t });

  // South: deep green shade, hydrangeas along the walk.
  const green = [0.92, 1.02, 0.86];
  for (const t of [{ x: 105.6, z: 118.8, h: 10.4, seed: 2, lean: [0.12, -0.16] }, { x: 117.4, z: 121.4, h: 11.0, seed: 6, lean: [-0.03, -0.20] }, { x: 134.8, z: 121.8, h: 8.6, seed: 10, lean: [0, -0.18] }, { x: 146.6, z: 118.8, h: 7.8, seed: 12, lean: [0.05, -0.16] }, { x: 99.6, z: 111.4, h: 6.2, seed: 15, lean: [0.18, -0.10] }]) tree(wood, pads[LEAF], solid, { tint: green, limbs: 11, reach: 0.50, pad: 0.27, flat: 0.15, start: 0.36, rise: 0.42, dense: lowPower ? 4 : 6, ...t });
  for (let i = 0; i < 26; i++) {
    const x = 99 + 54 * r(), z = 111 + 10 * r(), s = 0.55 + 0.45 * r(), d = pathInfo(x, z).dist, [a, b] = verandaLocal(x, z);
    if (d < 1.7 + s * 0.6 || d > 5.5 || terrainHeight(x, z) < 0.5 || (Math.abs(a) < 4.0 && Math.abs(b) < 4.2)) continue;
    bush(pads[AJISAI], x, z, s, 90 + i, [[1, 1, 1.05], [1.12, 0.92, 1.05], [0.88, 1.0, 1.1]][i % 3]);
    solid(x, z, 0, 2.6, s * 0.7);
  }

  // East: cherry in full flower, and a willow with its feet in the lagoon.
  for (const t of [{ x: 175.0, z: 104.6, h: 6.4, seed: 17, lean: [-0.14, -0.06] }, { x: 166.6, z: 65.6, h: 5.6, seed: 19, lean: [-0.20, 0.10] }, { x: 180.4, z: 74.4, h: 7.2, seed: 23, lean: [-0.10, 0.02] }]) tree(wood, pads[SAKURA], solid, { tint: [1, 0.98, 1], limbs: 9, reach: 0.56, pad: 0.27, flat: 0.25, rise: 0.40, dense: lowPower ? 4 : 6, ...t });
  const hung = { cherry: [], willow: [] };
  weeping(wood, hung.cherry, pads[SAKURA], solid, { ...CHERRY, h: 10.6, lean: [-0.20, 0.03], limbs: 13, reach: 0.60, count: lowPower ? 420 : 1050, width: 0.23, column: 0, seed: 27, clear: 0.55 });
  weeping(wood, hung.willow, null, solid, { ...WILLOW, h: 8.6, lean: [-0.16, -0.18], limbs: 12, reach: 0.56, count: lowPower ? 280 : 640, width: 0.34, column: 1, seed: 29, clear: 0.12 });

  // A wind-bent pine on the turtle's back.
  tree(wood, pads[PINE], solid, { x: ISLET.x + 0.9, z: ISLET.z - 0.4, h: 4.4, seed: 37, lean: [0.42, 0.10], tint: [0.95, 1, 0.97], limbs: 6, reach: 0.50, pad: 0.36, flat: 0.8, start: 0.42, rise: 0.12, girth: 0.05, dense: 3 });

  for (const kind of Object.keys(pads)) if (pads[kind].length) {
    const mesh = canopy(pads[kind], Number(kind), lowPower);
    group.add(mesh);
  }
  const texture = createStrandTexture();
  for (const [name, list] of Object.entries(hung)) { const mesh = strands(list, texture); mesh.name = `Water garden · weeping ${name}`; group.add(mesh); }

  // Irises keep company with the zigzag bridge, as they have in every poem.
  const irises = [], cattails = [], ferns = [];
  for (let i = 0; i < 1400 && irises.length < (lowPower ? 90 : 190); i++) {
    const k = 1 + Math.floor(r() * (PLANKS.length - 2)), [ax, az] = PLANKS[k - 1], [bx, bz] = PLANKS[k], t = r(), side = (r() < 0.5 ? -1 : 1) * (0.95 + 1.5 * r() * r());
    const L = Math.hypot(bx - ax, bz - az), x = ax + (bx - ax) * t - (bz - az) / L * side, z = az + (bz - az) * t + (bx - ax) / L * side, y = terrainHeight(x, z);
    if (z < 97 || y > 0.5 || y < -1.15 || PLANKS.some(([px, pz], j) => j && nearSegment(x, z, PLANKS[j - 1], [px, pz]) < 0.75)) continue;
    irises.push([x, Math.max(y, -0.38), z, 0.95 + 0.35 * r() + Math.max(0, -0.1 - Math.max(y, -0.38)) * 0.8, r() * TAU]);
  }
  for (let i = 0; i < 2600; i++) {
    const a = r() * TAU, R = 20 + 26 * r(), x = LAGOON.x + Math.cos(a) * R, z = LAGOON.z + Math.sin(a) * R * 0.8, d = shoreDistance(x, z), y = terrainHeight(x, z);
    const [va, vb] = verandaLocal(x, z);
    if (Math.abs(va) < 3.6 && vb < 3.6 && vb > -9) continue;
    if (Math.hypot(x - INLET.from[0], z - INLET.from[1]) < 8 || Math.hypot(x - WILLOW.x, z - WILLOW.z) < 2) continue;
    const clump = Math.sin(a * 7 + 1) * Math.sin(a * 13);
    if (d > -2.6 && d < 0.5 && y > -1.1 && clump > 0.35 && cattails.length < (lowPower ? 50 : 110)) cattails.push([x, Math.max(y, -0.5), z, 0.85 + 0.45 * r(), r() * TAU]);
    else if (d > -1.2 && d < 0.5 && clump < -0.42 && irises.length < (lowPower ? 130 : 270)) irises.push([x, Math.max(y, -0.3), z, 0.9 + 0.3 * r(), r() * TAU]);
    else if (d > 1 && d < 9 && y > 0.25 && terrainNormal(x, z).y > 0.6 && pathInfo(x, z).dist > 1.4 && ferns.length < (lowPower ? 60 : 150) && x < 118) ferns.push([x, y - 0.02, z, 0.8 + 0.7 * r(), r() * TAU]);
  }
  for (const [name, geometry, list] of [['irises', iris(), irises], ['reeds', cattail(), cattails], ['ferns', fern(), ferns]]) { const mesh = planted(geometry, list); mesh.name = `Water garden · ${name}`; group.add(mesh); }

  // Lotus fill the south-western cove; a few rafts drift out to the deck.
  const uOpen = { value: 1 }, lots = { cup: [], raft: [], flower: [] };
  const free = (x, z, m) => shoreDistance(x, z) < -0.6 && !PLANKS.some((p, j) => j && nearSegment(x, z, PLANKS[j - 1], p) < m) && Math.hypot(x - STAGE.x, z - STAGE.z) > STAGE.radius + 0.7;
  for (let i = 0; i < 5000 && lots.raft.length + lots.cup.length < (lowPower ? 150 : 300); i++) {
    const near = r() < 0.75, x = near ? 104 + 17 * r() : 108 + 30 * r(), z = near ? 92 + 17 * r() : 88 + 20 * r();
    const fill = Math.exp(-(((x - 111.5) / 7) ** 2 + ((z - 101) / 6.5) ** 2)) + 0.8 * Math.exp(-(((x - 131) / 5) ** 2 + ((z - 103) / 4) ** 2)) + 0.4 * Math.exp(-(((x - 119) / 5) ** 2 + ((z - 93) / 4) ** 2));
    if (r() > fill || !free(x, z, 1.1)) continue;
    const s = 0.26 + 0.36 * r(), all = [...lots.cup, ...lots.raft];
    if (all.some((o) => Math.hypot(o[0] - x, o[2] - z) < (o[3] + s) * 0.80)) continue;
    const up = fill > 0.55 && r() < 0.5, h = up ? 0.28 + 0.62 * r() : 0;
    (up ? lots.cup : lots.raft).push([x, 0.02, z, s, h, r() * TAU, r()]);
    if (lots.flower.length < (lowPower ? 26 : 44) && r() < 0.30) lots.flower.push([x + (s + 0.12) * Math.cos(i), 0.02, z + (s + 0.12) * Math.sin(i), 0.17 + 0.09 * r(), up ? h + 0.16 + 0.24 * r() : 0.05, r() * TAU, r()]);
  }
  const material = new THREE.ShaderMaterial({ uniforms: { ...U, uOpen, uLamps: lampUniform, uDusk: duskUniform }, vertexShader: lotusVert, fragmentShader: lotusFrag, side: THREE.DoubleSide });
  for (const [kind, list] of Object.entries(lots)) {
    const g = lotusGeometry(kind);
    g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => l.slice(0, 4))), 4));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l[4], l[5], l[6], 0])), 4));
    g.instanceCount = list.length;
    g.boundingSphere = new THREE.Sphere(V(118, 0, 99), 26);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = `Water garden · lotus ${kind}`;
    group.add(mesh);
  }
  return { group, wood: wood.build(), uOpen, counts: { irises: irises.length, cattails: cattails.length, ferns: ferns.length, cups: lots.cup.length, rafts: lots.raft.length, flowers: lots.flower.length, strands: hung.cherry.length + hung.willow.length, pads: Object.values(pads).reduce((a, p) => a + p.length, 0) } };
}

function nearSegment(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
