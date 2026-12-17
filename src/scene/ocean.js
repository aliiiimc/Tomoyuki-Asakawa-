import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';
import { PIER_POS } from '../world/terrain.js';
import { BATHYMETRY, DISPLACEMENT, createSeaGrid, createBathymetry, createSeaDetail } from './seaField.js';
export { waveHeightAt } from './seaField.js';

const vert = /* glsl */ `
${COMMON_UNIFORMS}
${BATHYMETRY}
${DISPLACEMENT}
varying vec3 vWorld;
varying vec2 vSlope;
varying float vCrest;
void main(){
  vec2 p = position.xz + cameraPosition.xz;
  float deep = smoothstep(0.0, 9.0, -bedAt(p));
  vec3 wave = surface(p, length(position.xz), deep);
  vWorld = vec3(p.x, wave.x, p.y);
  vSlope = wave.yz;
  vCrest = clamp(wave.x / max(0.2, uWaveHeight), 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${BATHYMETRY}
uniform sampler2D uSeaDetail;
uniform float uWaveTime, uWaveHeight, uChop, uGlitter, uGlitterWidth;
uniform vec4 uRipples[12];
uniform vec2 uPier;
varying vec3 vWorld;
varying vec2 vSlope;
varying float vCrest;

// The ripples follow the actual displaced surface, not a screen-space plane.
float rippleSlope(vec2 p, float dist, inout vec2 slope){
  float glow = 0.0;
  if (uRain > 0.01 && dist < 80.0){
    vec2 cell = floor(p);
    vec2 q = fract(p) - 0.5 - (hash22(cell) - 0.5) * 0.25;
    float phase = fract(uTime * 1.4 + hash12(cell) * 7.0);
    float dr = (length(q) - phase * 0.36) * 28.0;
    slope += normalize(q + 1e-4) * exp(-dr * dr) * (1.0 - phase) * 0.22 * uRain * (1.0 - dist / 80.0);
  }
  for (int i = 0; i < 12; i++){
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age > 0.0 && age < 9.5){
      vec2 dv = p - r.xy;
      if (dot(dv, dv) < 3600.0) {
        float dr = (length(dv) - age * 4.8) / (0.34 + age * 0.21);
        float ring = exp(-dr * dr) * (1.0 - age / 9.5) * r.w;
        slope += normalize(dv + 1e-4) * ring * dr * 0.24;
        glow += ring;
      }
    }
  }
  return glow;
}

// Approximate the island silhouette along each reflected ray using the
// actual coastal height field. No second scene render or screen-edge holes.
float islandReflection(vec3 p, vec3 r, float dist){
  float hit = 0.0;
  #ifndef LOW_POWER
  if (dist < 280.0 && r.y < 0.86 && p.z > -240.0){
    float t = 1.8;
    for (int i = 0; i < 7; i++){
      float h = bedAt(p.xz + r.xz * t);
      float dh = h - max(0.0, p.y + t * r.y);
      float silhouette = smoothstep(-0.1 - 0.09 * t, 0.20 + 0.14 * t, dh);
      hit = max(hit, silhouette * smoothstep(-0.9, 0.03 + 0.02 * t, h));
      t *= 2.08;
    }
    hit *= (1.0 - smoothstep(185.0, 280.0, dist)) * (1.0 - smoothstep(0.64, 0.86, r.y)) * smoothstep(-240.0, -170.0, p.z);
  }
  #endif
  return hit;
}

float lamplight(vec2 p, float height, vec3 R){
  vec3 delta = vec3(p.x, height, p.y);
  float align = max(dot(R, normalize(delta)), 0.0);
  return (1.5 * pow(align, 105.0) + 0.3 * pow(align, 15.0) + 0.055) / (1.0 + 0.13 * dot(delta, delta));
}

void main(){
  vec3 dv = cameraPosition - vWorld;
  float dist = length(dv);
  vec3 V = dv / max(dist, 0.0001);
  vec2 p = vWorld.xz;
  float depth = max(0.0, vWorld.y - bedAt(p));
  float shoal = 1.0 - smoothstep(0.3, 5.0, depth);
  float nearSea = 1.0 - smoothstep(70.0, 650.0, dist);
  float t = uWaveTime;

  // Two crossing, advected trains of ripples plus a shorter capillary set.
  vec4 a = texture2D(uSeaDetail, p * vec2(0.039, 0.061) + t * vec2(0.012, -0.034), -0.45);
  vec4 b = texture2D(uSeaDetail, p.yx * vec2(0.205, -0.145) + t * vec2(-0.082, -0.039) + 0.042 * a.gb);
  vec2 micro = (a.rg - 0.5) * 0.23 + (b.gr - 0.5) * vec2(-0.12, 0.16);
  // The horizontal footprint grows quickly at grazing angles. These
  // long-period bands continue the swell beyond the vertex LODs and
  // supply a scale cue even several hundred metres above the island.
  vec4 current = texture2D(uSeaDetail, p * vec2(0.0067, 0.0109) + t * vec2(0.002, -0.011));
  vec2 chop = (current.rg - 0.5) * 0.24;
  #ifndef LOW_POWER
    vec4 cap = texture2D(uSeaDetail, p * vec2(0.49, 0.84) + t * vec2(-0.12, -0.18));
    vec4 wind = texture2D(uSeaDetail, p.yx * vec2(-0.0027, 0.0015) + t * vec2(0.004, 0.002));
    chop += (wind.gr - 0.5) * vec2(0.11, -0.12);
    micro += (cap.rg - 0.5) * 0.072 * (1.0 - smoothstep(16.0, 95.0, dist));
  #endif
  float offshore = 1.0 - smoothstep(1250.0, 3100.0, dist);
  vec2 slope = vSlope + (micro * nearSea + chop * offshore) * (0.66 + uChop) * (1.0 - shoal * 0.38);
  float ring = rippleSlope(p, dist, slope);
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 col;
  float alpha = 1.0;
  if (gl_FrontFacing){
    vec3 R = reflect(-V, N);
    R.y = abs(R.y);
    float skyMask = 1.0 - 0.86 * islandReflection(vWorld, R, dist);
    float fresnel = 0.022 + 0.978 * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 5.0);
    vec3 sky = skyGradient(R) * (1.0 - 0.32 * uCloudCover * (1.0 - uCloudBreak));
    vec3 reflected = mix(uLand * 1.8 + uFogColor * 0.18, sky, skyMask);
    float backlight = pow(max(dot(-V, uMoonDir), 0.0), 3.0);
    vec3 turquoise = vec3(0.016, 0.104, 0.111) * (uSkyHorizon * 2.0 + 0.4);
    vec3 body = uWaterDeep * (0.56 + a.b * 0.4 + current.b * 0.94);
    body += turquoise * (current.b * 0.19 + 0.09 * current.a);
    body += turquoise * (0.10 + 0.72 * shoal + (0.25 + 0.82 * backlight) * vCrest);
    col = mix(body, reflected, fresnel);

    // Broaden highlights once sub-pixel wavelets enter smaller mip levels.
    float alignment = max(dot(R, uMoonDir), 0.0);
    float exponent = mix(90.0, mix(920.0, 145.0, uGlitterWidth), nearSea);
    float path = pow(alignment, exponent) * (0.28 + 1.2 * nearSea) + pow(alignment, exponent * 0.18) * 0.075;
    col += uWaterLight * path * uGlitter * (1.0 - uCloudCover * 0.44 * (1.0 - uCloudBreak)) * skyMask;

    // Two point lights, each reflected toward the eye. Pilings cast a
    // contact shadow, and foam collects just against their seaward faces.
    float contact = 0.0;
    vec2 pier = p - uPier;
    if (dot(pier, pier) < 45.0 * 45.0) {
      float deck = (1.0 - smoothstep(0.9, 1.7, abs(pier.x))) * smoothstep(-17.0, -15.8, pier.y) * (1.0 - smoothstep(5.0, 6.0, pier.y));
      vec2 piling = vec2(abs(pier.x) - 1.08, mod(pier.y - 4.4 + 1.7, 3.4) - 1.7);
      contact = (1.0 - smoothstep(0.10, 0.46, length(piling))) * deck;
      col *= 1.0 - 0.58 * deck;
      float pierLight = lamplight(vec2(-0.52, -15.55) - pier, 3.52 - vWorld.y, R);
      float bowLight = lamplight(vec2(4.07, -15.62) - pier, 0.9, R);
      col += vec3(1.0, 0.49, 0.16) * (pierLight + bowLight) * (0.96 + 0.04 * sin(uTime * 4.8));
    }

    // Optical thickness grows at grazing angles. The exposed beach, cliffs
    // and skerries all share the same moving contact line and breaking foam.
    float lace = b.a * 0.27 + a.a * 0.19 + b.b * 0.50;
    #ifndef LOW_POWER
      vec2 foamUV = p * vec2(1.44, 1.78) + b.gb * 0.21 + a.gr * 0.13 - t * vec2(0.07, 0.24);
      float bubbles = texture2D(uSeaDetail, foamUV).a;
      float fineLace = bubbles * 0.46 + cap.a * 0.27 + b.a * 0.20 + cap.b * 0.31;
      lace = mix(lace, fineLace, 1.0 - smoothstep(6.0, 28.0, dist));
    #endif
    float edge = 1.0 - smoothstep(0.015, 0.18 + 0.29 * a.b, depth);
    float phase = depth * 5.2 + t * 1.15 + a.b * 3.2 + b.b * 0.44;
    float breaker = smoothstep(0.60, 0.98, sin(phase)) * (1.0 - smoothstep(0.18, 2.25, depth));
    float caps = smoothstep(0.64, 1.02, vCrest + a.b * 0.29) * smoothstep(0.88, 2.45, uWaveHeight);
    float foam = clamp((edge + contact) * (0.43 + 0.68 * lace) + breaker * (0.16 + 0.72 * lace) + caps * lace, 0.0, 1.0);
    vec3 foamLight = uSkyHorizon * 0.36 + uWaterLight * 0.20 + uMoonColor * 0.095 * uMoonVisible;
    col = mix(col, foamLight, foam * 0.88);
    alpha = 1.0 - exp(-depth * 0.56 / max(0.32, V.y)) * (1.0 - 0.73 * fresnel) * (1.0 - foam);
    alpha *= smoothstep(0.0, 0.05, depth);
    col += (uWaterLight * 0.58 + uGlow * 0.24) * ring;
    col = applyFog(col, vWorld);
    // Meet the skydome beyond the mist even in the highest aerial shot.
    if (dist > 210.0) {
      float grazing = (1.0 - smoothstep(0.0, 0.008, abs(V.y))) * smoothstep(210.0, 820.0, dist);
      float fade = max(grazing, smoothstep(2600.0, 6400.0, dist));
      col = mix(col, skyColor(-V, false), fade);
    }
  } else {
    // Snell's window: beyond the critical angle the sea reflects itself.
    vec3 transmitted = refract(-V, -N, 1.333);
    float incidence = dot(-V, N);
    float windowMask = smoothstep(0.661, 0.76, incidence);
    vec3 sky = skyGradient(transmitted) + uMoonColor * pow(max(dot(transmitted, uMoonDir), 0.0), 85.0) * uMoonVisible;
    vec3 inner = seaScatter(reflect(-V, -N)) + uWaterLight * (0.012 + 0.024 * a.a);
    col = mix(inner, sky * 0.74, windowMask) + uWaterLight * ring * 0.55;
    col = applyFog(col, vWorld);
  }
  gl_FragColor = vec4(col, alpha);
}
`;

export function createOcean({ lowPower = false } = {}) {
  const bathymetry = createBathymetry();
  const detail = createSeaDetail(lowPower);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uBathymetry: { value: bathymetry },
      uSeaDetail: { value: detail },
      uPier: { value: new THREE.Vector2(PIER_POS.x, PIER_POS.z) },
    },
    defines: lowPower ? { LOW_POWER: 1 } : {},
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: true,
  });
  material.addEventListener('dispose', () => {
    bathymetry.dispose();
    detail.dispose();
  });
  const mesh = new THREE.Mesh(createSeaGrid(lowPower), material);
  mesh.name = 'Tide • bathymetric ocean';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
