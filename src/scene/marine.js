import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { COMMON_UNIFORMS, SKY, NOISE, FOG } from '../gl/chunks.js';

// Shoals occupy fixed channels, not a box attached to the viewer. Fish
// circulate on small ellipses; tangent vectors orient the curved bodies.
// [centreX, centreY, centreZ, radiusX, radiusZ, angular velocity]
const shoals = [
  [-70, -20.5, -166, 12.5, 5.5, 0.102],
  [-69, -12.7, -177, 11, 8, -0.085],
  [-70, -46, -157, 11, 7, -0.081],
  [-137, -3.3, -21, 7, 3.6, 0.123],
];

const fishVert = /* glsl */ `
uniform float uTime;
attribute vec3 aCentre;
attribute vec3 aOrbit;
attribute vec4 aSeed;
varying vec3 vWorld;
varying vec3 vLocal;
varying float vShine;
void main(){
  float phase = uTime * aOrbit.z + aSeed.x;
  float swim = uTime * 5.6 + aSeed.z * 23.0;
  vec2 ring = vec2(sin(phase), cos(phase));
  vec2 forward = normalize(vec2(ring.y, -ring.x) * aOrbit.xy * sign(aOrbit.z));
  vec2 across = vec2(-forward.y, forward.x);
  vec3 p = aCentre;
  p.xz += aOrbit.xy * ring;
  p.y += 0.23 * sin(phase * 3.0 + aSeed.y * 2.2) + 0.045 * sin(swim);
  float tail = 1.0 - smoothstep(-0.65, 0.27, position.x);
  float sway = tail * sin(swim + position.x * 4.2);
  p.xz += (forward * position.x + across * (position.z + 0.10 * sway)) * aSeed.w;
  p.y += aSeed.w * position.y;
  vWorld = p;
  vLocal = position;
  vShine = 0.55 + 0.45 * sin(swim * 0.5 + aSeed.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const fishFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld;
varying vec3 vLocal;
varying float vShine;
void main(){
  // A silvery flank, dark dorsal line and translucent-looking forked fins.
  float back = smoothstep(-0.07, 0.13, vLocal.y);
  float stripe = 1.0 - smoothstep(0.0, 0.04, abs(vLocal.y - 0.008));
  vec3 col = mix(vec3(0.27, 0.50, 0.56), vec3(0.009, 0.041, 0.068), back);
  col += vec3(0.18, 0.37, 0.39) * stripe * vShine;
  col *= mix(0.37, 1.0, smoothstep(-0.43, -0.30, vLocal.x));
  float eye = 1.0 - smoothstep(0.017, 0.025, length(vLocal.xy - vec2(0.32, 0.033)));
  col *= (1.0 - 0.95 * eye) * (0.54 + 0.23 * vShine) * exp(vWorld.y * 0.018);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;

function fishSchool(lowPower, random) {
  const vertices = [], indices = [];
  // A tapered spindle with a forked tail and small paired pectoral fins.
  const body = [[-0.4, 0.02], [-0.23, 0.07], [0, 0.132], [0.2, 0.121], [0.34, 0.085], [0.43, 0]];
  for (const [x, radius] of body) {
    for (let j = 0; j < 8; j++) {
      const a = Math.PI * j / 4;
      vertices.push(x, Math.cos(a) * radius, Math.sin(a) * radius * 0.5);
      if (x < 0.43) {
        const i = vertices.length / 3 - 1, next = j === 7 ? i - 7 : i + 1;
        indices.push(i, i + 8, next, next, i + 8, next + 8);
      }
    }
  }
  const fin = (...points) => {
    const i = vertices.length / 3;
    vertices.push(...points);
    indices.push(i, i + 1, i + 2);
  };
  for (const s of [-1, 1]) {
    fin(-0.35, 0, 0, -0.59, s * 0.139, 0, -0.49, 0, 0);
    fin(0.11, 0, s * 0.05, 0.13, -0.052, s * 0.04, -0.04, -0.072, s * 0.145);
  }
  fin(-0.16, 0.086, 0, -0.09, 0.197, 0, 0.084, 0.106, 0);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  const centres = [], orbits = [], seeds = [];
  for (const [x, y, z, rx, rz, speed] of shoals) {
    for (let i = 0; i < (lowPower ? 12 : 24); i++) {
      const side = random() - 0.5;
      centres.push(x, y + side * 2.1, z);
      orbits.push(rx + random() * 2, rz + (random() - 0.5) * 2.4, speed);
      seeds.push((random() - 0.5) * 1.22, side, random(), 0.55 + 0.50 * random());
    }
  }
  geo.instanceCount = centres.length / 3;
  geo.setAttribute('aCentre', new THREE.InstancedBufferAttribute(new Float32Array(centres), 3));
  geo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(new Float32Array(orbits), 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: fishVert,
    fragmentShader: fishFrag,
  }));
  mesh.name = 'Tide • silver shoals';
  mesh.frustumCulled = false;
  return mesh;
}

function plankton(lowPower, random) {
  const geo = new THREE.BufferGeometry();
  const positions = Float32Array.from({ length: 3 * (lowPower ? 450 : 1280) }, random);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { ...U },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uUnderwater, uSnow;
      varying float vAlpha;
      void main(){
        vec3 p = position * 46.0 + vec3(sin(uTime * 0.15 + position.z * 21.0), uTime * 0.058, uTime * 0.09);
        p = mod(p - cameraPosition, 46.0) - 23.0;
        float dist = length(p);
        float fade = smoothstep(0.55, 3.0, dist) * (1.0 - smoothstep(14.0, 23.0, dist));
        vAlpha = fade * uUnderwater * (1.0 - uSnow) * (0.25 + 0.2 * sin(uTime + position.y * 62.0));
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
        gl_PointSize = clamp((7.0 + position.x * 16.0) / max(1.0, dist), 1.0, 5.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main(){
        float disc = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(0.48, 0.88, 0.95, disc * vAlpha);
      }`,
  }));
  points.name = 'Tide • drifting plankton';
  points.frustumCulled = false;
  return points;
}

export function createMarineLife(lowPower) {
  let seed = 73;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const group = new THREE.Group();
  group.name = 'Tide • life below the surface';
  group.add(fishSchool(lowPower, random), plankton(lowPower, random));
  return group;
}
