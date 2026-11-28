import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';

// A long beach of sand to the left of the hill: "côté sable".
// The shoreline runs roughly along x; land lies toward +z.

export const BEACH_X_MAX = -46; // right end of the beach (the hill begins beyond)

export function shoreZ(x) {
  return 30 + 9 * Math.sin(x * 0.011 + 0.6) + 4 * Math.sin(x * 0.037);
}

export function sandHeight(x, z) {
  const d = z - shoreZ(x);
  let h = d * 0.075;
  if (d > 36) h = 2.7 + (d - 36) * 0.03 + (Math.sin(x * 0.05) * Math.cos(z * 0.04) + 1) * 1.2 * Math.min(1, (d - 36) / 40);
  return h;
}

// GLSL twin of shoreZ, for foam on the water
export const SHORE_GLSL = /* glsl */ `
float shoreZf(float x){ return 30.0 + 9.0 * sin(x * 0.011 + 0.6) + 4.0 * sin(x * 0.037); }
float shoreMask(float x){ return smoothstep(${BEACH_X_MAX.toFixed(1)} + 6.0, ${BEACH_X_MAX.toFixed(1)} - 14.0, x); }
`;

const vert = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${SHORE_GLSL}
uniform float uSnow, uWaveTime;
varying vec3 vWorld;
varying vec3 vNormal;
void main(){
  float sd = vWorld.z - shoreZf(vWorld.x);
  vec3 n = normalize(vNormal);
  // wind ripples in the sand
  float rip = sin(vWorld.z * 2.3 + sin(vWorld.x * 0.4) * 2.0 + fbm3(vWorld.xz * 0.2) * 4.0);
  n = normalize(n + vec3(0.0, 0.0, rip * 0.08));
  vec3 V = normalize(cameraPosition - vWorld);
  float grain = hash12(floor(vWorld.xz * 40.0));

  vec3 sand = vec3(0.17, 0.155, 0.135) * (0.75 + 0.5 * fbm3(vWorld.xz * 0.08)) * (0.85 + 0.3 * rip);
  // swash: the wet band breathes with the waves
  float swash = 3.0 + 2.2 * sin(uWaveTime * 0.9 + vWorld.x * 0.05);
  float wet = smoothstep(swash + 2.0, swash - 1.0, sd);
  sand *= mix(1.0, 0.45, wet);
  sand = mix(sand, vec3(0.85, 0.88, 0.92), uSnow * smoothstep(1.0, 6.0, sd));

  float diff = max(dot(n, uMoonDir), 0.0);
  vec3 amb = uSkyHorizon * 0.18 + uSkyTop * 0.25;
  vec3 col = sand * (amb + uMoonColor * diff * (0.15 + 0.5 * uMoonVisible) + uGlow * 0.05);
  // wet sand mirrors the light
  vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
  float spec = pow(max(dot(R, uMoonDir), 0.0), 60.0);
  col += uWaterLight * spec * wet * 1.4;
  col += skyGradient(R) * wet * 0.12;
  col += uGlow * 0.03 * step(0.985, grain) * (1.0 - wet);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createShore() {
  const X0 = -760, X1 = -20, Z0 = -10, Z1 = 320;
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, 260, 120);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (X0 + X1) / 2;
    const z = pos.getZ(i) + (Z0 + Z1) / 2;
    let h = sandHeight(x, z);
    // tuck the right end under the hill
    if (x > BEACH_X_MAX) h -= (x - BEACH_X_MAX) * 0.35;
    pos.setXYZ(i, x, h, z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: vert, fragmentShader: frag })
  );
  mesh.frustumCulled = false;
  return mesh;
}

export function beachEye(x, dz = 6, eye = 1.65) {
  const z = shoreZ(x) + dz;
  return [x, sandHeight(x, z) + eye, z];
}
