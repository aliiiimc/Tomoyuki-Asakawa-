import * as THREE from 'three';
import {
  modeller, boulder, crag, sheetGeometry, sculptGeometry, smin, ball, limb, rng,
  PAINT, TIMBER, LACQUER, CLOTH, STONE, GLOW, METAL, PETAL, GLAZE, THATCH, BARK, REED,
} from './kit.js';
import { terrainHeight } from './terrain.js';
import { BRIDGE, FALLS, FORD, INLET, ISLET, LAGOON, PLANKS, STAGE, STALL, STREAMERS, VERANDA, shoreDistance, streamAxis } from './lagoon.js';

// Everything built by hand around the water. Metres, linear colours.
const CEDAR = [0.62, 0.50, 0.38], AGED = [0.42, 0.37, 0.33], DARK = [0.22, 0.155, 0.115], PALE = [0.95, 0.80, 0.60];
const VERMILION = [0.52, 0.045, 0.018], BLACK = [0.012, 0.011, 0.012], BRASS = [0.86, 0.56, 0.20], GRANITE = [0.36, 0.36, 0.35];
const ROPE = [0.52, 0.40, 0.24], IRON = [0.055, 0.055, 0.06], PAPER = [0.90, 0.84, 0.70];
const TAU = Math.PI * 2;

export const bridgeFloor = (x, z) => {
  const along = (x - BRIDGE.x) / (BRIDGE.length / 2), across = Math.abs(z - BRIDGE.z);
  if (Math.abs(along) > 1 || across > BRIDGE.width / 2) return null;
  return BRIDGE.base + BRIDGE.rise * (1 - along * along);
};
export const PLANK_Y = 0.60;

// ---- The arched bridge (taikobashi): with its reflection it closes a circle.
function bridge(m, solid) {
  const half = BRIDGE.length / 2, w = BRIDGE.width / 2, y = (k) => BRIDGE.base + BRIDGE.rise * (1 - k * k);
  const lean = (k) => Math.atan2(-2 * BRIDGE.rise * k / half, 1);
  m.at(BRIDGE.x, 0, BRIDGE.z, () => {
    const boards = 58;
    for (let i = 0; i < boards; i++) {
      const k = (i + 0.5) / boards * 2 - 1, tilt = lean(k);
      m.ink(AGED, TIMBER, { jitter: 0.16 }).box(BRIDGE.length / boards * Math.hypot(1, Math.tan(tilt)) - 0.018, 0.075, BRIDGE.width - 0.1, k * half, y(k) - 0.045, 0, 0, 0, tilt, 0.014);
    }
    const arch = (z, low, r, top = 1) => Array.from({ length: 15 }, (_, i) => { const k = (i / 14 * 2 - 1) * top; return [k * half, y(k) + low, z]; });
    for (const s of [-1, 1]) {
      // Two laminated girders, the rail and the mid-rail follow the same curve.
      m.ink(VERMILION, LACQUER);
      for (let i = 0; i < 14; i++) {
        const k0 = i / 14 * 2 - 1, k1 = (i + 1) / 14 * 2 - 1, k = (k0 + k1) / 2, L = Math.hypot((k1 - k0) * half, y(k1) - y(k0));
        m.box(L + 0.02, 0.34, 0.15, k * half, y(k) - 0.27, s * (w - 0.12), 0, 0, lean(k), 0.02);
      }
      m.tube(arch(s * w, 1.02), 0.062, 0.062, 8, 44).tube(arch(s * w, 0.62), 0.036, 0.036, 6, 40).tube(arch(s * w, 0.24), 0.036, 0.036, 6, 40);
      const posts = 8;
      for (let i = 0; i <= posts; i++) {
        const k = i / posts * 2 - 1, end = i === 0 || i === posts, x = k * half, base = y(k), tall = end ? 1.36 : 1.12;
        m.ink(VERMILION, LACQUER).rod(end ? 0.105 : 0.072, end ? 0.098 : 0.066, tall + 0.4, x, base + tall / 2 - 0.2, s * w, 0, 0, 0, 12);
        m.ink(BRASS, METAL).ring(end ? 0.104 : 0.07, 0.014, x, base + tall - 0.06, s * w, 0, Math.PI / 2);
        // Giboshi: the onion of brass that closes each post.
        const q = end ? 1.25 : 0.82;
        m.turn([[0.07 * q, 0], [0.085 * q, 0.03 * q], [0.052 * q, 0.06 * q], [0.092 * q, 0.115 * q], [0.088 * q, 0.165 * q], [0.045 * q, 0.215 * q], [0.012 * q, 0.262 * q], [0, 0.275 * q]], x, base + tall, s * w, 14);
        solid(BRIDGE.x + x, BRIDGE.z + s * w, base - 0.5, base + tall, 0.12);
      }
      for (let i = 1; i < posts * 2; i += 2) { const k = i / (posts * 2) * 2 - 1; solid(BRIDGE.x + k * half, BRIDGE.z + s * w, y(k) - 0.4, y(k) + 1, 0.10); }
    }
    // Trestles standing in the current.
    for (const k of [-0.34, 0.34]) {
      const x = k * half, bed = terrainHeight(BRIDGE.x + x, BRIDGE.z);
      for (const s of [-1, 1]) m.ink(VERMILION, LACQUER).rod(0.15, 0.13, y(k) - bed + 0.5, x, (y(k) + bed) / 2 - 0.45, s * (w - 0.34), 0, 0, 0, 12);
      m.box(0.2, 0.26, BRIDGE.width - 0.1, x, y(k) - 0.55, 0).box(0.12, 0.2, BRIDGE.width - 0.3, x, 0.78, 0);
    }
    m.ink(GRANITE, STONE, { jitter: 0.1 });
    for (const s of [-1, 1]) m.box(0.9, 1.3, BRIDGE.width + 0.7, s * (half + 0.28), BRIDGE.base - 0.62, 0, 0, 0, 0, 0.05);
  });
}

// ---- The deck of the harp, the moon ring and the zigzag of planks -----------
function stage(m, solid) {
  const { radius: R, y: Y } = STAGE, chord = (z) => { const c = Math.cos(Math.PI / 8), a = Math.abs(z); return Math.min(R * c, R * c * Math.SQRT2 - a); };
  m.at(STAGE.x, Y, STAGE.z, () => {
    const boards = 38, top = R * Math.cos(Math.PI / 8);
    for (let i = 0; i < boards; i++) {
      const z = ((i + 0.5) / boards * 2 - 1) * top, x = chord(z);
      m.ink(AGED, TIMBER, { jitter: 0.15 }).box(2 * x, 0.06, 2 * top / boards - 0.014, 0, -0.03, z);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * TAU / 8, side = 2 * R * Math.sin(Math.PI / 8);
      m.ink(DARK, TIMBER, { jitter: 0.1 }).box(side + 0.08, 0.24, 0.10, Math.cos(i * TAU / 8) * (top + 0.03), -0.12, Math.sin(i * TAU / 8) * (top + 0.03), Math.PI / 2 - i * TAU / 8);
      const px = Math.cos(a) * (R - 0.2), pz = Math.sin(a) * (R - 0.2);
      m.ink(DARK, TIMBER).rod(0.15, 0.13, 3.6, px, -1.68, pz, 0, 0, 0, 10);
      m.ink(ROPE, CLOTH).ring(0.142, 0.022, px, -0.42, pz, 0, Math.PI / 2).ring(0.142, 0.022, px, -0.46, pz, 0, Math.PI / 2);
    }
    m.ink(DARK, TIMBER).box(2 * top, 0.2, 0.16, 0, -0.18, 1.6).box(2 * top, 0.2, 0.16, 0, -0.18, -1.6);
    // The moon ring: a great hoop of lacquered wood standing on the far edge.
    const ry = 2.98, rz = -3.22;
    m.ink(VERMILION, LACQUER).ring(2.98, 0.115, 0, ry, rz, 0, 0, 0, TAU, 14, 96);
    m.ink(BRASS, METAL);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + TAU / 24; m.at(Math.cos(a) * 2.98, ry + Math.sin(a) * 2.98, rz, () => m.ring(0.122, 0.013, 0, 0, 0, 0, Math.PI / 2, 0), { rz: a }); }
    m.ink(DARK, TIMBER);
    for (const s of [-1, 1]) {
      m.box(0.2, 0.62, 0.34, s * 1.02, 0.26, rz, 0, 0, -s * 0.36).box(0.95, 0.14, 0.52, s * 1.12, 0.07, rz);
      m.tube([[s * 1.5, 0.08, rz + 0.95], [s * 2.35, 0.75, rz + 0.42], [s * 2.62, 1.5, rz + 0.06]], 0.055, 0.045, 8);
    }
    // One small bell hangs from the top of the hoop.
    m.ink(ROPE, CLOTH).rod(0.006, 0.006, 0.42, 0, ry + 2.66, rz);
    m.ink(BRASS, METAL).turn([[0.082, 0], [0.074, 0.03], [0.062, 0.10], [0.05, 0.145], [0.02, 0.17], [0, 0.172]], 0, ry + 2.27, rz, 16);
    m.ink([0.75, 0.16, 0.12], CLOTH, { sway: (x, y) => Math.max(0, 0.12 - y) * 0.5, phase: 0.3 });
    m.sheet(1, 5, (u, v) => [(u - 0.5) * 0.055, -v * 0.34 + 0.1, 0]);
    // The player's stool, and paper lamps at the four diagonals.
    m.at(1.02, 0, 0.12, () => {
      m.ink(DARK, TIMBER);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.rod(0.024, 0.032, 0.44, a * 0.17, 0.22, b * 0.15, 0, b * 0.09, -a * 0.09);
      m.box(0.46, 0.05, 0.38, 0, 0.45, 0);
      m.ink([0.30, 0.035, 0.055], CLOTH).add(new THREE.SphereGeometry(1, 18, 10).scale(0.235, 0.062, 0.195), 0, 0.495, 0);
    });
    for (let i = 0; i < 4; i++) {
      const a = TAU * (i + 0.5) / 4, x = Math.cos(a) * 3.35, z = Math.sin(a) * 3.35;
      andon(m, x, 0, z, a);
      solid(STAGE.x + x, STAGE.z + z, Y - 0.2, Y + 0.7, 0.22);
    }
  });
  for (const s of [-1, 1]) solid(STAGE.x + s * 1.12, STAGE.z - 3.22, Y - 0.2, Y + 1.4, 0.42);
}

function andon(m, x, y, z, ry = 0, s = 1) {
  m.at(x, y, z, () => {
    m.ink(BLACK, LACQUER);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0.022, 0.52, 0.022, a * 0.14, 0.27, b * 0.14);
    m.box(0.34, 0.03, 0.34, 0, 0.05, 0).box(0.31, 0.02, 0.31, 0, 0.525, 0).box(0.31, 0.018, 0.018, 0, 0.29, 0.14).box(0.31, 0.018, 0.018, 0, 0.29, -0.14).box(0.018, 0.018, 0.31, 0.14, 0.29, 0).box(0.018, 0.018, 0.31, -0.14, 0.29, 0);
    m.ink([1.15, 0.78, 0.42], GLOW).box(0.262, 0.44, 0.262, 0, 0.29, 0, 0, 0, 0, 0.004);
  }, { ry, s });
}

function planks(m, solid) {
  for (let i = 1; i < PLANKS.length; i++) {
    const [ax, az] = PLANKS[i - 1], [bx, bz] = PLANKS[i], L = Math.hypot(bx - ax, bz - az), a = Math.atan2(bx - ax, bz - az);
    m.at((ax + bx) / 2, PLANK_Y, (az + bz) / 2, () => {
      for (const s of [-1, 1]) m.ink(AGED, TIMBER, { jitter: 0.12 }).box(0.56, 0.085, L + 0.7, s * 0.295 + 0.04 * (i % 2), -0.045 - 0.004 * (i % 2), 0.05 * s, 0, 0, 0, 0.02);
      for (const z of [-L / 2 + 0.1, L / 2 - 0.1]) {
        const bed = Math.min(-0.1, terrainHeight((ax + bx) / 2 + Math.sin(a) * z, (az + bz) / 2 + Math.cos(a) * z)) - PLANK_Y;
        m.ink(DARK, TIMBER).box(1.5, 0.12, 0.12, 0, -0.15, z);
        for (const s of [-1, 1]) m.rod(0.07, 0.062, -bed + 0.35, s * 0.62, bed / 2 + 0.05, z, 0, 0, 0, 8);
      }
    }, { ry: a });
  }
}
export const planksFloor = (x, z) => {
  if (x < 119 || x > 132 || z < 86 || z > 115) return null;
  for (let i = 1; i < PLANKS.length; i++) {
    const [ax, az] = PLANKS[i - 1], [bx, bz] = PLANKS[i], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const t = ((x - ax) * dx + (z - az) * dz) / L, off = Math.abs((x - ax) * dz - (z - az) * dx) / L;
    if (t > -0.4 && t < L + 0.4 && off < 0.62) return PLANK_Y;
  }
  return null;
};
export const stageFloor = (x, z) => {
  const dx = Math.abs(x - STAGE.x), dz = Math.abs(z - STAGE.z), c = STAGE.radius * Math.cos(Math.PI / 8);
  return dx < c && dz < c && dx + dz < c * Math.SQRT2 ? STAGE.y : null;
};

// ---- The afternoon room: a roof, four posts and nothing else ----------------
const VC = Math.cos(VERANDA.rotY), VS = Math.sin(VERANDA.rotY);
export const verandaWorld = (x, y, z) => new THREE.Vector3(VERANDA.x + x * VC + z * VS, VERANDA.y + y, VERANDA.z - x * VS + z * VC);
export const verandaLocal = (x, z) => { const dx = x - VERANDA.x, dz = z - VERANDA.z; return [dx * VC - dz * VS, dx * VS + dz * VC]; };
export const verandaFloor = (x, z) => {
  const [a, b] = verandaLocal(x, z);
  if (Math.abs(a) < 3.1 && b > -2.5 && b < 2.4) return VERANDA.y;
  // Two broad steps at the back, one shelf by the water.
  if (Math.abs(a) < 1.0 && b >= 2.4 && b < 3.35) return VERANDA.y - (b < 2.88 ? 0.36 : 0.72);
  return null;
};
export const HOOKS = [verandaWorld(-2.72, 1.72, -1.5), verandaWorld(2.72, 1.72, -1.5)];
export const CAT = { at: [-1.28, 0.10, 0.62], turn: 0.7 };
export const VAPOURS = [verandaWorld(0.98, 0.62, 0.78), verandaWorld(1.98, 0.42, 1.55)];

function hipRoof(m, hx, hz, y0, rise, ridge) {
  const drop = 0.30, side = (k, s, low, inset) => (u, v) => {
    const a = 2 * u - 1, open = 1 - v, up = rise * (0.70 * v + 0.30 * v * v) + 0.24 * Math.pow(Math.abs(a), 4) * open * open;
    const X = hx - inset, Z = hz - inset;
    const across = k ? a * Z * open : a * (X * open + ridge * v), out = k ? s * (X * open + ridge * v) : s * Z * open;
    return k ? [out, y0 + up - low, across * s, u * 1.6, v] : [across * s, y0 + up - low, out, u * 2.2, v];
  };
  for (const k of [0, 1]) for (const s of [-1, 1]) {
    m.ink([0.40, 0.32, 0.21], THATCH).sheet(16, 10, side(k, s, 0, 0));
    const lip = side(k, s, 0, 0), under = side(k, s, drop, 0.10);
    m.sheet(16, 1, (u, v) => { const p = (v < 0.5 ? lip : under)(u, 0); return [p[0], p[1], p[2], u * 2.2, v * 0.13]; });
    m.ink([0.46, 0.37, 0.24], REED).sheet(16, 8, (u, v) => { const p = side(k, s, drop, 0.10)(u, v * 0.97); return [p[0], p[1], p[2], u, v * 0.9]; });
    // Bamboo rafters, seen from the hammock.
    m.ink([0.50, 0.40, 0.20], GLAZE, { jitter: 0.15 });
    for (let i = 1; i < 12; i++) m.tube([0, 0.5, 1].map((v) => side(k, s, drop + 0.05, 0.12)(i / 12, v * 0.96)), 0.026, 0.02, 6, 5);
  }
  m.ink([0.30, 0.24, 0.16], THATCH).add(new THREE.CylinderGeometry(0.19, 0.19, ridge * 2 + 0.7, 10, 1).rotateZ(Math.PI / 2), 0, y0 + rise + 0.05, 0);
  m.ink([0.36, 0.42, 0.18], GLAZE);
  for (const [y, z] of [[0.24, 0], [0.12, 0.19], [0.12, -0.19]]) m.tube([[-ridge - 0.75, y0 + rise + y, z], [ridge + 0.75, y0 + rise + y, z]], 0.038, 0.034, 7, 3);
  for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) m.tube([[i * ridge * 0.5, y0 + rise + 0.32, s * -0.10], [i * ridge * 0.5, y0 + rise - 0.10, s * 0.33]], 0.03, 0.026, 6, 2);
}

function veranda(m, solid) {
  m.at(VERANDA.x, VERANDA.y, VERANDA.z, () => {
    for (let i = 0; i < 24; i++) m.ink(CEDAR, TIMBER, { jitter: 0.12 }).box(6.2, 0.055, 4.86 / 24 - 0.008, 0, -0.028, -2.46 + (i + 0.5) * 4.86 / 24);
    m.ink(DARK, TIMBER).box(6.3, 0.22, 0.12, 0, -0.17, -2.42).box(6.3, 0.22, 0.12, 0, -0.17, 2.34).box(0.12, 0.22, 4.7, -3.06, -0.17, 0).box(0.12, 0.22, 4.7, 3.06, -0.17, 0);
    for (const x of [-2.8, 0, 2.8]) for (const z of [-2.1, 0, 2.1]) {
      const w = verandaWorld(x, 0, z), g = Math.min(terrainHeight(w.x, w.z), 0.9) - VERANDA.y;
      m.ink(DARK, TIMBER).box(0.17, -g + 0.4, 0.17, x, g / 2 - 0.25, z);
      m.ink(GRANITE, STONE).add(boulder(80 + x * 3 + z, 0.34, 0.2, 0.32, 2), x, g + 0.02, z);
    }
    for (const [i, d] of [[0, 0.36], [1, 0.72]]) m.ink(AGED, TIMBER, { jitter: 0.1 }).box(1.9, 0.07, 0.46, 0, -d - 0.035, 2.64 + 0.48 * i).box(0.08, 0.5, 0.4, -0.8, -d - 0.3, 2.62 + 0.48 * i).box(0.08, 0.5, 0.4, 0.8, -d - 0.3, 2.62 + 0.48 * i);
    // Posts, tie beams and braces.
    for (const x of [-2.86, 2.86]) for (const z of [-2.2, 2.16]) {
      m.ink(DARK, TIMBER).box(0.17, 2.72, 0.17, x, 1.36, z, 0, 0, 0, 0.02);
      for (const [dx, dz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]]) m.box(0.09, 0.78, 0.09, x + dx * 0.27, 2.33, z + dz * 0.27, 0, dz * -0.78, dx * 0.78);
      const w = verandaWorld(x, 0, z);
      solid(w.x, w.z, VERANDA.y - 0.5, VERANDA.y + 2.6, 0.14);
    }
    // Two more carry the hammock, by an iron eye each.
    for (const s of [-1, 1]) {
      m.ink(DARK, TIMBER).box(0.13, 2.66, 0.13, s * 2.86, 1.33, -1.5, 0, 0, 0, 0.016);
      m.ink(IRON, METAL).rod(0.011, 0.011, 0.10, s * 2.77, 1.72, -1.5, 0, 0, Math.PI / 2).ring(0.026, 0.007, s * 2.715, 1.72, -1.5);
      const w = verandaWorld(s * 2.86, 0, -1.5);
      solid(w.x, w.z, VERANDA.y - 0.5, VERANDA.y + 2.6, 0.12);
    }
    for (const z of [-2.2, 2.16]) m.ink(DARK, TIMBER).box(6.6, 0.2, 0.15, 0, 2.66, z);
    for (const x of [-2.86, 0, 2.86]) m.ink(DARK, TIMBER).box(0.15, 0.2, 5.1, x, 2.72, 0);
    hipRoof(m, 4.05, 3.35, 2.72, 2.05, 1.05);
    // Reed blinds on the western side, one let down, one rolled halfway.
    const blind = (x0, z0, x1, z1, len, phase) => {
      const top = 2.5;
      m.ink([0.56, 0.44, 0.22], REED, { sway: (x, y) => 0.10 * Math.max(0, (top - y) / 2.2) ** 2, phase });
      m.sheet(6, 16, (u, v) => [x0 + (x1 - x0) * u, top - v * len, z0 + (z1 - z0) * u, u * 3, v * len]);
      m.ink([0.40, 0.31, 0.16], GLAZE, { sway: 0.10 * (len / 2.2) ** 2, phase });
      m.tube([[x0, top - len - 0.05, z0], [x1, top - len - 0.05, z1]], len > 1.6 ? 0.022 : 0.075, undefined, 8, 3);
      m.ink([0.45, 0.09, 0.05], CLOTH, { sway: 0.13, phase: phase + 0.2 });
      for (const u of [0.18, 0.82]) m.rod(0.010, 0.022, 0.18, x0 + (x1 - x0) * u, top - len - 0.18, z0 + (z1 - z0) * u);
    };
    blind(-2.95, -1.95, -2.95, -0.05, 1.95, 0.1);
    blind(-2.95, 0.10, -2.95, 1.92, 1.05, 0.6);
    blind(1.0, 2.24, 2.7, 2.24, 1.55, 0.35);
    // Three glass bells, each with a strip of paper to catch the breeze.
    for (const [i, [x, c]] of [[-1.5, [0.42, 0.70, 0.80]], [0.35, [0.80, 0.42, 0.46]], [1.9, [0.55, 0.78, 0.50]]].entries()) {
      m.ink(ROPE, CLOTH).rod(0.004, 0.004, 0.58, x, 2.45, -2.62);
      m.ink(c, GLAZE, { sway: 0.02, phase: i * 0.31 }).turn([[0.058, 0], [0.080, 0.03], [0.087, 0.075], [0.068, 0.118], [0.028, 0.142], [0, 0.145]], x, 2.05, -2.62, 16);
      m.ink(PAPER, CLOTH, { sway: (a, b) => 0.05 + 0.20 * Math.max(0, 0.02 - b), phase: i * 0.31 }).add(new THREE.PlaneGeometry(0.075, 0.30, 1, 4).translate(0, -0.2, 0), x, 2.0, -2.62);
      m.ink(ROPE, CLOTH, { sway: 0.04, phase: i * 0.31 }).rod(0.003, 0.003, 0.12, x, 2.0, -2.62);
    }
    // The low table: iron kettle, two cups, slices of watermelon, a fan.
    m.at(1.0, 0, 0.8, () => {
      m.ink([0.23, 0.085, 0.035], LACQUER).turn([[0, 0.27], [0.50, 0.27], [0.525, 0.285], [0.525, 0.31], [0.50, 0.325], [0, 0.325]], 0, 0, 0, 40);
      for (let i = 0; i < 4; i++) m.box(0.06, 0.28, 0.06, Math.cos(i * TAU / 4 + 0.78) * 0.33, 0.14, Math.sin(i * TAU / 4 + 0.78) * 0.33);
      m.ink(IRON, METAL).turn([[0.07, 0.33], [0.135, 0.36], [0.15, 0.41], [0.12, 0.46], [0.055, 0.485], [0.05, 0.495], [0.018, 0.50], [0.02, 0.525], [0, 0.53]], -0.14, 0, -0.12, 20);
      m.tube([[-0.02, 0.41, -0.05], [0.055, 0.44, 0], [0.075, 0.49, 0.012]], 0.022, 0.012, 7).ring(0.115, 0.008, -0.14, 0.47, -0.12, 0.5, 0, 0, Math.PI);
      for (const [x, z] of [[0.16, 0.20], [0.27, -0.10]]) {
        m.ink([0.20, 0.36, 0.34], GLAZE).turn([[0.022, 0.327], [0.034, 0.335], [0.041, 0.365], [0.042, 0.40], [0.038, 0.40], [0.035, 0.365], [0, 0.345]], x, 0, z, 16);
        m.ink([0.22, 0.26, 0.05], GLAZE).add(new THREE.CircleGeometry(0.036, 14).rotateX(-Math.PI / 2), x, 0.386, z);
      }
      m.ink([0.74, 0.76, 0.78], GLAZE).turn([[0.07, 0.327], [0.16, 0.342], [0.175, 0.352], [0.155, 0.347], [0, 0.338]], -0.18, 0, 0.25, 26);
      for (let i = 0; i < 3; i++) m.at(-0.18 + (i - 1) * 0.055, 0.345, 0.25, () => {
        const wedge = (r, t) => new THREE.CylinderGeometry(r, r, t, 12, 1, false, 0, 1.15).rotateX(Math.PI / 2).rotateZ(0.99 - Math.PI);
        m.ink([0.80, 0.085, 0.07], GLAZE).add(wedge(0.105, 0.028), 0, 0.125, 0);
        m.ink([0.70, 0.80, 0.62], GLAZE).add(wedge(0.113, 0.027), 0, 0.125, 0);
        m.ink([0.04, 0.20, 0.05], GLAZE).add(wedge(0.12, 0.026), 0, 0.125, 0);
      }, { ry: 1.35 + i * 0.12, rx: -0.12 });
    });
    const cushion = (x, z, ry, c) => m.ink(c, CLOTH).add(sheetGeometry9(), x, 0.0, z, ry);
    cushion(1.0, 1.62, 0.1, [0.10, 0.17, 0.33]);
    cushion(0.05, 0.66, 0.3, [0.42, 0.12, 0.10]);
    cushion(CAT.at[0], CAT.at[2], CAT.turn, [0.13, 0.25, 0.22]);
    // Kayaributa: the clay pig that keeps the mosquitoes away.
    m.at(1.98, 0, 1.55, () => {
      const pig = (x, y, z) => {
        let d = Math.abs(ball(x, y, z, 0, 0.15, 0, 0.17, 0.135, 0.13)) - 0.011;
        d = smin(d, Math.max(Math.abs(Math.hypot(y - 0.155, z) - 0.062) - 0.012, Math.abs(x - 0.19) - 0.045), 0.05);
        d = Math.max(d, -(Math.max(Math.hypot(y - 0.155, z) - 0.050, 0.10 - x)));
        d = Math.max(d, -(Math.max(Math.hypot(y - 0.15, z) - 0.085, x + 0.10)));
        for (const s of [-1, 1]) {
          d = smin(d, ball(x, y, z, 0.105, 0.285, s * 0.062, 0.022, 0.045, 0.030), 0.03);
          for (const a of [-0.09, 0.09]) d = smin(d, limb(x, y, z, [a, 0.07, s * 0.065], [a * 1.1, 0.018, s * 0.075], 0.030, 0.024), 0.03);
        }
        return d;
      };
      m.ink([1, 1, 1], GLAZE).add(sculptGeometry(pig, [-0.23, -0.02, -0.19, 0.28, 0.36, 0.19], 0.013, (x, y, z, a, b) => {
        const eye = Math.hypot(x - 0.158, y - 0.215, Math.abs(z) - 0.055) < 0.020;
        return eye ? [0.02, 0.02, 0.02] : Math.hypot(x + 0.02, y - 0.2, Math.abs(z) - 0.1) < 0.055 ? [0.16, 0.34, 0.20] : [0.66, 0.62, 0.54];
      }));
    }, { ry: -2.3 });
    // A round fan, a book left open, a pair of geta on the lower step.
    m.at(0.42, 0.012, 1.42, () => {
      m.ink(PAPER, CLOTH).add(new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2), 0, 0.012, 0);
      m.ink([0.10, 0.22, 0.42], CLOTH);
      for (const [x, z, r] of [[-0.04, -0.04, 0.045], [0.05, 0.01, 0.036], [0.0, 0.07, 0.030]]) m.add(new THREE.RingGeometry(r * 0.35, r, 18).rotateX(-Math.PI / 2), x, 0.014, z);
      m.ink([0.45, 0.33, 0.14], GLAZE).box(0.018, 0.008, 0.30, 0, 0.010, 0.22);
    }, { ry: 0.8 });
    m.at(-0.5, 0.01, 1.2, () => { for (const s of [-1, 1]) m.ink(PAPER, CLOTH).sheet(8, 1, (u, v) => [s * u * 0.13, 0.012 + 0.028 * Math.sin(u * 2.6), (v - 0.5) * 0.18]); }, { ry: -0.5 });
    m.at(0.4, -0.72, 3.1, () => {
      for (const s of [-1, 1]) {
        m.ink(PALE, TIMBER).box(0.095, 0.022, 0.24, s * 0.075, 0.062, 0).box(0.095, 0.05, 0.022, s * 0.075, 0.03, 0.05).box(0.095, 0.05, 0.022, s * 0.075, 0.03, -0.06);
        m.ink([0.45, 0.05, 0.07], CLOTH).tube([[s * 0.075, 0.075, -0.075], [s * 0.075 + 0.028, 0.105, -0.02], [s * 0.075 + 0.04, 0.075, 0.035]], 0.009, 0.007, 6, 6).tube([[s * 0.075, 0.075, -0.075], [s * 0.075 - 0.028, 0.105, -0.02], [s * 0.075 - 0.04, 0.075, 0.035]], 0.009, 0.007, 6, 6);
      }
    });
    andon(m, 2.5, 0, 0.35, 0.3);
    andon(m, -2.45, 0, 1.85, 0.1);
  }, { ry: VERANDA.rotY });
  const t = verandaWorld(1.0, 0, 0.8);
  solid(t.x, t.z, VERANDA.y - 0.2, VERANDA.y + 0.6, 0.46);
}
// A square cushion: thin at the hem, plump in the middle, tied at the centre.
const sheetGeometry9 = () => {
  const g = new THREE.SphereGeometry(1, 26, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.pow(x ** 4 + z ** 4, 0.25) || 1, r = Math.hypot(x, z), k = r / l;
    const px = x * k * 0.29, pz = z * k * 0.29;
    p.setXYZ(i, px, 0.055 + y * 0.055 * (1 - 0.55 * Math.exp(-(px * px + pz * pz) * 900)), pz);
  }
  g.computeVertexNormals();
  return g;
};

/** The hammock hangs from two hooks and turns about the line between them. */
export function hammockGeometry() {
  const m = modeller(12), L = HOOKS[0].distanceTo(HOOKS[1]) / 2, w = 0.62;
  // u along, v across. The cloth starts 0.85 m from each hook.
  const cloth = (u, v) => {
    const a = 2 * u - 1, x = a * (L - 0.85), s = 2 * v - 1;
    const low = -1.02 + 0.52 * a * a, open = 0.62 + 0.38 * (1 - a * a);
    return [x, low + 0.30 * s * s * open + 0.012 * Math.sin(v * 40), s * w * open, u * 4, v * 1.2];
  };
  m.ink([0.74, 0.68, 0.55], CLOTH).sheet(26, 12, cloth);
  m.ink([0.16, 0.29, 0.42], CLOTH);
  for (const v of [0.06, 0.16, 0.84, 0.94]) m.sheet(26, 1, (u, k) => { const p = cloth(u, v + (k - 0.5) * 0.05); return [p[0], p[1] + 0.006, p[2]]; });
  m.ink(ROPE, CLOTH);
  for (const s of [-1, 1]) for (let i = 0; i <= 8; i++) { const p = cloth(s < 0 ? 0 : 1, i / 8); m.tube([[p[0], p[1], p[2]], [s * (L - 0.42), -0.22, p[2] * 0.25], [s * L, 0, 0]], 0.008, 0.008, 4, 6); }
  for (const s of [-1, 1]) m.ink(DARK, TIMBER).rod(0.02, 0.02, 1.02, s * (L - 0.86), -0.42, 0, 0, Math.PI / 2, 0, 8);
  // Fringe along both hems, and a pillow.
  m.ink([0.74, 0.68, 0.55], CLOTH, { sway: (x, y) => Math.max(0, -y) * 0.25 });
  for (let i = 1; i < 40; i++) for (const v of [0, 1]) { const p = cloth(i / 40, v); m.add(new THREE.PlaneGeometry(0.035, 0.13, 1, 1).translate(0, -0.065, 0), p[0], p[1], p[2]); }
  m.ink([0.62, 0.30, 0.25], CLOTH).add(sheetGeometry9().scale(0.72, 1, 1.0), 1.22, -0.70, 0, 0, 0, 0.42);
  return m.build();
}

// ---- Flowers for the stall and for the hand ---------------------------------
export function bloom(m, type, x, y, z, s, color, ry = 0, tilt = 0) {
  const shade = (k) => color.map((c) => c * k);
  m.at(x, y, z, () => {
    if (type === 'tulip') {
      for (let i = 0; i < 6; i++) m.ink(shade(i % 2 ? 1 : 0.82), PETAL).at(0, 0, 0, () => m.sheet(2, 3, (u, v) => { const w = Math.sin(Math.min(1, v * 1.15 + 0.12) * 2.6) * 0.42, a = 2 * u - 1; return [a * w, v * 1.25, 0.20 + 0.20 * Math.sin(v * 2.5) - 0.10 * a * a]; }), { ry: i * TAU / 6 });
    } else if (type === 'rose') {
      for (const [n, r, h, k] of [[3, 0.14, 0.62, 0.62], [4, 0.30, 0.56, 0.8], [5, 0.50, 0.44, 1], [6, 0.68, 0.28, 1.12]]) for (let i = 0; i < n; i++) {
        m.ink(shade(k), PETAL).at(0, 0, 0, () => m.sheet(3, 2, (u, v) => { const a = (u - 0.5) * TAU / n * 1.35, R = r * (0.35 + 0.75 * v) * (1 + 0.10 * (v > 0.9 ? 1 : 0)); return [Math.sin(a) * R, h * Math.sqrt(v) * (1.1 - 0.2 * Math.abs(2 * u - 1)), Math.cos(a) * R]; }), { ry: i * TAU / n + r * 9 });
      }
    } else if (type === 'daisy' || type === 'sun') {
      const n = type === 'sun' ? 15 : 12, core = type === 'sun' ? 0.34 : 0.22;
      for (let i = 0; i < n; i++) m.ink(shade(0.85 + 0.3 * (i % 2)), PETAL).at(0, 0.02 * (i % 2), 0, () => m.sheet(1, 2, (u, v) => { const a = 2 * u - 1; return [a * 0.17 * Math.sin(v * 2.4 + 0.5), 0.10 * v - 0.13 * v * v, core * 0.8 + v * 0.75]; }), { ry: i * TAU / n });
      m.ink(type === 'sun' ? [0.10, 0.045, 0.015] : [0.85, 0.52, 0.06], PETAL).orb(core, 0, 0.02, 0, 1, 0.42, 1, 6);
    } else if (type === 'lavender') {
      m.ink(color, PETAL, { jitter: 0.25 });
      for (let i = 0; i < 9; i++) m.add(new THREE.OctahedronGeometry(0.17 * (1 - i * 0.075), 0).scale(1, 0.75, 1), 0.03 * Math.sin(i * 2), i * 0.20, 0.03 * Math.cos(i * 2), i * 0.7);
    } else if (type === 'mist') {
      m.ink(color, PETAL, { jitter: 0.15 });
      for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.9 * Math.sqrt(i / 16); m.add(new THREE.OctahedronGeometry(0.10, 0), Math.cos(a) * r, 0.5 + 0.35 * Math.sin(i * 3.1) - r * 0.3, Math.sin(a) * r); }
    } else if (type === 'ball') {
      for (let i = 0; i < 46; i++) { const h = 1 - 1.55 * (i + 0.5) / 46, a = i * 2.39996, r = Math.sqrt(1 - h * h); m.ink(shade(0.72 + 0.5 * ((i * 0.618) % 1)), PETAL).at(Math.cos(a) * r * 0.72, 0.3 + h * 0.6, Math.sin(a) * r * 0.72, () => m.add(new THREE.PlaneGeometry(0.27, 0.27), 0, 0, 0, 0, 0, i), { ry: Math.PI / 2 - a, rx: -Math.asin(h) * 0.9 }); }
    }
  }, { ry, rx: tilt, s });
}

const POSY = [
  ['rose', 0.085, [0.86, 0.32, 0.38]], ['rose', 0.08, [0.95, 0.70, 0.62]], ['ball', 0.085, [0.40, 0.48, 0.86]], ['tulip', 0.085, [0.93, 0.62, 0.70]],
  ['daisy', 0.085, [0.93, 0.92, 0.86]], ['lavender', 0.075, [0.42, 0.28, 0.72]], ['mist', 0.10, [0.92, 0.92, 0.90]], ['rose', 0.075, [0.88, 0.50, 0.20]],
];
/** A bouquet in its paper, held at the origin, opening towards +y. */
export function bouquetGeometry() {
  const m = modeller(77);
  for (let i = 0; i < 19; i++) {
    const a = i * 2.39996, r = 0.155 * Math.sqrt(i / 19), h = 0.425 - r * r * 2.6 + 0.02 * Math.sin(i * 5), [type, s, c] = POSY[i % POSY.length];
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    m.ink([0.09, 0.19, 0.06], PETAL).tube([[x * 0.12, -0.06, z * 0.12], [x * 0.6, h * 0.55, z * 0.6], [x, h, z]], 0.0035, 0.003, 4, 4);
    bloom(m, type, x * 1.12, h, z * 1.12, s * 1.22, c.map((v) => v * 0.56), i, 0.9 * r / 0.155 * 0.6);
  }
  m.ink([0.10, 0.24, 0.08], PETAL, { jitter: 0.2 });
  for (let i = 0; i < 16; i++) m.at(0, 0.12, 0, () => m.sheet(2, 4, (u, v) => [(u - 0.5) * 0.075 * Math.sin(v * 3.0 + 0.1), v * 0.23, 0.05 + 0.15 * v + 0.06 * v * v]), { ry: i * 2.4 });
  // Two sheets of paper folded round the stems, and a satin ribbon.
  for (const [k, c] of [[0, [0.46, 0.37, 0.27]], [1, [0.55, 0.52, 0.48]]]) m.ink(c, CLOTH).sheet(30, 5, (u, v) => {
    const a = u * 5.5 + k * 2.3, flare = 0.022 + 0.185 * Math.pow(v, 1.25) + 0.012 * k, crimp = 1 + 0.05 * Math.sin(a * 7) * v;
    return [Math.cos(a) * flare * crimp, -0.09 + v * 0.36 + 0.045 * v * Math.sin(a * 3.5 + k), Math.sin(a) * flare * crimp];
  });
  m.ink([0.62, 0.07, 0.13], LACQUER).ring(0.034, 0.010, 0, -0.03, 0, 0, Math.PI / 2, 0, TAU, 6, 20);
  for (const s of [-1, 1]) {
    m.sheet(10, 1, (u, v) => { const a = u * TAU; return [s * (0.045 - 0.045 * Math.cos(a)), -0.03 + 0.032 * Math.sin(a), 0.045 + (v - 0.5) * 0.026]; });
    m.ink([0.62, 0.07, 0.13], LACQUER, { sway: (x, y) => Math.max(0, -y - 0.04) * 0.4, phase: s * 0.3 }).sheet(1, 8, (u, v) => [s * (0.01 + 0.05 * v) + (u - 0.5) * 0.024, -0.04 - v * 0.20, 0.045 + 0.018 * Math.sin(v * 7 + s)]);
    m.ink([0.62, 0.07, 0.13], LACQUER);
  }
  return m.build();
}

const SC = Math.cos(STALL.rotY), SS = Math.sin(STALL.rotY);
export const stallWorld = (x, z, y = 0) => { const wx = STALL.x + x * SC + z * SS, wz = STALL.z - x * SS + z * SC; return new THREE.Vector3(wx, terrainHeight(STALL.x, STALL.z) + y, wz); };

function gift(m, x, y, z, w, h, d, paper, ribbon, ry = 0) {
  m.at(x, y, z, () => {
    m.ink(paper, CLOTH).box(w, h, d, 0, h / 2, 0, 0, 0, 0, 0.004);
    m.ink(ribbon, LACQUER).box(w + 0.006, h + 0.004, d * 0.13, 0, h / 2, 0, 0, 0, 0, 0.002).box(w * 0.13, h + 0.004, d + 0.006, 0, h / 2, 0, 0, 0, 0, 0.002);
    for (const s of [-1, 1]) m.sheet(10, 1, (u, v) => { const a = u * TAU, r = w * 0.17; return [s * r * (1 - Math.cos(a)), h + 0.006 + r * 0.75 * Math.abs(Math.sin(a)) + 0.004, (v - 0.5) * d * 0.13 + s * 0.01 * Math.sin(a)]; });
  }, { ry });
}

function stall(m, solid) {
  const y = terrainHeight(STALL.x, STALL.z);
  // It stands on a terrace; whatever is beside it still finds its own footing.
  const footing = (a, b) => { const p = stallWorld(a, b); return terrainHeight(p.x, p.z) - y; };
  m.at(STALL.x, y, STALL.z, () => {
    // A barrow with two tall wheels and a pair of legs.
    m.ink([0.20, 0.36, 0.34], LACQUER);
    m.box(2.5, 0.08, 1.05, 0, 0.72, 0).box(2.56, 0.17, 0.05, 0, 0.66, 0.52).box(2.56, 0.17, 0.05, 0, 0.66, -0.52).box(0.05, 0.17, 1.05, 1.27, 0.66, 0).box(0.05, 0.17, 1.05, -1.27, 0.66, 0);
    for (const s of [-1, 1]) m.box(0.07, 0.62, 0.07, 1.08, 0.29, s * 0.42).box(0.12, 0.03, 0.12, 1.08, 0.0, s * 0.42).box(0.06, 0.20, 0.10, -0.62, 0.56, s * 0.40);
    // The wheels carry it: rims on the ground, one axle through both naves.
    m.ink(IRON, METAL).rod(0.022, 0.022, 1.30, -0.62, 0.508, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) m.at(-0.62, 0.508, s * 0.60, () => {
      m.ink([0.62, 0.50, 0.36], TIMBER).ring(0.47, 0.034, 0, 0, 0, 0, 0, 0, TAU, 8, 40).rod(0.07, 0.07, 0.13, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 12; i++) m.box(0.028, 0.46, 0.036, Math.sin(i * TAU / 12) * 0.24, Math.cos(i * TAU / 12) * 0.24, 0, 0, 0, -i * TAU / 12);
      m.ink(IRON, METAL).ring(0.505, 0.012, 0, 0, 0, 0, 0, 0, TAU, 6, 40);
    });
    // Three tiers of shelves going up at the back.
    for (const [k, h] of [[-0.02, 0.98], [-0.32, 1.26]]) m.ink([0.62, 0.50, 0.36], TIMBER, { jitter: 0.1 }).box(2.42, 0.035, 0.27, 0, h, k).box(0.03, h - 0.74, 0.25, -1.19, (h + 0.74) / 2, k).box(0.03, h - 0.74, 0.25, 1.19, (h + 0.74) / 2, k);
    // Turned posts and a striped awning with a scalloped hem.
    for (const sx of [-1, 1]) for (const [z, h] of [[0.48, 2.42], [-0.46, 2.86]]) m.ink([0.20, 0.36, 0.34], LACQUER).rod(0.03, 0.026, h - 0.7, sx * 1.2, (h + 0.72) / 2, z);
    const roof = (u, v) => [(u - 0.5) * 3.0, 2.92 - 0.60 * v + 0.07 * Math.sin(v * Math.PI) * -1, -0.62 + v * 1.75];
    const stripes = 14;
    for (let i = 0; i < stripes; i++) {
      const c = i % 2 ? [0.60, 0.565, 0.50] : [0.47, 0.075, 0.085];
      m.ink(c, CLOTH, { sway: (x, yy, z) => 0.05 * Math.max(0, (z + 0.4) / 1.5), phase: 0.2 });
      m.sheet(2, 6, (u, v) => roof((i + u) / stripes, v));
      m.ink(c, CLOTH, { sway: (x, yy) => 0.05 + 0.35 * Math.max(0, 2.32 - yy), phase: 0.2 });
      m.sheet(6, 2, (u, v) => { const p = roof((i + u) / stripes, 1); return [p[0], p[1] - v * (0.13 + 0.075 * Math.sin(u * Math.PI)), p[2] + 0.01]; });
    }
    m.ink([0.62, 0.50, 0.36], TIMBER).box(3.0, 0.04, 0.04, 0, 2.89, -0.6).box(3.0, 0.035, 0.035, 0, 2.30, 1.10);
    for (const s of [-1, 1]) m.tube([[s * 1.2, 1.95, 0.48], [s * 1.36, 2.2, 0.85], [s * 1.42, 2.30, 1.10]], 0.016, 0.014, 6);
    // Lamps on a wire under the awning.
    m.ink(IRON, METAL).tube([[-1.42, 2.28, 1.02], [-0.7, 2.13, 1.02], [0, 2.09, 1.02], [0.7, 2.13, 1.02], [1.42, 2.28, 1.02]], 0.005, 0.005, 4, 24);
    for (let i = 0; i < 7; i++) { const x = -1.2 + i * 0.4; m.ink([1.4, 0.95, 0.45], GLOW).orb(0.036, x, 2.045 + 0.10 * (x / 1.4) ** 2 + 0.03, 1.02, 1, 1.25, 1, 7); }
    // Zinc pails full of flowers.
    const hue = (c) => c.map((x) => 0.80 * x); // petals in full sun must keep their drawing
    const kinds = [
      ['tulip', [0.90, 0.22, 0.25]], ['rose', [0.92, 0.66, 0.60]], ['daisy', [0.93, 0.92, 0.88]], ['lavender', [0.40, 0.28, 0.72]], ['sun', [0.98, 0.62, 0.06]],
      ['ball', [0.34, 0.46, 0.88]], ['tulip', [0.98, 0.76, 0.22]], ['rose', [0.72, 0.07, 0.10]], ['mist', [0.92, 0.93, 0.92]], ['daisy', [0.93, 0.44, 0.52]], ['tulip', [0.90, 0.60, 0.80]], ['rose', [0.96, 0.86, 0.70]],
      ['ball', [0.82, 0.46, 0.66]], ['lavender', [0.62, 0.36, 0.66]], ['daisy', [0.98, 0.72, 0.30]], ['rose', [0.90, 0.42, 0.36]],
    ];
    const pail = (x, yy, z, [type, color], k, big = 1) => m.at(x, yy, z, () => {
      m.ink([0.62, 0.66, 0.68], METAL).turn([[0.075, 0], [0.082, 0.01], [0.108, 0.20], [0.116, 0.205], [0.112, 0.21], [0.104, 0.20], [0.09, 0.12], [0, 0.12]], 0, 0, 0, 18).ring(0.098, 0.004, 0, 0.13, 0, 0, Math.PI / 2, 0, TAU, 5, 20);
      const n = type === 'sun' ? 5 : type === 'ball' ? 5 : type === 'lavender' ? 13 : 8, size = { tulip: 0.052, rose: 0.066, daisy: 0.060, sun: 0.088, lavender: 0.050, ball: 0.092, mist: 0.10 }[type];
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + k, r = 0.135 * Math.sqrt((i + 0.4) / n), h = 0.38 - 1.6 * r * r + m.rand(-0.03, 0.04), px = Math.cos(a) * r, pz = Math.sin(a) * r;
        m.ink([0.075, 0.17, 0.05], PETAL).tube([[px * 0.3, 0.10, pz * 0.3], [px * 0.8, h * 0.7, pz * 0.8], [px, h, pz]], 0.004, 0.003, 4, 3);
        bloom(m, type, px, h, pz, size, hue(color), a, r * 3.4);
      }
      m.ink([0.085, 0.20, 0.06], PETAL, { jitter: 0.25 });
      for (let i = 0; i < 9; i++) m.at(0, 0.16, 0, () => m.sheet(1, 4, (u, v) => [(u - 0.5) * 0.05 * Math.sin(v * 3.0 + 0.1), v * 0.17, 0.05 + 0.10 * v + 0.05 * v * v]), { ry: i * 2.4 + k });
    }, { s: big });
    for (let i = 0; i < 7; i++) pail(-1.02 + i * 0.34, 0.76, 0.30, kinds[i], i);
    for (let i = 0; i < 6; i++) pail(-0.86 + i * 0.345, 1.0, -0.04, kinds[7 + i], i * 2);
    for (let i = 0; i < 5; i++) pail(-0.98 + i * 0.36, 1.28, -0.33, kinds[(11 + i) % 16], i * 3);
    for (const [i, [x, z]] of [[-1.55, 0.72], [-1.25, 1.05], [1.55, 0.82], [1.72, 0.40], [0.72, 0.98]].entries()) pail(x, footing(x, z) - 0.018, z, kinds[(i * 3 + 4) % 16], i, 1.35);
    gift(m, 0.98, 1.28, -0.33, 0.24, 0.13, 0.17, [0.16, 0.30, 0.42], [0.90, 0.76, 0.40], 0.2);
    gift(m, 1.00, 1.41, -0.33, 0.16, 0.10, 0.13, [0.58, 0.50, 0.42], [0.50, 0.05, 0.08], -0.25);
    gift(m, 1.08, 1.0, -0.03, 0.15, 0.12, 0.15, [0.72, 0.30, 0.36], [0.92, 0.90, 0.84], 0.4);
    // A slate with one word on it: flower.
    m.at(1.95, footing(1.95, 1.15) - 0.015, 1.15, () => {
      m.ink([0.62, 0.50, 0.36], TIMBER);
      for (const s of [-1, 1]) { m.box(0.045, 0.98, 0.03, -0.27, 0.48, s * 0.13, 0, s * 0.27).box(0.045, 0.98, 0.03, 0.27, 0.48, s * 0.13, 0, s * 0.27).box(0.56, 0.045, 0.03, 0, 0.93, s * 0.025); }
      m.ink([0.030, 0.042, 0.040], PAINT).box(0.50, 0.66, 0.018, 0, 0.56, 0.118, 0, 0.0, 0);
      m.ink([0.86, 0.84, 0.76], PAINT);
      const stroke = (pts, w = 0.013) => m.tube(pts.map(([a, b]) => [a, b, 0.129]), w, w * 0.8, 5, 6);
      m.at(0, 0.56, 0, () => {
        stroke([[-0.15, 0.17], [0, 0.175], [0.16, 0.18]]); stroke([[-0.06, 0.24], [-0.055, 0.12]]); stroke([[0.07, 0.25], [0.055, 0.12]]);
        stroke([[-0.05, 0.10], [-0.10, 0.02], [-0.17, -0.05]]); stroke([[-0.09, 0.03], [-0.09, -0.19]]);
        stroke([[0.14, 0.06], [0.07, 0.01], [0.00, -0.03]]); stroke([[0.02, 0.10], [0.02, -0.12], [0.05, -0.17], [0.13, -0.17], [0.17, -0.14], [0.17, -0.09]]);
      });
    }, { ry: -0.35 });
    bicycle(m.at.bind(m), m);
  }, { ry: STALL.rotY });
  for (const x of [-0.9, 0, 0.9]) { const w = stallWorld(x, 0); solid(w.x, w.z, y - 0.4, y + 2.2, 0.62); }
  const b = stallWorld(-2.35, 0.1); solid(b.x, b.z, y - 0.4, y + 1, 0.45);
}

/** Where the barrow and what surrounds it touch the terrace: x, z, reach, turn, depth. */
export const stallContacts = () => [
  [0, 0, 1.75, 0.95, 0.42], [-0.62, 0.60, 0.42, 0.13, 0.8], [-0.62, -0.60, 0.42, 0.13, 0.8], [1.08, 0.42, 0.17, 0.17, 0.8], [1.08, -0.42, 0.17, 0.17, 0.8],
  [-1.55, 0.72, 0.27, 0.27, 0.85], [-1.25, 1.05, 0.27, 0.27, 0.85], [1.55, 0.82, 0.27, 0.27, 0.85], [1.72, 0.40, 0.27, 0.27, 0.85], [0.72, 0.98, 0.27, 0.27, 0.85],
  [1.95, 1.15, 0.42, 0.26, 0.6], [-2.42, 0, 0.30, 0.95, 0.42, 0.42], [-2.64, -0.49, 0.10, 0.22, 0.8, 0.42], [-2.20, 0.49, 0.10, 0.22, 0.8, 0.42],
].map(([x, z, a, b, k, turn = 0]) => { const p = stallWorld(x, z); return [p.x, p.z, a, b, STALL.rotY + turn, k]; });

function bicycle(at, m) {
  at(-2.42, -0.006, 0.0, () => {
    const R = 0.335, tyre = 0.019, PAINTED = [0.62, 0.70, 0.62];
    const wheel = (z) => at(0, R + tyre, z, () => {
      m.ink([0.028, 0.026, 0.025], PAINT).ring(R, tyre, 0, 0, 0, 0, 0, 0, TAU, 8, 36);
      m.ink([0.70, 0.70, 0.70], METAL).ring(R - 0.022, 0.010, 0, 0, 0, 0, 0, 0, TAU, 5, 36).rod(0.018, 0.018, 0.09, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 18; i++) m.rod(0.0022, 0.0022, R - 0.03, Math.sin(i * TAU / 18) * R * 0.48, Math.cos(i * TAU / 18) * R * 0.48, i % 2 ? 0.018 : -0.018, 0, 0, -i * TAU / 18, 3);
      m.ink(PAINTED, LACQUER).sheet(20, 2, (u, v) => { const a = 0.15 + u * 2.7; return [Math.cos(a) * (R + 0.045), Math.sin(a) * (R + 0.045) + 0.010 * Math.cos((v - 0.5) * 3), (v - 0.5) * 0.055]; });
    }, { ry: Math.PI / 2 });
    wheel(-0.54); wheel(0.54);
    const y = R + tyre, bb = [0, 0.30, 0.02], seat = [0, 0.80, 0.20], head = [0, 0.86, -0.38], fork = [0, 0.66, -0.43];
    m.ink(PAINTED, LACQUER);
    const pipe = (a, b, r = 0.016) => m.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], r, r, 8, 6);
    pipe(bb, seat); m.tube([fork, [0, 0.46, -0.16], bb], 0.019, 0.019, 8, 10); m.tube([head, [0, 0.62, -0.10], [0, 0.52, 0.10]], 0.016, 0.016, 8, 10); pipe(fork, head, 0.021);
    for (const s of [-1, 1]) { pipe([s * 0.045, y, 0.54], [s * 0.03, 0.30, 0.02], 0.010); pipe([s * 0.045, y, 0.54], [s * 0.02, 0.72, 0.18], 0.009); m.tube([[s * 0.035, 0.66, -0.43], [s * 0.045, 0.50, -0.47], [s * 0.045, y, -0.54]], 0.012, 0.009, 7, 8); }
    m.ink([0.70, 0.70, 0.70], METAL);
    pipe(head, [0, 1.0, -0.35], 0.012);
    m.tube([[-0.27, 0.97, -0.10], [-0.25, 1.02, -0.26], [0, 1.0, -0.36], [0.25, 1.02, -0.26], [0.27, 0.97, -0.10]], 0.011, 0.011, 8, 24);
    m.ring(0.085, 0.006, 0.035, 0.30, 0.02, Math.PI / 2, 0, 0, TAU, 5, 22).orb(0.027, 0.19, 1.045, -0.28).orb(0.045, 0, 0.80, -0.50, 1, 1, 1.2);
    for (const s of [-1, 1]) m.box(0.09, 0.014, 0.04, s * 0.11, 0.30 + s * 0.15, 0.02 + s * 0.03);
    m.ink([0.24, 0.12, 0.06], CLOTH).add(new THREE.SphereGeometry(1, 14, 8).scale(0.085, 0.032, 0.14), 0, 0.89, 0.22).add(new THREE.SphereGeometry(1, 10, 6).scale(0.028, 0.022, 0.10), 0, 0.885, 0.08);
    for (const s of [-1, 1]) m.rod(0.016, 0.016, 0.10, s * 0.27, 0.965, -0.055, 0, Math.PI / 2 - 0.2);
    m.tube([[0.05, 0.30, 0.12], [0.16, 0.12, 0.20], [0.20, 0.0, 0.22]], 0.009, 0.009, 6);
    // Wicker basket with bread, a wrapped present and more flowers.
    m.ink([0.48, 0.34, 0.17], REED).sheet(28, 5, (u, v) => { const a = u * TAU, sq = Math.pow(Math.cos(a) ** 6 + Math.sin(a) ** 6, -1 / 6), k = 0.82 + 0.18 * v; return [Math.cos(a) * sq * 0.17 * k, 0.76 + v * 0.22, -0.60 + Math.sin(a) * sq * 0.125 * k, u, v * 0.42]; });
    m.ink([0.40, 0.27, 0.13], TIMBER).tube(Array.from({ length: 17 }, (_, i) => { const a = i / 16 * TAU, sq = Math.pow(Math.cos(a) ** 6 + Math.sin(a) ** 6, -1 / 6); return [Math.cos(a) * sq * 0.172, 0.985, -0.60 + Math.sin(a) * sq * 0.127]; }), 0.011, 0.011, 6, 48).box(0.27, 0.015, 0.20, 0, 0.765, -0.60);
    gift(m, 0.07, 0.86, -0.60, 0.13, 0.15, 0.13, [0.24, 0.42, 0.46], [0.94, 0.88, 0.74], 0.3);
    for (const [i, [t, c]] of [['rose', [0.90, 0.42, 0.46]], ['daisy', [0.93, 0.92, 0.86]], ['tulip', [0.96, 0.74, 0.26]], ['rose', [0.95, 0.78, 0.68]], ['mist', [0.9, 0.9, 0.9]]].entries()) bloom(m, t, -0.09 + 0.045 * (i % 3), 1.04 + 0.03 * (i % 2), -0.66 + 0.05 * i * 0.6, 0.058, c, i, (i - 2) * 0.2);
  }, { ry: 0.42, rz: 0.10 });
}

// ---- Stone ------------------------------------------------------------------
/** Yukimi-doro, the snow-viewing lantern: a wide hat on curved legs. */
function snowLantern(m, x, z, s, solid) {
  const y = terrainHeight(x, z);
  m.at(x, y, z, () => {
    m.ink(GRANITE, STONE);
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78; m.tube([[Math.cos(a) * 0.46, -0.12, Math.sin(a) * 0.46], [Math.cos(a) * 0.44, 0.18, Math.sin(a) * 0.44], [Math.cos(a) * 0.24, 0.42, Math.sin(a) * 0.24]], 0.085, 0.075, 7, 8); }
    m.turn([[0, 0.38], [0.36, 0.38], [0.40, 0.44], [0.36, 0.52], [0.26, 0.55], [0, 0.55]], 0, 0, 0, 6);
    for (let i = 0; i < 6; i++) m.box(0.06, 0.34, 0.06, Math.cos(i * TAU / 6) * 0.25, 0.72, Math.sin(i * TAU / 6) * 0.25);
    m.turn([[0.27, 0.88], [0.70, 0.86], [0.78, 0.89], [0.76, 0.93], [0.42, 1.06], [0.13, 1.19], [0, 1.20]], 0, 0, 0, 24);
    m.turn([[0.10, 1.17], [0.13, 1.22], [0.08, 1.26], [0.11, 1.33], [0.06, 1.41], [0, 1.47]], 0, 0, 0, 12);
    m.ink([1.3, 0.86, 0.42], GLOW).turn([[0.205, 0.55], [0.205, 0.88]], 0, 0, 0, 6);
  }, { s });
  solid(x, z, y - 0.4, y + 1.3 * s, 0.5 * s);
}

/** One quarry, several shades: from slate to a warmer grey, never a colour. */
const stoneInk = (r, dark, pale) => { const l = dark + (pale - dark) * r(), w = 0.10 * (r() - 0.4); return [l * (1 + w), l, l * (0.98 - w)]; };
/** Where a stone of half-sizes a, b, c rests: low enough that no side of it shows daylight. */
function seat(x, z, a, b, c, up = 0.3) {
  let low = Infinity, sum = 0;
  for (let i = 0; i < 8; i++) { const h = terrainHeight(x + Math.cos(i * TAU / 8) * a * 0.75, z + Math.sin(i * TAU / 8) * c * 0.75); low = Math.min(low, h); sum += h / 8; }
  return Math.min(sum + b * up, low + b * 0.72);
}

function shoreStones(m, solid) {
  const r = rng(4012), stone = (x, z, a, b, c, seed, up = 0.3, detail = 3) => {
    const y = seat(x, z, a, b, c, up);
    m.ink(stoneInk(r, 0.20, 0.27), STONE).add(crag(seed, a, b, c, detail), x, y, z, r() * TAU);
    if (b > 0.45) solid(x, z, y - b - 0.5, y + b, Math.max(a, c) * 0.72);
  };
  // Groups of three and five on the water's edge, never an even row.
  let a = 0, seed = 100;
  while (a < TAU) {
    a += 0.05 + 0.20 * r() * r();
    const c = Math.cos(a), s = Math.sin(a);
    let t = 14;
    while (t < 52 && shoreDistance(LAGOON.x + c * t, LAGOON.z + s * t) < 0) t += 0.5;
    const x = LAGOON.x + c * t, z = LAGOON.z + s * t;
    // Keep the mouths of the stream and of the inlet clear.
    if ((Math.abs(z - FALLS.z) < 3 && x < 96) || Math.hypot(x - INLET.from[0], z - INLET.from[1]) < 8 || Math.hypot(x - PLANKS[0][0], z - 108) < 5.5) continue;
    const big = r() < 0.24 ? 0.62 + 0.5 * r() : 0.20 + 0.32 * r();
    for (let i = 0, n = 1 + Math.floor(r() * 4); i < n; i++) {
      const k = i ? 0.35 + 0.4 * r() : 1, off = i ? big * (1.0 + r()) : 0, b = r() * TAU;
      stone(x + Math.cos(b) * off + (r() - 0.5) * 0.6, z + Math.sin(b) * off + (r() - 0.5) * 0.6, big * k * (0.9 + 0.5 * r()), big * k * (0.5 + 0.4 * r()), big * k * (0.8 + 0.4 * r()), seed++, 0.32, big * k > 0.6 ? 5 : 3);
    }
  }
  for (const [x, z, a2, b2, c2] of [[ISLET.x - 3.0, ISLET.z + 0.6, 0.9, 0.8, 0.7], [ISLET.x + 2.7, ISLET.z - 1.1, 1.1, 1.25, 0.9], [ISLET.x + 1.6, ISLET.z + 2.0, 0.7, 0.5, 0.6], [ISLET.x - 1.9, ISLET.z - 1.9, 0.6, 0.5, 0.55]]) stone(x, z, a2, b2, c2, seed++, 0.45, 5);
  // Stones that lead nowhere, for herons: they cross the shallows to the islet.
  for (const [i, [x, z]] of FORD.entries()) m.ink([0.34, 0.33, 0.31], STONE, { jitter: 0.1 }).add(cobble(300 + i, 0.62 + 0.10 * Math.sin(i * 3), 0.52, 0.52 + 0.08 * Math.cos(i * 5)), x, FORD_TOP - 0.52, z, i * 1.3);
}
const FORD_TOP = 0.24;
export const steppingFloor = (x, z) => {
  if (Math.abs(z - 77.5) > 1.6 || x < 147.8 || x > 164.4) return null;
  for (const [sx, sz] of FORD) if (Math.hypot(x - sx, z - sz) < 0.62) return FORD_TOP;
  return null;
};
/** A stone chosen for its flat back. */
function cobble(seed, a, b, c) {
  const g = crag(seed, a, b * 1.25, c, 4), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > b * 0.86) { p.setY(i, b * 0.86 + (p.getY(i) - b * 0.86) * 0.22 + b * 0.06); n.setXYZ(i, n.getX(i) * 0.3, 1, n.getZ(i) * 0.3); }
  return g;
}

/** A dressed slab, slightly bowed, its edges knocked about by the years. */
function slabGeometry(w, h, l, seed) {
  const r = rng(seed), bumps = Array.from({ length: 6 }, () => [r() * 9, 2 + 5 * r(), 0.25 + 0.75 * r()]);
  const rough = (a, b) => bumps.reduce((s, [o, f, k]) => s + k * Math.sin(a * f + o) * Math.cos(b * f * 0.8 + o * 2), 0) / 6;
  // One skin wrapped round the section, closed by its own last rings.
  const around = 28, along = 30;
  return sheetGeometry(around, along, (u, v) => {
    const t = Math.min(1, Math.max(0, (v * along - 2) / (along - 4))), cap = v * along < 1.5 || v * along > along - 1.5 ? 0 : v * along < 2.5 || v * along > along - 2.5 ? 0.94 : 1;
    const a = -u * TAU, k = (Math.abs(Math.cos(a)) ** 7 + Math.abs(Math.sin(a)) ** 7) ** (-1 / 7), z = (t - 0.5) * l;
    const edge = 1 + 0.05 * rough(z * 1.3, a), x = Math.cos(a) * k * w / 2 * cap * edge, y = Math.sin(a) * k * h / 2 * cap;
    return [x + 0.02 * rough(z, 3), y + (Math.sin(a) > 0 ? 0.012 * rough(x * 4, z * 2) : 0) + 0.03 * (1 - 4 * (t - 0.5) ** 2), z + (cap === 0 ? 0 : 0.03 * rough(a, 1) * (Math.abs(t - 0.5) > 0.49 ? 1 : 0)), u * 2, v * l];
  });
}

function falls(m, solid) {
  const r = rng(88), { z: Z, slab: [sx, sy] } = FALLS, ink = () => m.ink(stoneInk(r, 0.17, 0.25), STONE);
  let seed = 201;
  // Given a height, a stone is set into the rock face; without one it finds the ground.
  const rock = (x, o, a, b, c, y = null, tilt = 0.24) => {
    const z = streamAxis(x) + o, detail = Math.max(a, b, c) > 0.85 ? 6 : Math.max(a, b, c) > 0.45 ? 5 : 3;
    ink().add(crag(seed++, a, b, c, detail), x, y ?? seat(x, z, a, b, c, 0.34), z, r() * TAU, (r() - 0.5) * tilt, (r() - 0.5) * tilt);
  };
  // The wall, as a gardener would build it: two tall stones guard the fall, lower
  // ones lean against them, and small ones close what the big ones leave open.
  for (const s of [-1, 1]) {
    const w = s > 0 ? 1 : 0.92;
    rock(81.78, s * 1.92, 0.92, 2.05 * w, 0.86, 3.35 - 0.25 * s, 0.12);
    rock(81.12, s * 1.86, 0.92, 1.05, 0.80, 6.35 + 0.12 * s, 0.16);
    rock(82.35, s * 3.0, 0.95, 1.30, 0.95, null, 0.16);
    rock(81.5, s * 3.35, 0.95, 1.05, 0.9);
    rock(83.2, s * 2.55, 0.85, 1.0 + 0.15 * s, 0.78);
    rock(80.3, s * 2.1, 0.80, 0.62, 0.66); rock(79.1, s * 1.55, 0.72, 0.60, 0.62); rock(80.8, s * 3.2, 0.62, 0.55, 0.6);
    rock(84.35, s * 2.55, 0.72, 0.66, 0.60); rock(85.3, s * 2.62, 0.58, 0.46, 0.52); rock(83.9, s * 3.5, 0.55, 0.5, 0.5); rock(82.9, s * 1.75, 0.40, 0.42, 0.38);
    // Below the slab the water leaves between two shoulders of stone.
    rock(88.75, s * 2.55, 0.66, 0.55, 0.55); rock(89.55, s * 2.05, 0.82, 0.92, 0.66, null, 0.14); rock(90.55, s * 2.45, 0.74, 0.70, 0.62); rock(91.6, s * 2.75, 0.62, 0.52, 0.55); rock(92.7, s * 2.55 + 0.3, 0.52, 0.42, 0.46); rock(89.9, s * 3.55, 0.95, 0.80, 0.78, null, 0.14); rock(91.0, s * 3.9, 0.72, 0.55, 0.62); rock(88.9, s * 3.95, 0.60, 0.48, 0.55);
    // The slab lies on these.
    rock(sx - 0.1, s * 2.12, 0.86, 0.60, 0.56, sy - 0.74, 0.05);
    for (const [x, o, rad] of [[81.6, 2.3, 1.2], [83.2, 2.7, 0.8], [84.4, 2.6, 0.55], [89.55, 2.15, 0.62], [90.6, 2.5, 0.55]]) solid(x, streamAxis(x) + s * o, 0, x < 82 ? 8 : 3.4, rad);
  }
  rock(78.3, 0.1, 0.8, 0.75, 1.0);
  // In the face behind the water, and under each lip: it always has stone to run over.
  rock(81.36, -0.45, 0.42, 0.72, 0.66, 4.05, 0.1); rock(81.16, 0.55, 0.38, 0.62, 0.62, 5.45, 0.1); rock(81.62, 0.45, 0.42, 0.62, 0.66, 2.55, 0.1);
  for (const [o, y] of [[-1.05, 1.18], [-0.1, 1.12], [0.92, 1.20]]) rock(89.32, o, 0.44, 0.50, 0.62, y, 0.08);
  for (const [x, o, k] of [[83.0, -0.75, 0.40], [83.6, 0.9, 0.36], [85.2, -1.15, 0.30], [86.2, 1.2, 0.27], [90.75, 0.75, 0.36], [90.9, -1.0, 0.42], [91.7, 0.1, 0.30]]) rock(x, o, k, k * 1.05, k * 0.92);
  // Pebbles on the bed.
  for (let i = 0; i < 90; i++) { const x = 82.6 + 6.4 * r(), o = (r() - 0.5) * 3.4, k = 0.05 + 0.10 * r() * r(), z = streamAxis(x) + o; ink().add(crag(700 + i, k * 1.3, k * 0.7, k, 1), x, terrainHeight(x, z) + k * 0.2, z, r() * TAU); }
  // Two long stones side by side, each a little further along than the other.
  m.ink(GRANITE, STONE, { jitter: 0.08 });
  for (const s of [-1, 1]) m.add(slabGeometry(0.60, 0.25, 4.7, 240 + s), sx + s * 0.315, sy - 0.155, Z + s * 0.22);
}
export const slabFloor = (x, z) => (Math.abs(x - FALLS.slab[0]) < 0.66 && Math.abs(z - FALLS.z) < 2.6 ? FALLS.slab[1] : null);

/** Rocks along the open side of the bar, where the skerries come ashore. */
function seaStones(m, solid) {
  const r = rng(517), stone = (x, z, a, b, c, seed, up = 0.3) => {
    const y = seat(x, z, a, b, c, up);
    m.ink(stoneInk(r, 0.16, 0.24), STONE).add(crag(seed, a, b, c, a > 1 ? 7 : a > 0.5 ? 5 : 3), x, y, z, r() * TAU, (r() - 0.5) * 0.2, (r() - 0.5) * 0.2);
    if (b > 0.45) solid(x, z, y - b - 0.5, y + b, Math.max(a, c) * 0.74);
  };
  let seed = 900;
  for (const [x, z, s, n] of [[113.6, 24.6, 1.25, 6], [144.6, 17.6, 2.7, 7], [142.2, 20.4, 1.7, 6], [147.2, 20.0, 1.3, 4], [139.4, 21.6, 1.1, 4], [124.6, 29.6, 0.75, 5], [160.4, 27.0, 1.2, 5], [133.4, 26.6, 0.6, 3], [108.4, 27.4, 0.9, 4]]) {
    for (let i = 0; i < n; i++) {
      const k = i ? 0.24 + 0.42 * r() : 1, off = i ? s * (0.95 + 0.9 * r()) : 0, a = i * 2.4 + r();
      stone(x + Math.cos(a) * off, z + Math.sin(a) * off * 0.8, s * k * (0.95 + 0.4 * r()), s * k * (0.70 + 0.35 * r()), s * k * (0.8 + 0.3 * r()), seed++, i ? 0.25 : 0.42);
    }
  }
}

// ---- East: the pole of the carp streamers and a bench facing the water -------
function eastShore(m, solid) {
  const { x, z, high } = STREAMERS, y = terrainHeight(x, z);
  m.at(x, y, z, () => {
    m.ink([0.50, 0.44, 0.24], GLAZE).tube([[0, -0.4, 0], [0.02, high * 0.5, 0], [0.09, high, 0]], 0.085, 0.045, 10, 12);
    m.ink([0.36, 0.30, 0.15], GLAZE);
    for (let i = 1; i < 11; i++) m.ring(0.086 - i * 0.0038, 0.010, 0.09 * (i / 11) ** 2, i * high / 11, 0, 0, Math.PI / 2, 0, TAU, 5, 16);
    m.ink(GRANITE, STONE);
    for (let i = 0; i < 5; i++) m.add(crag(400 + i, 0.34, 0.26, 0.3, 3), Math.cos(i * TAU / 5) * 0.32, 0.05, Math.sin(i * TAU / 5) * 0.32);
    m.ink(BRASS, METAL).orb(0.13, 0.09, high + 0.12, 0, 1, 1, 1, 12);
  });
  solid(x, z, y - 0.5, y + 6, 0.3);
}

/** A flat-bottomed boat, 3.7 m, bow towards -z. Origin on the waterline. */
export function boatGeometry() {
  const m = modeller(5), L = 1.85;
  const hull = (k, a) => {
    // k along -1 bow .. 1 stern, a across -1..1 with the bottom between -0.62 and 0.62
    const end = k < 0 ? Math.pow(-k, 2.6) : Math.pow(k, 3.4) * 0.45, wide = 0.56 * (1 - 0.72 * end), lift = 0.34 * end + 0.03 * k * k, s = Math.sign(a), q = Math.abs(a);
    return q < 0.62 ? [a / 0.62 * wide * 0.74, -0.15 + lift, k * L] : [s * wide * (0.74 + 0.26 * (q - 0.62) / 0.38), -0.15 + lift + (q - 0.62) / 0.38 * (0.38 + 0.10 * end), k * L];
  };
  m.ink([0.52, 0.42, 0.31], TIMBER).sheet(12, 20, (u, v) => { const p = hull(2 * v - 1, 2 * u - 1); return [...p, u * 1.4, v * 3.7]; });
  m.ink([0.44, 0.35, 0.25], TIMBER).sheet(12, 20, (u, v) => { const p = hull((2 * v - 1) * 0.98, 2 * u - 1); return [p[0] * 0.94, p[1] + 0.035, p[2], u * 1.4 + 2, v * 3.7]; });
  // Boards that close both ends.
  for (const k of [-0.995, 0.995]) m.sheet(12, 2, (u, v) => { const p = hull(k, 2 * u - 1), top = hull(k, 1)[1]; return [p[0] * 0.97, p[1] + (top - p[1]) * v, p[2], u, v * 0.5]; });
  m.ink(DARK, TIMBER);
  for (const s of [-1, 1]) m.tube(Array.from({ length: 13 }, (_, i) => hull(i / 6 - 1, s)), 0.034, 0.034, 6, 30);
  for (const k of [-1, 1]) m.box(k < 0 ? 0.30 : 0.62, 0.07, 0.12, 0, hull(k, 1)[1] - 0.03, k * L);
  for (const k of [-0.45, 0.12, 0.62]) { const p = hull(k, 1); m.ink(CEDAR, TIMBER).box(Math.abs(p[0]) * 2 - 0.05, 0.035, 0.27, 0, 0.10, k * L); }
  for (let i = -3; i <= 3; i++) m.ink(DARK, TIMBER).box(0.8, 0.03, 0.045, 0, -0.105 + 0.03 * (i / 4) ** 2, i * 0.40);
  m.ink([0.16, 0.26, 0.40], CLOTH).add(sheetGeometry9(), 0, 0.115, 0.62 * L).ink([0.58, 0.20, 0.16], CLOTH).add(sheetGeometry9(), 0, 0.115, 0.12 * L);
  // A paper lantern sways from a bent cane at the bow.
  m.ink([0.42, 0.34, 0.15], GLAZE).tube([[0, 0.20, -1.60], [0, 0.95, -1.72], [0, 1.24, -1.50], [0, 1.22, -1.26]], 0.017, 0.009, 7, 16);
  m.ink(BLACK, LACQUER, { sway: 0.02 }).turn([[0.075, 0], [0.08, 0.02], [0.07, 0.03]], 0, 0.80, -1.26, 14).turn([[0.07, 0], [0.08, 0.012], [0.05, 0.03], [0, 0.034]], 0, 1.10, -1.26, 14).rod(0.004, 0.004, 0.09, 0, 1.175, -1.26);
  m.ink([1.35, 0.72, 0.34], GLOW, { sway: 0.02 }).add(new THREE.SphereGeometry(0.135, 18, 14).scale(1, 1.14, 1), 0, 0.965, -1.26);
  // The scull rests along the side.
  m.ink(PALE, TIMBER).tube([[0.40, 0.30, 1.9], [0.44, 0.27, 0.2], [0.40, 0.33, -0.7]], 0.022, 0.020, 7, 10).box(0.11, 0.02, 0.62, 0.40, 0.31, 2.1);
  return m.build();
}

/** Builds every fixed thing. Returns one geometry per place, so that what is behind the eye costs nothing. */
export function buildGardenCraft(solid) {
  const zones = [];
  const zone = (name, seed, make) => { const m = modeller(seed); make(m); zones.push([name, m.build()]); };
  zone('Water garden · bridge', 3, (m) => bridge(m, solid));
  zone('Water garden · harp deck', 4, (m) => { stage(m, solid); planks(m, solid); });
  zone('Water garden · afternoon room', 6, (m) => veranda(m, solid));
  zone('Water garden · flower stall', 7, (m) => stall(m, solid));
  zone('Water garden · stones', 8, (m) => { shoreStones(m, solid); seaStones(m, solid); });
  zone('Water garden · falls', 88, (m) => falls(m, solid));
  zone('Water garden · lanterns', 9, (m) => {
    snowLantern(m, ISLET.x - 0.5, ISLET.z + 0.1, 1.15, solid);
    snowLantern(m, 95.6, 101.5, 0.95, solid);
    snowLantern(m, 168.4, 71.0, 0.95, solid);
    eastShore(m, solid);
  });
  return zones;
}
