import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

/**
 * The dark that gathers where a thing meets the ground. Each patch is a small
 * sheet draped over the relief: [x, z, half length, half width, turn, depth].
 */
export function contactShadows(places) {
  const N = 6, pos = [], at = [], idx = [];
  for (const [x, z, a, b, turn, k] of places) {
    const first = pos.length / 3, c = Math.cos(turn), s = Math.sin(turn);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = 2 * i / N - 1, v = 2 * j / N - 1, px = x + u * a * c + v * b * s, pz = z - u * a * s + v * b * c;
      pos.push(px, terrainHeight(px, pz) + 0.012, pz);
      at.push(u, v, k);
      if (i < N && j < N) { const q = first + j * (N + 1) + i; idx.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      attribute vec3 aAt;
      varying vec3 vAt;
      varying float vFar;
      void main(){
        vAt = aAt;
        vFar = distance(cameraPosition, position);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vAt;
      varying float vFar;
      void main(){
        float r = 1.0 - min(1.0, dot(vAt.xy, vAt.xy));
        gl_FragColor = vec4(vec3(0.004, 0.007, 0.010), vAt.z * r * r * (1.0 - smoothstep(30.0, 70.0, vFar)));
      }`,
  }));
  mesh.name = 'Water garden · contact shadows';
  mesh.renderOrder = -1;
  return mesh;
}
