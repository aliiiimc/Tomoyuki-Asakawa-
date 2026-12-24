import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import { SPRAY } from './lagoon.js';
import { createBarkTexture, createCedarWoodTexture, createTerrainDetailTexture } from './textures.js';

// One material for every made thing of the water garden. The kind of matter is
// a number on each vertex, so a whole tea room is a single draw call.
export const LAMPS = 8;
export const lampUniform = { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -500, 0, 0)) };
export const duskUniform = { value: 0 };

export const LAMPLIGHT = /* glsl */ `
uniform vec4 uLamps[${LAMPS}];
uniform float uDusk;
vec3 lampLight(vec3 p, vec3 n){
  vec3 sum = vec3(0.0);
  if (uDusk < 0.02) return sum;
  for (int i = 0; i < ${LAMPS}; i++){
    vec3 l = uLamps[i].xyz - p;
    float d2 = dot(l, l);
    if (d2 > 90.0) continue;
    float flicker = 0.93 + 0.07 * sin(uTime * 4.1 + float(i) * 2.3) * sin(uTime * 2.7 + float(i));
    sum += uLamps[i].w * flicker * (0.34 + 0.66 * max(dot(n, l) / sqrt(d2 + 0.01), 0.0)) * exp(-d2 * 0.035) / (1.0 + d2 * 0.42);
  }
  return sum * uDusk * vec3(1.55, 0.94, 0.45);
}
`;

const vert = (declare, bend) => /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
attribute vec3 aColor;
attribute float aKind;
attribute vec2 aSway;
varying vec3 vWorld, vNormal, vColor, vLocal;
varying vec2 vUv;
flat varying float vKind;
${declare}
void main(){
  vec3 pos = position, nrm = normal;
  mat4 place = modelMatrix;
  #ifdef USE_INSTANCING
    place = modelMatrix * instanceMatrix;
  #endif
  ${bend}
  vec4 wp = place * vec4(pos, 1.0);
  vNormal = normalize(mat3(place) * nrm);
  if (aSway.x > 0.0){
    // Whatever hangs swings on its own beat, then follows the gust.
    vec2 w = windAt(wp.xz);
    float own = sin(uTime * (1.3 + 0.5 * fract(aSway.y * 7.3)) + aSway.y * 6.28);
    vec2 push = vec2(0.78, 0.42) * w.x * 1.1 + vec2(0.5, -0.62) * (own * (0.16 + 0.5 * w.x) + 0.12 * w.y);
    wp.xz += push * aSway.x;
    wp.y += dot(push, push) * aSway.x * 0.32;
    vNormal = normalize(vNormal + vec3(push.x, 0.0, push.y) * 0.5 * sin(uTime * 2.1 + wp.y * 5.0 + aSway.y));
  }
  vWorld = wp.xyz;
  vLocal = position;
  vColor = aColor;
  #ifdef USE_INSTANCING_COLOR
    vColor *= instanceColor;
  #endif
  vUv = uv;
  vKind = aKind;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
#define SHADOW_TAPS 6
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
${LAMPLIGHT}
uniform sampler2D uWoodMap, uBarkMap, uDetailMap;
${SPRAY}
// Slope of the stone's grain in x and y, and its height in z.
vec3 grainAt(vec2 q){
  float g = texture2D(uDetailMap, q).g;
  return vec3(g - texture2D(uDetailMap, q + vec2(0.007, 0.0)).g, g - texture2D(uDetailMap, q + vec2(0.0, 0.007)).g, g);
}
varying vec3 vWorld, vNormal, vColor, vLocal;
varying vec2 vUv;
flat varying float vKind;
void main(){
  int kind = int(vKind + 0.5);
  if (kind == 11 && fract(vUv.y * 46.0) > 0.70) discard;
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 albedo = vColor;
  float rough = 0.8, thin = 0.0, ao = 1.0, gloss = 0.0;
  vec3 light = vec3(0.0);
  float near = 1.0 - smoothstep(10.0, 45.0, distance(cameraPosition, vWorld));

  if (kind == 1 || kind == 10){
    vec2 q = kind == 1 ? vec2(vUv.x * 0.46 + 0.05, vUv.y * 0.24) : vec2(vUv.x * 1.1, vUv.y * 0.55);
    vec3 tex = kind == 1 ? texture2D(uWoodMap, q).rgb * 2.3 : texture2D(uBarkMap, q).rgb * 2.6;
    float dx = (kind == 1 ? texture2D(uWoodMap, q + vec2(0.003, 0.0)).r : texture2D(uBarkMap, q + vec2(0.01, 0.0)).r * 1.3) - tex.r / (kind == 1 ? 2.3 : 2.0);
    albedo *= mix(vec3(0.62), tex, 0.80);
    N = normalize(N + near * dx * (kind == 1 ? 0.9 : 1.5) * normalize(cross(N, vec3(0.3, 1.0, 0.2))));
    float wet = smoothstep(0.42, -0.02, vWorld.y);
    // Moss climbs out of the water on everything that stands in it.
    albedo = mix(albedo, vec3(0.10, 0.16, 0.055), smoothstep(0.75, 0.05, vWorld.y) * 0.7 * smoothstep(0.3, 0.7, vnoise(vWorld.xz * 3.0 + vWorld.y * 4.0)));
    if (kind == 10) albedo = mix(albedo, vec3(0.12, 0.19, 0.07), 0.55 * smoothstep(0.50, 0.80, fbm3(vWorld.xz * 1.1 + vWorld.y * 0.5)) * smoothstep(-0.2, 0.8, N.y));
    albedo *= mix(1.0, 0.45, wet);
    rough = mix(0.74, 0.25, wet);
  } else if (kind == 2){
    gloss = 0.55; rough = 0.30;
    albedo *= 0.92 + 0.12 * vnoise(vWorld.xz * 3.0 + vWorld.y * 2.0);
  } else if (kind == 3){
    float weave = 0.94 + 0.06 * near * sin(vUv.x * 210.0) * sin(vUv.y * 260.0);
    albedo *= weave; thin = 0.75; rough = 0.92;
  } else if (kind == 4){
    // The grain is laid from three sides and blended, so that it stretches on none.
    vec3 side = pow(abs(N), vec3(5.0));
    side /= side.x + side.y + side.z;
    vec3 q = vWorld * vec3(0.33, 0.40, 0.33) + 0.05 * vnoise(vWorld.xz * 0.9 + vWorld.y);
    vec3 gx = side.x > 0.02 ? grainAt(q.zy) : vec3(0.0), gy = side.y > 0.02 ? grainAt(q.xz + 0.37) : vec3(0.0), gz = side.z > 0.02 ? grainAt(q.xy + 0.71) : vec3(0.0);
    float g = gx.z * side.x + gy.z * side.y + gz.z * side.z;
    float face = N.y;
    N = normalize(N + 1.25 * (vec3(0.0, gx.y, gx.x) * side.x + vec3(gy.x, 0.0, gy.y) * side.y + vec3(gz.x, gz.y, 0.0) * side.z) * (0.35 + 0.65 * near));
    albedo *= 0.34 + 1.05 * g;
    // Moss takes to the shade and the hollows; dressed stone, the pale one, is swept and walked on.
    float patchy = fbm3(vWorld.xz * 1.3 + vWorld.y * 0.9), soft = texture2D(uDetailMap, vWorld.xz * 0.9).b, dressed = smoothstep(0.29, 0.325, vColor.r);
    float moss = smoothstep(0.42, 0.80, face * 0.72 + 0.62 * (patchy - 0.32) + 0.30 * (0.55 - g)) * smoothstep(0.25, 0.8, vWorld.y) * mix(0.88, 0.0, dressed);
    moss = max(moss, dressed * 0.55 * smoothstep(0.52, 0.72, patchy) * smoothstep(0.6, 0.2, g));
    albedo = mix(albedo, mix(vec3(0.060, 0.100, 0.030), vec3(0.150, 0.190, 0.060), soft), moss);
    float wet = max(smoothstep(0.40, 0.02, vWorld.y), 0.85 * fallSpray(vWorld));
    albedo *= mix(1.0, 0.42, wet);
    rough = mix(0.85, 0.20, wet); ao = 0.55 + 0.45 * smoothstep(0.1, 0.7, g);
  } else if (kind == 5){
    float flicker = 0.93 + 0.07 * sin(uTime * 4.3 + vLocal.x * 3.0) * sin(uTime * 2.9 + vLocal.z * 5.0);
    float rib = 0.80 + 0.20 * smoothstep(0.0, 0.12, abs(fract(vUv.y * 9.0) - 0.5));
    light = albedo * flicker * rib * mix(0.42, 1.55, uDusk);
    albedo *= 0.45; thin = 0.8;
  } else if (kind == 6){
    gloss = 0.85; rough = 0.22;
    albedo *= 0.55;
  } else if (kind == 7){
    thin = 0.85; rough = 0.82;
  } else if (kind == 8){
    gloss = 0.38; rough = 0.25;
  } else if (kind == 9){
    // Reed thatch: long straws, laid in courses, silvered by the weather.
    float straw = vnoise(vec2(vUv.x * 85.0, vUv.y * 4.0)) * 0.6 + vnoise(vec2(vUv.x * 210.0, vUv.y * 9.0)) * 0.4;
    float course = fract(vUv.y * 7.0 + 0.10 * vnoise(vec2(vUv.x * 12.0, 1.0)));
    albedo *= (0.22 + 0.95 * straw) * (0.50 + 0.50 * smoothstep(0.0, 0.30, course));
    albedo = mix(albedo, vec3(0.13, 0.19, 0.07), smoothstep(0.52, 0.78, fbm3(vWorld.xz * 0.9)) * smoothstep(0.2, 0.7, N.y) * 0.65);
    N = normalize(N + near * (straw - 0.5) * 0.7 * vec3(0.6, 0.1, 0.5));
    rough = 0.95;
  } else if (kind == 11){
    albedo *= 0.75 + 0.35 * vnoise(vec2(floor(vUv.y * 46.0), vUv.x * 9.0)); thin = 0.55;
  } else if (kind == 12){
    float hair = vnoise(vLocal.xz * 190.0 + vLocal.y * 160.0);
    albedo *= 0.80 + 0.36 * hair; rough = 0.95; thin = 0.18;
    N = normalize(N + near * (hair - 0.5) * 0.34);
  }
  if (kind != 5 && kind != 7) albedo = mix(albedo, vec3(0.84, 0.88, 0.93), uSnow * smoothstep(0.5, 0.88, N.y) * smoothstep(0.3, 1.0, vWorld.y) * 0.85);

  vec3 col = painterlyLight(albedo, N, V, rough, thin, ao);
  col += albedo * lampLight(vWorld, N) + light;
  if (gloss > 0.0){
    vec3 R = reflect(-V, N);
    float f = mix(kind == 6 ? 0.55 : 0.045, 1.0, pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0));
    vec3 seen = R.y > 0.0 ? skyGradient(R) : mix(uWaterDeep, uSkyHorizon, 0.35) * 0.6;
    float sun = pow(max(dot(R, uMoonDir), 0.0), kind == 6 ? 90.0 : 160.0);
    col += (seen * gloss + (uMoonColor + uGlow) * sun * 1.6 * uMoonVisible) * f * (kind == 6 ? vColor * 1.3 : vec3(1.0)) * (kind == 6 ? 1.0 : 1.5);
  }
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;

let sheets;
/** The same matter, moving in its own way: `bend` edits pos and nrm in the model's frame. */
export function craftVariant({ uniforms = {}, declare = '', bend = '' } = {}) {
  sheets ??= {
    uWoodMap: { value: createCedarWoodTexture() },
    uBarkMap: { value: createBarkTexture() },
    uDetailMap: { value: createTerrainDetailTexture() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U, uLamps: lampUniform, uDusk: duskUniform, ...sheets, ...uniforms },
    vertexShader: vert(declare, bend), fragmentShader: frag, side: THREE.DoubleSide,
  });
  material.userData.shadowFragment = 'varying vec2 vUv; flat varying float vKind; void main(){ if (vKind > 10.5 && vKind < 11.5 && fract(vUv.y * 46.0) > 0.70) discard; gl_FragColor = vec4(1.0); }';
  return material;
}
let shared;
export const craftMaterial = () => (shared ??= craftVariant());
