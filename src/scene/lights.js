import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { crest, GARDEN_POS, terrainHeight } from '../world/terrain.js';

// Additive glowing points. All motion is computed in the vertex shader from seeds.
const glowFrag = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.5, 0.0, d);
  float a = (pow(core, 3.0) * 1.6 + core * 0.35) * vA;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

const HEAD = /* glsl */ `
uniform float uTime, uAmount, uPixelRatio, uUnderwater;
uniform vec3 uAnchor;
attribute vec4 aSeed;
varying float vA;
float size(float s, vec4 mv){ return s * 420.0 * uPixelRatio / max(-mv.z, 0.5); }
`;

const firefliesVert = /* glsl */ `${HEAD}
attribute vec3 aBase;
void main(){
  float t = uTime * (0.25 + aSeed.x * 0.3) + aSeed.y * 40.0;
  vec3 p = aBase + vec3(sin(t) * 3.0 + sin(t * 2.3) * 1.2, 1.5 + sin(t * 1.7) * 1.4 + aSeed.z * 5.0, cos(t * 0.8) * 3.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size(0.9, mv);
  float blink = smoothstep(0.2, 1.0, sin(uTime * (0.8 + aSeed.w * 1.5) + aSeed.w * 30.0));
  vA = uAmount * blink * (1.0 - uUnderwater);
}
`;

const sparksVert = /* glsl */ `${HEAD}
void main(){
  // rise from the water along the path of light, in front of the anchor
  float life = fract(uTime * (0.05 + aSeed.w * 0.06) + aSeed.y);
  vec3 p = uAnchor + vec3((aSeed.x - 0.5) * (60.0 + aSeed.z * 360.0), life * (6.0 + aSeed.z * 22.0), -30.0 - aSeed.z * 320.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(size(0.42 + aSeed.w * 0.5, mv), 9.0 * uPixelRatio);
  vA = uAmount * sin(life * 3.14159) * (1.0 - uUnderwater);
}
`;

const fallingVert = /* glsl */ `${HEAD}
void main(){
  float life = fract(uTime * (0.12 + aSeed.w * 0.1) + aSeed.y);
  vec3 p = uAnchor + vec3((aSeed.x - 0.5) * 360.0, 160.0 + aSeed.z * 120.0, -80.0 - aSeed.z * 420.0);
  p.y = mix(p.y, 0.0, life * life);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size(1.7 + aSeed.w * 1.1, mv);
  vA = uAmount * smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.85, life) * (1.0 - uUnderwater);
}
`;

const fluteVert = /* glsl */ `${HEAD}
attribute float aIndex;
void main(){
  float t = uTime * 0.55 - aIndex * 0.018;
  vec3 p = uAnchor + vec3(sin(t * 1.3) * 26.0 + sin(t * 3.1) * 6.0, 6.0 + sin(t * 2.1) * 4.0 + cos(t * 0.7) * 3.0, cos(t * 0.9) * 22.0);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float k = 1.0 - aIndex / 90.0;
  gl_PointSize = size(0.55 * k + 0.08, mv);
  vA = uAmount * k * k * (1.0 - uUnderwater);
}
`;

// Lanterns: memories on the water. aSeed.w < 0 marks the interactive one (handled via uniforms).
const lanternVert = /* glsl */ `${HEAD}
attribute float aMirror;
uniform vec3 uHeld;
uniform float uHeldA;
attribute float aHeld;
void main(){
  vec3 p;
  float a;
  if (aHeld > 0.5){
    p = uHeld;
    a = uHeldA;
  } else {
    float life = fract(uTime * (0.006 + aSeed.w * 0.004) + aSeed.y);
    p = uAnchor + vec3((aSeed.x - 0.5) * (50.0 + life * 320.0), 0.6, -28.0 - life * 460.0);
    a = uAmount * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.7, life);
  }
  p.y += 0.25 * sin(uTime * 0.9 + aSeed.x * 20.0);
  if (aMirror > 0.5){ p.y = -p.y - 0.4; a *= 0.35; }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size((aMirror > 0.5 ? 1.8 : 1.4) * (aHeld > 0.5 ? 2.6 : 1.0), mv);
  vA = a * (1.0 - uUnderwater);
}
`;

function points({ count, vert, color, attrs = {}, extraUniforms = {}, pixelRatio }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
  for (const [k, [arr, size]] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(arr, size));
  const uniforms = {
    uTime: U.uTime,
    uUnderwater: U.uUnderwater,
    uAmount: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uAnchor: { value: new THREE.Vector3() },
    uColor: { value: new THREE.Color(color) },
    ...extraUniforms,
  };
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: vert,
      fragmentShader: glowFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  p.frustumCulled = false;
  return p;
}

export function createLights(pixelRatio) {
  const group = new THREE.Group();

  // fireflies hover around the pines on the crest AND across the garden meadow
  const FN = 340;
  const base = new Float32Array(FN * 3);
  for (let i = 0; i < FN; i++) {
    if (i < FN * 0.52) {
      const c = crest(0.18 + Math.random() * 0.78);
      base.set([c.x + (Math.random() - 0.5) * 14, c.y, c.z + Math.random() * 16 - 3], i * 3);
    } else {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * 34;
      const x = GARDEN_POS.x + Math.cos(a) * d;
      const z = GARDEN_POS.z + Math.sin(a) * d;
      base.set([x, terrainHeight(x, z) + 0.6, z], i * 3);
    }
  }
  const fireflies = points({ count: FN, vert: firefliesVert, color: '#ffd98a', attrs: { aBase: [base, 3] }, pixelRatio });
  const sparks = points({ count: 700, vert: sparksVert, color: '#fff4dc', pixelRatio });
  const falling = points({ count: 260, vert: fallingVert, color: '#f6f0ff', pixelRatio });
  const idx = new Float32Array(90).map((_, i) => i);
  const flute = points({ count: 90, vert: fluteVert, color: '#fff1cf', attrs: { aIndex: [idx, 1] }, pixelRatio });

  // lanterns, each with a faint reflection; the last pair is the one you can hold
  const LN = 70;
  const mirror = new Float32Array(LN * 2);
  const held = new Float32Array(LN * 2);
  for (let i = 0; i < LN; i++) mirror[LN + i] = 1;
  held[LN - 1] = 1;
  held[2 * LN - 1] = 1;
  const heldPos = { value: new THREE.Vector3() };
  const heldA = { value: 0 };
  const lanterns = points({
    count: LN * 2,
    vert: lanternVert,
    color: '#ffcf8e',
    attrs: { aMirror: [mirror, 1], aHeld: [held, 1] },
    extraUniforms: { uHeld: heldPos, uHeldA: heldA },
    pixelRatio,
  });
  // duplicate seeds so reflections follow their lantern
  const s = lanterns.geometry.attributes.aSeed.array;
  for (let i = 0; i < LN * 4; i++) s[LN * 4 + i] = s[i];

  group.add(fireflies, sparks, falling, flute, lanterns);

  const fluteAnchor = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  return {
    group,
    heldPos,
    heldA,
    update(camera, mood, dt) {
      fireflies.material.uniforms.uAmount.value = mood.fireflies;
      sparks.material.uniforms.uAmount.value = mood.sparks;
      falling.material.uniforms.uAmount.value = mood.falling;
      flute.material.uniforms.uAmount.value = mood.flute;
      lanterns.material.uniforms.uAmount.value = mood.lanterns;
      fireflies.visible = mood.fireflies > 0.01;
      sparks.visible = mood.sparks > 0.01;
      falling.visible = mood.falling > 0.01;
      flute.visible = mood.flute > 0.01;
      lanterns.visible = mood.lanterns > 0.01 || heldA.value > 0.01;

      const anchor = new THREE.Vector3(camera.position.x, 0, camera.position.z);
      sparks.material.uniforms.uAnchor.value.copy(anchor);
      falling.material.uniforms.uAnchor.value.copy(anchor);
      lanterns.material.uniforms.uAnchor.value.copy(anchor);
      // the flute drifts ahead of the camera, lagging gently
      camera.getWorldDirection(tmp);
      tmp.y = 0;
      tmp.normalize();
      const target = anchor.clone().addScaledVector(tmp, 75);
      target.y = Math.max(camera.position.y * 0.4, 4);
      if (fluteAnchor.lengthSq() === 0 || fluteAnchor.distanceTo(target) > 400) fluteAnchor.copy(target);
      else fluteAnchor.lerp(target, Math.min(1, dt * 0.4));
      flute.material.uniforms.uAnchor.value.copy(fluteAnchor);
    },
  };
}
