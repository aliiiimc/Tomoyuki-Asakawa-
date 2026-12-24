import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { terrainHeight, smoothstep } from '../world/terrain.js';
import { STILL, stillness } from '../world/lagoon.js';

// Swells travel toward +Z (the bay). A small Stokes harmonic narrows the
// crests without folding the surface. The same spectrum drives the swimmer,
// the skiff and the vertex shader, including in unusually stormy passages.
const bands = [
  // heading X/Z, wavelength (m), amplitude (m)
  // Close neighbours in length and heading beat against each other, which is
  // what makes a real sea arrive in sets instead of in a regular corrugation.
  [0.18, 1, 71, 0.62],
  [-0.09, 1, 57, 0.40],
  [-0.54, 1, 37.8, 0.36],
  [0.73, 1, 23.5, 0.23],
  [-0.31, 1, 16.4, 0.145],
  [0.22, 1, 10.9, 0.100],
  [1, 0.58, 7.5, 0.060],
  [-0.77, 1, 5.1, 0.038],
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
  return ((y * height + tremble) * (0.08 + 0.92 * deep) + swash * (1 - deep) * (0.04 + 0.04 * height)) * (1 - 0.9 * stillness(x, z));
}

export const bounds = [-460, -100, 800, 450];
export const w = 512, h = 288;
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
${STILL}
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
  return (wave * (0.08 + 0.92 * deep) + swash * (1.0 - deep)) * (1.0 - 0.9 * stillAt(p));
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

// Seamless detail atlas: signed slopes (RG), height (B) and foam (A).
// The slopes are a real, tileable spectrum: some fifty short waves with whole
// numbers of cycles, fanned around the wind. Interpolated value noise has no
// direction, and reads as hammered metal instead of water.
export function createSeaDetail(lowPower) {
  const size = lowPower ? 128 : 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 199311;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const height = new Float32Array(size * size);
  const dx = new Float32Array(size * size), dy = new Float32Array(size * size);
  const tau = Math.PI * 2;
  const table = Float32Array.from({ length: size }, (_, i) => Math.sin(tau * i / size));
  const quarter = size / 4;
  for (let n = 0; n < (lowPower ? 34 : 54); n++) {
    const k = 2.2 * Math.pow(lowPower ? 11 : 17, random());
    const angle = Math.PI / 2 + (random() + random() + random() - 1.5) * 1.75;
    const kx = Math.round(k * Math.cos(angle)), ky = Math.round(k * Math.sin(angle));
    const len = Math.hypot(kx, ky);
    if (!len) continue;
    const slope = 1 / Math.pow(len, 0.32), amp = slope / len;
    const phase = Math.floor(random() * size);
    for (let y = 0, p = 0; y < size; y++) {
      let i = (phase + ky * y) % size;
      if (i < 0) i += size;
      for (let x = 0; x < size; x++, p++) {
        const s = table[i], c = table[(i + quarter) % size];
        // A touch of second harmonic: narrow crests, wide troughs.
        const g = slope * c * (1 + 0.75 * s);
        height[p] += amp * (s + 0.375 * s * s);
        dx[p] += g * kx / len;
        dy[p] += g * ky / len;
        i += kx;
        if (i >= size) i -= size;
        else if (i < 0) i += size;
      }
    }
  }
  const deviation = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  const mean = height.reduce((s, v) => s + v, 0) / height.length;
  for (let i = 0; i < height.length; i++) height[i] -= mean;
  const slopeScale = 128 / (3.2 * Math.hypot(deviation(dx), deviation(dy)) / Math.SQRT2);
  const heightScale = 128 / (3.0 * deviation(height));

  // Foam: rafts of bubbles of three sizes, open where the rafts drift apart.
  const cells = [7, 15, 31].map((n) => [n, Float32Array.from({ length: 3 * n * n }, random)]);
  const foam = (u, v) => {
    let sum = 0;
    cells.forEach(([n, pts], level) => {
      const x = u * n, y = v * n;
      let a = 9, b = 9, raft = 0;
      for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
        for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
          const q = 3 * (((j + n) % n) * n + (i + n) % n);
          const d = Math.hypot(i + pts[q] - x, j + pts[q + 1] - y);
          if (d < a) { b = a; a = d; raft = pts[q + 2]; } else if (d < b) b = d;
        }
      }
      const rim = 1 - smoothstep(0.02, 0.34, b - a);
      sum += [0.42, 0.34, 0.24][level] * (rim * 0.72 + 0.42 * raft * (1 - a));
    });
    return sum;
  };
  const byte = (v) => THREE.MathUtils.clamp(Math.round(v), 0, 255);
  for (let y = 0, i = 0, p = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      pixels[p++] = byte(128 + dx[i] * slopeScale);
      pixels[p++] = byte(128 + dy[i] * slopeScale);
      pixels[p++] = byte(128 + height[i] * heightScale);
      pixels[p++] = byte(255 * foam(x / size, y / size) * 1.25);
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = lowPower ? 2 : 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
