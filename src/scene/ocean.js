import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';
import { SHORE_GLSL, shoreZ, BEACH_X_MAX, PIER_POS } from '../world/terrain.js';

const WAVES = /* glsl */ `
#define NW 7
const vec2 WD[NW] = vec2[NW](vec2(0.18, 1.0), vec2(-0.55, 1.0), vec2(0.72, 1.0), vec2(-0.12, 1.0), vec2(1.0, 0.55), vec2(-0.9, 0.7), vec2(0.35, -1.0));
const float WL[NW] = float[NW](66.0, 38.0, 22.5, 13.8, 8.6, 5.3, 3.4);
const float WA[NW] = float[NW](0.95, 0.55, 0.34, 0.2, 0.11, 0.065, 0.04);
uniform float uWaveTime, uWaveHeight, uChop;
float gShore = 1.0;

vec3 waves(vec2 p, float lod, int count, float fadeK, out vec3 T, out vec3 B){
  vec3 disp = vec3(0.);
  T = vec3(1., 0., 0.); B = vec3(0., 0., 1.);
  for (int i = 0; i < NW; i++){
    if (i >= count) break;
    vec2 d = normalize(WD[i]);
    float k = 6.28318 / WL[i];
    float c = sqrt(9.8 / k);
    float fade = clamp(1.0 - lod / (WL[i] * fadeK), 0.0, 1.0);
    float A = WA[i] * uWaveHeight * gShore * fade;
    float s = uChop * 0.55 * gShore * fade;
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
varying float vCrest;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 xz = wp.xz;
  float lod = length(xz - cameraPosition.xz);
  float sdv = xz.y - shoreZf(xz.x);
  gShore = 1.0 - shoreMask(xz.x) * smoothstep(-48.0, 2.0, sdv) * 0.88;
  vec3 T, B;
  vec3 d = waves(xz, lod, 4, 28.0, T, B);
  float tr = length(xz - uTrembleCenter);
  d.y += uTremble * 0.22 * sin(tr * 1.3 - uTime * 7.0) * exp(-tr * 0.012);
  wp.xyz += d;
  vWorld = wp.xyz;
  vXZ = xz;
  vCrest = clamp(d.y / max(0.35, uWaveHeight * 1.15), 0.0, 1.0);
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
uniform float uGlitter, uGlitterWidth, uTremble;
uniform vec2 uTrembleCenter;
uniform vec4 uRipples[12];
varying vec3 vWorld;
varying vec2 vXZ;
varying float vCrest;

void main(){
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);
  float lod = length(vXZ - cameraPosition.xz);

  float sd = vXZ.y - shoreZf(vXZ.x);
  float sm = shoreMask(vXZ.x);
  gShore = 1.0 - sm * smoothstep(-48.0, 2.0, sd) * 0.88;
  vec3 T, B;
  waves(vXZ, lod, NW, 95.0, T, B);
  vec3 N = normalize(cross(B, T));

  // Painterly drifting micro-ripples + crisp close-up capillary ripples
  float df = smoothstep(950.0, 40.0, dist);
  vec2 q = vXZ * 0.28;
  float e = 0.38;
  float n0 = fbm3(q + vec2(uWaveTime * 0.22, uWaveTime * 0.1));
  float nx = fbm3(q + vec2(e, 0.) + vec2(uWaveTime * 0.22, uWaveTime * 0.1));
  float nz = fbm3(q + vec2(0., e) + vec2(uWaveTime * 0.22, uWaveTime * 0.1));
  N.xz -= vec2(nx - n0, nz - n0) * (1.45 * df) * (0.55 + uChop);

  float closeFade = smoothstep(95.0, 6.0, dist);
  if (closeFade > 0.01){
    vec2 cq = vXZ * 1.65;
    float ce = 0.12;
    float c0 = vnoise(cq + vec2(-uWaveTime * 0.65, uWaveTime * 0.48)) * 0.6 + vnoise(cq * 2.3 + vec2(uWaveTime * 0.9, -uWaveTime * 0.7)) * 0.4;
    float cx = vnoise(cq + vec2(ce - uWaveTime * 0.65, uWaveTime * 0.48)) * 0.6 + vnoise((cq + vec2(ce, 0.)) * 2.3 + vec2(uWaveTime * 0.9, -uWaveTime * 0.7)) * 0.4;
    float cz = vnoise(cq + vec2(-uWaveTime * 0.65, ce + uWaveTime * 0.48)) * 0.6 + vnoise((cq + vec2(0., ce)) * 2.3 + vec2(uWaveTime * 0.9, -uWaveTime * 0.7)) * 0.4;
    N.xz -= vec2(cx - c0, cz - c0) * (1.35 * closeFade) * (0.45 + uChop * 0.7);
  }

  // Cello tremble
  vec2 tv = vXZ - uTrembleCenter;
  float tr = length(tv);
  N.xz -= normalize(tv + 1e-4) * uTremble * 0.24 * cos(tr * 1.3 - uTime * 7.0) * exp(-tr * 0.012);

  // Raindrop rings on the surface
  float glowAdd = 0.0;
  if (uRain > 0.01 && dist < 130.0){
    vec2 rp = vXZ / 0.9;
    vec2 cell = floor(rp);
    vec2 fpos = fract(rp) - 0.5 - (hash22(cell) - 0.5) * 0.4;
    float ph = fract(uTime * 1.4 + hash12(cell) * 7.0);
    float ring = exp(-pow((length(fpos) - ph * 0.42) * 24.0, 2.0)) * (1.0 - ph);
    N.xz += normalize(fpos + 1e-4) * ring * 0.55 * uRain * (1.0 - dist / 130.0);
  }

  // Interactive & musical harp rings
  for (int i = 0; i < 12; i++){
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age > 0.0 && age < 9.5){
      vec2 dv = vXZ - r.xy;
      float d = length(dv);
      float rad = age * 4.8;
      float w = 0.75 + age * 0.35;
      float ring = exp(-pow((d - rad) / w, 2.0)) * (1.0 - age / 9.5) * r.w;
      glowAdd += ring;
      N.xz += normalize(dv + 1e-4) * ring * 0.2;
    }
  }

  N = normalize(N);
  vec3 col;
  float outAlpha = 1.0;

  if (gl_FrontFacing){
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    float fres = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 4.6);
    vec3 refl = skyGradient(R) + starField(R) * 0.85;
    refl *= 1.0 - 0.32 * uCloudCover * (1.0 - uCloudBreak);

    // Rich Whistler/Ghibli deep water body + subsurface emerald/teal wave-crest glow
    vec3 body = uWaterDeep * (0.55 + 0.45 * N.y);
    float sssAngle = pow(max(dot(V, -uMoonDir + N * 0.45), 0.0), 3.0);
    vec3 sssTint = mix(uWaterDeep * 2.4 + vec3(0.02, 0.12, 0.13), uGlow * 0.32, 0.32);
    body += sssTint * (vCrest * 0.75 + 0.25) * (0.28 + sssAngle * 1.4) * (0.4 + 0.6 * uMoonVisible);

    col = mix(body, refl, clamp(fres, 0.0, 1.0));

    // Painterly path of light
    float shin = mix(620.0, 72.0, uGlitterWidth);
    float sp = pow(max(dot(R, uMoonDir), 0.0), shin);
    float broad = pow(max(dot(R, uMoonDir), 0.0), shin * 0.18);
    float glintNoise = vnoise(vXZ * 1.15 + vec2(uWaveTime * 0.85, -uWaveTime * 0.5)) * vnoise(vXZ * 2.1 - vec2(uWaveTime * 0.65, uWaveTime * 0.75));
    float sparkle = mix(0.85, 0.5 + 1.45 * smoothstep(0.28, 0.68, glintNoise), df);
    float lit = min(2.2, sp * sparkle * 3.1 + broad * 0.055);
    col += uWaterLight * lit * uGlitter * (0.45 + 0.55 * (1.0 - uCloudCover * 0.58 * (1.0 - uCloudBreak)));

    // Warm shimmering reflection from the moored rowboat & pier lanterns in the bay!
    vec2 boatLantern = vec2(${(PIER_POS.x + 5.2).toFixed(1)}, ${(PIER_POS.z - 14.5).toFixed(1)});
    float bDist = length(vXZ - boatLantern);
    if (bDist < 42.0){
      float bShimmer = 0.65 + 0.35 * sin(N.x * 16.0 + uTime * 3.5) * cos(N.z * 16.0 - uTime * 2.8);
      col += vec3(1.35, 0.82, 0.36) * exp(-bDist * 0.095) * bShimmer * 0.62;
    }

    // Luminous harp rings
    col += (uWaterLight * 0.8 + uGlow * 0.3) * glowAdd * 0.95;

    // Gentle whitecaps in heavy swells / storm
    float capNoise = fbm3(vXZ * 0.22 + vec2(uWaveTime * 0.15, -uWaveTime * 0.2));
    float whitecap = smoothstep(0.62, 0.95, vCrest * (0.6 + uChop * 0.75) * capNoise) * smoothstep(0.9, 2.2, uWaveHeight);
    vec3 foamCol = uGlow * 0.48 + uWaterLight * 0.22 + uMoonColor * 0.12 * uMoonVisible;
    col = mix(col, foamCol, whitecap * 0.55);

    // Sandy beach shallows, cellular bubbly surf lace & seamless feathered depth fade
    if (sm > 0.0 && sd > -54.0){
      float sandY = sd > 0.0 ? sd * 0.072 : sd * 0.085;
      float waterDepth = max(0.0, vWorld.y - sandY);
      float shallow = smoothstep(-38.0, 0.0, sd) * sm;
      col = mix(col, col * 0.75 + vec3(0.045, 0.078, 0.075), shallow * 0.52);

      float nf = fbm3(vXZ * vec2(0.22, 0.55) + vec2(uWaveTime * 0.06, -uWaveTime * 0.22));
      float bubbles = vnoise(vXZ * 2.8 + vec2(0.0, -uWaveTime * 0.45));
      float ph = sd * 0.34 - uWaveTime * 1.08 + nf * 2.6;
      float rollers = smoothstep(0.68, 0.98, sin(ph)) * smoothstep(-36.0, -1.5, sd);
      // Frothy lace right at the water-sand contact line
      float contactFoam = smoothstep(0.95, 0.05, waterDepth) * smoothstep(0.0, 0.08, waterDepth + 0.06) * (0.55 + 0.45 * bubbles);
      float foam = clamp((rollers * (0.55 + 0.45 * bubbles) + contactFoam * 1.15) * smoothstep(0.24, 0.58, nf + shallow * 0.32), 0.0, 1.0) * sm;
      col = mix(col, foamCol * 1.08, foam * 0.88);

      // Feathered shoreline alpha eliminates the hard polygon intersection line!
      float edgeAlpha = smoothstep(0.0, 0.48, waterDepth + foam * 0.28);
      outAlpha = mix(1.0, edgeAlpha, sm * smoothstep(-8.0, -0.5, sd));
    }
  } else {
    // Seen from underwater: luminous Snell's window & dancing caustics
    vec3 Vd = -V;
    float win = smoothstep(0.56, 0.78, Vd.y);
    vec3 skyc = skyGradient(normalize(vec3(Vd.x, max(Vd.y, 0.2), Vd.z))) * 1.15 + uMoonColor * pow(max(dot(Vd, uMoonDir), 0.), 8.0) * 0.65;
    float caust = vnoise(vXZ * 0.22 + uTime * 0.25) * vnoise(vXZ * 0.31 - uTime * 0.2 + 4.0);
    caust = pow(caust, 1.45) * 2.4;
    vec3 inner = uFogColor * 0.55 * (1.0 + caust * 0.65);
    col = mix(inner, skyc + caust * 0.24, win) + uWaterLight * glowAdd * 0.55;
  }

  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, outAlpha);
}
`;

export function createOcean() {
  const SEG = 230;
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
    transparent: true,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(-50, 0, -120);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

const WD = [[0.18, 1], [-0.55, 1], [0.72, 1], [-0.12, 1]].map(([x, y]) => {
  const l = Math.hypot(x, y);
  return [x / l, y / l];
});
const WL = [66, 38, 22.5, 13.8];
const WA = [0.95, 0.55, 0.34, 0.2];
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function waveHeightAt(x, z) {
  const sd = z - shoreZ(x);
  const sm = smooth(BEACH_X_MAX + 10, BEACH_X_MAX - 14, x);
  if (sm > 0.5 && sd > 2) return -10;
  const f = 1 - sm * smooth(-48, 2, sd) * 0.88;
  let y = 0;
  for (let i = 0; i < 4; i++) {
    const k = (Math.PI * 2) / WL[i];
    const c = Math.sqrt(9.8 / k);
    const ph = k * (WD[i][0] * x + WD[i][1] * z + c * U.uWaveTime.value) + i * 1.7;
    y += WA[i] * U.uWaveHeight.value * f * Math.sin(ph);
  }
  return y;
}
