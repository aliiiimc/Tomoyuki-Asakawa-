import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import { BATHYMETRY, createBathymetry } from './seaField.js';
import { GARDEN_POS, GARDEN_Y } from '../world/terrain.js';

// Things that cross the frame: petals leaving the cherry tree for the sea,
// and a few gulls over the bay.
const petalVert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
${BATHYMETRY}
uniform vec3 uTree;
uniform float uAmount;
attribute vec4 aSeed, aMore;
varying vec3 vWorld, vNormal;
varying float vTone;
void main(){
  if (aMore.w > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float span = 17.0 + 15.0 * aSeed.w;
  float life = fract(uTime / span + aSeed.x), t = life * span;
  float a = aSeed.y * 6.2831853, r = 1.6 + 7.2 * sqrt(aSeed.z);
  vec3 p = uTree + vec3(cos(a) * r, 5.4 + 7.2 * aMore.x, sin(a) * r);
  vec2 way = normalize(vec2(0.90, -0.34) + 0.34 * vec2(aMore.y - 0.5, aMore.z - 0.5));
  float blown = 0.55 + 2.0 * uWind;
  p.xz += way * t * blown * (0.65 + 0.7 * aMore.z);
  // A petal does not fall, it slips from side to side.
  float sway = t * (1.25 + aMore.y) + aSeed.w * 40.0;
  p.xz += vec2(sin(sway), cos(sway * 0.83)) * (0.38 + 0.5 * aMore.x);
  p.y -= t * (0.50 + 0.28 * aMore.x) - 0.16 * sin(sway * 2.0);
  p.y += 1.3 * vnoise(p.xz * 0.10 - uTime * 0.21) * smoothstep(0.0, 4.0, t);
  float floorY = max(bedAt(p.xz) + 0.035, 0.05);
  float settled = 1.0 - smoothstep(0.0, 0.30, p.y - floorY);
  p.y = max(p.y, floorY);
  float spin = sway * 1.9 * (1.0 - settled), tip = (sway * 1.3 + aSeed.z * 9.0) * (1.0 - settled);
  mat3 rot = mat3(cos(spin), 0.0, -sin(spin), 0.0, 1.0, 0.0, sin(spin), 0.0, cos(spin))
           * mat3(1.0, 0.0, 0.0, 0.0, cos(tip), sin(tip), 0.0, -sin(tip), cos(tip));
  // Keep at least a pixel in wide shots; they read as drifting light.
  float size = max(0.052 + 0.028 * aMore.y, distance(p, cameraPosition) * 0.0013);
  size *= smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.93, 1.0, life));
  vWorld = p + rot * position * size;
  vNormal = rot * vec3(0.0, 1.0, 0.0);
  vTone = aMore.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;
const petalFrag = /* glsl */ `
#define SHADOW_TAPS 2
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
varying vec3 vWorld, vNormal;
varying float vTone;
void main(){
  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 albedo = mix(vec3(0.90, 0.56, 0.66), vec3(0.97, 0.83, 0.87), vTone);
  vec3 col = painterlyLight(albedo, normalize(n + vec3(0.0, 0.5, 0.0)), normalize(cameraPosition - vWorld), 0.7, 0.9, 1.0);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;

const gullVert = /* glsl */ `
${COMMON_UNIFORMS}
attribute vec4 aOrbit; // centre x, z, radius, height
attribute vec4 aSeed;
varying vec3 vWorld, vNormal;
varying float vWing;
void main(){
  float dir = aSeed.x > 0.5 ? 1.0 : -1.0;
  float speed = 0.085 + 0.035 * aSeed.y;
  float a = aSeed.z * 6.2831853 + dir * uTime * speed;
  float r = aOrbit.z * (1.0 + 0.24 * sin(a * 2.0 + aSeed.w * 6.0));
  vec3 p = vec3(aOrbit.x + cos(a) * r * 1.5, aOrbit.w + 3.6 * sin(uTime * 0.21 + aSeed.w * 30.0), aOrbit.y + sin(a) * r);
  vec3 fwd = normalize(vec3(-sin(a) * 1.5, 0.06 * cos(uTime * 0.21 + aSeed.w * 30.0), cos(a)) * dir);
  float bank = -dir * (0.34 + 0.16 * sin(uTime * 0.37 + aSeed.y * 9.0));
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up = cross(fwd, side);
  vec3 s2 = side * cos(bank) + up * sin(bank), u2 = up * cos(bank) - side * sin(bank);
  // Long glides, then a few strokes to climb back.
  float effort = smoothstep(0.1, 0.8, sin(uTime * 0.33 + aSeed.w * 50.0));
  float beat = sin(uTime * (6.4 + aSeed.y) + aSeed.z * 20.0);
  float span = abs(position.x);
  float lift = 0.17 * sin(span * 2.6) + effort * beat * 0.42 * span + effort * 0.22 * max(span - 0.5, 0.0) * sin(uTime * (6.4 + aSeed.y) + aSeed.z * 20.0 - 1.1);
  float size = 0.92 + 0.3 * aSeed.y;
  vWorld = p + size * (s2 * position.x + u2 * (position.y + lift) + fwd * position.z);
  vNormal = normalize(u2 + s2 * sign(position.x) * 0.25);
  vWing = span;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;
const gullFrag = /* glsl */ `
#define SHADOW_TAPS 1
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
varying vec3 vWorld, vNormal;
varying float vWing;
void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  if (dot(n, V) < 0.0) n = -n;
  vec3 albedo = mix(vec3(0.86, 0.88, 0.90), vec3(0.10, 0.11, 0.13), smoothstep(0.98, 1.12, vWing));
  vec3 col = painterlyLit(albedo, n, V, 0.8, 0.45, 1.0, 1.0);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;

function instanced(base, count, attributes, material, name) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(base.points, 3));
  g.setIndex(base.index);
  for (const [key, data] of Object.entries(attributes)) g.setAttribute(key, new THREE.InstancedBufferAttribute(data, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}

export function createLiving({ lowPower = false } = {}) {
  const group = new THREE.Group();
  let seed = 311;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const noise = (n) => Float32Array.from({ length: 4 * n }, random);

  const N = lowPower ? 420 : 1500;
  const amount = { value: 0 };
  const petals = instanced({
    // Cupped, with the small notch every cherry petal has.
    points: [0, 0, -1, -0.62, 0.20, -0.1, 0.62, 0.20, -0.1, -0.34, 0.12, 0.92, 0.34, 0.12, 0.92, 0, 0, 0.66, 0, -0.06, 0],
    index: [0, 6, 1, 0, 2, 6, 6, 3, 1, 6, 5, 3, 6, 4, 5, 6, 2, 4],
  }, N, { aSeed: noise(N), aMore: noise(N) }, new THREE.ShaderMaterial({
    uniforms: { ...U, uBathymetry: { value: createBathymetry() }, uAmount: amount, uTree: { value: new THREE.Vector3(GARDEN_POS.x, GARDEN_Y, GARDEN_POS.z) } },
    vertexShader: petalVert, fragmentShader: petalFrag, side: THREE.DoubleSide,
  }), 'Garden · petals on the wind');

  const G = lowPower ? 9 : 17;
  const orbit = new Float32Array(4 * G);
  for (let i = 0; i < G; i++) {
    const flock = i % 3;
    orbit.set([[-70, -30, -150][flock] + 26 * random(), [-74, -34, -22][flock] - 24 * random(), 26 + 42 * random(), [21, 35, 16][flock] + 9 * random()], 4 * i);
  }
  const wing = [];
  const bones = [[0, 0.17], [0.46, 0.15], [0.86, 0.10], [1.26, 0.0]];
  for (const s of [-1, 1]) for (const [x, chord] of bones) wing.push(s * x, 0, 0.13 + chord * 0.5 - 0.13 * x, s * x, 0, -chord * 0.8 - 0.20 * x * x);
  const wingIndex = [];
  for (const o of [0, 8]) for (let i = 0; i < 3; i++) { const k = o + 2 * i; wingIndex.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const b = wing.length / 3;
  wing.push(0, 0.01, 0.50, -0.075, 0.03, 0.12, 0.075, 0.03, 0.12, 0, -0.07, 0.10, -0.11, 0.02, -0.52, 0.11, 0.02, -0.52, 0, 0.055, 0.05);
  wingIndex.push(b, b + 1, b + 3, b, b + 3, b + 2, b, b + 6, b + 1, b, b + 2, b + 6, b + 1, b + 4, b + 3, b + 3, b + 5, b + 2, b + 3, b + 4, b + 5, b + 1, b + 6, b + 4, b + 6, b + 5, b + 4, b + 6, b + 2, b + 5);
  const gulls = instanced({ points: wing, index: wingIndex }, G, { aOrbit: orbit, aSeed: noise(G) }, new THREE.ShaderMaterial({
    uniforms: { ...U }, vertexShader: gullVert, fragmentShader: gullFrag, side: THREE.DoubleSide,
  }), 'Tide • gulls');

  group.add(petals, gulls);
  return {
    group,
    update(mood) {
      amount.value = mood.petals;
      petals.visible = mood.petals > 0.01 && U.uUnderwater.value < 1;
      gulls.visible = mood.rain < 0.3 && mood.stars < 0.6 && mood.snow < 0.5 && U.uUnderwater.value < 1;
    },
  };
}
