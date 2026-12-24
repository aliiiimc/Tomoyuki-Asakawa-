import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import { modeller, sculptGeometry, smin, ball, limb, rng, CLOTH, FUR, GLOW, METAL, PAINT, PETAL, TIMBER } from './kit.js';
import { LAMPLIGHT, craftVariant, duskUniform, lampUniform } from './craft.js';
import { CAT, VAPOURS, verandaWorld } from './gardenCraft.js';
import { CHERRY, FALLS, GINKGO, ISLET, LAGOON, STAGE, STALL, STREAMERS, VERANDA, CRANES, shoreDistance, streamAxis } from './lagoon.js';
import { terrainHeight } from './terrain.js';
import { waveHeightAt } from '../scene/ocean.js';

const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const lit = `${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}${PAINTERLY_LIGHT}${LAMPLIGHT}`;
const base = () => ({ ...U, uLamps: lampUniform, uDusk: duskUniform });
const instanced = (geometry, lists, count) => {
  const g = new THREE.InstancedBufferGeometry();
  for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  if (geometry.index) g.setIndex(geometry.index);
  for (const [name, size, data] of lists) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size));
  g.instanceCount = count;
  return g;
};

// ---- Running water ------------------------------------------------------------
const runVert = /* glsl */ `
${COMMON_UNIFORMS}
attribute vec3 aRun; // across, metres along, steepness
attribute float aDeep; // metres of water under the surface
varying vec3 vWorld, vNormal, vRun;
varying float vDeep;
void main(){
  vec3 p = position;
  p += normal * aRun.z * 0.05 * sin(aRun.y * 5.0 - uTime * 9.0 + aRun.x * 4.0);
  vWorld = p; vNormal = normal; vRun = aRun; vDeep = aDeep;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const runFrag = /* glsl */ `
#define SHADOW_TAPS 3
${lit}
varying vec3 vWorld, vNormal, vRun;
varying float vDeep;
void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  float steep = vRun.z, fast = mix(0.85, 3.6, steep);
  // Threads that part and join; the steeper, the longer they are drawn.
  vec2 q = vec2(vRun.x * mix(2.2, 6.5, steep), vRun.y * mix(1.5, 0.55, steep) - uTime * fast * mix(1.0, 0.72, steep));
  float bendX = 0.35 * vnoise(vec2(vRun.x * 3.0, vRun.y * 0.8 - uTime * 0.7));
  float n = vnoise(q + bendX) * 0.55 + vnoise(q * vec2(2.3, 1.9) + 7.0) * 0.30 + vnoise(q * vec2(5.1, 3.6)) * 0.15;
  float threads = smoothstep(0.42, 0.70, n);
  vec3 N = normalize(vNormal + vec3(n - 0.5, 0.0, vnoise(q * 1.7 + 3.0) - 0.5) * mix(0.55, 0.9, steep));
  if (dot(N, V) < 0.0) N = -N;
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float shade = sunShadow(vWorld, normalize(vNormal + vec3(0.0, 0.4, 0.0)));
  vec3 light = uSkyTop * 0.42 + uSkyMid * 0.34 + uSkyHorizon * 0.34 + (uMoonColor * 0.55 + uGlow * 0.35) * uSunPower * (0.35 + 0.65 * uMoonVisible) * (0.25 + 0.75 * shade);
  vec3 body = vec3(0.055, 0.17, 0.145) * light, white = vec3(0.56, 0.62, 0.66) * light;
  float foam = clamp(threads * mix(0.10, 1.0, steep) + smoothstep(0.62, 0.8, n) * 0.35, 0.0, 1.0);
  vec3 col = mix(mix(body, skyGradient(R), fres), white, foam);
  col += uWaterLight * pow(max(dot(R, uMoonDir), 0.0), 90.0) * 1.4 * shade;
  col += vec3(0.05, 0.55, 0.62) * uPlankton * threads * 0.5;
  col += white * lampLight(vWorld, N) * 0.4;
  // Falling, it frays at its sides; lying, it thins out over the gravel of its banks.
  float rim = mix(smoothstep(0.0, 0.07 + 0.05 * n, vDeep), 1.0 - smoothstep(0.66 + 0.26 * n, 1.0, abs(vRun.x)), steep);
  gl_FragColor = vec4(applyFog(col, vWorld), rim * mix(0.62 + 0.3 * fres, 0.50 + 0.5 * threads, steep));
}
`;
function runningWater() {
  const { mouth } = FALLS;
  // x, height, and how far it reaches on each side. Where it lies flat it reaches
  // under its banks, so that it never shows an edge.
  const course = [[77.6, 7.46, 2.2], [79.6, 7.36, 2.2], [80.7, 7.30, 1.7], [81.12, 7.20, 1.15], [81.46, 6.7, 1.02], [81.78, 5.4, 1.02], [82.02, 4.0, 1.06], [82.22, 2.7, 1.14], [82.34, 2.06, 1.4], [82.75, 1.95, 2.8], [85.4, 1.93, 2.8], [87.45, 1.85, 2.7], [88.8, 1.79, 2.6], [89.5, 1.74, 1.55], [89.86, 1.56, 1.32], [90.08, 1.02, 1.32], [90.24, 0.42, 1.42], [90.46, 0.09, 2.0], [mouth, 0.045, 2.8], [mouth + 1.6, 0.03, 3.2]];
  const line = new THREE.CatmullRomCurve3(course.map(([x, y]) => V(x, y, 0)), false, 'centripetal'), n = 150, across = 20, pos = [], nrm = [], run = [], deep = [], idx = [];
  const total = line.getLength(), widthAt = (x) => { for (let i = 1; i < course.length; i++) if (x <= course[i][0]) { const [a, , w] = course[i - 1], [b, , v] = course[i]; return w + (v - w) * clamp((x - a) / (b - a), 0, 1); } return course.at(-1)[2]; };
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = line.getPointAt(t), d = line.getTangentAt(t), w = widthAt(p.x), steep = smooth(-d.y, 0.16, 0.8), axis = streamAxis(p.x);
    for (let j = 0; j <= across; j++) {
      const a = 2 * j / across - 1, x = p.x + steep * 0.13 * Math.sin(a * 4 + 1), y = p.y + 0.02 * a * a * steep, z = axis + a * w;
      pos.push(x, y, z);
      nrm.push(-d.y, d.x, 0); run.push(steep > 0.4 ? a : a * w / 1.5, t * total, steep);
      deep.push((y - terrainHeight(x, z)) * (1 - smooth(x, mouth, mouth + 1.5)));
      if (i < n && j < across) { const k = i * (across + 1) + j, q = k + across + 1; idx.push(k, k + 1, q, q, k + 1, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 3));
  g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: base(), vertexShader: runVert, fragmentShader: runFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'Water garden · spring';
  mesh.renderOrder = 1;
  return mesh;
}

// ---- Steam, incense and the mist of the falls ----------------------------------
function vapours() {
  const list = [[...VAPOURS[0].toArray(), 0.16, 0.62, 0.5, 0.42], [...VAPOURS[1].toArray(), 0.20, 1.15, 0.33, 0.5],
    [FALLS.lip[0] + 2.0, 1.9, FALLS.z, 3.6, 3.0, 0.30, 0.34], [FALLS.lip[0] + 2.6, 1.9, FALLS.z + 0.9, 3.0, 2.0, 0.24, 0.26], [FALLS.mouth, 0.0, FALLS.z, 3.2, 1.3, 0.3, 0.26]];
  const g = instanced(new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0), [['aAt', 3, list.flatMap((l) => l.slice(0, 3))], ['aSize', 4, list.flatMap((l) => l.slice(3))]], list.length);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: base(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}${WIND}
      attribute vec3 aAt; attribute vec4 aSize;
      varying vec3 vWorld; varying vec4 vV;
      void main(){
        vec3 toEye = cameraPosition - aAt; vec2 side = normalize(vec2(toEye.z, -toEye.x) + 1e-4);
        vec3 p = aAt; float y = position.y;
        p.xz += side * position.x * aSize.x * (0.45 + 0.8 * y);
        p.y += y * aSize.y;
        vec2 w = windAt(aAt.xz);
        p.xz += vec2(0.8, 0.4) * w.x * y * y * aSize.y * 0.55 + 0.10 * aSize.y * y * vec2(sin(uTime * 0.9 + y * 4.0), cos(uTime * 0.7 + y * 3.0));
        vWorld = p; vV = vec4(position.x * 2.0, y, aSize.z, aSize.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}
      varying vec3 vWorld; varying vec4 vV;
      void main(){
        vec2 q = vec2(vV.x * 1.3, vV.y * 2.6 - uTime * vV.z);
        float n = fbm3(q + 0.8 * vec2(vnoise(q * 1.4 + 3.0), vnoise(q * 1.1 - 5.0)) + vWorld.y * 0.0);
        float a = smoothstep(0.30, 0.72, n + 0.10) * (1.0 - smoothstep(0.35, 1.0, abs(vV.x))) * smoothstep(0.0, 0.12, vV.y) * (1.0 - smoothstep(0.35, 1.0, vV.y));
        vec3 col = uSkyMid * 0.40 + uSkyHorizon * 0.45 + (uMoonColor + uGlow) * 0.20 * uSunPower * (0.3 + 0.7 * uMoonVisible);
        gl_FragColor = vec4(applyFog(col, vWorld), a * vV.w * smoothstep(0.3, 1.5, distance(cameraPosition, vWorld)));
      }`,
  }));
  mesh.name = 'Water garden · steam and mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

// ---- Koi --------------------------------------------------------------------------
function koiGeometry() {
  const pos = [], part = [], idx = [], N = 15, S = 10;
  const girth = (t) => 0.128 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.07)), 0.72) * (1 - 0.42 * t) + 0.012;
  for (let i = 0; i <= N; i++) { const t = i / N; for (let j = 0; j <= S; j++) { const a = j / S * TAU; pos.push(0.5 - t * 0.86, Math.cos(a) * girth(t) * 0.92 + 0.01 * Math.sin(t * 3), Math.sin(a) * girth(t) * 0.72); part.push(0); if (i < N && j < S) { const k = i * (S + 1) + j; idx.push(k, k + S + 1, k + 1, k + 1, k + S + 1, k + S + 2); } } }
  const fin = (nu, nv, at) => { const k = pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv)); part.push(1); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } };
  fin(6, 4, (u, v) => { const a = 2 * u - 1; return [-0.33 - v * (0.20 + 0.10 * Math.abs(a)), a * (0.03 + 0.17 * v), 0]; });
  fin(5, 2, (u, v) => [0.10 - u * 0.30 - v * 0.05, 0.095 - 0.05 * u + v * 0.10 * (1 - u * 0.6), 0]);
  for (const s of [-1, 1]) { fin(3, 3, (u, v) => [0.24 - u * 0.10 - v * 0.09, -0.045 - v * 0.02, s * (0.075 + v * 0.17 * (1 - 0.35 * u))]); fin(2, 2, (u, v) => [-0.05 - u * 0.08 - v * 0.06, -0.06 - v * 0.02, s * (0.05 + v * 0.09)]); }
  for (const s of [-1, 1]) fin(1, 1, (u, v) => [0.485 - 0.01 * u + v * 0.02, -0.02 - v * 0.05, s * (0.025 + v * 0.02 + u * 0.004)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const koiFrag = /* glsl */ `
#define SHADOW_TAPS 2
${lit}
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vWho; varying float vFin;
void main(){
  vec3 n = normalize(vNormal), V = normalize(cameraPosition - vWorld);
  if (dot(n, V) < 0.0) n = -n;
  // Kohaku, sanke, ogon, asagi, and one the colour of the moon.
  float kind = floor(vWho.x * 5.0), seed = vWho.y * 37.0;
  vec2 q = vLocal.xz * vec2(4.2, 7.0) + seed;
  float patchA = smoothstep(0.50, 0.56, vnoise(q) * 0.7 + vnoise(q * 2.1) * 0.3 + 0.10 * vLocal.y);
  float patchB = smoothstep(0.60, 0.65, vnoise(q * 1.7 + 19.0));
  vec3 white = vec3(0.92, 0.88, 0.80), red = vec3(0.80, 0.12, 0.025), black = vec3(0.022, 0.024, 0.032), gold = vec3(0.90, 0.52, 0.10);
  vec3 c = kind < 1.0 ? mix(white, red, patchA) : kind < 2.0 ? mix(mix(white, red, patchA), black, patchB) : kind < 3.0 ? gold : kind < 4.0 ? mix(vec3(0.16, 0.24, 0.32), vec3(0.72, 0.24, 0.08), smoothstep(0.0, -0.05, vLocal.y)) : vec3(0.80, 0.84, 0.90);
  vec2 sc = vec2(vLocal.x * 46.0, vLocal.y * 40.0); sc.x += step(1.0, mod(sc.y, 2.0)) * 0.5;
  c *= 0.88 + 0.18 * smoothstep(0.25, 0.5, length(fract(sc) - 0.5));
  if (vFin > 0.5) c = mix(c, white, 0.45) * 0.9;
  float eye = 1.0 - smoothstep(0.014, 0.020, length(vec3(vLocal.x - 0.415, vLocal.y - 0.028, abs(vLocal.z) - 0.050)));
  c *= 1.0 - eye;
  vec3 col = painterlyLight(c, n, V, 0.30, vFin * 0.8, 1.0);
  col += c * lampLight(vWorld, n);
  // At midnight they carry their own lamp.
  col += mix(c * vec3(0.9, 0.8, 0.7), vec3(0.15, 0.75, 0.85), 0.45) * uPlankton * (0.55 + 0.45 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 2.0));
  col = mix(col, vec3(0.020, 0.105, 0.090) * (uSkyTop + uSkyMid + uSkyHorizon) * 0.7, clamp(-vWorld.y * 0.30, 0.0, 0.7) * (1.0 - 0.6 * uPlankton));
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;
function koiSchool(count) {
  const r = rng(515), fish = [];
  for (let i = 0; i < count; i++) {
    const a = r() * TAU, d = 3 + 15 * Math.sqrt(r());
    fish.push({ x: LAGOON.x - 6 + Math.cos(a) * d, z: LAGOON.z + 6 + Math.sin(a) * d * 0.6, h: r() * TAU, turn: 0, v: 0.4, y: -0.35, deep: 0.24 + 0.34 * r(), size: 0.55 + 0.38 * r(), beat: r() * 9, mind: r() * 50 });
  }
  const data = new Float32Array(count * 4), more = new Float32Array(count * 4);
  const g = instanced(koiGeometry(), [['aWho', 2, fish.flatMap((_, i) => [(i % 5 + 0.5) / 5, r()])]], count);
  const at = new THREE.InstancedBufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage), how = new THREE.InstancedBufferAttribute(more, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aAt', at); g.setAttribute('aHow', how);
  const material = new THREE.ShaderMaterial({
    uniforms: base(), side: THREE.DoubleSide, fragmentShader: koiFrag,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}
      attribute float aFin; attribute vec2 aWho; attribute vec4 aAt, aHow; // x y z heading | beat, effort, turn, size
      varying vec3 vWorld, vNormal, vLocal; varying vec2 vWho; varying float vFin;
      void main(){
        vec3 p = position; float back = 0.5 - p.x;
        // The wave starts behind the head and grows to the tail; a turn bends the whole spine.
        float wave = (0.012 + 0.115 * back * back) * (0.35 + aHow.y) * sin(aHow.x - back * 5.2);
        float bend = aHow.z * back * back * 0.55;
        p.z += wave + bend;
        if (aFin > 0.5) p.y += 0.018 * sin(aHow.x * 0.5 + abs(p.z) * 20.0);
        float slope = (0.23 * back * (0.35 + aHow.y) * sin(aHow.x - back * 5.2) - (0.012 + 0.115 * back * back) * 5.2 * (0.35 + aHow.y) * cos(aHow.x - back * 5.2)) + aHow.z * back * 1.1;
        vec3 n = normalize(normal + vec3(slope * normal.z, 0.0, 0.0));
        float c = cos(aAt.w), s = sin(aAt.w);
        vWorld = aAt.xyz + aHow.w * vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
        vNormal = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
        vLocal = position; vWho = aWho; vFin = aFin;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'Water garden · koi';
  mesh.frustumCulled = false;
  const call = { x: 0, z: 0, left: 0 };
  return {
    mesh, fish,
    /** A ring on the water: they come and see. */
    call(x, z) { if (shoreDistance(x, z) < 0) Object.assign(call, { x, z, left: 14 }); },
    update(dt, t) {
      call.left = Math.max(0, call.left - dt);
      fish.forEach((f, i) => {
        let want = f.h + 0.9 * Math.sin(t * 0.21 + f.mind) * Math.sin(t * 0.13 + f.mind * 2.3), pace = 0.34 + 0.22 * Math.sin(t * 0.31 + f.mind);
        const steer = (x, z, w) => { const a = Math.atan2(z - f.z, x - f.x), d = Math.atan2(Math.sin(a - want), Math.cos(a - want)); want += d * w; };
        if (call.left > 0) {
          const d = Math.hypot(call.x - f.x, call.z - f.z);
          if (d < 24) { const a = i * 2.4 + t * 0.35, ring = 0.5 + 0.13 * i; steer(call.x + Math.cos(a) * ring, call.z + Math.sin(a) * ring, 0.95); pace = clamp(d * 0.35, 0.3, 1.9); }
        }
        const edge = shoreDistance(f.x + Math.cos(f.h) * 1.2, f.z + Math.sin(f.h) * 1.2);
        if (edge > -2.6) { steer(LAGOON.x - 4, LAGOON.z + 5, smooth(edge, -2.6, -1.1)); }
        for (const o of fish) { if (o === f) continue; const dx = f.x - o.x, dz = f.z - o.z, d = dx * dx + dz * dz; if (d < 0.5 && d > 1e-4) steer(f.x + dx, f.z + dz, 0.35 * (1 - d / 0.5)); }
        const d = Math.atan2(Math.sin(want - f.h), Math.cos(want - f.h));
        f.turn += (clamp(d * 1.6, -1.5, 1.5) - f.turn) * Math.min(1, dt * 2.6);
        f.h += f.turn * dt * 0.9;
        f.v += (pace - f.v) * Math.min(1, dt * 1.4);
        f.x += Math.cos(f.h) * f.v * dt; f.z += Math.sin(f.h) * f.v * dt;
        const goal = -(call.left > 0 && Math.hypot(call.x - f.x, call.z - f.z) < 3 ? 0.14 : f.deep) + 0.05 * Math.sin(t * 0.4 + f.mind);
        f.y += (Math.max(goal, terrainHeight(f.x, f.z) + 0.14) - f.y) * Math.min(1, dt);
        f.beat += dt * (2.4 + f.v * 7.5 + Math.abs(f.turn) * 2);
        data.set([f.x, f.y, f.z, f.h], i * 4); more.set([f.beat, clamp(f.v * 0.7, 0.1, 1), -f.turn, f.size], i * 4);
      });
      at.needsUpdate = how.needsUpdate = true;
    },
  };
}

// ---- Wings: dragonflies over the lotus, butterflies at the flowers, swallows ------
function wings(lowPower) {
  const pos = [], tag = [], idx = [];
  const quad = (pts, part, side) => { const k = pos.length / 3; for (const p of pts) { pos.push(...p); tag.push(part, side); } for (let i = 1; i < pts.length - 1; i++) idx.push(k, k + i, k + i + 1); };
  // One outline serves three animals; the shader bends it to each.
  for (const s of [-1, 1]) {
    quad([[0.10, 0, 0.02 * s], [0.22, 0, 0.30 * s], [0.20, 0, 0.62 * s], [0.12, 0, 0.92 * s], [0.02, 0, 0.90 * s], [-0.02, 0, 0.45 * s], [0.0, 0, 0.02 * s]], 1, s);
    quad([[-0.02, 0, 0.02 * s], [-0.03, 0, 0.42 * s], [-0.10, 0, 0.78 * s], [-0.22, 0, 0.80 * s], [-0.27, 0, 0.42 * s], [-0.14, 0, 0.02 * s]], 2, s);
  }
  const N = 12; for (let i = 0; i <= N; i++) for (let j = 0; j < 6; j++) { const t = i / N, a = j / 6 * TAU, r = 0.045 * Math.sqrt(Math.max(0, Math.sin(Math.min(1, t * 1.02) * Math.PI))) + 0.006; pos.push(0.34 - t * 1.1, Math.cos(a) * r, Math.sin(a) * r); tag.push(0, t); if (i < N) { const k = pos.length / 3 - 1, m = j === 5 ? k - 5 : k + 1; idx.push(k, k + 6, m, m, k + 6, m + 6); } }
  const g0 = new THREE.BufferGeometry();
  g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g0.setAttribute('aTag', new THREE.Float32BufferAttribute(tag, 2));
  g0.setIndex(idx);
  const r = rng(808), home = [], who = [], add = (n, kind, size, places, range) => { for (let i = 0; i < n; i++) { const p = places[i % places.length]; home.push(p[0] + (r() - 0.5) * 5, p[1] + r() * 0.5, p[2] + (r() - 0.5) * 5, range * (0.7 + 0.6 * r())); who.push(kind, size * (0.85 + 0.3 * r()), r(), r()); } };
  const k = lowPower ? 0.6 : 1;
  add(Math.round(9 * k), 0, 0.075, [[111, 0.55, 101], [118, 0.6, 99], [124, 0.6, 102], [131, 0.6, 104]], 3.4);
  add(Math.round(12 * k), 1, 0.055, [[STALL.x, terrainHeight(STALL.x, STALL.z) + 0.9, STALL.z + 1], [109.4, 3.4, 50.5], [170, 2.0, 79], [165, 1.4, 104], [104, 2.2, 114]], 2.6);
  add(Math.round(9 * k), 2, 0.19, [[LAGOON.x, 4, LAGOON.z]], 26);
  const g = instanced(g0, [['aHome', 4, home], ['aWho', 4, who]], who.length / 4);
  const uCount = { value: new THREE.Vector3(1, 1, 1) };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...base(), uCount }, side: THREE.DoubleSide, transparent: true,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}
      uniform vec3 uCount;
      attribute vec2 aTag; attribute vec4 aHome, aWho;
      varying vec3 vWorld, vNormal, vLocal; varying vec4 vWho; varying float vPart;
      vec3 stop(float i, float s){ return vec3(hash12(vec2(i, s)), hash12(vec2(i, s + 3.1)), hash12(vec2(i, s + 7.7))) - 0.5; }
      vec3 where(float t){
        float s = aWho.z * 91.0, kind = aWho.x;
        if (kind < 0.5){
          // Hangs in the air, then is somewhere else.
          float q = t * (0.42 + 0.2 * aWho.w) + s, i = floor(q), f = smoothstep(0.0, 0.26, fract(q));
          return mix(stop(i, s), stop(i + 1.0, s), f) * aHome.w * vec3(2.0, 0.42, 2.0) + 0.025 * vec3(sin(t * 3.1 + s), sin(t * 4.3 + s), cos(t * 2.7));
        }
        if (kind < 1.5){
          float q = t * 0.33 + s, i = floor(q), f = smoothstep(0.0, 1.0, fract(q));
          return mix(stop(i, s), stop(i + 1.0, s), f) * aHome.w * vec3(2.0, 0.5, 2.0) + vec3(0.16 * sin(t * 1.9 + s), 0.13 * sin(t * 5.2 + s), 0.16 * cos(t * 2.3 + s));
        }
        // Swallows skim the lagoon in long leaning loops and climb at its rim.
        float a = t * (0.42 + 0.12 * aWho.w) * (aWho.z > 0.5 ? 1.0 : -1.0) + s;
        float R = aHome.w * (0.75 + 0.30 * sin(a * 1.7 + s));
        return vec3(cos(a) * R * 1.25, 1.6 + 2.6 * sin(a * 2.3 + s) + 2.0 * sin(a * 0.9), sin(a) * R * 0.9);
      }
      void main(){
        float kind = aWho.x, shown = kind < 0.5 ? uCount.x : kind < 1.5 ? uCount.y : uCount.z;
        if (aWho.w > shown - 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float t = uTime;
        vec3 c = where(t), ahead = where(t + 0.12) - c, bankv = where(t + 0.3) - 2.0 * where(t + 0.15) + c;
        float speed = length(ahead);
        vec3 fwd = normalize(ahead * vec3(1.0, kind < 1.5 ? 0.25 : 1.0, 1.0) + vec3(0.004 * sin(aWho.z * 40.0 + t * 0.2), 0.0, 0.004 * cos(aWho.z * 40.0 + t * 0.2)));
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
        float lean = kind > 1.5 ? clamp(dot(bankv, side) * 1.3, -0.9, 0.9) : 0.0;
        vec3 up = normalize(cross(fwd, side) + side * lean); side = normalize(cross(up, fwd));
        vec3 p = position; float part = aTag.x, beat = 0.0, seed = aWho.z * 60.0;
        if (part > 0.5){
          float o = abs(p.z);
          if (kind < 0.5) { p.x *= 0.62; beat = 0.30 * sin(t * 74.0 + seed + part * 2.4); p.z *= 1.0; p.x += (part - 1.5) * -0.02; }
          else if (kind < 1.5) { p.x *= 1.75; p.z *= part < 1.5 ? 0.82 : 0.72; beat = 0.42 + 1.02 * sin(t * (13.0 + 4.0 * aWho.w) + seed); }
          else { p.x = (p.x - o * o * 0.34) * 0.72; if (part > 1.5) { p.z *= 0.30; p.x = p.x * 1.9 - 0.42 - o * 0.35; } else p.z *= 1.15; beat = part > 1.5 ? 0.0 : (0.10 + 0.52 * sin(t * 11.0 + seed) * smoothstep(-0.2, 0.5, sin(t * 0.9 + seed))); }
          float ca = cos(beat), sa = sin(beat);
          p = vec3(p.x, o * sa * (kind < 1.5 ? 1.0 : 1.0), p.z * ca);
        } else if (kind < 0.5) { p.yz *= 0.55 + 0.9 * smoothstep(-0.1, 0.25, p.x); }
        else if (kind < 1.5) { p.x *= 0.55; p.yz *= 0.8; }
        else { p.x *= 0.78; p.yz *= 2.1; }
        vWorld = aHome.xyz + c + aWho.y * (fwd * p.x + up * p.y + side * p.z);
        vWorld.y = max(vWorld.y, 0.22);
        vNormal = normalize(up + side * sign(p.z) * sin(beat) * 0.8);
        vLocal = position; vWho = aWho; vPart = part;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define SHADOW_TAPS 1
      ${lit}
      varying vec3 vWorld, vNormal, vLocal; varying vec4 vWho; varying float vPart;
      void main(){
        vec3 V = normalize(cameraPosition - vWorld), n = normalize(vNormal); if (dot(n, V) < 0.0) n = -n;
        float kind = vWho.x, a = 1.0, thin = 0.0; vec3 c;
        if (kind < 0.5) {
          c = vPart < 0.5 ? mix(vWho.z > 0.5 ? vec3(0.62, 0.07, 0.03) : vec3(0.06, 0.32, 0.52), vec3(0.03), step(0.86, fract(vLocal.x * 9.0))) : vec3(0.75, 0.88, 0.92);
          if (vPart > 0.5) { float vein = smoothstep(0.42, 0.5, abs(fract(vLocal.z * 13.0) - 0.5)); a = 0.20 + 0.35 * vein + 0.7 * step(0.78, abs(vLocal.z)) * step(abs(vLocal.z), 0.86); thin = 1.0; }
        } else if (kind < 1.5) {
          float o = abs(vLocal.z), spot = smoothstep(0.10, 0.08, length(vec2(vLocal.x - 0.12, o - 0.52)));
          vec3 hue = vWho.z < 0.34 ? vec3(0.93, 0.90, 0.80) : vWho.z < 0.67 ? vec3(0.96, 0.72, 0.16) : vec3(0.36, 0.52, 0.92);
          c = vPart < 0.5 ? vec3(0.05) : mix(mix(hue, vec3(0.05, 0.045, 0.05), smoothstep(0.66, 0.86, o)), vec3(0.05), spot); thin = 0.8;
        } else c = vPart > 0.5 ? vec3(0.030, 0.042, 0.085) : mix(vec3(0.80, 0.76, 0.68), vec3(0.030, 0.045, 0.10), smoothstep(-0.012, 0.012, vLocal.y));
        vec3 col = painterlyLit(c, n, V, 0.5, thin, 1.0, 1.0);
        if (kind < 0.5 && vPart > 0.5) { vec3 R = reflect(-V, n); col += skyGradient(vec3(R.x, abs(R.y), R.z)) * 0.35; }
        gl_FragColor = vec4(applyFog(col, vWorld), a);
      }`,
  }));
  mesh.name = 'Water garden · dragonflies, butterflies, swallows';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, uCount };
}

// ---- The cat --------------------------------------------------------------------------
// The way the sleeping face is turned.
const FACE = V(0.118, 0.078, 0.150), AHEAD = V(-0.43, -0.36, 0.83).normalize(), RIGHT = V(0.83, 0, 0.43).normalize(), RISE = AHEAD.clone().cross(RIGHT);
function cat() {
  const body = (x, y, z) => {
    // Curled around itself, nose against the tail.
    let d = ball(x, y, z, 0, 0.088, -0.012, 0.178, 0.094, 0.142);
    d = smin(d, ball(x, y, z, -0.088, 0.095, -0.040, 0.108, 0.098, 0.100), 0.05);
    d = smin(d, ball(x, y, z, 0.098, 0.084, 0.002, 0.092, 0.080, 0.096), 0.05);
    d = smin(d, limb(x, y, z, [0.120, 0.080, 0.070], [0.128, 0.074, 0.115], 0.056, 0.050), 0.05);
    let head = ball(x, y, z, 0.118, 0.078, 0.150, 0.064, 0.055, 0.058);
    head = smin(head, ball(x, y, z, 0.094, 0.058, 0.196, 0.032, 0.024, 0.026), 0.032);
    for (const [ex, ez] of [[0.082, 0.138], [0.158, 0.158]]) head = smin(head, limb(x, y, z, [ex + (ex - 0.118) * -0.1, 0.112, ez], [ex + (ex - 0.118) * 0.42, 0.170, ez - 0.008], 0.024, 0.005), 0.014);
    d = smin(d, head, 0.022);
    d = smin(d, limb(x, y, z, [0.050, 0.030, 0.120], [0.028, 0.024, 0.190], 0.026, 0.024), 0.03);
    d = smin(d, limb(x, y, z, [-0.050, 0.030, 0.095], [0.000, 0.024, 0.150], 0.032, 0.025), 0.03);
    const tail = [[-0.165, 0.050, -0.060], [-0.196, 0.036, 0.030], [-0.158, 0.034, 0.118], [-0.082, 0.032, 0.176], [0.004, 0.032, 0.210], [0.072, 0.030, 0.224]];
    for (let i = 1; i < tail.length; i++) d = smin(d, limb(x, y, z, tail[i - 1], tail[i], 0.029 - i * 0.0014, 0.028 - i * 0.0014), 0.014);
    return Math.max(d, -y + 0.004);
  };
  const noise = (x, y, z) => Math.sin(x * 21 + 1.2) * Math.sin(z * 19 - 0.4) + 0.5 * Math.sin(x * 37 + z * 29 + y * 25);
  const paint = (x, y, z) => {
    // The face: a white blaze and muzzle between two ginger cheeks.
    if (z > 0.126 && x > 0.045) {
      const across = (x - FACE.x) * RIGHT.x + (z - FACE.z) * RIGHT.z, up = (x - FACE.x) * RISE.x + (y - FACE.y) * RISE.y + (z - FACE.z) * RISE.z;
      if (up < -0.004 || Math.abs(across) < 0.007 + 0.10 * Math.max(0, 0.02 - up)) return [0.90, 0.86, 0.78];
      return y > 0.150 ? [0.30, 0.13, 0.06] : [0.78, 0.36, 0.105];
    }
    const n = noise(x, y, z), belly = y < 0.045;
    if (belly && z > 0.05) return [0.86, 0.80, 0.70];
    return n > 0.55 ? [0.055, 0.042, 0.036] : n > -0.12 ? [0.78, 0.36, 0.105] : [0.88, 0.83, 0.74];
  };
  // Eyes closed on a good thought: drawn on the fur, not painted on the grain.
  const onFace = (a, b, lift = 0.0008) => {
    const p = FACE.clone().addScaledVector(RIGHT, a).addScaledVector(RISE, b).addScaledVector(AHEAD, 0.12);
    for (let i = 0; i < 60; i++) { const d = body(p.x, p.y, p.z); if (d < 0.0004) break; p.addScaledVector(AHEAD, -Math.max(0.0006, d * 0.7)); }
    return p.addScaledVector(AHEAD, lift).toArray();
  };
  const m = modeller(9);
  m.ink([0.045, 0.03, 0.026], PAINT);
  for (const s of [-1, 1]) m.tube(Array.from({ length: 7 }, (_, i) => { const u = i / 3 - 1; return onFace(s * 0.027 + u * 0.0135, 0.0155 - 0.0058 * (1 - u * u) + 0.002 * s * u); }), 0.0019, 0.0011, 5, 14);
  for (const s of [-1, 1]) m.tube([onFace(0, -0.0175), onFace(s * 0.005, -0.0225), onFace(s * 0.0115, -0.0205)], 0.0011, 0.0006, 4, 8);
  m.ink([0.70, 0.30, 0.30], PAINT);
  { const [nx, ny, nz] = onFace(0, -0.0125, 0.0002); m.add(new THREE.SphereGeometry(0.0062, 12, 9).scale(1, 0.72, 0.8), nx, ny, nz, 0.4); }
  m.ink([1, 1, 1], FUR).add(sculptGeometry(body, [-0.25, -0.012, -0.18, 0.24, 0.20, 0.26], 0.0098, paint));
  m.ink([0.95, 0.93, 0.88], PAINT);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.tube([[0.094 + s * 0.022, 0.058, 0.208], [0.094 + s * 0.055, 0.060 + (i - 1) * 0.009, 0.214 - 0.004 * i], [0.094 + s * 0.088, 0.055 + (i - 1) * 0.017, 0.206]], 0.0007, 0.0004, 3, 5);
  const uPurr = { value: 0 };
  const mesh = new THREE.Mesh(m.build(), craftVariant({
    uniforms: { uPurr }, declare: 'uniform float uPurr;',
    bend: /* glsl */ `
      float breath = sin(uTime * (1.5 - 0.35 * uPurr)); breath = breath * 0.5 + 0.5 * breath * abs(breath);
      float flank = exp(-dot((pos - vec3(-0.02, 0.09, -0.02)) * vec3(5.0, 7.0, 6.0), (pos - vec3(-0.02, 0.09, -0.02)) * vec3(5.0, 7.0, 6.0)) * 0.8);
      pos += nrm * flank * (0.0042 * breath + 0.0009 * uPurr * sin(uTime * 88.0));
      pos.y += flank * 0.0032 * breath;
      // An ear answers the breeze now and then; the end of the tail has its own opinion.
      float ear = smoothstep(0.122, 0.165, pos.y) * smoothstep(0.10, 0.13, pos.z) * step(0.12, pos.x);
      pos.z -= ear * 0.013 * smoothstep(0.93, 1.0, sin(uTime * 0.71 + 2.0)) * sin(uTime * 34.0);
      float tip = smoothstep(-0.02, 0.09, pos.x) * smoothstep(0.196, 0.214, pos.z) * (1.0 - smoothstep(0.05, 0.065, pos.y));
      pos.z += tip * (0.006 + 0.020 * uPurr) * (0.5 + 0.5 * sin(uTime * 1.7));
      pos.y += tip * (0.004 + 0.018 * uPurr) * (0.5 + 0.5 * sin(uTime * 2.3 + 1.0));
      // Petted, it lifts its chin.
      float head = smoothstep(0.085, 0.13, pos.z) * smoothstep(0.05, 0.075, pos.x + 0.02) * smoothstep(0.045, 0.06, pos.y);
      pos.y += head * uPurr * (0.013 + 0.004 * sin(uTime * 1.1));`,
  }));
  mesh.name = 'Water garden · cat';
  const w = verandaWorld(...CAT.at);
  mesh.position.copy(w);
  mesh.rotation.y = VERANDA.rotY + CAT.turn + 0.5;
  mesh.scale.setScalar(1.22);
  return { mesh, uPurr, at: w };
}

// ---- Two cranes in the shallows ------------------------------------------------------
function cranes() {
  const white = [0.90, 0.90, 0.88], black = [0.035, 0.035, 0.045], leg = [0.050, 0.052, 0.058];
  const neck = [[0.17, 0.98, 0], [0.27, 1.06, 0], [0.31, 1.18, 0], [0.27, 1.32, 0], [0.285, 1.44, 0], [0.33, 1.50, 0]];
  const sdf = (x, y, z) => {
    const o = Math.abs(z);
    let d = ball(x, y, z, -0.05, 0.895, 0, 0.255, 0.125, 0.105);
    d = smin(d, ball(x, y, z, 0.105, 0.925, 0, 0.125, 0.112, 0.092), 0.09);
    d = smin(d, limb(x, y, z, [0.10, 0.93, 0], [0.20, 1.00, 0], 0.085, 0.046), 0.08);
    d = smin(d, limb(x, y, z, [-0.22, 0.90, 0], [-0.42, 0.83, 0], 0.075, 0.020), 0.08);
    // Folded wings, and thighs feathered down to the knee.
    d = smin(d, ball(x, y, o, -0.08, 0.930, 0.078, 0.245, 0.092, 0.042), 0.035);
    d = smin(d, limb(x, y, o, [-0.01, 0.84, 0.045], [-0.02, 0.665, 0.050], 0.056, 0.018), 0.05);
    for (let i = 1; i < neck.length; i++) d = smin(d, limb(x, y, z, neck[i - 1], neck[i], 0.040 - i * 0.0028, 0.038 - i * 0.0028), 0.025);
    return smin(d, ball(x, y, z, 0.348, 1.512, 0, 0.048, 0.034, 0.030), 0.02);
  };
  const m = modeller(66);
  m.ink([1, 1, 1], CLOTH).add(sculptGeometry(sdf, [-0.50, 0.62, -0.17, 0.44, 1.58, 0.17], 0.0135, (x, y) => {
    if (x > 0.315 && y > 1.522 && x < 0.385) return [0.66, 0.045, 0.03];
    if (y > 1.10 && y < 1.50 && x < 0.40) return y > 1.44 && x < 0.30 ? white : black;
    const under = 0.86 + 0.14 * smooth(y, 0.76, 0.92);
    return white.map((c) => c * under);
  }));
  // Each wing wears four courses of feathers, laid like shingles from the back up.
  const plume = (base, len, wide, lift, sag, s, color, flare = 0) => m.ink(color, CLOTH).sheet(4, 6, (u, v) => {
    const w = wide * Math.sqrt(Math.max(0, 1 - v ** 5)) * (0.55 + 0.45 * Math.min(1, v * 3)), a = (u - 0.5) * 2;
    return [base[0] - len * v, base[1] + a * w / 2 * 0.92 - sag * v * v, base[2] + s * (lift * v + 0.006 * (1 - a * a) + flare * v * v - 0.012 * a * w / 0.06)];
  });
  for (const s of [-1, 1]) for (let row = 3; row >= 0; row--) for (let i = 0; i < 8 - row; i++) {
    const x = -0.235 + i * 0.052 + row * 0.022, y = 0.868 + row * 0.036, k = 1 - ((x + 0.08) / 0.27) ** 2 - ((y - 0.93) / 0.115) ** 2;
    plume([x, y, s * (0.080 + 0.046 * Math.sqrt(Math.max(0, k)))], 0.115 - row * 0.012, 0.062, 0.006, 0.020, s, white.map((c) => c * (0.84 + 0.05 * row + 0.05 * ((i * 0.618) % 1))));
  }
  // The black plumes that fall over the tail belong to the wings, not to the tail.
  for (const [n, len, y, tone] of [[6, 0.30, 0.900, 1.6], [7, 0.37, 0.935, 1.2], [6, 0.33, 0.960, 0.9]]) for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 2;
    m.ink(black.map((c) => c * tone * (0.8 + 0.5 * ((i * 0.618) % 1))), CLOTH).sheet(3, 8, (u, v) => {
      const w = 0.062 * (1 - 0.55 * v) * Math.sqrt(Math.max(0, 1 - v ** 6)), b = u - 0.5;
      return [-0.185 - len * v * (1 - 0.12 * a * a), y - 0.028 * a * a + 0.085 * Math.sin(v * 2.3) - 0.30 * v * v * (0.8 + 0.3 * Math.abs(a)) - 0.012 * b * b * 4, a * (0.070 + 0.018 * Math.sin(v * 3)) + b * w];
    });
  }
  m.ink([0.55, 0.52, 0.36], PAINT).add(new THREE.ConeGeometry(0.013, 0.165, 7).rotateZ(-Math.PI / 2 - 0.06), 0.465, 1.502, 0);
  m.ink([0.01, 0.01, 0.01], PAINT).orb(0.0065, 0.372, 1.520, 0.024).orb(0.0065, 0.372, 1.520, -0.024);
  // Legs down to the gravel: shin, the joint that bends backwards, long toes spread flat.
  for (const [s, back, foot] of [[1, -0.052, 0.012], [-1, -0.020, -0.030]]) {
    const z = s * 0.050, knee = [back, 0.395, z];
    m.ink(leg, PAINT).tube([[-0.018, 0.69, z], [(back - 0.018) / 2, 0.545, z], knee], 0.0125, 0.0105, 8, 6).orb(0.0185, ...knee, 1, 1.35, 1, 8);
    m.tube([knee, [(back + foot) / 2 + 0.004, 0.20, z], [foot, 0.026, z]], 0.0105, 0.0100, 8, 6).orb(0.015, foot, 0.022, z, 1.2, 0.8, 1.2, 7);
    for (const [a, l] of [[-0.55 * s - 0.1, 0.105], [0, 0.125], [0.55 * s + 0.1, 0.105], [Math.PI, 0.05]]) {
      const c = Math.cos(a), q = Math.sin(a);
      m.tube([[foot, 0.022, z], [foot + c * l * 0.4, 0.024, z + q * l * 0.4], [foot + c * l * 0.75, 0.012, z + q * l * 0.75], [foot + c * l, 0.004, z + q * l]], 0.0085, 0.004, 6, 6);
    }
  }
  const mesh = new THREE.InstancedMesh(m.build(), craftVariant({
    bend: /* glsl */ `
      // Long stillness, a slow bow to the water, and up again.
      float who = instanceMatrix[3].x, q = uTime / 17.0 + who * 0.37, f = fract(q);
      float bow = smoothstep(0.62, 0.72, f) * (1.0 - smoothstep(0.84, 0.96, f)) * step(0.4, fract(floor(q) * 0.618 + who));
      float look = 0.35 * sin(uTime * 0.23 + who) + 0.2 * sin(uTime * 0.61 + who * 2.0);
      vec3 hinge = vec3(0.17, 0.97, 0.0), d = pos - hinge;
      float k = smoothstep(-0.02, 0.34, d.y + 0.35 * max(d.x, 0.0)) * step(0.05, pos.x);
      float a = -bow * 2.15 * k, b = look * smoothstep(0.25, 0.5, d.y) * (1.0 - bow);
      d.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * d.xy; nrm.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * nrm.xy;
      vec3 e = d - vec3(0.12, 0.0, 0.0); e.xz = mat2(cos(b), sin(b), -sin(b), cos(b)) * e.xz; d = mix(d, e + vec3(0.12, 0.0, 0.0), smoothstep(0.25, 0.5, d.y));
      pos = hinge + d;`,
  }), 3);
  const M = new THREE.Matrix4();
  CRANES.forEach(([x, z, a, s], i) => mesh.setMatrixAt(i, M.makeRotationY(a).scale(V(s, s, s)).setPosition(x, terrainHeight(x, z) - 0.006, z)));
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 1;
  mesh.name = 'Water garden · cranes';
  return mesh;
}

// ---- Lanterns set afloat ------------------------------------------------------------------
function floatingLanterns(count) {
  const m = modeller(13);
  m.ink([0.55, 0.40, 0.25], TIMBER).box(0.36, 0.035, 0.36, 0, 0.02, 0).ink([0.05, 0.04, 0.035], TIMBER);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0.014, 0.34, 0.014, a * 0.128, 0.2, b * 0.128);
  m.ink([1.5, 0.80, 0.34], GLOW).box(0.25, 0.30, 0.25, 0, 0.205, 0, 0, 0, 0, 0.003);
  const mesh = new THREE.InstancedMesh(m.build(), craftVariant(), count), r = rng(616), list = [];
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    list.push({ a: r() * TAU, rad: 6.5 + 13 * Math.sqrt(r()), w: (0.006 + 0.006 * r()) * (r() < 0.8 ? 1 : -1), turn: r() * TAU, s: 0.85 + 0.35 * r(), rank: r(), x: 0, z: 0 });
    mesh.setColorAt(i, tint.setRGB(1, 0.9 + 0.2 * r(), i % 5 === 0 ? 1.5 : 0.9 + 0.2 * r()));
  }
  mesh.name = 'Water garden · floating lanterns';
  mesh.frustumCulled = false;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const own = []; // the ones the visitor lights
  return {
    mesh, list, own,
    release(x, z) { own.push({ x, z, vx: (Math.random() - 0.5) * 0.12, vz: -0.12 - Math.random() * 0.08, born: U.uTime.value }); if (own.length > 6) own.shift(); },
    update(t, amount) {
      let any = false;
      list.forEach((l, i) => {
        const mine = own[i];
        let s = smooth(amount * 1.25 - l.rank, 0, 0.25) * l.s;
        l.a += 0; // orbits are a function of time: seeking never tears them
        const a = l.a + t * l.w, wob = 1.5 * Math.sin(t * 0.05 + l.turn);
        l.x = LAGOON.x + Math.cos(a) * (l.rad + wob) * 1.25; l.z = LAGOON.z - 1 + Math.sin(a) * (l.rad + wob) * 0.86;
        const away = Math.hypot(l.x - STAGE.x, l.z - STAGE.z);
        if (away < 6) { const k = 6 / Math.max(away, 0.1); l.x = STAGE.x + (l.x - STAGE.x) * k; l.z = STAGE.z + (l.z - STAGE.z) * k; }
        if (Math.hypot(l.x - ISLET.x, l.z - ISLET.z) < 5.4) s *= smooth(Math.hypot(l.x - ISLET.x, l.z - ISLET.z), 4.3, 5.4);
        if (mine) { const age = t - mine.born; l.x = mine.x + mine.vx * age; l.z = mine.z + mine.vz * age; s = smooth(age, 0, 0.8) * (1 - smooth(shoreDistance(l.x, l.z), -1.6, -0.4)); }
        l.s2 = s;
        any ||= s > 0.01;
        e.set(0.05 * Math.sin(t * 0.9 + l.turn), l.turn + 0.2 * Math.sin(t * 0.11 + l.turn), 0.05 * Math.sin(t * 0.8 + l.turn * 2));
        mesh.setMatrixAt(i, M.compose(V(l.x, waveHeightAt(l.x, l.z) - 0.005, l.z), q.setFromEuler(e), V(s, s, s)));
      });
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- What the trees let go: maple, ginkgo, cherry, plum --------------------------------
function fallingLeaves(count) {
  const from = [[94.8, 4.4, 93.6, 3.4, 0], [92.8, 4.0, 78.6, 3.0, 0], [84.0, 7.0, 92.8, 3.2, 0], [79.6, 10.6, 82.6, 2.6, 0], [GINKGO.x, 13, GINKGO.z, 3.6, 1], [CHERRY.x - 2, 8.6, CHERRY.z, 5.4, 2], [CHERRY.x - 4, 7.4, CHERRY.z + 1, 4.6, 2], [174.2, 7.0, 104.2, 2.8, 2], [165.4, 5.6, 66, 2.4, 2], [109.8, 6.6, 50.4, 2.2, 3]];
  const r = rng(313), at = [], seed = [];
  for (let i = 0; i < count; i++) { const f = from[Math.floor(r() * from.length)], a = r() * TAU, d = Math.sqrt(r()) * f[3]; at.push(f[0] + Math.cos(a) * d, f[1] + (r() - 0.6) * 2.2, f[2] + Math.sin(a) * d, f[4]); seed.push(r(), r(), r(), r()); }
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const g = instanced(plane, [['aFrom', 4, at], ['aSeed', 4, seed]], count);
  const uShed = { value: new THREE.Vector2(0.5, 0.5) };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...base(), uShed }, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}${WIND}
      uniform vec2 uShed; attribute vec4 aFrom, aSeed;
      varying vec3 vWorld, vNormal; varying vec2 vUv; varying vec2 vKind;
      void main(){
        float amount = aFrom.w < 1.5 ? uShed.x : uShed.y;
        if (aSeed.w > amount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float slow = aFrom.w < 0.5 ? 0.85 : aFrom.w < 1.5 ? 1.0 : 0.62, fall = slow * (0.75 + 0.5 * aSeed.y);
        float span = (aFrom.y + 0.4) / fall + 9.0, life = fract(uTime / span + aSeed.x), t = life * span;
        vec3 p = aFrom.xyz;
        vec2 way = normalize(vec2(0.88, 0.36) + 0.6 * (aSeed.yz - 0.5));
        float drop = min(t, (p.y - 0.05) / fall), sway = drop * (1.3 + aSeed.z) + aSeed.x * 40.0;
        p.xz += way * drop * (0.22 + 1.7 * uWind) * (0.6 + 0.8 * aSeed.z) + vec2(sin(sway), cos(sway * 0.83)) * (0.34 + 0.5 * aSeed.y);
        p.y -= drop * fall - 0.14 * sin(sway * 2.0);
        // Those that reach the lagoon go on a little, turning with the water.
        float rest = max(t - (aFrom.y - 0.05) / fall, 0.0), afloat = smoothstep(0.0, 0.3, rest);
        p.xz += way * rest * 0.05;
        p.y = mix(p.y, max(p.y, 0.03), 1.0 - afloat) * (1.0 - afloat) + 0.035 * afloat;
        float spin = sway * 1.7 * (1.0 - afloat) + aSeed.z * 9.0 + rest * 0.12, tip = (sway * 1.25 + aSeed.y * 9.0) * (1.0 - afloat);
        mat3 rot = mat3(cos(spin), 0.0, -sin(spin), 0.0, 1.0, 0.0, sin(spin), 0.0, cos(spin)) * mat3(1.0, 0.0, 0.0, 0.0, cos(tip), sin(tip), 0.0, -sin(tip), cos(tip));
        float size = max(aFrom.w < 0.5 ? 0.15 : aFrom.w < 1.5 ? 0.13 : 0.085, distance(p, cameraPosition) * 0.0022) * (0.8 + 0.4 * aSeed.y);
        size *= smoothstep(0.0, 0.04, life) * (1.0 - smoothstep(0.94, 1.0, life));
        vWorld = p + rot * position * size; vNormal = rot * vec3(0.0, 1.0, 0.0); vUv = position.xz; vKind = vec2(aFrom.w, aSeed.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define SHADOW_TAPS 2
      ${lit}
      varying vec3 vWorld, vNormal; varying vec2 vUv; varying vec2 vKind;
      void main(){
        float a = atan(vUv.y, vUv.x), r = length(vUv);
        float edge = vKind.x < 0.5 ? 0.22 + 0.26 * abs(cos(a * 2.5)) : vKind.x < 1.5 ? 0.46 * smoothstep(-0.25, 0.25, cos(a)) + 0.04 : 0.32 + 0.14 * cos(a * 2.0);
        if (r > edge) discard;
        vec3 c = vKind.x < 0.5 ? mix(vec3(0.62, 0.05, 0.02), vec3(0.88, 0.30, 0.05), vKind.y * vKind.y) : vKind.x < 1.5 ? vec3(0.93, 0.66, 0.10) : vKind.x < 2.5 ? mix(vec3(0.92, 0.58, 0.68), vec3(0.98, 0.84, 0.88), vKind.y) : vec3(0.95, 0.92, 0.90);
        vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 col = painterlyLight(c, normalize(n + vec3(0.0, 0.5, 0.0)), normalize(cameraPosition - vWorld), 0.7, 0.9, 1.0) + c * lampLight(vWorld, n);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  }));
  mesh.name = 'Water garden · falling leaves';
  mesh.frustumCulled = false;
  return { mesh, uShed };
}

// ---- Carp streamers: koi that swim in the wind --------------------------------------------
function streamers() {
  const N = 22, S = 14, pos = [], idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= S; j++) { pos.push(i / N, j / S, 0); if (i < N && j < S) { const k = i * (S + 1) + j; idx.push(k, k + 1, k + S + 1, k + S + 1, k + 1, k + S + 2); } }
  const g0 = new THREE.BufferGeometry();
  g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g0.setIndex(idx);
  const y = terrainHeight(STREAMERS.x, STREAMERS.z), rows = [[9.55, 3.7, 0.36, 0], [8.35, 3.1, 0.31, 1], [7.30, 2.5, 0.26, 2], [6.40, 2.0, 0.22, 3]];
  const g = instanced(g0, [['aRow', 4, rows.flatMap(([h, L, r, k]) => [y + h, L, r, k])]], rows.length);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: base(), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}${WIND}
      attribute vec4 aRow; varying vec3 vWorld, vNormal; varying vec3 vBody;
      void main(){
        float u = position.x, L = aRow.y, a = position.y * 6.2831853;
        vec2 w = windAt(vec2(${STREAMERS.x.toFixed(1)}, ${STREAMERS.z.toFixed(1)}));
        float blow = clamp(0.20 + 1.6 * uWind + 0.75 * w.x, 0.0, 1.0);
        // Full of wind they swim; when it drops they hang and pour.
        float fall = mix(1.32, 0.10, smoothstep(0.12, 0.80, blow)), t = uTime * (2.2 + 2.6 * blow) + aRow.w * 1.9;
        float heading = 0.43 + 0.30 * sin(uTime * 0.23) + 0.16 * sin(uTime * 0.71 + aRow.w);
        vec3 fwd = vec3(cos(heading) * cos(fall), -sin(fall), sin(heading) * cos(fall)), side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd)), up = cross(fwd, side);
        float k = 6.0, amp = (0.035 + 0.115 * u) * L * (0.35 + 0.75 * blow) * smoothstep(0.0, 0.25, u);
        vec2 wave = amp * vec2(sin(k * u - t), 0.62 * sin(k * 0.8 * u - t * 0.83 + 1.3));
        vec2 slope = amp * k * vec2(cos(k * u - t), 0.5 * cos(k * 0.8 * u - t * 0.83 + 1.3)) / L;
        float open = mix(0.42, 1.0, blow), prof = aRow.z * (0.86 + 0.34 * sin(min(1.0, u * 1.25) * 2.6) - 0.62 * smoothstep(0.55, 0.88, u) + 0.72 * smoothstep(0.86, 1.0, u));
        float flat_ = smoothstep(0.78, 0.95, u);
        vec3 c = vec3(${(STREAMERS.x + 0.09).toFixed(2)}, aRow.x, ${STREAMERS.z.toFixed(2)}) + fwd * (0.16 + u * L * (1.0 - 0.10 * blow)) + side * wave.x + up * wave.y;
        vec2 ring = vec2(cos(a), sin(a)) * vec2(mix(1.0, 0.10, flat_) * open, 1.0) * prof;
        vWorld = c + side * ring.x + up * ring.y;
        vNormal = normalize(side * cos(a) + up * sin(a) - fwd * dot(slope, vec2(cos(a), sin(a))));
        vBody = vec3(u, position.y, aRow.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define SHADOW_TAPS 4
      ${lit}
      varying vec3 vWorld, vNormal; varying vec3 vBody;
      void main(){
        float u = vBody.x, a = vBody.y; vec3 n = normalize(vNormal), V = normalize(cameraPosition - vWorld); if (dot(n, V) < 0.0) n = -n;
        // Notch of the tail.
        if (u > 0.90 + 0.10 * abs(fract(a * 2.0) * 2.0 - 1.0)) discard;
        vec3 dye = vBody.z < 0.5 ? vec3(0.030, 0.036, 0.060) : vBody.z < 1.5 ? vec3(0.66, 0.055, 0.045) : vBody.z < 2.5 ? vec3(0.045, 0.21, 0.54) : vec3(0.08, 0.36, 0.20), cream = vec3(0.92, 0.88, 0.78);
        float back = 0.5 + 0.5 * sin(a * 6.2831853);
        // Printed scales, each with its bright rim.
        vec2 q = vec2(u * 15.0, a * 13.0); q.y += 0.5 * mod(floor(q.x), 2.0); vec2 f = vec2(fract(q.x), fract(q.y) - 0.5);
        float d = length(f - vec2(0.0, 0.0)), rim = smoothstep(0.10, 0.04, abs(d - 0.62)), gold = smoothstep(0.34, 0.28, d);
        vec3 c = mix(dye * (0.75 + 0.5 * back), cream, rim * 0.85); c = mix(c, vec3(0.90, 0.62, 0.20), gold * 0.55);
        c = mix(c, cream, smoothstep(0.28, 0.12, back) * 0.9);
        if (u < 0.17) { c = mix(cream, dye, smoothstep(0.02, 0.05, u)); }
        float side2 = min(abs(a - 0.09), min(abs(a - 0.41), 1.0));
        float e = length(vec2((u - 0.105) * 3.6, side2 * 2.6)); if (e < 0.135) c = e < 0.062 ? vec3(0.02) : e < 0.115 ? cream : vec3(0.75, 0.52, 0.12);
        if (u > 0.82) c = mix(dye, cream, 0.5 + 0.5 * sin(a * 75.4));
        vec3 col = painterlyLight(c, n, V, 0.85, 0.9, 0.9);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  }));
  mesh.name = 'Water garden · carp streamers';
  mesh.frustumCulled = false;
  return mesh;
}

// ---- Paper windmills along the spring shore --------------------------------------------------
function pinwheels() {
  const m = modeller(71);
  // Four folded vanes about z, and the stick they stand on.
  for (let i = 0; i < 4; i++) for (const [k, c] of [[0, [1, 1, 1]], [1, [0.55, 0.55, 0.58]]]) m.ink(c, CLOTH, { sway: 0 }).at(0, 0, 0.022, () => m.sheet(6, 4, (u, v) => { const curl = u * u; return k ? [0.012 + 0.10 * v * (1 - u) + 0.02 * u, 0.012 + 0.165 * (1 - v) * (1 - u), 0.045 * Math.sin(u * 3.1) * (1 - v * 0.6) - 0.002] : [0.165 * (1 - curl) * v + 0.004, 0.165 * (1 - curl) * (1 - v * 0.15) * (0.25 + 0.75 * u) * v + 0.02 * u, 0.050 * Math.sin(u * 2.9) * v]; }), { rz: i * Math.PI / 2 });
  m.ink([0.95, 0.75, 0.3], METAL).orb(0.016, 0, 0, 0.055);
  const wheel = m.build(), stick = modeller(72).ink([0.62, 0.48, 0.26], TIMBER).rod(0.008, 0.007, 0.92, 0, -0.46, 0).build(), n = wheel.attributes.position.count;
  const g = new THREE.BufferGeometry(), spin = new Float32Array(n + stick.attributes.position.count).fill(1, 0, n);
  for (const k of ['position', 'normal', 'uv', 'aColor', 'aKind', 'aSway']) { const a = wheel.attributes[k], b = stick.attributes[k], out = new Float32Array(a.array.length + b.array.length); out.set(a.array); out.set(b.array, a.array.length); g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize)); }
  g.setAttribute('aSpin', new THREE.BufferAttribute(spin, 1));
  g.setIndex([...wheel.index.array, ...[...stick.index.array].map((i) => i + n)]);
  const spots = [];
  for (let i = 0; i < 15; i++) { const t = i / 14, x = 174.4 + 1.7 * Math.sin(t * 3.1) - 0.8 * t, z = 68.5 + t * 22; spots.push([x + (i % 2) * 0.28, z]); }
  const uSpin = { value: 0 };
  const mesh = new THREE.InstancedMesh(g, craftVariant({
    uniforms: { uSpin }, declare: 'attribute float aSpin; uniform float uSpin;',
    bend: 'if (aSpin > 0.5) { float a = -uSpin * (0.8 + 0.4 * fract(instanceMatrix[3].x * 7.0)) - instanceMatrix[3].z; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); pos.xy = R * pos.xy; nrm.xy = R * nrm.xy; }',
  }), spots.length);
  const M = new THREE.Matrix4(), c = new THREE.Color(), dyes = [[0.82, 0.14, 0.16], [0.16, 0.40, 0.72], [0.95, 0.68, 0.14], [0.90, 0.46, 0.60], [0.22, 0.58, 0.42]];
  spots.forEach(([x, z], i) => { mesh.setMatrixAt(i, M.makeRotationY(-Math.PI / 2 + 0.5 * Math.sin(i * 3)).scale(V(1.45, 1.45, 1.45)).setPosition(x, terrainHeight(x, z) + 0.98 + 0.16 * Math.sin(i * 5), z)); mesh.setColorAt(i, c.setRGB(...dyes[i % 5])); });
  mesh.computeBoundingSphere();
  mesh.name = 'Water garden · windmills';
  return { mesh, uSpin };
}

// ---- Light under the water, and light leaving the harp ------------------------------------------
function jellies(count) {
  const pos = [], tag = [], idx = [], S = 16, R = 7;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { const a = j / S * TAU, t = i / R; pos.push(Math.cos(a) * Math.sin(t * 1.62), Math.cos(t * 1.62), Math.sin(a) * Math.sin(t * 1.62)); tag.push(0, t); if (i < R && j < S) { const k = i * (S + 1) + j; idx.push(k, k + 1, k + S + 1, k + S + 1, k + 1, k + S + 2); } }
  for (let s = 0; s < 9; s++) { const a = s / 9 * TAU, rr = s % 3 ? 0.72 : 0.22, k = pos.length / 3; for (let i = 0; i <= 7; i++) { const t = i / 7, w = 0.05 * (1 - 0.7 * t); pos.push(Math.cos(a) * rr - Math.sin(a) * w, -t * (s % 3 ? 1.7 : 1.1), Math.sin(a) * rr + Math.cos(a) * w, Math.cos(a) * rr + Math.sin(a) * w, -t * (s % 3 ? 1.7 : 1.1), Math.sin(a) * rr - Math.cos(a) * w); tag.push(1, t, 1, t); if (i < 7) { const q = k + i * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } } }
  const g0 = new THREE.BufferGeometry();
  g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g0.setAttribute('aTag', new THREE.Float32BufferAttribute(tag, 2)); g0.setIndex(idx);
  const r = rng(919), at = [];
  for (let i = 0; i < count; i++) { const a = i / count * TAU + r() * 0.5, d = 7.5 + 11 * r(), s = 0.18 + 0.22 * r() * r() + 0.06 * r();
    // Every other one keeps to the deep water south of the deck.
    if (i % 2) at.push(LAGOON.x + Math.cos(a) * d * 1.15, LAGOON.z + Math.sin(a) * d * 0.85, s, r());
    else at.push(134.2 + 3.9 * Math.cos(a * 3.1), 94.0 + 3.0 * Math.sin(a * 2.3), s * 1.55, r()); }
  const mesh = new THREE.Mesh(instanced(g0, [['aAt', 4, at]], count), new THREE.ShaderMaterial({
    uniforms: base(), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}attribute vec2 aTag; attribute vec4 aAt; varying vec3 vWorld, vNormal; varying vec3 vTag;
      void main(){
        float t = uTime * 0.85 + aAt.w * 40.0, pulse = pow(0.5 + 0.5 * sin(t), 2.0);
        vec3 p = position;
        if (aTag.x < 0.5) { p.xz *= 1.0 - 0.26 * pulse * aTag.y; p.y = p.y * (0.72 + 0.20 * pulse); }
        else { float s = aTag.y; p.x += 0.22 * s * sin(t * 0.8 - s * 4.0); p.z += 0.22 * s * cos(t * 0.7 - s * 3.6); p.xz *= 1.0 - 0.2 * pulse; }
        vec3 c = vec3(aAt.x + 1.6 * sin(uTime * 0.05 + aAt.w * 20.0), -0.85 - 0.45 * aAt.w + 0.20 * sin(t - 0.8) + 0.25 * sin(uTime * 0.11 + aAt.w * 9.0), aAt.y + 1.4 * cos(uTime * 0.043 + aAt.w * 31.0));
        vWorld = c + p * aAt.z; vNormal = normalize(aTag.x < 0.5 ? position : vec3(0.0, 0.3, 1.0)); vTag = vec3(aTag, atan(position.z, position.x));
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON_UNIFORMS}varying vec3 vWorld, vNormal, vTag;
      void main(){
        float rim = pow(max(1.0 - abs(dot(normalize(vNormal), normalize(cameraPosition - vWorld))), 0.0), 1.6);
        float glow = vTag.x < 0.5 ? 0.20 + 1.1 * rim + 0.9 * smoothstep(0.35, 0.95, cos(vTag.z * 4.0)) * smoothstep(0.62, 0.30, abs(vTag.y - 0.35) * 2.0) : 0.30 * (1.0 - vTag.y);
        gl_FragColor = vec4(mix(vec3(0.10, 0.62, 0.95), vec3(0.75, 0.55, 1.0), 0.5 + 0.5 * sin(vWorld.x * 0.7)) * glow * uPlankton * (1.0 - 0.45 * uUnderwater), 1.0);
      }`,
  }));
  mesh.name = 'Water garden · moon jellies';
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return mesh;
}
// Under the surface at night: every grain of the water keeps a little light.
function plankton(count) {
  const r = rng(4242), at = [], g = new THREE.BufferGeometry();
  for (let i = 0; at.length < count * 4 && i < count * 6; i++) {
    const a = r() * TAU, d = Math.sqrt(r()), x = LAGOON.x + Math.cos(a) * d * 26, z = LAGOON.z + Math.sin(a) * d * 20, floor = terrainHeight(x, z);
    if (floor < -0.9) at.push(x, floor + 0.15 + r() * (-floor - 0.25), z, r());
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.filter((_, i) => i % 4 < 3), 3));
  g.setAttribute('aMind', new THREE.Float32BufferAttribute(at.filter((_, i) => i % 4 === 3), 1));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: base(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}attribute float aMind; varying vec4 vC;
      void main(){
        float m = aMind * 60.0;
        vec3 p = position + vec3(0.35 * sin(uTime * 0.13 + m), 0.14 * sin(uTime * 0.21 + m * 1.7), 0.35 * cos(uTime * 0.11 + m * 2.3));
        vec4 e = viewMatrix * vec4(p, 1.0);
        float beat = pow(0.5 + 0.5 * sin(uTime * (0.5 + 0.8 * aMind) + m), 3.0);
        vC = vec4(mix(vec3(0.16, 0.75, 1.0), vec3(0.45, 1.0, 0.72), aMind), (0.12 + 0.88 * beat) * uPlankton * uUnderwater * exp(0.11 * e.z) * smoothstep(0.25, 0.9, -e.z));
        gl_PointSize = clamp(150.0 * (0.35 + aMind) / max(-e.z, 0.4), 2.0, 46.0);
        gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * vC.a * (exp(-r * r * 30.0) * 2.4 + 0.30 * exp(-r * 4.5)) * smoothstep(1.0, 0.6, r), 1.0); }',
  }));
  points.name = 'Water garden · plankton';
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}
function motes(count) {
  const from = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-1000), 4).setUsage(THREE.DynamicDrawUsage), how = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const g = instanced(new THREE.PlaneGeometry(1, 1), [], count);
  g.setAttribute('aFrom', from); g.setAttribute('aHow', how);
  let next = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: base(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${COMMON_UNIFORMS}${NOISE}
      attribute vec4 aFrom, aHow; varying vec2 vUv; varying vec4 vC;
      void main(){
        float age = uTime - aFrom.w, life = 7.0 + 4.0 * aHow.w;
        if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float s = aHow.w * 60.0, k = 1.0 - exp(-age * 0.9);
        vec3 p = aFrom.xyz + aHow.xyz * k * 1.5 + vec3(0.42 * sin(age * 0.8 + s), 0.33 * age, 0.42 * cos(age * 0.67 + s)) * smoothstep(0.0, 2.0, age);
        vec4 e = viewMatrix * vec4(p, 1.0);
        float size = max(0.055 + 0.03 * sin(s), -e.z * 0.0045);
        e.xy += position.xy * size * 4.0;
        vUv = position.xy * 2.0; vC = vec4(mix(vec3(0.35, 0.85, 1.0), vec3(1.0, 0.70, 0.34), aHow.w), smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(life * 0.5, life, age)));
        gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: 'varying vec2 vUv; varying vec4 vC; void main(){ float r = length(vUv); float g = exp(-r * r * 34.0) * 2.2 + exp(-r * 5.0) * 0.32; gl_FragColor = vec4(vC.rgb * g * vC.a * smoothstep(1.0, 0.7, r), 1.0); }',
  }));
  mesh.name = 'Water garden · notes of light';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    emit(p, dir, warm = Math.random()) { from.setXYZW(next, p.x, p.y, p.z, U.uTime.value); how.setXYZW(next, dir.x, dir.y, dir.z, warm); from.needsUpdate = how.needsUpdate = true; next = (next + 1) % count; },
  };
}

export function gardenLife({ lowPower = false } = {}) {
  const group = new THREE.Group(), solid = new THREE.Group();
  group.name = 'Water garden · living things';
  const koi = koiSchool(lowPower ? 11 : 18), fly = wings(lowPower), puss = cat(), floats = floatingLanterns(lowPower ? 18 : 30), leaves = fallingLeaves(lowPower ? 320 : 760), mills = pinwheels(), notes = motes(lowPower ? 70 : 140), jelly = jellies(lowPower ? 9 : 16), sparks = plankton(lowPower ? 260 : 620);
  solid.add(puss.mesh, cranes(), streamers(), mills.mesh, floats.mesh);
  group.add(koi.mesh, fly.mesh, leaves.mesh, runningWater(), vapours(), jelly, sparks, notes.mesh);
  let purr = 0;
  return {
    group, solid, koi, cat: puss, floats, notes,
    pet() { purr = 9; },
    get purring() { return purr > 0; },
    update(dt, mood, t, near) {
      group.visible = near < 170;
      if (!group.visible) return;
      purr = Math.max(0, purr - dt);
      puss.uPurr.value += ((purr > 0 ? 1 : 0) - puss.uPurr.value) * Math.min(1, dt * 1.6);
      if (near < 90) koi.update(dt, t);
      floats.update(t, mood.floating ?? 0);
      const day = mood.sun;
      fly.uCount.value.set(day * (1 - mood.rain), day * (1 - mood.rain), day * (mood.swallows ?? 0.5));
      leaves.uShed.value.set(mood.leaves ?? 0.35, Math.max(mood.blossom ?? 0.35, 0.02));
      mills.uSpin.value += dt * (0.8 + 9 * mood.wind + 5 * mood.wind * Math.sin(t * 0.4) + 2 * mood.wind * Math.sin(t * 1.3));
      jelly.visible = mood.plankton > 0.02;
      // Seen from above the water covers them; seen from below it is behind them.
      jelly.renderOrder = U.uUnderwater.value > 0.5 ? 4 : -2;
      sparks.visible = jelly.visible && U.uUnderwater.value > 0.02;
    },
  };
}
