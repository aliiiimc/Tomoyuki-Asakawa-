import * as THREE from 'three';

// One indexed batch for the hand-laid Michi stones and the beach shingle.
// Their rims are sampled against the same triangles as the player. Only the
// exposed bevel protrudes (a few centimetres), never a floating decal.
export function createStoneGeometry(trails, ground, shoreZ, lowPower, bare = () => false) {
  const positions = [], mineral = [], indices = [];
  let seed = 473;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /** A flagstone: a worn, squarish outline and a back that domes a little. */
  function flag(x, z, angle, rx, rz, rise) {
    const first = positions.length / 3, faces = indices.length, sides = 14;
    const cs = Math.cos(angle), sn = Math.sin(angle), tone = 0.28 + 0.14 * rand(), ochre = rand() - 0.5, a0 = rand() * 6.28, b0 = rand() * 6.28, tilt = 0.012 * (rand() - 0.5);
    const vertex = (px, pz, dy, hue) => {
      positions.push(px, ground(px, pz) + dy, pz);
      mineral.push(tone * hue * (1 + ochre * 0.24), tone * hue * 0.96, tone * hue * (0.90 - ochre * 0.28));
    };
    vertex(x, z, rise, 1.05);
    const rings = [[0.55, 0.985, 1.04], [0.86, 0.90, 0.98], [0.955, 0.56, 0.84], [1.0, -0.014 / rise, 0.52]];
    for (let i = 0; i < sides; i++) {
      const a = -(i + 0.25 * (rand() - 0.5)) * 2 * Math.PI / sides, c = Math.cos(a), s = Math.sin(a);
      const out = (Math.abs(c) ** 3.4 + Math.abs(s) ** 3.4) ** (-1 / 3.4) * (0.90 + 0.050 * Math.sin(2 * a + a0) + 0.042 * Math.sin(3 * a + b0) + 0.025 * rand());
      const u = c * rx * out, v = s * rz * out, dx = cs * u - sn * v, dz = sn * u + cs * v;
      rings.forEach(([k, h, hue], q) => vertex(x + dx * k, z + dz * k, q === 3 ? -0.014 : rise * h + tilt * c * k + 0.003 * (rand() - 0.5), hue));
      const p = first + 1 + 4 * i, n = first + 1 + 4 * ((i + 1) % sides);
      indices.push(first, p, n);
      for (let q = 0; q < 3; q++) indices.push(p + q, p + q + 1, n + q, n + q, p + q + 1, n + q + 1);
    }
    // Taken up again rather than never laid: the next ones keep their places.
    if (bare(x, z)) { positions.length = mineral.length = first * 3; indices.length = faces; }
  }

  function shingle(x, z, angle, rx, rz, rise) {
    const first = positions.length / 3, sides = 5;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const tone = 0.13 + 0.23 * rand();
    const ochre = rand() - 0.5;
    function vertex(px, pz, dy, hue) {
      positions.push(px, ground(px, pz) + dy, pz);
      mineral.push(tone * hue * (1 + ochre * 0.24), tone * hue * 0.96, tone * hue * (0.90 - ochre * 0.28));
    }
    vertex(x, z, rise, 1.07);
    for (let i = 0; i < sides; ++i) {
      // Clockwise around +Y. Cut two offset rings from the same chipped outline.
      const a = -(i + 0.35 * rand()) * 2 * Math.PI / sides;
      const u = Math.cos(a) * rx * (0.86 + 0.14 * rand());
      const v = Math.sin(a) * rz * (0.86 + 0.14 * rand());
      const dx = cs * u - sn * v, dz = sn * u + cs * v;
      const bevel = 0.62;
      vertex(x + dx * bevel, z + dz * bevel, rise * (0.66 + rand() * 0.25), 0.84 + rand() * 0.21);
      vertex(x + dx, z + dz, -0.014, 0.24);
      const a1 = first + 1 + 2 * i, a2 = first + 1 + 2 * ((i + 1) % sides);
      indices.push(first, a1, a2, a1, a1 + 1, a2, a2, a1 + 1, a2 + 1);
    }
  }

  // Alternate broad and paired flagstones. Carry spacing across every bend
  // instead of stacking a fresh row at the start of each segment.
  for (const [trail, points] of trails.entries()) {
    let next = trail === 0 ? 0.4 : 1.45;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1];
      const dx = points[i][0] - x, dz = points[i][1] - z;
      const length = Math.hypot(dx, dz), angle = Math.atan2(dz, dx);
      for (; next < length; next += 0.64 + rand() * 0.23) {
        if (rand() < (trail ? 0.20 : 0.08)) continue;
        const pair = !trail && rand() < 0.59;
        const offset = 0.22 * (rand() - 0.5);
        for (let side = 0; side < (pair ? 2 : 1); side++) {
          const w = offset + (pair ? side * 0.83 - 0.415 : 0);
          const px = x + (dx * next - dz * w) / length;
          const pz = z + (dz * next + dx * w) / length;
          const width = pair ? 0.4 : trail ? 0.38 : 0.70;
          flag(px, pz, angle + (rand() - 0.5) * 0.3, 0.30 + rand() * 0.045,
            width * (0.9 + 0.18 * rand()), 0.030 + rand() * 0.016);
        }
      }
      next -= length;
    }
  }

  // Short tide lines rather than evenly scattered gravel. Leave the ramp clear.
  for (let i = 0; i < (lowPower ? 50 : 103); ++i) {
    const x = -225 + rand() * 163;
    if (Math.abs(x + 124) < 4) continue;
    const tide = 1.3 + rand() * 13;
    for (let j = 0; j < 7; j++) {
      const px = x + 4.5 * (rand() - 0.5);
      const pz = shoreZ(px) + tide + 0.8 * (rand() - 0.5);
      const size = 0.045 + Math.pow(rand(), 3) * 0.16;
      shingle(px, pz, rand() * Math.PI, size, size * 0.72, size * 0.47);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aMineral', new THREE.Float32BufferAttribute(mineral, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
