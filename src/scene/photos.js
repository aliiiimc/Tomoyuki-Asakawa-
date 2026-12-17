import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';

// "Prussian Blue": photographs no one will look for again, sinking into the deep.
// In "Yurameki" they rise back up, tinted with the colours of the pieces before.
const vert = /* glsl */ `
uniform float uTime, uRise, uAmount, uExplore;
uniform vec3 uAnchor;
attribute vec4 aSeed;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
varying float vA;
mat3 rot(vec3 a){
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
  return mat3(cy*cz, cy*sz, -sy, sx*sy*cz - cx*sz, sx*sy*sz + cx*cz, sx*cy, cx*sy*cz + sx*sz, cx*sy*sz - sx*cz, cx*cy);
}
void main(){
  vec3 box = vec3(110., 120., 150.);
  float dir = mix(-1.0, 1.0, uRise);
  float speed = (1.6 + aSeed.w * 2.2) * dir;
  vec3 p = aSeed.xyz * box;
  p.y = mod(p.y + uTime * speed - uAnchor.y, box.y);
  p.x = mod(p.x - uAnchor.x, box.x);
  p.z = mod(p.z - uAnchor.z, box.z);
  p += uAnchor - box * 0.5;
  float under = smoothstep(1.0, 8.0, -p.y);
  float distanceToEye = length(p - cameraPosition);
  float fade = smoothstep(2.0 + 3.0 * uExplore, 6.0 + 5.0 * uExplore, distanceToEye);
  fade *= 1.0 - smoothstep(40.0, 55.0, distanceToEye);
  vec3 ang = vec3(uTime * 0.11 * (aSeed.x - 0.5) + aSeed.y * 6.0, uTime * 0.07 * (aSeed.z - 0.5) + aSeed.w * 6.0, sin(uTime * 0.3 + aSeed.x * 10.0) * 0.4);
  vec3 lp = vec3(position.x * 1.0, position.y * 1.22, 0.0) * (3.6 + aSeed.w * 2.6) * mix(1.0, 0.25, uExplore);
  vec3 wp = p + rot(ang) * lp;
  vUv = uv;
  vWorld = wp;
  vSeed = aSeed;
  vA = uAmount * under * fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
uniform float uRise;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
varying float vA;

float blob(vec2 p, vec2 c, vec2 r){ vec2 d = (p - c) / r; return smoothstep(1.0, 0.35, length(d)); }

void main(){
  if (vA < 0.01) discard;
  vec2 uv = vUv;
  float border = step(0.06, uv.x) * step(uv.x, 0.94) * step(0.06, uv.y) * step(uv.y, 0.84);
  // a faded scene: horizon, sky, 1–3 blurred people
  vec2 p = (uv - vec2(0.06)) / vec2(0.88, 0.78);
  float hz = 0.35 + vSeed.x * 0.3;
  vec3 skyc = mix(vec3(0.82, 0.78, 0.68), vec3(0.62, 0.66, 0.68), vSeed.y);
  vec3 grd = mix(vec3(0.45, 0.4, 0.33), vec3(0.3, 0.33, 0.32), vSeed.z);
  vec3 img = mix(grd, skyc, smoothstep(hz - 0.05, hz + 0.05, p.y));
  float n = floor(vSeed.w * 3.0) + 1.0;
  float people = 0.0;
  for (int i = 0; i < 3; i++){
    if (float(i) >= n) break;
    float fi = float(i);
    float x = 0.25 + 0.5 * fract(vSeed.x * 7.13 + fi * 0.37);
    float h = 0.35 + 0.25 * fract(vSeed.y * 3.7 + fi * 0.53);
    people = max(people, blob(p, vec2(x, hz - 0.12 + h * 0.5), vec2(0.07, h * 0.42)));
    people = max(people, blob(p, vec2(x, hz - 0.1 + h * 1.02), vec2(0.045, 0.05)));
  }
  img = mix(img, vec3(0.2, 0.18, 0.16), people * 0.75);
  img = mix(img, vec3(dot(img, vec3(0.33))), 0.4) * (0.75 + 0.25 * vnoise(p * 30.0));
  vec3 paper = vec3(0.86, 0.84, 0.78);
  vec3 col = mix(paper, img, border);

  // rising: tinted by the colours of the earlier pieces
  vec3 tints[4];
  tints[0] = vec3(1.0, 0.78, 0.45);  // gold (Sazameki)
  tints[1] = vec3(0.62, 0.68, 0.78); // cold (Michi)
  tints[2] = vec3(0.7, 0.7, 0.72);   // rain (Tayutai)
  tints[3] = vec3(0.95, 0.9, 0.78);  // spring (Izanai)
  vec3 tint = tints[int(floor(vSeed.z * 3.99))];
  col *= mix(vec3(1.0), tint * 1.25, uRise);

  // lit faintly from above
  float lightAmt = 0.35 + 0.65 * exp(-max(-vWorld.y, 0.0) * 0.02);
  col *= (0.22 + uFogColor * 2.4) * lightAmt + uRise * 0.25;
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, vA);
}
`;

export function createPhotos() {
  const N = 520;
  const geo = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(1, 1);
  geo.index = plane.index;
  geo.setAttribute('position', plane.attributes.position);
  geo.setAttribute('uv', plane.attributes.uv);
  const seeds = new Float32Array(N * 4);
  let seed = 1993;
  for (let i = 0; i < seeds.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    seeds[i] = seed / 4294967296;
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = N;
  const uniforms = { ...U, uRise: { value: 0 }, uAmount: { value: 0 }, uExplore: { value: 0 }, uAnchor: { value: new THREE.Vector3() } };
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    })
  );
  mesh.frustumCulled = false;
  return {
    mesh,
    update(camera, mood, explore = false) {
      // Keep the original photographic sequence in Cinema. In Explore,
      // leave room for the reef and shoals, even in Prussian Blue.
      geo.instanceCount = explore ? 88 : N;
      uniforms.uExplore.value = explore ? 1 : 0;
      const dive = THREE.MathUtils.smoothstep(U.uDepth.value, 5, 19);
      const amount = explore ? Math.max(0.35 * dive, mood.photos * 0.62) : Math.max(0.72 * dive, mood.photos);
      uniforms.uAmount.value = amount * U.uUnderwater.value;
      uniforms.uRise.value = mood.photosRise;
      uniforms.uAnchor.value.copy(camera.position);
      mesh.visible = uniforms.uAmount.value > 0.01;
    },
  };
}
