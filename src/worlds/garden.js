import * as THREE from 'three';
import { NOISE } from '../gl/chunks.js';
import { createEnv, createDreamSky, DREAM_UNIFORMS, DREAM_LIGHT, billboards, atlasTexture, motes, rng } from './common.js';

// A garden remembered rather than seen: a meadow of flowers, a tree on a rise,
// an empty swing. Its weather follows the album (golden, rain, snow, night).

const T = { x: 0, z: -70 }; // the tree
function gh(x, z) {
  const dx = x - T.x, dz = z - T.z;
  return 2.2 * Math.sin(x * 0.018 + 1.0) * Math.cos(z * 0.021) + 9 * Math.exp(-(dx * dx + dz * dz) / (2 * 30 * 30)) - 1.0;
}
const TREE_Y = gh(T.x, T.z);
const SWING = { x: T.x + 4.6, y: TREE_Y + 7.0, z: T.z + 1.6 };

const at = (x, z, eye) => [x, gh(x, z) + eye, z];

export const GARDEN_SHOTS = {
  wide: { pos: at(40, 22, 2.2), target: [0, TREE_Y + 5, T.z], fov: 42, to: { pos: at(30, 10, 2.0) } },
  flowers: { pos: at(7, -8, 0.42), target: at(-3, -30, 0.55), fov: 30, to: { pos: at(4, -10, 0.45) } },
  swing: { pos: [SWING.x + 7, TREE_Y + 1.7, SWING.z + 8], target: [SWING.x, TREE_Y + 2.2, SWING.z], fov: 38, to: { pos: [SWING.x + 5, TREE_Y + 1.6, SWING.z + 6.5] } },
  canopy: { pos: [T.x + 6.5, TREE_Y + 1.5, T.z + 6], target: [T.x + 3.5, TREE_Y + 11, T.z - 3], fov: 58, roll: 0, to: { pos: [T.x + 7, TREE_Y + 1.5, T.z + 5], roll: 14 } },
  run: { pos: at(14, 34, 0.8), target: [0, TREE_Y + 4, T.z], fov: 46, to: { pos: at(5, -20, 1.0) } },
  far: { pos: at(70, 70, 26), target: [0, TREE_Y + 2, T.z], fov: 40, to: { pos: at(55, 80, 22) } },
  petal: { pos: at(-6, -2, 1.2), target: at(-12, -20, 2.5), fov: 28, roll: -6 },
};

const groundVert = /* glsl */ `
varying vec3 vWorld;
varying vec3 vN;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const groundFrag = /* glsl */ `
${DREAM_UNIFORMS}
${NOISE}
${DREAM_LIGHT}
varying vec3 vWorld;
varying vec3 vN;
void main(){
  float n = fbm(vWorld.xz * 0.05);
  float m = fbm(vWorld.xz * 0.6);
  vec3 a = mix(vec3(0.16, 0.24, 0.08), vec3(0.32, 0.4, 0.13), n);
  a = mix(a, vec3(0.42, 0.38, 0.16), smoothstep(0.55, 0.8, m) * 0.5);
  a = mix(a, vec3(0.88, 0.9, 0.94), uSnowW * 0.9);
  vec3 col = dreamLight(a, normalize(vN), 1.0);
  col = dreamFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const bladeVert = /* glsl */ `
${DREAM_UNIFORMS}
attribute vec4 aP;  // xyz root, w seed
attribute vec2 aAH; // angle, height
varying float vH;
varying vec3 vWorld;
varying float vSeed;
void main(){
  float h = position.y; // 0..1
  float w = (1.0 - h) * 0.035 * (0.7 + aP.w * 0.6);
  float c = cos(aAH.x), s = sin(aAH.x);
  vec3 side = vec3(c, 0.0, s);
  vec3 p = aP.xyz + side * position.x * w / 0.07;
  float bend = (0.25 + aP.w * 0.4) + uWind * 0.6 * (0.6 + 0.4 * sin(uTime * 1.7 + aP.x * 0.25 + aP.z * 0.18));
  p.y += h * aAH.y * (1.0 - 0.25 * uSnowW);
  p.x += h * h * bend * 0.5 * aAH.y;
  p.z += h * h * bend * 0.15 * aAH.y * sin(aP.w * 20.0);
  vH = h;
  vWorld = p;
  vSeed = aP.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const bladeFrag = /* glsl */ `
${DREAM_UNIFORMS}
${DREAM_LIGHT}
varying float vH;
varying vec3 vWorld;
varying float vSeed;
void main(){
  vec3 base = vec3(0.07, 0.12, 0.04);
  vec3 tip = mix(vec3(0.42, 0.52, 0.16), vec3(0.6, 0.55, 0.22), vSeed * 0.6);
  vec3 a = mix(base, tip, vH);
  a = mix(a, vec3(0.9, 0.92, 0.95), uSnowW * vH * 0.8);
  vec3 col = dreamLight(a, vec3(0.0, 1.0, 0.0), 0.75);
  vec3 v = normalize(cameraPosition - vWorld);
  col += a * uSunCol * pow(max(dot(-v, uSunDir), 0.0), 4.0) * vH * 1.4;
  col = dreamFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const litVert = groundVert;
const litFrag = /* glsl */ `
${DREAM_UNIFORMS}
${DREAM_LIGHT}
uniform vec3 uAlbedo;
varying vec3 vWorld;
varying vec3 vN;
void main(){
  vec3 n = normalize(vN);
  vec3 a = mix(uAlbedo, vec3(0.85, 0.88, 0.92), uSnowW * smoothstep(0.3, 1.0, n.y) * 0.8);
  vec3 col = dreamFog(dreamLight(a, n, 1.0), vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;
function lit(env, color) {
  return new THREE.ShaderMaterial({
    uniforms: { ...env.u, uAlbedo: { value: new THREE.Color(color) } },
    vertexShader: `
varying vec3 vWorld; varying vec3 vN;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: litFrag,
  });
}

function drawFlower(ctx, i, S) {
  const cx = S / 2;
  ctx.strokeStyle = '#3d5a22';
  ctx.lineWidth = S * 0.025;
  ctx.beginPath();
  ctx.moveTo(cx, S);
  ctx.quadraticCurveTo(cx + S * 0.05, S * 0.6, cx, S * 0.3);
  ctx.stroke();
  ctx.fillStyle = '#4a6b2a';
  ctx.beginPath();
  ctx.ellipse(cx + S * 0.07, S * 0.7, S * 0.07, S * 0.025, -0.6, 0, Math.PI * 2);
  ctx.fill();
  const cy = S * 0.28;
  const kinds = [
    { petal: '#f7f4ec', heart: '#e7b52c', n: 14, r: 0.2 }, // daisy
    { petal: '#f2cf3a', heart: '#d29a1e', n: 5, r: 0.15 }, // buttercup
    { petal: '#e9a2bf', heart: '#c9a23a', n: 8, r: 0.21 }, // cosmos
    { petal: '#8fb2e6', heart: '#f2e6a0', n: 5, r: 0.1 }, // forget-me-not
  ];
  const k = kinds[i];
  ctx.fillStyle = k.petal;
  for (let p = 0; p < k.n; p++) {
    const a = (p / k.n) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * S * k.r * 0.55, cy + Math.sin(a) * S * k.r * 0.35, S * k.r * 0.5, S * k.r * 0.16, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = k.heart;
  ctx.beginPath();
  ctx.ellipse(cx, cy, S * k.r * 0.28, S * k.r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLeaves(ctx, i, S) {
  const r = rng(40 + i);
  for (let k = 0; k < 90; k++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * S * 0.4;
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d * 0.85;
    const g = 0.75 + r() * 0.5;
    ctx.fillStyle = `rgb(${Math.floor(90 * g)},${Math.floor(130 * g)},${Math.floor(50 * g)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, S * (0.03 + r() * 0.03), S * (0.015 + r() * 0.015), r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createGarden(pr) {
  const env = createEnv();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 4000);
  const sky = createDreamSky(env);
  scene.add(sky);
  const r = rng(2024);

  // ground
  const gg = new THREE.PlaneGeometry(900, 900, 220, 220);
  gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, gh(gp.getX(i), gp.getZ(i)));
  gg.computeVertexNormals();
  scene.add(new THREE.Mesh(gg, new THREE.ShaderMaterial({ uniforms: env.u, vertexShader: groundVert, fragmentShader: groundFrag })));

  // grass
  const NB = 60000;
  const blade = new THREE.PlaneGeometry(0.14, 1, 1, 4);
  blade.translate(0, 0.5, 0);
  const bg = new THREE.InstancedBufferGeometry();
  bg.index = blade.index;
  bg.setAttribute('position', blade.attributes.position);
  const aP = new Float32Array(NB * 4);
  const aAH = new Float32Array(NB * 2);
  for (let i = 0; i < NB; i++) {
    const x = -60 + r() * 120;
    const z = -125 + r() * 170;
    aP.set([x, gh(x, z) - 0.05, z, r()], i * 4);
    aAH.set([r() * Math.PI, 0.2 + r() * 0.38], i * 2);
  }
  bg.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4));
  bg.setAttribute('aAH', new THREE.InstancedBufferAttribute(aAH, 2));
  bg.instanceCount = NB;
  const grass = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: env.u, vertexShader: bladeVert, fragmentShader: bladeFrag, side: THREE.DoubleSide }));
  grass.frustumCulled = false;
  scene.add(grass);

  // flowers in drifts
  const fl = atlasTexture(4, 128, drawFlower);
  const items = [];
  for (let p = 0; p < 70; p++) {
    const cx = -55 + r() * 110, cz = -120 + r() * 160;
    const kind = Math.floor(r() * 4);
    const nn = 40 + Math.floor(r() * 90);
    for (let k = 0; k < nn; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (4 + r() * 6);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const s = 0.55 + r() * 0.5;
      items.push({ pos: [x, gh(x, z) - 0.05, z], scale: s, index: r() < 0.8 ? kind : Math.floor(r() * 4), sway: 0.5, tint: [0.9 + r() * 0.2, 0.9 + r() * 0.2, 0.9 + r() * 0.2] });
    }
  }
  scene.add(billboards(env, fl, 4, items, { translucency: 0.7 }));

  // the tree
  const bark = lit(env, '#3a2a1e');
  const base = new THREE.Vector3(T.x, TREE_Y - 0.5, T.z);
  const trunkCurve = new THREE.CatmullRomCurve3([base, base.clone().add(new THREE.Vector3(0.6, 3, 0.2)), base.clone().add(new THREE.Vector3(-0.3, 6, -0.3)), base.clone().add(new THREE.Vector3(0.4, 9.5, 0))]);
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 24, 0.75, 10), bark));
  const branchEnds = [];
  const dirs = [
    [4.6, 7.0, 1.6], // the swing branch
    [-5, 8.5, 1], [3, 10, -4], [-3, 11, -3.5], [5.5, 9.5, -2], [-1, 12.5, 2.5], [1, 13.5, -1], [-5.5, 10.5, -2.5],
  ];
  dirs.forEach(([dx, dy, dz], i) => {
    const startY = i === 0 ? 5.6 : 5 + r() * 3;
    const s = base.clone().add(new THREE.Vector3(0, startY, 0));
    const e = new THREE.Vector3(T.x + dx, TREE_Y + dy, T.z + dz);
    const mid = s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.8, 0));
    const c = new THREE.CatmullRomCurve3([s, mid, e]);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 12, i === 0 ? 0.22 : 0.16 + r() * 0.08, 6), bark));
    branchEnds.push(e);
  });
  // foliage clusters
  const leaves = atlasTexture(2, 128, drawLeaves);
  const fitems = [];
  const centers = branchEnds.slice(1).map((e) => e.clone().add(new THREE.Vector3(0, 1, 0)));
  centers.push(new THREE.Vector3(T.x, TREE_Y + 12.5, T.z), new THREE.Vector3(T.x + 2, TREE_Y + 11, T.z + 2.5), new THREE.Vector3(T.x + 2.8, TREE_Y + 8.8, T.z + 1.2));
  const crown = new THREE.Vector3(T.x, TREE_Y + 10, T.z);
  for (const c of centers) {
    for (let k = 0; k < 140; k++) {
      const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(Math.cbrt(r()) * 3.6);
      v.y *= 0.7;
      const p = c.clone().add(v);
      const nrm = p.clone().sub(crown).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.25).normalize();
      const g = 0.8 + r() * 0.35;
      fitems.push({ pos: p.toArray(), scale: 1.6 + r() * 1.3, index: Math.floor(r() * 2), sway: 0.15, nrm: nrm.toArray(), tint: [g, g, g * 0.95] });
    }
  }
  scene.add(billboards(env, leaves, 2, fitems, { spherical: true, translucency: 0.9 }));

  // an empty swing
  const swing = new THREE.Group();
  swing.position.set(SWING.x, SWING.y, SWING.z);
  const rope = lit(env, '#9c8a6a');
  const L = 5.4;
  for (const sx of [-0.42, 0.42]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, L, 5), rope);
    m.position.set(sx, -L / 2, 0);
    swing.add(m);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.32), lit(env, '#6b4a30'));
  seat.position.set(0, -L, 0);
  swing.add(seat);
  scene.add(swing);

  // petals, rain, snow, fireflies
  const petals = motes(env, { count: 900, box: [60, 26, 60], fall: 0.5, size: 0.14, color: '#f6d6e2', color2: '#fff8ee', pr });
  const rain = motes(env, { count: 3000, box: [50, 30, 50], fall: 22, size: 0.05, color: '#c9d2d8', pr });
  const snow = motes(env, { count: 2600, box: [60, 30, 60], fall: 1.6, size: 0.12, color: '#ffffff', pr });
  const flies = motes(env, { count: 260, box: [60, 10, 70], fall: 0.15, size: 0.12, color: '#ffe39a', color2: '#ffd070', pr, additive: true });
  scene.add(petals, rain, snow, flies);

  return {
    name: 'garden',
    scene,
    camera,
    shots: GARDEN_SHOTS,
    env,
    update(dt, mood, elapsed) {
      env.update(dt, mood, elapsed, -12);
      sky.position.copy(camera.position);
      swing.rotation.x = 0.16 * Math.sin(elapsed * 1.05) + 0.03 * Math.sin(elapsed * 2.3);
      swing.rotation.z = 0.02 * Math.sin(elapsed * 0.7);
      const c = camera.position;
      for (const m of [petals, rain, snow]) m.material.uniforms.uCenter.value.copy(c);
      flies.material.uniforms.uCenter.value.set(c.x, gh(c.x, c.z) + 3, c.z);
      const u = env.u;
      petals.material.uniforms.uAmount.value = Math.max(0, 1 - u.uRainW.value - u.uSnowW.value) * 0.9;
      rain.material.uniforms.uAmount.value = u.uRainW.value * 0.7;
      snow.material.uniforms.uAmount.value = u.uSnowW.value;
      flies.material.uniforms.uAmount.value = Math.max(u.uStarsD.value, u.uGold.value * 0.6) * (1 - u.uRainW.value);
      petals.visible = petals.material.uniforms.uAmount.value > 0.01;
      rain.visible = u.uRainW.value > 0.01;
      snow.visible = u.uSnowW.value > 0.01;
      flies.visible = flies.material.uniforms.uAmount.value > 0.01;
    },
  };
}
