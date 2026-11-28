import * as THREE from 'three';
import { NOISE } from '../gl/chunks.js';

// Shared pieces for the memory worlds (garden, path, room): an environment that takes its
// weather from the album's current mood, a sky, lighting/fog GLSL and instanced billboards.

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// palettes are sRGB hex, converted once
const P = (o) => {
  const r = {};
  for (const [k, v] of Object.entries(o)) r[k] = typeof v === 'string' ? new THREE.Color(v) : v;
  return r;
};
const PALETTES = {
  day: P({ skyTop: '#6f93b4', skyHorizon: '#dfe6e4', sun: '#fff3dc', ambTop: '#9db4c8', ambBot: '#5d6b52', fog: '#cfd8d6', fogDen: 0.0035, sunElev: 34, sunInt: 2.2, clouds: 0.45, stars: 0 }),
  golden: P({ skyTop: '#4d6288', skyHorizon: '#f2b27a', sun: '#ffc27a', ambTop: '#7f7f99', ambBot: '#5a4330', fog: '#d9a77c', fogDen: 0.0035, sunElev: 10, sunInt: 2.0, clouds: 0.35, stars: 0 }),
  night: P({ skyTop: '#05091a', skyHorizon: '#1d2a44', sun: '#b9c9ea', ambTop: '#1b2742', ambBot: '#0b0f14', fog: '#121b2c', fogDen: 0.012, sunElev: 30, sunInt: 0.45, clouds: 0.2, stars: 1 }),
  rain: P({ skyTop: '#4a5157', skyHorizon: '#8c9397', sun: '#c9d0d4', ambTop: '#646c72', ambBot: '#2f3436', fog: '#6f777b', fogDen: 0.008, sunElev: 40, sunInt: 0.35, clouds: 1, stars: 0 }),
  snow: P({ skyTop: '#6d7a8c', skyHorizon: '#bfc8d2', sun: '#eef2f8', ambTop: '#a9b5c4', ambBot: '#8b939c', fog: '#b3bcc6', fogDen: 0.006, sunElev: 22, sunInt: 0.7, clouds: 0.9, stars: 0 }),
};

function lerpPal(a, b, f) {
  const r = {};
  for (const k in a) r[k] = a[k] instanceof THREE.Color ? a[k].clone().lerp(b[k], f) : a[k] + (b[k] - a[k]) * f;
  return r;
}

export function createEnv() {
  const u = {
    uTime: { value: 0 },
    uWind: { value: 0.3 },
    uSunDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() },
    uSunCol: { value: new THREE.Color() },
    uAmbTop: { value: new THREE.Color() },
    uAmbBot: { value: new THREE.Color() },
    uFogCol: { value: new THREE.Color() },
    uFogDen: { value: 0.006 },
    uSkyTop: { value: new THREE.Color() },
    uSkyHor: { value: new THREE.Color() },
    uClouds: { value: 0.4 },
    uStarsD: { value: 0 },
    uRainW: { value: 0 },
    uSnowW: { value: 0 },
    uGold: { value: 0 },
  };
  const sat = (x) => Math.max(0, Math.min(1, x));
  let pal = PALETTES.day;
  return {
    u,
    get pal() {
      return pal;
    },
    update(dt, mood, elapsed, azim = -20) {
      const gold = sat(mood.warmth * 2.6);
      const night = sat(mood.stars * 1.3 + (mood.exposure < 0.85 ? 0.4 : 0));
      const rain = sat(mood.rain * 1.3);
      const snow = sat(mood.snow);
      pal = PALETTES.day;
      pal = lerpPal(pal, PALETTES.golden, gold);
      pal = lerpPal(pal, PALETTES.night, night);
      pal = lerpPal(pal, PALETTES.rain, rain);
      pal = lerpPal(pal, PALETTES.snow, snow);
      const el = THREE.MathUtils.degToRad(pal.sunElev);
      const az = THREE.MathUtils.degToRad(azim);
      u.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      u.uSunCol.value.copy(pal.sun).multiplyScalar(pal.sunInt);
      u.uAmbTop.value.copy(pal.ambTop);
      u.uAmbBot.value.copy(pal.ambBot);
      u.uFogCol.value.copy(pal.fog);
      u.uFogDen.value = pal.fogDen;
      u.uSkyTop.value.copy(pal.skyTop);
      u.uSkyHor.value.copy(pal.skyHorizon);
      u.uClouds.value = pal.clouds;
      u.uStarsD.value = pal.stars;
      u.uRainW.value = rain;
      u.uSnowW.value = snow;
      u.uGold.value = gold;
      u.uWind.value = 0.25 + mood.wind * 0.8 + rain * 0.3;
      u.uTime.value = elapsed;
    },
  };
}

export const DREAM_UNIFORMS = /* glsl */ `
uniform float uTime, uWind, uFogDen, uClouds, uStarsD, uRainW, uSnowW, uGold;
uniform vec3 uSunDir, uSunCol, uAmbTop, uAmbBot, uFogCol, uSkyTop, uSkyHor;
`;

export const DREAM_LIGHT = /* glsl */ `
vec3 dreamLight(vec3 albedo, vec3 n, float sunVis){
  float d = max(dot(n, uSunDir), 0.0);
  vec3 amb = mix(uAmbBot, uAmbTop, n.y * 0.5 + 0.5);
  return albedo * (amb + uSunCol * d * sunVis);
}
vec3 dreamFogTint(vec3 dir){
  return uFogCol + uSunCol * 0.18 * pow(max(dot(dir, uSunDir), 0.0), 6.0);
}
vec3 dreamFog(vec3 col, vec3 wpos){
  vec3 dv = wpos - cameraPosition;
  float dist = length(dv);
  float f = 1.0 - exp(-dist * uFogDen);
  return mix(col, dreamFogTint(dv / max(dist, 1e-3)), clamp(f, 0.0, 1.0));
}
`;

const skyVert = /* glsl */ `
varying vec3 vDir;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w;
}
`;
const skyFrag = /* glsl */ `
${DREAM_UNIFORMS}
${NOISE}
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 col = mix(uSkyHor, uSkyTop, pow(y, 0.5));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 900.0) * 5.0 + pow(sd, 60.0) * 0.12 + pow(sd, 8.0) * 0.03);
  // soft clouds
  vec2 uv = d.xz / (d.y + 0.15);
  float c = fbm(uv * 1.1 + vec2(uTime * 0.006, 0.0));
  c = smoothstep(1.0 - uClouds * 0.9, 1.25 - uClouds * 0.6, c + 0.25) * smoothstep(0.0, 0.12, d.y);
  vec3 cloud = mix(uSkyHor * 0.95, uSkyTop * 0.6 + uSunCol * 0.04, 0.3) + uSunCol * pow(sd, 8.0) * 0.4;
  col = mix(col, cloud, c * 0.85);
  // stars
  if (uStarsD > 0.01){
    vec3 p = d * 180.0; vec3 cc = floor(p); float h = hash13(cc);
    if (h > 0.975){ float r = length(fract(p) - 0.5); col += vec3(0.9, 0.95, 1.0) * smoothstep(0.3, 0.0, r) * uStarsD * (0.6 + 0.4 * sin(uTime + h * 50.0)) * smoothstep(0.0, 0.2, d.y) * (1.0 - c); }
  }
  if (d.y < 0.0) col = mix(col, uFogCol, smoothstep(0.0, -0.08, d.y));
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createDreamSky(env) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 48, 24),
    new THREE.ShaderMaterial({ uniforms: env.u, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false })
  );
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

// ---- instanced billboards with an atlas (flowers, bushes, leaves, trees)
const billVert = /* glsl */ `
${DREAM_UNIFORMS}
attribute vec4 aData;  // x scale, y seed, z atlas index, w sway amount
attribute vec3 aNrm;   // fake normal used for lighting
attribute vec3 aTint;
uniform float uCols;
uniform float uSpherical;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vTint;
void main(){
  vec3 center = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  vec3 toCam = normalize(cameraPosition - center);
  vec3 up = vec3(0., 1., 0.);
  vec3 right = normalize(cross(up, toCam));
  if (uSpherical > 0.5) up = normalize(cross(toCam, right));
  float s = aData.x;
  vec2 q = position.xy;
  float sway = aData.w * uWind * sin(uTime * (1.3 + aData.y * 0.8) + aData.y * 12.0 + center.x * 0.1) * q.y * q.y;
  vec3 wp = center + right * (q.x + sway * 0.25) * s + up * q.y * s;
  vWorld = wp;
  float vy = uSpherical > 0.5 ? position.y + 0.5 : position.y;
  vUv = vec2((position.x + 0.5 + aData.z) / uCols, vy);
  vN = aNrm;
  vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;
const billFrag = /* glsl */ `
${DREAM_UNIFORMS}
${DREAM_LIGHT}
uniform sampler2D uMap;
uniform float uTranslucency;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vTint;
void main(){
  vec4 t = texture2D(uMap, vUv);
  if (t.a < 0.5) discard;
  vec3 n = normalize(vN);
  vec3 albedo = t.rgb * vTint;
  vec3 col = dreamLight(albedo, n, 1.0);
  // light passing through leaves and petals when backlit
  vec3 v = normalize(cameraPosition - vWorld);
  float back = pow(max(dot(-v, uSunDir), 0.0), 3.0);
  col += albedo * uSunCol * back * uTranslucency;
  col = mix(col, vec3(0.9, 0.93, 0.97) * (uAmbTop + 0.2), uSnowW * 0.35 * smoothstep(0.0, 1.0, n.y));
  col = dreamFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// items: [{ pos:[x,y,z], scale, index, sway, nrm:[x,y,z], tint:[r,g,b] }]
export function billboards(env, atlas, cols, items, { spherical = false, translucency = 0.5 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  if (!spherical) geo.translate(0, 0.5, 0);
  const n = items.length;
  const mesh = new THREE.InstancedMesh(geo, null, n);
  const data = new Float32Array(n * 4);
  const nrm = new Float32Array(n * 3);
  const tint = new Float32Array(n * 3);
  const m = new THREE.Matrix4();
  items.forEach((it, i) => {
    m.makeTranslation(it.pos[0], it.pos[1], it.pos[2]);
    mesh.setMatrixAt(i, m);
    data.set([it.scale, it.seed ?? Math.random(), it.index, it.sway ?? 0.3], i * 4);
    nrm.set(it.nrm || [0, 1, 0], i * 3);
    tint.set(it.tint || [1, 1, 1], i * 3);
  });
  geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
  geo.setAttribute('aNrm', new THREE.InstancedBufferAttribute(nrm, 3));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.material = new THREE.ShaderMaterial({
    uniforms: {
      ...env.u,
      uMap: { value: atlas },
      uCols: { value: cols },
      uSpherical: { value: spherical ? 1 : 0 },
      uTranslucency: { value: translucency },
    },
    vertexShader: billVert,
    fragmentShader: billFrag,
    side: THREE.DoubleSide,
  });
  mesh.frustumCulled = false;
  return mesh;
}

export function atlasTexture(cols, size, draw) {
  const cv = document.createElement('canvas');
  cv.width = cols * size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < cols; i++) {
    ctx.save();
    ctx.translate(i * size, 0);
    draw(ctx, i, size);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  return tex;
}

// ---- falling particles (petals, rain, snow, dust motes) around the camera
const motesVert = /* glsl */ `
${DREAM_UNIFORMS}
uniform vec3 uCenter;
uniform vec3 uBox;
uniform float uFall, uSize, uPR, uAmount;
attribute vec4 aSeed;
varying float vA;
varying float vSeed;
void main(){
  vec3 p = aSeed.xyz * uBox;
  p.y = mod(p.y - uTime * uFall * (0.6 + aSeed.w * 0.8) - uCenter.y, uBox.y);
  p.x = mod(p.x + sin(uTime * 0.5 + aSeed.w * 30.0) * 1.5 + uTime * uWind * 1.5 - uCenter.x, uBox.x);
  p.z = mod(p.z + cos(uTime * 0.4 + aSeed.x * 30.0) * 1.5 - uCenter.z, uBox.z);
  p += uCenter - uBox * 0.5;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.5 + aSeed.w) * 300.0 * uPR / max(-mv.z, 0.5);
  vA = uAmount * smoothstep(uBox.x * 0.5, uBox.x * 0.15, -mv.z) * smoothstep(0.3, 1.5, -mv.z);
  vSeed = aSeed.w;
}
`;
const motesFrag = /* glsl */ `
uniform vec3 uColor, uColor2;
varying float vA;
varying float vSeed;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.1, d) * vA;
  gl_FragColor = vec4(mix(uColor, uColor2, vSeed) * a, a);
}
`;
export function motes(env, { count, box, fall, size, color, color2, pr, additive = false }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const s = new Float32Array(count * 4);
  for (let i = 0; i < s.length; i++) s[i] = Math.random();
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(s, 4));
  const uniforms = {
    ...env.u,
    uCenter: { value: new THREE.Vector3() },
    uBox: { value: new THREE.Vector3(...box) },
    uFall: { value: fall },
    uSize: { value: size },
    uPR: { value: pr },
    uAmount: { value: 1 },
    uColor: { value: new THREE.Color(color) },
    uColor2: { value: new THREE.Color(color2 || color) },
  };
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: motesVert,
      fragmentShader: motesFrag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      premultipliedAlpha: true,
    })
  );
  p.frustumCulled = false;
  return p;
}
