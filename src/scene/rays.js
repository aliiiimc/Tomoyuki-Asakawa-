import * as THREE from 'three';
import { U } from '../engine/uniforms.js';

// The column of light ("salvation") above water, and shafts from the surface below it.
const vert = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const frag = /* glsl */ `
uniform float uTime, uAmount;
uniform vec3 uColor;
uniform float uFlip;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main(){
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
  float vert = mix(vUv.y, 1.0 - vUv.y, uFlip);
  float fall = smoothstep(0.0, 0.25, vert) * smoothstep(1.0, 0.55, vert);
  float flick = 0.75 + 0.25 * sin(uTime * 0.7 + vUv.x * 40.0) * sin(uTime * 0.43 + vUv.x * 17.0);
  float a = edge * fall * flick * uAmount;
  gl_FragColor = vec4(uColor * a, a);
}
`;

function shaft(radiusTop, radiusBottom, height, flip) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 48, 1, true);
  geo.translate(0, height / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uAmount: { value: 0 }, uColor: { value: new THREE.Color() }, uFlip: { value: flip } },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

export function createRays() {
  const group = new THREE.Group();
  const column = shaft(70, 26, 520, 0);
  group.add(column);
  const under = [];
  for (let i = 0; i < 7; i++) {
    const s = shaft(4 + Math.random() * 6, 1 + Math.random() * 3, 140, 1);
    s.userData.off = new THREE.Vector3((Math.random() - 0.5) * 120, 0, -30 - Math.random() * 150);
    s.rotation.z = (Math.random() - 0.5) * 0.25;
    under.push(s);
    group.add(s);
  }
  return {
    group,
    update(camera, mood) {
      const underwater = U.uUnderwater.value > 0.5;
      // the column stands on the water where the light path meets it
      const md = U.uMoonDir.value;
      const h = new THREE.Vector2(md.x, md.z).normalize();
      column.position.set(camera.position.x + h.x * 700, 0, camera.position.z + h.y * 700);
      column.material.uniforms.uAmount.value = underwater ? 0 : mood.rays * 0.22;
      column.material.uniforms.uColor.value.copy(U.uGlow.value);
      column.visible = !underwater && mood.rays > 0.01;
      for (const s of under) {
        s.position.set(camera.position.x + s.userData.off.x, -140, camera.position.z + s.userData.off.z);
        s.material.uniforms.uAmount.value = underwater ? mood.rays * 0.12 : 0;
        s.material.uniforms.uColor.value.copy(U.uFogColor.value).multiplyScalar(2.2).addScalar(0.05);
        s.visible = underwater && mood.rays > 0.01;
      }
    },
  };
}
