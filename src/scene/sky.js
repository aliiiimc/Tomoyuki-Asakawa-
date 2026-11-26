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
    // inside the water column
    float up = smoothstep(-0.7, 0.95, d.y);
    float depthK = exp(-uDepth * 0.011);
    col = mix(uFogColor * 0.06, uFogColor * 1.25, up) * depthK;
    // shafts from the surface
    vec2 a = d.xz / max(d.y + 1.2, 0.2);
    float sh = pow(vnoise(vec2(atan(d.x, d.z) * 9.0, uTime * 0.12)), 3.0);
    col += uFogColor * sh * uRays * 0.9 * smoothstep(-0.2, 0.9, d.y) * depthK;
  } else {
    col = skyColor(d, true);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky() {
  const geo = new THREE.SphereGeometry(5000, 64, 40);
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
  return mesh; // caller keeps it centred on the camera each frame
}
