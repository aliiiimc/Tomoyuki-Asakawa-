import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';
import { SHORE_GLSL, shoreZ, BEACH_X_MAX } from './shore.js';

const WAVES = /* glsl */ `
#define NW 7
const vec2 WD[NW] = vec2[NW](vec2(0.18, 1.0), vec2(-0.55, 1.0), vec2(0.72, 1.0), vec2(-0.12, 1.0), vec2(1.0, 0.55), vec2(-0.9, 0.7), vec2(0.35, -1.0));
const float WL[NW] = float[NW](64.0, 37.0, 22.0, 13.5, 8.6, 5.3, 3.4);
const float WA[NW] = float[NW](0.95, 0.55, 0.34, 0.2, 0.11, 0.065, 0.04);
uniform float uWaveTime, uWaveHeight, uChop;
float gShore = 1.0; // waves calm down near the beach

// Gerstner sum. Returns displacement; writes tangent frame. 'lod' = distance used to fade short waves.
vec3 waves(vec2 p, float lod, int count, float fadeK, out vec3 T, out vec3 B){
  vec3 disp = vec3(0.);
  T = vec3(1., 0., 0.); B = vec3(0., 0., 1.);
  for (int i = 0; i < NW; i++){
    if (i >= count) break;
    vec2 d = normalize(WD[i]);
    float k = 6.28318 / WL[i];
    float c = sqrt(9.8 / k);
    float A = WA[i] * uWaveHeight * gShore * clamp(1.0 - lod / (WL[i] * fadeK), 0.0, 1.0);
    float s = uChop * 0.55 * gShore * clamp(1.0 - lod / (WL[i] * fadeK), 0.0, 1.0);
    float ph = k * (dot(d, p) + c * uWaveTime) + float(i) * 1.7;
    float sn = sin(ph), cs = cos(ph);
    disp.x += (s / k) * d.x * cs;
    disp.z += (s / k) * d.y * cs;
    disp.y += A * sn;
    T += vec3(-s * d.x * d.x * sn, A * k * d.x * cs, -s * d.x * d.y * sn);
    B += vec3(-s * d.x * d.y * sn, A * k * d.y * cs, -s * d.y * d.y * sn);
  }
  return disp;
}
`;

const vert = /* glsl */ `
${COMMON_UNIFORMS}
${WAVES}
${SHORE_GLSL}
uniform float uTremble;
uniform vec2 uTrembleCenter;
varying vec3 vWorld;
varying vec2 vXZ;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 xz = wp.xz;
  float lod = length(xz - cameraPosition.xz);
  float sdv = xz.y - shoreZf(xz.x);
  gShore = 1.0 - shoreMask(xz.x) * smoothstep(-45.0, 2.0, sdv) * 0.85;
  vec3 T, B;
  vec3 d = waves(xz, lod, 4, 26.0, T, B);
  float tr = length(xz - uTrembleCenter);
  d.y += uTremble * 0.22 * sin(tr * 1.3 - uTime * 7.0) * exp(-tr * 0.012);
  wp.xyz += d;
  vWorld = wp.xyz;
  vXZ = xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${WAVES}
${SHORE_GLSL}
uniform float uGlitter, uGlitterWidth, uTremble, uRain;
uniform vec2 uTrembleCenter;
uniform vec4 uRipples[12];
varying vec3 vWorld;
varying vec2 vXZ;

void main(){
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float lod = length(vXZ - cameraPosition.xz);

  float sd = vXZ.y - shoreZf(vXZ.x);
  float sm = shoreMask(vXZ.x);
  gShore = 1.0 - sm * smoothstep(-45.0, 2.0, sd) * 0.85;
  vec3 T, B;
  waves(vXZ, lod, NW, 90.0, T, B);
  vec3 N = normalize(cross(B, T));

  // fine detail: drifting noise normals, fading with distance
  float df = clamp(1.0 - dist / 900.0, 0.0, 1.0);
  vec2 q = vXZ * 0.32;
  float e = 0.35;
  float n0 = fbm3(q + vec2(uWaveTime * 0.25, uWaveTime * 0.11));
  float nx = fbm3(q + vec2(e, 0.) + vec2(uWaveTime * 0.25, uWaveTime * 0.11));
  float nz = fbm3(q + vec2(0., e) + vec2(uWaveTime * 0.25, uWaveTime * 0.11));
  N.xz -= vec2(nx - n0, nz - n0) * (1.6 * df) * (0.55 + uChop);

  // cello tremble
  vec2 tv = vXZ - uTrembleCenter;
  float tr = length(tv);
  N.xz -= normalize(tv + 1e-4) * uTremble * 0.25 * cos(tr * 1.3 - uTime * 7.0) * exp(-tr * 0.012);

  // rain rings
  float glowAdd = 0.0;
  if (uRain > 0.01 && dist < 140.0){
    vec2 rp = vXZ / 0.9;
    vec2 cell = floor(rp);
    vec2 fpos = fract(rp) - 0.5 - (hash22(cell) - 0.5) * 0.4;
    float ph = fract(uTime * 1.4 + hash12(cell) * 7.0);
    float ring = exp(-pow((length(fpos) - ph * 0.42) * 26.0, 2.0)) * (1.0 - ph);
    N.xz += normalize(fpos + 1e-4) * ring * 0.6 * uRain * (1.0 - dist / 140.0);
  }

  // harp rings
  for (int i = 0; i < 12; i++){
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age > 0.0 && age < 9.0){
      vec2 dv = vXZ - r.xy;
      float d = length(dv);
      float rad = age * 5.0;
      float w = 0.7 + age * 0.35;
      float ring = exp(-pow((d - rad) / w, 2.0)) * (1.0 - age / 9.0) * r.w;
      glowAdd += ring;
      N.xz += normalize(dv + 1e-4) * ring * 0.18;
    }
  }

  N = normalize(N);
  vec3 col;

  if (gl_FrontFacing){
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 refl = skyGradient(R) + starField(R) * 0.8;
    // cloud shadowing on reflections, cheap
    refl *= 1.0 - 0.35 * uCloudCover * (1.0 - uCloudBreak);
    vec3 body = uWaterDeep * (0.55 + 0.45 * N.y) + uWaterDeep * 0.6 * pow(max(dot(N, -V) + 0.4, 0.0), 2.0) * 0.15;
    col = mix(body, refl, clamp(fres, 0.0, 1.0));

    // the path of light
    float shin = mix(900.0, 90.0, uGlitterWidth);
    float sp = pow(max(dot(R, uMoonDir), 0.0), shin);
    float broad = pow(max(dot(R, uMoonDir), 0.0), shin * 0.2);
    float sparkle = 0.35 + 1.65 * step(0.62, hash12(floor(vXZ * 2.2) + floor(uTime * 6.0)));
    float lit = sp * sparkle * 5.0 + broad * 0.035;
    col += uWaterLight * lit * uGlitter * (0.45 + 0.55 * (1.0 - uCloudCover * 0.6 * (1.0 - uCloudBreak)));

    col += uWaterLight * glowAdd * 0.9;

    // the beach: shallow water and foam rolling in
    if (sm > 0.0 && sd > -50.0){
      float shallow = smoothstep(-34.0, 0.0, sd) * sm;
      col = mix(col, col * 0.7 + vec3(0.05, 0.06, 0.055), shallow * 0.5);
      float nf = fbm3(vXZ * vec2(0.18, 0.5) + vec2(uWaveTime * 0.05, -uWaveTime * 0.2));
      float ph = sd * 0.32 - uWaveTime * 1.05 + nf * 2.5;
      float lines = smoothstep(0.7, 1.0, sin(ph)) * smoothstep(-32.0, -3.0, sd);
      float swash = 3.0 + 2.2 * sin(uWaveTime * 0.9 + vXZ.x * 0.05);
      float lace = smoothstep(swash - 3.0, swash - 0.6, sd) * (0.55 + 0.45 * sin(vXZ.x * 0.7 + nf * 6.0));
      float foam = clamp(lines * 0.9 + lace, 0.0, 1.0) * smoothstep(0.32, 0.62, nf + shallow * 0.25) * sm;
      vec3 foamCol = uGlow * 0.42 + uWaterLight * 0.16 + uMoonColor * 0.08 * uMoonVisible;
      col = mix(col, foamCol, foam * 0.85);
    }
  } else {
    // seen from below: Snell's window, caustic shimmer
    vec3 Vd = -V;
    float window = smoothstep(0.6, 0.78, Vd.y);
    vec3 skyc = skyGradient(normalize(vec3(Vd.x, max(Vd.y, 0.2), Vd.z))) * 1.1 + uMoonColor * pow(max(dot(Vd, uMoonDir), 0.), 8.0) * 0.6;
    float caust = vnoise(vXZ * 0.22 + uTime * 0.25) * vnoise(vXZ * 0.31 - uTime * 0.2 + 4.0);
    caust = pow(caust, 1.5) * 2.2;
    vec3 inner = uFogColor * 0.55 * (1.0 + caust * 0.6);
    col = mix(inner, skyc + caust * 0.2, window) + uWaterLight * glowAdd * 0.5;
  }

  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createOcean() {
  // Grid densest near the scene's centre, cubic falloff out to the horizon.
  const SEG = 360;
  const EXT = 7000;
  const geo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setXY(i, Math.sign(x) * Math.abs(x) ** 3 * EXT, Math.sign(y) * Math.abs(y) ** 3 * EXT);
  }
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(-50, 0, -120);
  mesh.frustumCulled = false;
  return mesh;
}

// JS mirror of the vertex waves (first 4) — used to keep the camera above the swell.
const WD = [[0.18, 1], [-0.55, 1], [0.72, 1], [-0.12, 1]].map(([x, y]) => {
  const l = Math.hypot(x, y);
  return [x / l, y / l];
});
const WL = [64, 37, 22, 13.5];
const WA = [0.95, 0.55, 0.34, 0.2];
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function waveHeightAt(x, z) {
  const sd = z - shoreZ(x);
  const sm = smooth(BEACH_X_MAX + 6, BEACH_X_MAX - 14, x);
  if (sm > 0.5 && sd > 0) return -10; // on the sand
  const f = 1 - sm * smooth(-45, 2, sd) * 0.85;
  let y = 0;
  for (let i = 0; i < 4; i++) {
    const k = (Math.PI * 2) / WL[i];
    const c = Math.sqrt(9.8 / k);
    const ph = k * (WD[i][0] * x + WD[i][1] * z + c * U.uWaveTime.value) + i * 1.7;
    y += WA[i] * U.uWaveHeight.value * f * Math.sin(ph);
  }
  return y;
}
