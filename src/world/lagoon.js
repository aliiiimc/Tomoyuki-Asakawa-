// The water garden: a sheltered lagoon on the east side of the island, below
// the house. Numbers only, so that the relief, the sea, the player, the
// cameras and the tests all read the same plan.
//
// In the old tales the palace under the sea has a garden with a season on
// each side. Here the lagoon keeps the same compass: spring to the east,
// summer to the south, autumn to the west, winter on the bar to the north.
export const LAGOON = { x: 130, z: 84, rx: 36, rz: 27 };

// Where the lagoon breathes with the sea, and the bridge that crosses it.
export const INLET = { from: [149, 66], to: [156, 28], half: 4.7 };
export const BRIDGE = { x: 152.7, z: 49.2, length: 15.4, width: 2.5, rise: 2.5, base: 1.95, rotY: 0 };

export const STAGE = { x: 129, z: 83, radius: 4.3, y: 0.74 }; // the harp's deck
export const VERANDA = { x: 112.4, z: 111.2, rotY: -0.5, y: 1.24 };
export const STALL = { x: 101.6, z: 63.2, rotY: 2.72 };
// A spring leaves the hill, drops into a basin, slips under the path and falls again.
export const FALLS = { z: 86.6, lip: [80.9, 7.3], pool: [83.6, 2.05], slab: [87.45, 2.62], mouth: 91.2 };
export const ISLET = { x: 144.5, z: 77, r: 3.4 };
export const BOAT = { x: 134.6, z: 85.6 };
export const CHERRY = { x: 170.4, z: 80.5 };
export const GINKGO = { x: 80.6, z: 76.4 };
export const WILLOW = { x: 157.5, z: 108.5 };
export const STREAMERS = { x: 178.2, z: 93.5, high: 10.4 };

// The zigzag of planks (yatsuhashi) from the south bank to the harp.
export const PLANKS = [[121.8, 112.6], [121.8, 107], [125.2, 104.4], [125.2, 98.9], [129.2, 96.3], [129.2, 87]];

// Down the hill from the house, then all the way round the water.
export const GARDEN_TRAILS = [
  [[46.8, 82.2], [53, 90.5], [61, 98], [67.5, 104.5], [74.5, 108.8], [82, 111.8], [91, 114.6], [101.5, 116.4], [108.2, 117.8]],
  [[91, 114.6], [90.4, 106.5], [88.2, 97], [87.3, 86.5], [89, 76], [92.8, 67], [100, 60.6], [110, 54.6], [123, 51], [136, 49.4], [144.4, 49.2]],
  [[161, 49.2], [167.6, 53.6], [172, 62], [175.6, 72], [177, 83], [174.2, 95.6], [166.4, 106], [154, 114.4], [141, 117.4], [129, 116.6], [121.8, 114.6], [116.6, 117.6]],
];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const softMin = (a, b, span) => { const w = Math.max(0, 1 - Math.abs(a - b) / span); return Math.min(a, b) - span * 0.25 * w * w; };

/** Metres to the edge of the lagoon along the ray from its centre: negative over water. */
export function shoreDistance(x, z) {
  const dx = x - LAGOON.x, dz = z - LAGOON.z;
  const r = Math.hypot(dx, dz);
  if (r < 1e-3) return -LAGOON.rz;
  const a = Math.atan2(dz, dx);
  // Coves and small capes, so that no bank is ever seen all at once.
  const cut = 1 + 0.075 * Math.sin(3 * a + 0.7) + 0.05 * Math.sin(5 * a - 1.1) + 0.022 * Math.sin(9 * a + 2.0);
  const q = Math.hypot(dx / LAGOON.rx, dz / LAGOON.rz) / cut;
  return r * (1 - 1 / Math.max(q, 0.05));
}

function inletDistance(x, z) {
  const [ax, az] = INLET.from, [bx, bz] = INLET.to;
  const dx = bx - ax, dz = bz - az;
  const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  // It meanders a little, and widens where it meets the lagoon.
  const wobble = 0.9 * Math.sin(k * 7.3 + 0.6) - 0.55 * Math.sin(k * 15);
  return Math.hypot(x - ax - dx * k - wobble, z - az - dz * k) * (1 - 0.22 * (1 - smooth(0, 0.35, k)));
}

/** 1 on the banks of the garden, where moss and grass reach the water. */
export function gardenGround(x, z) {
  if (x < 62 || x > 200 || z < 40 || z > 150) return 0;
  const d = shoreDistance(x, z);
  return (1 - smooth(16, 30, d)) * smooth(41, 47, z) * (1 - smooth(176, 184, x));
}

/** The relief of the island with the lagoon opened in it. */
export function carveLagoon(x, z, h, broad, fine) {
  if (x < 58 || x > 200 || z < 24 || z > 156) return h;
  const d = shoreDistance(x, z);
  // A bar of sand and turf closes the lagoon to the north, with one strand
  // on the sea side that never runs straight.
  const strand = 34.2 + 2.3 * Math.sin(x * 0.083 + 1.1) + 1.1 * Math.sin(x * 0.21) + 3 * fine;
  const bar = 2.05 + 0.9 * broad + 0.75 * fine + 0.45 * Math.sin(x * 0.17 + z * 0.12);
  const facing = (z - strand) * (z < strand ? 0.13 : 0.155);
  const over = smooth(100, 116, x) * (1 - smooth(178, 190, x));
  if (z < 64 && over > 0) h += (softMin(Math.max(h, bar), facing, 1.6) - h) * over;
  if (d < 40) {
    const bank = d > 0
      ? 0.05 + 0.135 * d + 0.0215 * d * d + 0.25 * fine * smooth(0, 4, d)
      : Math.max(0.27 * d - 0.012 * d * d, -2.35 + 0.8 * broad + 0.25 * fine);
    h = d > 0 ? softMin(h, bank, 2.4 * smooth(2, 9, d) + 0.01) : bank;
  }
  // A turtle's back of turf in the middle: a place for a lantern and a pine.
  const ix = x - ISLET.x, iz = z - ISLET.z, ir = Math.hypot(ix, iz * 1.25) / ISLET.r;
  if (ir < 2.2) h = Math.max(h, 1.12 - 1.05 * ir * ir - 0.25 * fine);
  if (z < 74) {
    const c = inletDistance(x, z);
    if (c < 16) h = softMin(h, -1.75 + 1.75 * (c / INLET.half) ** 1.7, 1.9);
  }
  // The bed of the spring: a wall, a basin, and a step down to the lagoon.
  const away = Math.abs(z - FALLS.z - 0.35 * Math.sin(x * 0.9));
  if (x > 78 && x < 95 && away < 5) {
    const bed = x < 81.6 ? 7.1 : x < 86 ? 1.72 : x < 89 ? 1.66 - 0.1 * (x - 86) : 1.36 - 0.75 * (x - 89);
    h += (Math.min(h, Math.max(bed, -1.6)) - h) * (1 - smooth(1.5, 3.1, away));
  }
  return h;
}

/** 1 where the water is sheltered from the swell, 0 in the open sea. */
export function stillness(x, z) {
  const q = Math.hypot((x - LAGOON.x) / 40, (z - LAGOON.z) / 31);
  return 1 - smooth(1.02, 1.42, q);
}
export const STILL = /* glsl */ `
float stillAt(vec2 p){ return 1.0 - smoothstep(1.02, 1.42, length((p - vec2(${LAGOON.x.toFixed(1)}, ${LAGOON.z.toFixed(1)})) / vec2(40.0, 31.0))); }
`;
export const nearGarden = (x, z, margin = 0) => Math.hypot((x - LAGOON.x) / 58, (z - LAGOON.z) / 48) < 1 + margin;

// What has fallen lies under what it fell from: x, z, reach, and which colour.
export const CARPETS = [
  [93.6, 94.2, 6.5, 0], [92.2, 78.6, 5.5, 0], [83.6, 92.8, 5.5, 0], [82.4, 77.6, 8.5, 1],
  [171.6, 81.5, 8.5, 2], [174.6, 104.2, 5, 2], [166.6, 65.4, 4.5, 2], [109.5, 49.6, 4, 3],
];
