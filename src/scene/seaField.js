import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { terrainHeight, smoothstep } from '../world/terrain.js';

// Swells travel toward +Z (the bay). A small Stokes harmonic narrows the
// crests without folding the surface. The same spectrum drives the swimmer,
// the skiff and the vertex shader, including in unusually stormy passages.
const bands = [
  // heading X/Z, wavelength (m), amplitude (m)
  [0.18, 1, 66, 0.76],
  [-0.54, 1, 37.8, 0.43],
  [0.73, 1, 22.5, 0.26],
  [-0.14, 1, 12.8, 0.145],
  [1, 0.58, 7.5, 0.068],
].map(([x, z, length, amplitude], i) => {
  const k = 2 * Math.PI / length;
  const scale = k / Math.hypot(x, z);
  return { x: x * scale, z: z * scale, w: Math.sqrt(9.81 * k), phase: 1.7 * i, length, amplitude };
});

export function waveHeightAt(x, z) {
  const time = U.uWaveTime.value;
  const depth = -bedAt(x, z);
  const deep = smoothstep(0, 9, depth);
  const chop = 0.32 * U.uChop.value;
  let y = 0;
  for (const b of bands) {
    const s = Math.sin(b.x * x + b.z * z - b.w * time + b.phase);
    y += b.amplitude * (s + chop * (s * s - 0.5));
  }
  const height = U.uWaveHeight.value;
  const swash = Math.sin(z * 0.55 + x * 0.09 - time * 1.38);
  const center = U.uTrembleCenter.value;
  const r = Math.hypot(x - center.x, z - center.y);
  const tremble = U.uTremble.value * 0.22 * Math.sin(r * 1.3 - U.uTime.value * 7) * Math.exp(-r * 0.012);
  return (y * height + tremble) * (0.08 + 0.92 * deep) + swash * (1 - deep) * (0.04 + 0.04 * height);
}

const bounds = [-460, -100, 800, 450];
const w = 512, h = 288;
let field;

function readBed(i) {
  return (field[i] * 256 + field[i + 1]) / 512 - 64;
}

// Match the GPU's bilinear sample, rather than sampling the steep cliffs
// at a different resolution for the player and for the water. All quality
// levels share the same physics; only rendering detail changes.
function bedAt(x, z) {
  const u = (x - bounds[0]) / bounds[2], v = (z - bounds[1]) / bounds[3];
  const edge = Math.min(u, v, 1 - u, 1 - v);
  if (edge <= 0) return -64;
  if (!field) field = bakeField();
  const a = THREE.MathUtils.clamp(u * w - 0.5, 0, w - 1);
  const b = THREE.MathUtils.clamp(v * h - 0.5, 0, h - 1);
  const i = Math.min(w - 2, Math.floor(a)), j = Math.min(h - 2, Math.floor(b));
  const p = 2 * (j * w + i), q = p + 2 * w;
  const lo = THREE.MathUtils.lerp(readBed(p), readBed(p + 2), a - i);
  const hi = THREE.MathUtils.lerp(readBed(q), readBed(q + 2), a - i);
  return THREE.MathUtils.lerp(-64, THREE.MathUtils.lerp(lo, hi, b - j), smoothstep(0, 0.025, edge));
}

// RG8 lets the hardware filter the static height field in both shader
// stages, without requiring linearly filterable float textures. Sample at
// texel centres for a common world-to-texture transform at either quality.
function bakeField() {
  const bytes = new Uint8Array(w * h * 2);
  const [x0, z0, width, height] = bounds;
  for (let j = 0, i = 0; j < h; j++) {
    const z = z0 + (j + 0.5) * height / h;
    for (let k = 0; k < w; k++) {
      const x = x0 + (k + 0.5) * width / w;
      const value = THREE.MathUtils.clamp(Math.round((terrainHeight(x, z) + 64) * 512), 0, 65535);
      bytes[i++] = value >> 8;
      bytes[i++] = value & 255;
    }
  }
  return bytes;
}

export function createBathymetry() {
  if (!field) field = bakeField();
  const tex = new THREE.DataTexture(field, w, h, THREE.RGFormat);
  tex.addEventListener('dispose', () => {
    if (tex.image.data === field) field = undefined;
  });
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export const BATHYMETRY = /* glsl */ `
uniform sampler2D uBathymetry;
float bedAt(vec2 p){
  const vec4 domain = vec4(${bounds.map(x => x.toFixed(1)).join(', ')});
  vec2 uv = (p - domain.xy) / domain.zw;
  vec2 rg = texture2D(uBathymetry, uv).rg;
  float bed = dot(rg, vec2(256.0, 1.0)) * (255.0 / 512.0) - 64.0;
  vec2 edge = min(uv, 1.0 - uv);
  return mix(-64.0, bed, smoothstep(0.0, 0.025, min(edge.x, edge.y)));
}
`;

// Compute elevation & analytic spatial derivatives together. The radial
// mesh filters out bands before their wavelength falls below its spacing.
export const DISPLACEMENT = /* glsl */ `
uniform float uWaveTime, uWaveHeight, uChop, uTremble;
uniform vec2 uTrembleCenter;
vec3 band(vec2 p, float radius, vec4 k, vec2 wave){
  float phase = dot(k.xy, p) - k.z * uWaveTime + k.w;
  float s = sin(phase), q = 0.32 * uChop;
  float fade = 1.0 - smoothstep(2.8 * wave.x, 7.0 * wave.x, radius);
  return vec3(s + q * (s * s - 0.5), k.xy * cos(phase) * (1.0 + 2.0 * q * s)) * (wave.y * fade);
}

vec3 surface(vec2 p, float radius, float deep){
  vec3 wave = vec3(0.0);
  ${bands.map(b => `wave += band(p, radius, vec4(${[b.x, b.z, b.w, b.phase].map(x => x.toFixed(9)).join(', ')}), vec2(${b.length.toFixed(1)}, ${b.amplitude}));`).join('\n  ')}
  wave *= uWaveHeight;
  if (uTremble > 0.001) {
    vec2 v = p - uTrembleCenter;
    float r = length(v), phase = r * 1.3 - uTime * 7.0;
    float tremble = uTremble * 0.22 * exp(-r * 0.012) * (1.0 - smoothstep(48.0, 90.0, radius));
    wave += tremble * vec3(sin(phase), v / max(r, 0.001) * cos(phase) * 1.3);
  }
  vec2 k = vec2(0.09, 0.55);
  float phase = dot(p, k) - uWaveTime * 1.38;
  vec3 swash = vec3(sin(phase), k * cos(phase)) * (0.04 + 0.04 * uWaveHeight);
  return wave * (0.08 + 0.92 * deep) + swash * (1.0 - deep);
}
`;

// One continuous concentric mesh. The eye always has a vertex directly
// beneath it; no topology swaps, skirt seams or snapping of the waves.
export function createSeaGrid(lowPower) {
  const spokes = lowPower ? 128 : 224;
  const rings = lowPower ? 88 : 144;
  const positions = new Float32Array((1 + rings * spokes) * 3);
  const indices = new Uint16Array(spokes * (2 * rings - 1) * 3);
  for (let i = 1, k = 0; i <= rings; i++) {
    const t = i / rings;
    const radius = 50 * t + 260 * t ** 3 + 9000 * t ** 28;
    for (let j = 0; j < spokes; j++) {
      const a = j * Math.PI * 2 / spokes;
      const v = 1 + (i - 1) * spokes + j;
      const next = j + 1 < spokes ? v + 1 : v + 1 - spokes;
      positions[3 * v] = Math.cos(a) * radius;
      positions[3 * v + 2] = Math.sin(a) * radius;
      indices[k++] = i === 1 ? 0 : v - spokes;
      indices[k++] = next;
      indices[k++] = v;
      if (i > 1) {
        indices[k++] = v - spokes;
        indices[k++] = next - spokes;
        indices[k++] = next;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

// Seamless detail atlas: signed slopes (RG), height (B) and bubble edges (A).
// Mip filtering suppresses glittering when the view skims across the surface.
export function createSeaDetail(lowPower) {
  const size = lowPower ? 128 : 256;
  const pixels = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  let seed = 199311;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  for (let n = 4; n <= 64; n *= 2) {
    const points = Float32Array.from({ length: n * n }, random);
    const at = (x, y) => points[(y % n) * n + (x % n)];
    const weight = 2 / n;
    for (let j = 0; j < size; j++) {
      const y = j * n / size, iy = Math.floor(y), dy = smoothstep(0, 1, y - iy);
      for (let i = 0; i < size; i++) {
        const x = i * n / size, ix = Math.floor(x), dx = smoothstep(0, 1, x - ix);
        const lo = THREE.MathUtils.lerp(at(ix, iy), at(ix + 1, iy), dx);
        const hi = THREE.MathUtils.lerp(at(ix, iy + 1), at(ix + 1, iy + 1), dx);
        height[j * size + i] += weight * THREE.MathUtils.lerp(lo, hi, dy);
      }
    }
  }
  const n = 14;
  const cells = Float32Array.from({ length: 2 * n * n }, random);
  const at = (x, y) => height[((y + size) % size) * size + (x + size) % size];
  const encode = s => THREE.MathUtils.clamp(Math.round(128 + s * size * 32), 0, 255);
  for (let y = 0, p = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * n / size, v = y * n / size;
      let a = 10, b = 10;
      for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
        for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
          const idx = 2 * (((j + n) % n) * n + (i + n) % n);
          const ds = (i + cells[idx] - u) ** 2 + (j + cells[idx + 1] - v) ** 2;
          b = Math.min(b, Math.max(a, ds));
          a = Math.min(a, ds);
        }
      }
      pixels[p++] = encode(at(x + 1, y) - at(x - 1, y));
      pixels[p++] = encode(at(x, y + 1) - at(x, y - 1));
      pixels[p++] = Math.round(255 * at(x, y));
      pixels[p++] = Math.round(255 * (1 - smoothstep(0.01, 0.24, Math.sqrt(b) - Math.sqrt(a))));
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = lowPower ? 1 : 2;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
