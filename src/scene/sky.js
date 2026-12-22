import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';

const vert = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 col = vec3(0.0);
  if (uUnderwater < 1.0) col = skyColor(d, true);
  // The sky is a smooth ramp over half the screen: break up 8-bit banding.
  col *= 1.0 + (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.018;
  if (uUnderwater > 0.0) col = mix(col, seaScatter(d), uUnderwater);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky() {
  // A cube is sufficient: the ray direction is normalized per pixel. Draw
  // after opaque geometry so the sky shader can skip occluded fragments.
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.BackSide,
    depthWrite: false,
  }));
  mesh.name = 'Tide • sky and water column';
  mesh.renderOrder = 1000;
  mesh.frustumCulled = false;
  return mesh;
}
