import * as THREE from 'three';

// A small workshop. Everything in the water garden is modelled here in code:
// planed timber, turned bowls, bent tubes, draped sheets, and soft bodies
// blended out of distance fields. Pieces of one place end up in one mesh.

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// What a surface is made of. The craft material reads one of these per vertex.
export const PAINT = 0, TIMBER = 1, LACQUER = 2, CLOTH = 3, STONE = 4, GLOW = 5, METAL = 6,
  PETAL = 7, GLAZE = 8, THATCH = 9, BARK = 10, REED = 11, FUR = 12;

const vec = (p) => (p.isVector3 ? p : new THREE.Vector3(...p));

// Planed timber catches light along its edges: a box with a real chamfer.
function chamferBox(w, h, d, b) {
  const pos = [], nrm = [], uv = [], idx = [], half = [w / 2, h / 2, d / 2];
  b = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2, ids = new Map();
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const a = (axis + 1) % 3, c = (axis + 2) % 3, first = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0], n = [0, 0, 0];
      p[axis] = side * half[axis]; p[a] = i * (half[a] - b); p[c] = j * (half[c] - b); n[axis] = side;
      ids.set(`${axis}${side}:${Math.sign(p[0])}${Math.sign(p[1])}${Math.sign(p[2])}`, pos.length / 3);
      pos.push(...p); nrm.push(...n);
      // The grain always runs along the piece.
      const across = long === axis ? p[c] : long === a ? p[c] : p[a];
      uv.push(across, long === axis ? p[a] : p[long]);
    }
    if (side > 0) idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    else idx.push(first, first + 2, first + 1, first, first + 3, first + 2);
  }
  const id = (axis, s) => ids.get(`${axis}${s[axis]}:${s[0]}${s[1]}${s[2]}`);
  const quad = (a, c, e, f, out) => {
    const A = new THREE.Vector3(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]), C = new THREE.Vector3(pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2]);
    const E = new THREE.Vector3(pos[e * 3], pos[e * 3 + 1], pos[e * 3 + 2]);
    const good = C.sub(A).cross(E.sub(A)).dot(out) > 0;
    if (f === undefined) idx.push(...(good ? [a, c, e] : [a, e, c]));
    else idx.push(...(good ? [a, c, e, a, e, f] : [a, e, c, a, f, e]));
  };
  for (let axis = 0; axis < 3; axis++) {
    const a = (axis + 1) % 3, c = (axis + 2) % 3;
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const s0 = [0, 0, 0], s1 = [0, 0, 0];
      s0[axis] = -1; s1[axis] = 1; s0[a] = s1[a] = i; s0[c] = s1[c] = j;
      const out = new THREE.Vector3().setComponent(a, i).setComponent(c, j);
      quad(id(a, s0), id(a, s1), id(c, s1), id(c, s0), out);
    }
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    const s = [i, j, k];
    quad(id(0, s), id(1, s), id(2, s), undefined, new THREE.Vector3(i, j, k));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** A bent tube whose radius goes from r0 to r1, or follows radius(t). */
export function tubeGeometry(points, r0, r1 = r0, sides = 7, steps = (points.length || 3) * 4) {
  const curve = points.getPointAt ? points : new THREE.CatmullRomCurve3(points.map(vec));
  const frames = curve.computeFrenetFrames(steps, false), length = curve.getLength();
  const pos = [], nrm = [], uv = [], idx = [], c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, r = typeof r0 === 'function' ? r0(t) : r0 + (r1 - r0) * t;
    curve.getPointAt(t, c);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
      nrm.push(n.x, n.y, n.z);
      uv.push(j / sides * r * 6.28, t * length);
      if (i < steps && j < sides) {
        const k = i * (sides + 1) + j, m = k + sides + 1;
        idx.push(k, k + 1, m, m, k + 1, m + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Any surface from a function of u and v, both 0..1. */
export function sheetGeometry(nu, nv, at) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = at(i / nu, j / nv);
    pos.push(p[0], p[1], p[2]);
    uv.push(p[3] ?? i / nu, p[4] ?? j / nv);
    if (i < nu && j < nv) {
      const k = j * (nu + 1) + i, m = k + nu + 1;
      idx.push(k, k + 1, m, m, k + 1, m + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---- Soft bodies -----------------------------------------------------------
export const smin = (a, b, k) => { const h = Math.max(0, 1 - Math.abs(a - b) / k); return Math.min(a, b) - h * h * k * 0.25; };
export const ball = (x, y, z, cx, cy, cz, rx, ry = rx, rz = rx) => {
  // First-order distance to an ellipsoid: exact enough for blending.
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz, k = Math.hypot(px, py, pz);
  if (k < 1e-6) return -Math.min(rx, ry, rz);
  return k * (k - 1) / Math.hypot(px / rx, py / ry, pz / rz);
};
export const limb = (x, y, z, a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};

/** Skin a distance field with naive surface nets. paint(x,y,z,nx,ny,nz) gives a colour. */
export function sculptGeometry(sdf, [x0, y0, z0, x1, y1, z1], cell, paint = null) {
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const f = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[at(i, j, k)] = sdf(x0 + i * cell, y0 + j * cell, z0 + k * cell);
  const id = new Int32Array(f.length).fill(-1), pos = [], nrm = [], col = [], idx = [];
  const e = cell * 0.35;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    const corner = (a, b, c) => f[at(i + a, j + b, k + c)];
    const edge = (a, b, c, d, g, h) => {
      const p = corner(a, b, c), q = corner(d, g, h);
      if ((p < 0) === (q < 0)) return;
      const t = p / (p - q);
      sx += a + (d - a) * t; sy += b + (g - b) * t; sz += c + (h - c) * t; n++;
    };
    for (const a of [0, 1]) for (const b of [0, 1]) { edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1); }
    if (!n) continue;
    const x = x0 + (i + sx / n) * cell, y = y0 + (j + sy / n) * cell, z = z0 + (k + sz / n) * cell;
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    id[at(i, j, k)] = pos.length / 3;
    pos.push(x, y, z); nrm.push(gx, gy, gz);
    if (paint) col.push(...paint(x, y, z, gx, gy, gz));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = f[at(i, j, k)] < 0;
    const face = (inside, a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(...(inside ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); };
    if (here !== f[at(i + 1, j, k)] < 0) face(here, id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]);
    if (here !== f[at(i, j + 1, k)] < 0) face(here, id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)]);
    if (here !== f[at(i, j, k + 1)] < 0) face(here, id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  if (paint) g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ---- The bench everything is assembled on ----------------------------------
export function modeller(seed = 1) {
  const pos = [], nrm = [], uvs = [], col = [], kinds = [], sways = [], idx = [];
  const r = rng(seed), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let frame = new THREE.Matrix4(), ink = { color: [1, 1, 1], kind: PAINT, sway: 0, phase: 0, jitter: 0 };
  const m = {
    rand: (a = 0, b = 1) => a + (b - a) * r(),
    /** Work inside a frame moved to x, y, z and turned about y, x then z. */
    at(x, y, z, fn, { ry = 0, rx = 0, rz = 0, s = 1 } = {}) {
      const saved = frame;
      frame = saved.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
      fn(m);
      frame = saved;
      return m;
    },
    ink(color, kind = PAINT, { sway = 0, phase = 0, jitter = 0 } = {}) {
      ink = { color, kind, sway, phase, jitter };
      return m;
    },
    toWorld: (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(frame),
    /** sway may be a function of the local position, 0 where the piece is held. */
    add(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      let local = frame;
      if (x || y || z || ry || rx || rz) {
        local = frame.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
      }
      nm.getNormalMatrix(local);
      const { position, normal, uv, aColor } = g.attributes, first = pos.length / 3;
      const tone = 1 + ink.jitter * (r() - 0.5) * 2, slip = ink.jitter ? r() * 7 : 0;
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        const sway = typeof ink.sway === 'function' ? ink.sway(v.x, v.y, v.z) : ink.sway;
        v.applyMatrix4(local);
        pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize();
        nrm.push(v.x, v.y, v.z);
        uvs.push((uv ? uv.getX(i) : 0) + slip, uv ? uv.getY(i) + slip : 0);
        for (let c = 0; c < 3; c++) col.push((aColor ? aColor.getComponent(i, c) : 1) * ink.color[c] * tone);
        kinds.push(ink.kind);
        sways.push(sway, ink.phase);
      }
      const n = g.index ? g.index.count : position.count;
      const flip = local.determinant() < 0;
      for (let i = 0; i < n; i += 3) {
        const [a, b, c] = g.index ? [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)] : [i, i + 1, i + 2];
        idx.push(first + a, first + (flip ? c : b), first + (flip ? b : c));
      }
      g.dispose();
      return m;
    },
    box: (w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, bevel = 0.012) => m.add(chamferBox(w, h, d, bevel), x, y, z, ry, rx, rz),
    rod: (r0, r1, h, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sides = 10) => m.add(new THREE.CylinderGeometry(r1, r0, h, sides, 1), x, y, z, ry, rx, rz),
    orb: (rad, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, detail = 10) => m.add(new THREE.SphereGeometry(rad, detail + 2, detail).scale(sx, sy, sz), x, y, z),
    ring: (R, rad, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, arc = Math.PI * 2, sides = 7, steps = 28) => m.add(new THREE.TorusGeometry(R, rad, sides, steps, arc), x, y, z, ry, rx, rz),
    /** profile: [radius, height] pairs from the foot up. */
    turn: (profile, x = 0, y = 0, z = 0, sides = 18) => m.add(new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), sides), x, y, z),
    tube: (points, r0, r1, sides, steps) => m.add(tubeGeometry(points, r0, r1, sides, steps)),
    sheet: (nu, nv, at) => m.add(sheetGeometry(nu, nv, at)),
    get empty() { return !idx.length; },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(sways, 2));
      g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
      return mendNormals(g);
    },
  };
  return m;
}

/**
 * Where a sheet closes to a point its last vertex belongs to no real triangle and
 * is left without a normal: the shader then divides by zero, and the bloom spreads
 * that one pixel over half the screen. Such a vertex borrows from its neighbours.
 */
export function mendNormals(g) {
  const n = g.attributes.normal, bare = new Map();
  for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.1)) bare.set(i, [0, 0, 0]);
  if (!bare.size) return g;
  const at = g.index ? g.index.array : Uint32Array.from({ length: n.count }, (_, i) => i);
  for (let k = 0; k < at.length; k += 3) for (let a = 0; a < 3; a++) {
    const sum = bare.get(at[k + a]);
    if (sum) for (let b = 1; b < 3; b++) { const j = at[k + (a + b) % 3]; if (!bare.has(j)) { sum[0] += n.getX(j); sum[1] += n.getY(j); sum[2] += n.getZ(j); } }
  }
  for (const [i, [x, y, z]] of bare) { const l = Math.hypot(x, y, z); l > 1e-3 ? n.setXYZ(i, x / l, y / l, z / l) : n.setXYZ(i, 0, 1, 0); }
  return g;
}

/**
 * A quarried stone: a ball cut by a few planes, its edges worn round. It has faces
 * and a stance, where a noisy sphere only ever looks like a potato.
 */
export function crag(seed, rx, ry, rz, detail = 4) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, cuts = [];
  for (let i = 0; i < 11; i++) {
    const y = 1 - 2 * (i + 0.6 * r() + 0.2) / 11, a = i * 2.39996 + r() * 1.3, s = Math.sqrt(1 - y * y);
    cuts.push([Math.cos(a) * s, y, Math.sin(a) * s, 0.56 + 0.34 * r()]);
  }
  const lean = 0.5 * (r() - 0.5), turn = r() * 6.28, bed = 4 + 3 * r(), o = r() * 20;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let q = 1;
    for (const [a, b, c, d] of cuts) q += Math.max(0, (x * a + y * b + z * c) / d) ** 20;
    // Beds of harder and softer stone run through it at a slant.
    const seam = Math.sin((y + 0.35 * (x * Math.cos(turn) + z * Math.sin(turn))) * bed + turn);
    const chip = Math.sin(x * 5.1 + o) * Math.sin(y * 4.3 - o) * Math.sin(z * 5.7 + 2 * o) + 0.5 * Math.sin(x * 11 - o) * Math.sin(y * 9 + z * 8 + o);
    const f = q ** (-1 / 20) * (1 + 0.024 * seam + 0.034 * chip) * 1.10;
    p.setXYZ(i, (x * f + lean * y * f * 0.4) * rx, y * f * ry, z * f * rz);
  }
  return worn(g, 0.2);
}

/** Icosahedra come unwelded: average the normals, keeping some of each face. */
function worn(g, edge) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, seen = new Map();
  const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = seen.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); seen.set(k, s); }
  for (let i = 0; i < p.count; i++) {
    const s = seen.get(key(i)), l = Math.hypot(...s) || 1, w = 1 - edge;
    n.setXYZ(i, n.getX(i) * edge + w * s[0] / l, n.getY(i) * edge + w * s[1] / l, n.getZ(i) * edge + w * s[2] / l);
  }
  return g;
}

/** A water-worn boulder: chiselled, lobed, flat enough to sit in the ground. */
export function boulder(seed, rx, ry, rz, detail = 3) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  const a = r() * 10, b = r() * 10, c = r() * 10;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.22 * Math.sin(x * 2.4 + a) * Math.cos(y * 2.2 + b) * Math.sin(z * 2.6 + c) + 0.07 * Math.sin(x * 5.4 - c) * Math.cos(z * 5 + a);
    const f = 1 + n + Math.round((x * 0.6 + y * 0.8 + z * 0.3) * 2.6) * 0.045;
    p.setXYZ(i, x * f * rx, (y > 0.3 ? 0.3 + (y - 0.3) * 0.66 : y) * f * ry, z * f * rz);
  }
  return worn(g, 0.3);
}
