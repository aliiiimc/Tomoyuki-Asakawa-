// Sculpts the far ranges and writes src/data/ranges.js.
//
//   node tools/bake-mountains.mjs [--preview heights.f32]
//
// The land is raised slowly while rivers cut into it (the implicit stream-power
// law of Braun and Willett, 2013), and slopes too steep for their rock slide.
// Ridges, spurs and branching valleys come out of that by themselves; noise
// alone never draws them. It takes about a minute, which is why the result
// ships with the site instead of being computed by it.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { RANGES } from '../src/world/ranges.js';

const { R0, R1, PEAK, FUJI, STEP, width: W, height: H } = RANGES;
const HALF = 10200; // half the side of the simulated square, in metres

// ---------------------------------------------------------------- noise
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t;
}
function fbm(x, y, octaves = 4) {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y); total += amp;
    [x, y] = [1.6 * x - 1.2 * y + 17.3, 1.2 * x + 1.6 * y + 9.1];
    amp *= 0.5;
  }
  return sum / total;
}
let seed = 1993;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

// ---------------------------------------------------------------- where the land rises
const fujiA = (FUJI.azimuth * Math.PI) / 180;
const fuji = [FUJI.distance * Math.sin(fujiA), -FUJI.distance * Math.cos(fujiA)];

function uplift(x, y) {
  const r = Math.hypot(x, y), az = (Math.atan2(x, -y) * 180) / Math.PI;
  const wx = (fbm(x * 0.00036 + 3, y * 0.00036) - 0.5) * 1900, wy = (fbm(x * 0.00036 + 40, y * 0.00036 + 7) - 0.5) * 1900;
  const q = Math.hypot(x + wx, y + wy);
  // The ranges part at the bearing of the moon and leave the horizon open.
  const side = smooth(36, 74, Math.abs(az + 3));
  const bell = (c, w) => Math.exp(-(((q - c) / w) ** 2));
  const crest = 0.30 + 1.15 * smooth(0.22, 0.80, 0.7 * noise(x * 0.00058 + 11, y * 0.00058 + 5) + 0.3 * noise(x * 0.0015 + 3, y * 0.0015 + 8));
  const main = side * bell(5050, 1400) * crest;
  const back = smooth(44, 84, Math.abs(az + 3)) * bell(7700, 900) * 1.15 * (0.5 + 0.8 * noise(x * 0.0005, y * 0.0005 + 31));
  const foothills = side * bell(3650, 420) * 0.34 * smooth(0.36, 0.7, noise(x * 0.0011 + 5, y * 0.0011));
  const islands = smooth(13, 24, Math.abs(az + 3)) * bell(8300, 520) * 0.42 * smooth(0.4, 0.75, noise(x * 0.0009 + 71, y * 0.0009));
  return Math.max(main, back, foothills, islands);
}
function cone(x, y) {
  const dx = x - fuji[0], dy = y - fuji[1], a = Math.atan2(dy, dx);
  const d = Math.hypot(dx, dy) * (1 + 0.05 * (fbm(Math.cos(a) * 1.3 + 9, Math.sin(a) * 1.3 + 4, 2) - 0.5));
  const rim = 205 + 24 * Math.sin(a * 3 + 1) + 13 * Math.sin(a * 7);
  const flank = FUJI.height * Math.exp(-Math.max(d - rim, 0) / 1130) * (1 - smooth(2300, 3900, d));
  return flank - 58 - 90 * (1 - smooth(0, rim, d)) + 15 * Math.sin(a * 5 + 0.6) * Math.exp(-(((d - rim) / 120) ** 2));
}

// ---------------------------------------------------------------- erosion
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
const BUCKET = 0.05, FLOOR = -30;

function simulate(h, n, steps, { rise, cut, creep }) {
  const cell = (2 * HALF) / n, N = n * n, area = cell * cell;
  const U = new Float32Array(N), hard = new Float32Array(N), K = new Float32Array(N);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const x = (i + 0.5) * cell - HALF, y = (j + 0.5) * cell - HALF;
    U[k] = uplift(x, y) - 0.035;
    // Bands of harder rock hold cliffs; the volcano is young and barely cut.
    hard[k] = 0.80 + 0.75 * smooth(0.46, 0.70, fbm(x * 0.0021 + 60, y * 0.0021, 3));
    const young = smooth(3300, 2500, Math.hypot(x - fuji[0], y - fuji[1]));
    K[k] = cut * (1 - 0.93 * young) * (0.75 + 0.5 * fbm(x * 0.0013, y * 0.0013 + 90, 3));
    if (young > 0) { U[k] *= 1 - young; hard[k] += young; }
  }
  const order = new Int32Array(N), rank = new Int32Array(N), rcv = new Int32Array(N), run = new Float32Array(N), flow = new Float32Array(N);
  const heads = new Int32Array(Math.ceil((PEAK + 900 - FLOOR) / BUCKET)), next = new Int32Array(N), fill = new Float32Array(N), next_ = new Float32Array(N);
  const step8 = DX.map((dx, d) => cell * Math.hypot(dx, DY[d]));
  for (let s = 0; s < steps; s++) {
    // Flood from the sea upward: every cell gets a way out, lakes included.
    heads.fill(-1); rank.fill(-1);
    let count = 0, top = 0;
    const push = (k, z) => { const b = Math.min(heads.length - 1, Math.max(0, ((z - FLOOR) / BUCKET) | 0)); fill[k] = z; next[k] = heads[b]; heads[b] = k; rank[k] = -2; if (b < top) top = b; };
    for (let k = 0; k < N; k++) {
      const i = k % n, j = (k / n) | 0;
      if (h[k] <= 0 || i === 0 || j === 0 || i === n - 1 || j === n - 1) push(k, Math.max(FLOOR, Math.min(h[k], 0)));
    }
    for (top = 0; top < heads.length; top++) {
      while (heads[top] >= 0) {
        const k = heads[top]; heads[top] = next[k];
        rank[k] = count; order[count++] = k;
        const i = k % n, j = (k / n) | 0;
        for (let d = 0; d < 8; d++) {
          const a = i + DX[d], b = j + DY[d];
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const m = b * n + a;
          if (rank[m] === -1) push(m, Math.max(h[m], fill[k] + 0.002));
        }
      }
    }
    // Water takes the steepest way down, with a little chance in it so that
    // the grid never shows in the valleys.
    for (let c = 0; c < N; c++) {
      const k = order[c], i = k % n, j = (k / n) | 0;
      flow[k] = area; rcv[k] = k; run[k] = cell;
      if (h[k] <= 0) continue;
      let best = -1;
      for (let d = 0; d < 8; d++) {
        const a = i + DX[d], b = j + DY[d];
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const m = b * n + a;
        if (rank[m] >= c) continue;
        const slope = ((fill[k] - fill[m]) / step8[d] + 1e-5) * (0.30 + 0.70 * random());
        if (slope > best) { best = slope; rcv[k] = m; run[k] = step8[d]; }
      }
    }
    for (let c = N - 1; c >= 0; c--) { const k = order[c]; if (rcv[k] !== k) flow[rcv[k]] += flow[k]; }
    for (let c = 0; c < N; c++) {
      const k = order[c], m = rcv[k];
      if (m === k) { h[k] = Math.max(-60, h[k] + (U[k] > 0 ? U[k] * rise : -0.4)); continue; }
      const f = (K[k] * Math.sqrt(flow[k])) / run[k];
      const base = Math.max(h[m], -2);
      let z = (h[k] + U[k] * rise + f * base) / (1 + f);
      const talus = base + hard[k] * run[k];
      if (z > talus) z = talus + (z - talus) * 0.25;
      h[k] = z;
    }
    // Soil creep rounds what water has not reached.
    next_.set(h);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      next_[k] = h[k] + creep * (h[k - 1] + h[k + 1] + h[k - n] + h[k + n] - 4 * h[k]);
    }
    h.set(next_);
  }
  return h;
}
function finer(h, n, rough) {
  const m = n * 2, out = new Float32Array(m * m);
  const at = (i, j) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const u = (i + 0.5) / 2 - 0.5, v = (j + 0.5) / 2 - 0.5, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
    const z = (at(a, b) * (1 - s) + at(a + 1, b) * s) * (1 - t) + (at(a, b + 1) * (1 - s) + at(a + 1, b + 1) * s) * t;
    out[j * m + i] = z + (z > 4 ? (random() - 0.5) * rough : 0);
  }
  return out;
}

const started = Date.now();
let n = 512;
let land = new Float32Array(n * n);
for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
  const x = ((i + 0.5) / n) * 2 * HALF - HALF, y = ((j + 0.5) / n) * 2 * HALF - HALF;
  land[k] = Math.max(cone(x, y), uplift(x, y) > 0.05 ? 260 * uplift(x, y) + 30 * fbm(x * 0.003, y * 0.003) : -40);
}
simulate(land, n, 90, { rise: 24, cut: 0.105, creep: 0.03 });
land = finer(land, n, 14); n *= 2;
simulate(land, n, 26, { rise: 24, cut: 0.105, creep: 0.05 });
land = finer(land, n, 6); n *= 2;
simulate(land, n, 9, { rise: 24, cut: 0.105, creep: 0.08 });

// ---------------------------------------------------------------- into the polar map
const bspline = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
function sample(x, y) {
  const u = ((x + HALF) / (2 * HALF)) * n - 0.5, v = ((y + HALF) / (2 * HALF)) * n - 0.5, i = Math.floor(u), j = Math.floor(v);
  const a = bspline(u - i), b = bspline(v - j);
  let z = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) {
    z += a[p] * b[q] * land[Math.min(n - 1, Math.max(0, j + q - 1)) * n + Math.min(n - 1, Math.max(0, i + p - 1))];
  }
  return z;
}
// Bending the ground a little takes away what is left of the square grid.
function bent(x, y) {
  const keep = smooth(400, 1500, Math.hypot(x - fuji[0], y - fuji[1]));
  const f = (s, o) => noise(x * s + o, y * s + o * 1.7) - 0.5;
  return [x + keep * (420 * f(0.0011, 3) + 130 * f(0.0034, 21)), y + keep * (420 * f(0.0011, 57) + 130 * f(0.0034, 83))];
}
// The volcano keeps most of its drawn profile, and its broken rim.
function relief(x, y) {
  const d = Math.hypot(x - fuji[0], y - fuji[1]), z = sample(x, y), own = smooth(3300, 2300, d);
  return own > 0 ? z + own * (0.55 + 0.37 * smooth(900, 250, d)) * (cone(x, y) - z) : z * (z > 0 ? 1.22 : 1);
}
const map = new Int16Array(W * H);
let high = 0;
for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
  const r = R0 + ((R1 - R0) * (j + 0.5)) / H, a = ((i + 0.5) / W - 0.5) * 2 * Math.PI;
  const [x, y] = bent(Math.sin(a) * r, -Math.cos(a) * r);
  // The far edge sinks into the sea, so the ring never ends in a wall.
  const z = Math.min(PEAK, Math.max(-40, relief(x, y) - 400 * smooth(9300, 9900, r)));
  high = Math.max(high, z);
  map[k] = Math.round(z / STEP);
}
// Each height is stored as what its three neighbours could not foretell.
const low = new Uint8Array(W * H), up = new Uint8Array(W * H);
for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) {
  const a = i ? map[k - 1] : 0, b = j ? map[k - W] : 0, c = i && j ? map[k - W - 1] : 0;
  const e = map[k] - (a + b - c), z = e >= 0 ? 2 * e : -2 * e - 1;
  low[k] = z & 255; up[k] = z >> 8;
}
const packed = deflateSync(Buffer.concat([low, up]), { level: 9 });
writeFileSync(new URL('../src/data/ranges.js', import.meta.url), `// Written by tools/bake-mountains.mjs: the heights of the far ranges.\nexport default '${packed.toString('base64')}';\n`);
console.log(`${W} × ${H}, highest ${high.toFixed(0)} m, ${(packed.length / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(0)} s`);

const flag = process.argv.indexOf('--preview');
if (flag > 0) writeFileSync(process.argv[flag + 1], Buffer.from(Float32Array.from(map, (v) => v * STEP).buffer));
