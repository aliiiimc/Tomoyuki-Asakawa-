import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGarden } from '../src/world/garden.js';
import { createHouse } from '../src/world/house.js';
import { stallContacts } from '../src/world/gardenCraft.js';
import { CRANES, FALLS, FORD, STALL, streamAxis } from '../src/world/lagoon.js';
import { terrainHeight } from '../src/world/terrain.js';

const noop = () => {}, stops = { addColorStop: noop };
const known = {
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  createLinearGradient: () => stops, createRadialGradient: () => stops,
};
const ctx = new Proxy(known, { get: (o, k) => o[k] ?? noop, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

// What flies, swims, drifts or hangs in a tree is meant to.
const ALOFT = /canopy|blossom|pads|weeping|lotus|spring$|vapour|koi|wings|leaves|streamers|floating|afloat|jell|plankton|motes|boat|petals|grass|gull|contact/i;
const CELL = 0.12;
const key = (x, y, z) => (Math.floor(x / CELL) + 4096) * 67108864 + (Math.floor(y / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;

function forest() {
  const parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  return { parent, find, join: (a, b) => { parent[find(a)] = find(b); } };
}

/** Everything that touches is one body. Returns the bodies that never reach the ground. */
function hanging(root) {
  root.updateMatrixWorld(true);
  const bodies = forest(), cells = new Map(), parts = [];
  const visit = (part, x, y, z) => {
    const gap = y - terrainHeight(x, z);
    if (gap < part.gap) { part.gap = gap; part.at = [x, y, z].map((n) => n.toFixed(1)).join(', '); }
    const k = key(x, y, z), other = cells.get(k);
    if (other === undefined) cells.set(k, part.id);
    else if (other !== part.id) bodies.join(part.id, other);
  };
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || ALOFT.test(o.name) || o.geometry.isInstancedBufferGeometry) return;
    const p = o.geometry.attributes.position, index = o.geometry.index?.array ?? Uint32Array.from({ length: p.count }, (_, i) => i);
    // Split the mesh where no vertex is shared.
    const { parent, find, join } = forest(), weld = new Map();
    for (let i = 0; i < p.count; i++) {
      parent[i] = i;
      const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (weld.has(k)) parent[i] = weld.get(k); else weld.set(k, i);
    }
    for (let i = 0; i < index.length; i += 3) { join(index[i], index[i + 1]); join(index[i], index[i + 2]); }
    for (let n = 0; n < (o.isInstancedMesh ? o.count : 1); n++) {
      if (o.isInstancedMesh) { o.getMatrixAt(n, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
      const w = new Float32Array(p.count * 3), own = new Map();
      for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(w, i * 3);
      for (let t = 0; t < index.length; t += 3) {
        const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3, group = find(index[t]);
        let part = own.get(group);
        if (!part) {
          part = { id: parts.length, name: o.name || o.parent?.name || o.geometry.type, gap: Infinity, at: '' };
          own.set(group, part); parts.push(part); bodies.parent.push(part.id);
        }
        const long = Math.max(Math.hypot(w[a] - w[b], w[a + 1] - w[b + 1], w[a + 2] - w[b + 2]), Math.hypot(w[a] - w[c], w[a + 1] - w[c + 1], w[a + 2] - w[c + 2]), Math.hypot(w[c] - w[b], w[c + 1] - w[b + 1], w[c + 2] - w[b + 2]));
        const s = Math.min(60, Math.max(1, Math.ceil(long / CELL)));
        for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) {
          const f = i / s, g = j / s, h = 1 - f - g;
          visit(part, w[a] * h + w[b] * f + w[c] * g, w[a + 1] * h + w[b + 1] * f + w[c + 1] * g, w[a + 2] * h + w[b + 2] * f + w[c + 2] * g);
        }
      }
    }
  });
  for (const [k, id] of cells) for (const step of [1, 8192, 67108864]) { const other = cells.get(k + step); if (other !== undefined) bodies.join(id, other); }
  const low = new Map();
  for (const part of parts) { const b = bodies.find(part.id), q = low.get(b); if (!q || part.gap < q.gap) low.set(b, part); }
  return [...low.values()].filter((q) => q.gap > 0.03).map((q) => `${q.name} hangs ${q.gap.toFixed(2)} m up at ${q.at}`);
}

test('nothing in the water garden hangs in the air', () => {
  assert.deepEqual(hanging(createGarden({ lowPower: true }).group), []);
});

test('every lantern and bell of the house is tied to it', () => {
  // The house stands on its own plinth: only a second body would be a loose one.
  const loose = hanging(createHouse(1).group);
  assert.ok(loose.length <= 1, loose.join('\n'));
});

test('the cranes stand in shallow water, the ford leads to them dry-shod', () => {
  for (const [x, z] of CRANES) { const depth = -terrainHeight(x, z); assert.ok(depth > 0.1 && depth < 0.36, `${depth.toFixed(2)} m of water at ${x}, ${z}`); }
  for (const [x, z] of FORD) assert.ok(terrainHeight(x, z) > -0.9, `a ford stone in deep water at ${x}, ${z}`);
});

test('the barrow and all that surrounds it stand on level ground', () => {
  for (const [x, z] of stallContacts().slice(0, 10)) assert.ok(Math.abs(terrainHeight(x, z) - STALL.y) < 0.03, `${x.toFixed(1)}, ${z.toFixed(1)}`);
});

test('the spring lies lower than its banks, and the slab spans it level with the path', () => {
  for (let x = 83; x <= 88.6; x += 0.4) for (const s of [-1, 1]) {
    let bank = -Infinity;
    for (let o = 1.6; o < 3.6; o += 0.2) bank = Math.max(bank, terrainHeight(x, streamAxis(x) + s * o));
    assert.ok(bank > 1.95, `it would spill at x=${x.toFixed(1)} (${bank.toFixed(2)})`);
  }
  for (const s of [-1, 1]) assert.ok(Math.abs(terrainHeight(FALLS.slab[0], FALLS.z + s * 2.9) - FALLS.slab[1]) < 0.35);
});

test('the strand north of the lagoon has no spike left by a cut rock', () => {
  for (let x = 104; x < 178; x += 0.5) for (let z = 21; z < 27; z += 0.4) {
    const around = Math.max(...[[-2.5, 0], [2.5, 0], [0, -2.5], [0, 2.5]].map(([a, b]) => terrainHeight(x + a, z + b)));
    assert.ok(terrainHeight(x, z) - around < 0.8, `a spike at ${x}, ${z.toFixed(1)}`);
  }
});
