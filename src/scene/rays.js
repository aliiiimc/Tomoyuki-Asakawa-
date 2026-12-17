import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { createMarineLife } from './marine.js';

// The column of light ("salvation") and the slanting light in the reef.
const vert = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = mat3(modelMatrix) * normal;
  vV = cameraPosition - wp.xyz;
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
  float edge = dot(normalize(vN), normalize(vV));
  float vert = mix(vUv.y, 1.0 - vUv.y, uFlip);
  float fall = smoothstep(0.0, 0.12, vert) * (1.0 - smoothstep(0.36, 1.0, vert));
  float flick = 0.80 + 0.20 * sin(uTime * 0.7 + vUv.x * 37.699) * sin(uTime * 0.43 + vUv.x * 18.85);
  float fade = mix(1.0, smoothstep(0.0, 6.0, length(vV)) * (1.0 - smoothstep(42.0, 98.0, length(vV))), uFlip);
  float a = edge * edge * fall * flick * fade * uAmount;
  gl_FragColor = vec4(uColor, a);
}
`;

function shaft(radiusTop, radiusBottom, height, flip) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 24, 1, true);
  geo.translate(0, height / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uAmount: { value: 0 }, uColor: { value: new THREE.Color() }, uFlip: { value: flip } },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(geo, mat);
}

export function createRays({ lowPower = false } = {}) {
  const group = new THREE.Group();
  const marine = createMarineLife(lowPower);
  const column = shaft(70, 26, 520, 0);
  group.add(column, marine);
  // Fixed locations give parallax instead of shafts following the swimmer.
  const banks = [[-83, -176, 4.7], [-61, -181, 6], [-51, -185, 2.5], [-91, -172, 1.7], [-72, -153, 2.3]];
  const shafts = banks.slice(0, lowPower ? 2 : banks.length).map(([x, z, width]) => {
    const mesh = shaft(width, width * 0.34, 96, 1);
    mesh.position.set(x, -95, z);
    mesh.rotation.z = 0.17;
    mesh.rotation.x = -0.09;
    group.add(mesh);
    return mesh;
  });
  const heading = new THREE.Vector2();
  return {
    group,
    update(camera, mood) {
      const under = U.uUnderwater.value;
      const md = U.uMoonDir.value;
      heading.set(md.x, md.z).normalize();
      column.position.set(camera.position.x + heading.x * 700, 0, camera.position.z + heading.y * 700);
      column.material.uniforms.uAmount.value = (1 - under) * mood.rays * 0.075;
      column.material.uniforms.uColor.value.copy(U.uGlow.value);
      column.visible = under < 1 && mood.rays > 0.01;
      marine.visible = under > 0;
      for (const shaft of shafts) {
        shaft.visible = under > 0;
        shaft.material.uniforms.uAmount.value = under * (0.045 + 0.095 * mood.rays);
        shaft.material.uniforms.uColor.value.setRGB(0.042, 0.17, 0.24);
      }
    },
  };
}
