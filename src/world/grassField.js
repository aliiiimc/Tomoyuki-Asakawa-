import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND, MEADOW } from '../gl/chunks.js';
import { BATHYMETRY, createBathymetry, bounds, w, h } from '../scene/seaField.js';
import { createBiomeMap, terrainHeight } from './terrain.js';

// A meadow that is always around the eye and nowhere else. Tufts live on a
// lattice that wraps like a tiled floor: walking never spawns or moves one.
// The vertex shader plants each on the relief and asks the biome map whether
// anything grows there, so paths, sand and rock stay clear by themselves.
const vert = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${WIND}
${MEADOW}
${BATHYMETRY}
uniform sampler2D uBiomeMap;
uniform vec3 uEye;
uniform float uBox, uTall;
attribute vec4 aSeed;
varying vec3 vWorld, vNormal, vTone;
varying float vH, vFade;
void main(){
  vec2 root = mod(aSeed.xy * uBox - uEye.xz + 0.5 * uBox, uBox) - 0.5 * uBox;
  float away = length(root) / uBox;
  root += uEye.xz;
  vec4 bio = texture2D(uBiomeMap, (root - vec2(${bounds[0].toFixed(1)}, ${bounds[1].toFixed(1)})) / vec2(${bounds[2].toFixed(1)}, ${bounds[3].toFixed(1)}));
  float grow = bio.g * (1.0 - smoothstep(0.10, 0.55, bio.a));
  float edge = 1.0 - smoothstep(0.30, 0.49, away);
  float ground = bedAt(root);
  if (aSeed.w > grow * 1.25 - 0.12 || edge < 0.02 || ground < 0.14) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  float clump = vnoise(root * 0.29 + 9.0) * 0.65 + vnoise(root * 0.071) * 0.35;
  float tall = uTall * (0.52 + 0.92 * clump) * (0.74 + 0.52 * fract(aSeed.w * 71.3)) * edge * smoothstep(0.0, 0.5, grow) * (1.0 - 0.34 * uSnow);
  // For an eye among the flowers, the near grass is only as tall as clover:
  // a lens in the turf should see the meadow, not three blades.
  float crouch = 1.0 - smoothstep(0.7, 1.55, abs(uEye.y - ground));
  tall *= mix(1.0, 0.20 + 0.80 * smoothstep(1.0, 9.0, length(root - uEye.xz)), crouch);
  float a = aSeed.z * 6.2831853, c = cos(a), s = sin(a);
  float y = position.y;
  vec3 local = vec3(position.x * c - position.z * s, 0.0, position.x * s + position.z * c);
  vec2 lean = local.xz * (0.24 + 0.76 * y);

  vec2 wind = windAt(root);
  vec2 push = vec2(0.86, 0.42) * (0.10 + 1.02 * wind.x) + vec2(0.13, -0.16) * wind.y;
  // The walker parts the grass.
  vec2 off = root - uEye.xz;
  float step1 = 1.0 - smoothstep(0.15, 0.95, length(off));
  step1 *= step(abs(uEye.y - 1.7 - ground), 1.1);
  push += normalize(off + 1e-3) * step1 * 1.5;
  float bend = clamp(length(push), 0.0, 1.45);
  vec2 way = push / max(length(push), 1e-3);
  // Bend on an arc: tips come down as they go over, blades never stretch.
  float th = bend * y;
  vec3 p = vec3(root.x, ground - 0.05, root.y);
  p.xz += lean * (0.7 + 0.5 * tall) + way * tall * y * sin(th) * 0.92;
  p.y += tall * y * cos(th * 0.82);

  vWorld = p;
  vH = y;
  vFade = edge;
  vec3 face = normalize(vec3(-s, 0.0, c) + vec3(way.x, 0.0, way.y) * 0.4);
  vNormal = normalize(vec3(0.0, 1.0, 0.0) + face * 0.46 + vec3(way.x, 0.0, way.y) * bend * 0.35);
  vTone = meadowTone(root) * (0.82 + 0.36 * fract(aSeed.w * 37.7));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const frag = /* glsl */ `
#define SHADOW_TAPS 4
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
varying vec3 vWorld, vNormal, vTone;
varying float vH, vFade;
void main(){
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);
  vec3 albedo = vTone * mix(vec3(0.52, 0.60, 0.55), vec3(1.72, 1.62, 1.30), smoothstep(0.0, 1.0, vH));
  albedo = mix(vTone, albedo, 0.35 + 0.65 * vFade);
  albedo = mix(albedo, vec3(0.84, 0.88, 0.94), uSnow * smoothstep(0.15, 0.95, vH) * 0.82);
  vec3 col = painterlyLight(albedo, n, V, 0.72, 0.85 * vH * (0.35 + 0.65 * vFade), 0.40 + 0.60 * vH);
  gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
}
`;

// Five blades of five vertices, fanned out from one root.
function tuft(blades) {
  const pos = [], index = [];
  for (let i = 0; i < blades; i++) {
    const a = i * 2.39996, r = 0.06 + 0.17 * Math.sqrt(i / blades), high = 1 - 0.30 * ((i * 0.618) % 1);
    const cx = Math.cos(a), cz = Math.sin(a), k = pos.length / 3;
    const pt = (side, y, out) => pos.push(cx * out - cz * side, y * high, cz * out + cx * side);
    const wide = 0.0165;
    pt(-wide, 0, r); pt(wide, 0, r);
    pt(-wide * 0.82, 0.5, r * 1.18); pt(wide * 0.82, 0.5, r * 1.18);
    pt(0, 1, r * 1.62);
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
  }
  return [pos, index];
}

export function createGrassField({ lowPower = false } = {}) {
  const group = new THREE.Group();
  group.name = 'Michi · living meadow';
  const bed = createBathymetry();
  const biome = new THREE.DataTexture(createBiomeMap(bounds, w, h), w, h);
  biome.minFilter = biome.magFilter = THREE.LinearFilter;
  biome.needsUpdate = true;
  let seed = 5050;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  // [side of the tile in metres, tufts, blades, height]
  const shells = lowPower ? [[30, 7000, 4, 0.40]] : [[24, 17000, 6, 0.40], [74, 34000, 5, 0.46]];
  const meshes = shells.map(([box, count, blades, tall]) => {
    const [pos, index] = tuft(blades);
    // Far tufts are broader, so they stay thicker than a pixel.
    if (box > 40) for (let i = 0; i < pos.length; i++) if (i % 3 !== 1) pos[i] *= 1.9;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    const side = Math.ceil(Math.sqrt(count)), seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      // Jittered lattice in shuffled order: dropping instances thins evenly.
      const k = (i * 7919) % (side * side), x = k % side, z = Math.floor(k / side);
      seeds.set([(x + random()) / side, (z + random()) / side, random(), random()], i * 4);
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = count;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, uBathymetry: { value: bed }, uBiomeMap: { value: biome }, uBox: { value: box }, uTall: { value: tall } },
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
    }));
    mesh.frustumCulled = false;
    mesh.userData.count = count;
    group.add(mesh);
    return mesh;
  });
  return {
    group,
    // 1 = everything; the frame-rate governor lowers it on slow machines.
    setDensity(k) { for (const m of meshes) m.geometry.instanceCount = Math.floor(m.userData.count * k); },
    update(eye) {
      const above = eye.y - Math.max(0, terrainHeight(eye.x, eye.z));
      const inland = eye.x > -330 && eye.x < 250 && eye.z > -60 && eye.z < 290;
      group.visible = inland && above < 34 && U.uUnderwater.value < 1;
      // Nothing of the fine shell is within reach of an aerial shot.
      if (meshes[1]) meshes[0].visible = above < 9;
    },
  };
}
