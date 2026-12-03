import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY } from '../gl/chunks.js';

const vert = /* glsl */ `
varying vec3 vDir;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w; // pin to far plane
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
uniform float uRays;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 col;
  if (uUnderwater > 0.5){
    // Seamless Prussian-blue water column with NO hard horizon split
    float up = smoothstep(-0.85, 0.92, d.y);
    float depthK = exp(-uDepth * 0.011);
    vec3 abyssCol = uFogColor * 0.07;
    vec3 midCol = uFogColor * 0.52;
    vec3 surfCol = uFogColor * 1.32 + uGlow * 0.14;
    col = mix(abyssCol, midCol, smoothstep(-0.75, 0.05, d.y));
    col = mix(col, surfCol, smoothstep(-0.05, 0.92, d.y)) * depthK;

    // Soft dancing volumetric shafts streaming from the surface
    float ang = atan(d.x, d.z);
    float sh1 = pow(vnoise(vec2(ang * 7.5 + uTime * 0.04, d.y * 2.5 - uTime * 0.08)), 2.6);
    float sh2 = pow(vnoise(vec2(ang * 14.0 - uTime * 0.06, d.y * 1.5 + uTime * 0.05)), 3.0);
    float shafts = (sh1 * 0.7 + sh2 * 0.45) * smoothstep(-0.15, 0.85, d.y);
    col += (uFogColor * 0.85 + uGlow * 0.35) * shafts * (0.28 + uRays * 0.85) * depthK;
  } else {
    col = skyColor(d, true);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky() {
  const geo = new THREE.SphereGeometry(5200, 64, 40);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
