import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { HOUSE_POS, HOUSE_FLOOR_Y } from '../world/terrain.js';

// Rain: line segments wrapped in a box that follows the camera, excluded from inside the coastal house.
const rainVert = /* glsl */ `
uniform float uTime, uWind, uRain;
uniform vec3 uBoxCenter, uHousePos;
attribute vec4 aSeed; // xyz in [0,1], w = end flag
varying float vA;
void main(){
  vec3 box = vec3(140., 70., 140.);
  float speed = 32.0 + aSeed.x * 10.0;
  vec3 p = aSeed.xyz * box;
  p.y = mod(p.y - uTime * speed, box.y);
  p.x = mod(p.x + uTime * uWind * 9.0 - uBoxCenter.x, box.x);
  p.z = mod(p.z - uBoxCenter.z, box.z);
  p += uBoxCenter - box * 0.5;
  vec3 vel = normalize(vec3(uWind * 0.35, -1.0, 0.05));
  p += vel * aSeed.w * (0.9 + uRain * 0.9);
  // Keep rain outside the house roof/interior
  float inHouse = step(length(p.xz - uHousePos.xz), 4.8) * step(p.y, uHousePos.y + 4.4) * step(uHousePos.y - 0.5, p.y);
  vA = uRain * (0.25 + 0.5 * aSeed.y) * step(0.0, p.y) * (1.0 - inHouse);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const rainFrag = /* glsl */ `
uniform vec3 uGlow;
varying float vA;
void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(uGlow * 0.55, vA * 0.55); }
`;

// Snow (also marine snow underwater): soft points.
const snowVert = /* glsl */ `
uniform float uTime, uWind, uSnow, uSnowSpeed, uPixelRatio, uUnderwater;
uniform vec3 uBoxCenter, uHousePos;
attribute vec4 aSeed;
varying float vA;
void main(){
  vec3 box = vec3(120., 60., 120.);
  vec3 p = aSeed.xyz * box;
  float fall = uTime * (1.4 + aSeed.w * 1.2) * uSnowSpeed;
  p.y = mod(p.y - fall - uBoxCenter.y, box.y);
  p.x = mod(p.x + sin(uTime * 0.4 + aSeed.w * 20.) * 2.0 + uTime * uWind * 2.0 - uBoxCenter.x, box.x);
  p.z = mod(p.z + cos(uTime * 0.3 + aSeed.x * 20.) * 2.0 - uBoxCenter.z, box.z);
  p += uBoxCenter - box * 0.5;
  float inHouse = step(length(p.xz - uHousePos.xz), 4.8) * step(p.y, uHousePos.y + 4.4) * step(uHousePos.y - 0.5, p.y);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (0.18 + aSeed.w * 0.3) * 420.0 * uPixelRatio / max(-mv.z, 0.5);
  // Marine snow should read as suspended silt, not bokeh covering the reef.
  gl_PointSize = mix(gl_PointSize, min(gl_PointSize * 0.52, 4.5 * uPixelRatio), uUnderwater);
  vA = uSnow * (1.0 - smoothstep(20.0, 110.0, -mv.z)) * smoothstep(0.5, 3.0, -mv.z) * (1.0 - inHouse);
}
`;
const snowFrag = /* glsl */ `
uniform vec3 uGlow, uFogColor;
uniform float uUnderwater;
varying float vA;
void main(){
  if (vA < 0.01) discard;
  float d = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA;
  vec3 c = mix(uGlow * 1.1, uFogColor * 2.2 + 0.08, uUnderwater);
  gl_FragColor = vec4(c, a * 0.85);
}
`;

export function createWeather(pixelRatio) {
  const group = new THREE.Group();
  const boxCenter = { value: new THREE.Vector3() };

  const N = 6000;
  const seeds = new Float32Array(N * 2 * 4);
  for (let i = 0; i < N; i++) {
    const x = Math.random(), y = Math.random(), z = Math.random();
    seeds.set([x, y, z, 0, x, y, z, 1], i * 8);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 2 * 3), 3));
  rg.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
  const housePos = { value: new THREE.Vector3(HOUSE_POS.x, HOUSE_FLOOR_Y, HOUSE_POS.z) };
  const rain = new THREE.LineSegments(
    rg,
    new THREE.ShaderMaterial({
      uniforms: { ...U, uBoxCenter: boxCenter, uHousePos: housePos },
      vertexShader: rainVert,
      fragmentShader: rainFrag,
      transparent: true,
      depthWrite: false,
    })
  );
  rain.frustumCulled = false;
  group.add(rain);

  const M = 5000;
  const sseeds = new Float32Array(M * 4);
  for (let i = 0; i < M * 4; i++) sseeds[i] = Math.random();
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(M * 3), 3));
  sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(sseeds, 4));
  const snowSpeed = { value: 1 };
  const snow = new THREE.Points(
    sg,
    new THREE.ShaderMaterial({
      uniforms: { ...U, uBoxCenter: boxCenter, uHousePos: housePos, uSnowSpeed: snowSpeed, uPixelRatio: { value: pixelRatio } },
      vertexShader: snowVert,
      fragmentShader: snowFrag,
      transparent: true,
      depthWrite: false,
    })
  );
  snow.frustumCulled = false;
  group.add(snow);

  return {
    group,
    update(camera, mood) {
      boxCenter.value.copy(camera.position);
      snowSpeed.value = mood.snowSpeed;
      rain.visible = mood.rain > 0.01 && U.uUnderwater.value < 0.5;
      snow.visible = mood.snow > 0.01;
    },
  };
}
