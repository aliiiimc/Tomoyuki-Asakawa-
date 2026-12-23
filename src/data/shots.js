import * as THREE from 'three';
import {
  beachEye, shoreZ, pineBase, crest, terrainHeight,
  GARDEN_POS, GARDEN_Y, HOUSE_POS, HOUSE_FLOOR_Y, PATH_SAMPLES,
} from '../world/terrain.js';

// Unified camera vocabulary across the single coastal island:
// Open sea lies toward -z; the iconic pine hill rises on the right; the sandy bay curves
// west; Michi winds up from the beach through the meadow garden to the coastal house.

const pA = pineBase(0.58);
const pB = pineBase(0.8);
const top = crest(0.93);

// Helper: house local -> world coordinates (matching house.js transform)
const houseMat = new THREE.Matrix4().compose(
  new THREE.Vector3(HOUSE_POS.x, HOUSE_FLOOR_Y, HOUSE_POS.z),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HOUSE_POS.rotY),
  new THREE.Vector3(1, 1, 1)
);
const hW = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(houseMat).toArray();

// Helper: point on the Michi country path at normalized fraction f in [0, 1]
function pathAt(f, eye = 1.65, sideOff = 0) {
  const idx = Math.max(0, Math.min(PATH_SAMPLES.length - 1, Math.round(f * (PATH_SAMPLES.length - 1))));
  const [x, z] = PATH_SAMPLES[idx];
  const [nx, nz] = PATH_SAMPLES[Math.min(PATH_SAMPLES.length - 1, idx + 1)];
  const dx = nx - x, dz = nz - z;
  const l = Math.hypot(dx, dz) || 1;
  const px = x + (-dz / l) * sideOff;
  const pz = z + (dx / l) * sideOff;
  return [px, terrainHeight(px, pz) + eye, pz];
}

// Helper: point in the Garden meadow relative to the grand tree
const gAt = (dx, dz, eye = 1.5) => {
  const x = GARDEN_POS.x + dx;
  const z = GARDEN_POS.z + dz;
  return [x, terrainHeight(x, z) + eye, z];
};
const SW = [GARDEN_POS.x + 4.8, GARDEN_Y + 2.2, GARDEN_POS.z - 1.6];

export const SHOTS = {
  // --- The sea & iconic album cover
  cover: { pos: [0, 40, 64], target: [-12, 2, -260], fov: 42 },
  coverNear: { pos: [-8, 32, 40], target: [-18, 3, -260], fov: 40 },
  open: { pos: [-42, 19, -24], target: [-52, 5, -320], fov: 45 },
  drift: { pos: [-72, 12, -52], target: [-86, 7, -360], fov: 46 },
  low: { pos: [-56, 3.4, -72], target: [-60, 2.6, -340], fov: 42 },
  lowClose: { pos: [-58, 1.7, -96], target: [-60, 1.5, -340], fov: 34 },
  swell: { pos: [-62, 8, -84], target: [-72, 11, -340], fov: 52 },
  high: { pos: [-50, 130, 40], target: [-72, 0, -420], fov: 52 },
  hill: { pos: [30, 40, 46], target: [-30, 12, -160], fov: 44 },
  tearsShot: { pos: [12, 32, 54], target: [-22, 8, -200], fov: 40 },
  sorrow: { pos: [-30, 9, -12], target: [-40, 7, -320], fov: 40 },
  sorrowClose: { pos: [-36, 4.2, -42], target: [-40, 4, -320], fov: 38 },
  figure: { pos: [-9.6, terrainHeight(-9.6, 6.4) + 2.2, 6.4], target: [-38, 14, -200], fov: 34 },
  pullback: { pos: [20, 120, 200], target: [-30, 0, -150], fov: 50 },
  vast: { pos: [40, 420, 700], target: [-60, 0, -300], fov: 55 },
  dive: { pos: [-70, 6, -120], target: [-75, -20, -320], fov: 50 },
  under: { pos: [-70, -14, -140], target: [-72, -35, -320], fov: 55 },
  deep: { pos: [-70, -70, -160], target: [-70, -110, -330], fov: 58 },
  ascend: { pos: [-70, -45, -160], target: [-68, 40, -250], fov: 60 },
  emerge: { pos: [-70, 2.2, -170], target: [-80, 4, -450], fov: 46 },
  horizon: { pos: [-40, 6, -60], target: [-50, 8, -420], fov: 44 },
  starsWide: { pos: [-30, 10, -30], target: [-40, 42, -420], fov: 58 },

  // --- The sandy beach
  beach: { pos: beachEye(-145, 7), target: [-155, 2, -320], fov: 44, to: { pos: beachEye(-152, 5) } },
  beachLeft: { pos: beachEye(-118, 5), target: [-390, 1, shoreZ(-390) - 25], fov: 42, roll: -2, to: { pos: beachEye(-128, 4) } },
  beachRight: { pos: beachEye(-215, 4), target: [10, 18, -6], fov: 34, to: { pos: beachEye(-205, 4) } },
  foam: { pos: beachEye(-165, 3.5, 1.3), target: [-166, 0, shoreZ(-166) - 7], fov: 52, to: { pos: beachEye(-171, 2.5, 1.2) } },
  dunes: { pos: beachEye(-185, 58, 2.4), target: [-168, 1, -300], fov: 40, to: { pos: beachEye(-177, 52, 2.4) } },
  beachSnow: { pos: beachEye(-220, 14, 1.6), target: [-210, 4, -300], fov: 46, to: { pos: beachEye(-212, 12, 1.6) } },

  // --- The pine hill
  pineFrame: { pos: [pA[0] + 3.5, pA[1] + 4.8, pA[2] + 7], target: [pA[0] - 30, pA[1] - 6, pA[2] - 200], fov: 44, to: { pos: [pA[0] + 2.5, pA[1] + 4.6, pA[2] + 6] } },
  pineLook: { pos: [pB[0] + 2, pB[1] + 1.8, pB[2] + 5], target: [pB[0] - 1, pB[1] + 9, pB[2] - 1], fov: 58, roll: 6, to: { pos: [pB[0] + 3, pB[1] + 1.8, pB[2] + 4], roll: -4 } },
  hillTop: { pos: [top.x - 1, top.y + 3.0, top.z + 3], target: [top.x - 40, 0, top.z - 70], fov: 56, to: { pos: [top.x - 2, top.y + 2.6, top.z + 1], target: [top.x - 50, 0, top.z - 80] } },
  cliffBelow: { pos: [8, 1.8, -40], target: [16, 26, 4], fov: 54, roll: -5, to: { pos: [4, 1.8, -44] } },
  backHill: { pos: [-40, 3, -150], target: [15, 20, 12], fov: 40, to: { pos: [-32, 3, -146] } },

  // --- Moving shots over the water
  skim: { pos: [-48, 1.4, -40], target: [-60, 1.2, -400], fov: 50, to: { pos: [-62, 1.4, -170], target: [-72, 1.2, -520] } },
  overhead: { pos: [-60, 150, -150], target: [-60, 0, -152], fov: 50, roll: 0, to: { roll: 40, pos: [-62, 130, -160], target: [-62, 0, -162] } },
  dutch: { pos: [-64, 6, -70], target: [-74, 7, -340], fov: 48, roll: 9, to: { roll: -6, pos: [-66, 7, -80] } },
  orbit: { pos: [-10, 24, 20], target: [-40, 6, -120], fov: 44, to: { pos: [-70, 20, 10], target: [-50, 6, -120] } },

  // --- Unified Memory Garden shots (with real sea beyond!)
  'garden:wide': { pos: gAt(26, 22, 2.6), target: [GARDEN_POS.x, GARDEN_Y + 5, GARDEN_POS.z], fov: 44, to: { pos: gAt(18, 15, 2.2) } },
  'garden:flowers': { pos: gAt(10, 12, 0.95), target: gAt(-2, -16, 1.0), fov: 34, to: { pos: gAt(7, 9, 0.95) } },
  'garden:swing': { pos: [SW[0] + 6.5, SW[1] + 0.5, SW[2] + 7.5], target: [SW[0] - 0.5, SW[1] + 0.6, SW[2] - 1.0], fov: 40, to: { pos: [SW[0] + 4.8, SW[1] + 0.4, SW[2] + 6.2] } },
  'garden:canopy': { pos: [GARDEN_POS.x + 5.5, GARDEN_Y + 1.6, GARDEN_POS.z + 5.5], target: [GARDEN_POS.x + 1.5, GARDEN_Y + 11, GARDEN_POS.z - 2], fov: 58, roll: 0, to: { pos: [GARDEN_POS.x + 6, GARDEN_Y + 1.6, GARDEN_POS.z + 4.5], roll: 12 } },
  'garden:run': { pos: gAt(20, 32, 1.2), target: [GARDEN_POS.x, GARDEN_Y + 4.5, GARDEN_POS.z], fov: 46, to: { pos: gAt(10, 10, 1.3) } },
  'garden:far': { pos: gAt(46, 48, 16), target: [GARDEN_POS.x, GARDEN_Y + 3, GARDEN_POS.z], fov: 42, to: { pos: gAt(38, 52, 14) } },
  'garden:petal': { pos: gAt(-8, 10, 1.4), target: gAt(-12, -14, 2.4), fov: 32, roll: -5 },

  // --- Unified Michi Country Path shots
  'path:walk': { pos: pathAt(0.18, 1.65), target: pathAt(0.45, 1.55), fov: 46, to: { pos: pathAt(0.36, 1.65), target: pathAt(0.62, 1.55) } },
  'path:low': { pos: pathAt(0.48, 0.45, 0.6), target: pathAt(0.72, 0.65, 0.5), fov: 42, to: { pos: pathAt(0.56, 0.45, 0.6), target: pathAt(0.80, 0.65, 0.5) } },
  'path:poles': { pos: pathAt(0.55, 1.45, -1.2), target: pathAt(0.78, 9.5, 2.8), fov: 56, roll: -3, to: { pos: pathAt(0.64, 1.45, -1.2), target: pathAt(0.86, 9.5, 2.8), roll: 3 } },
  'path:back': { pos: pathAt(0.75, 1.7), target: pathAt(0.35, 1.8), fov: 44, to: { pos: pathAt(0.68, 1.7) } },
  'path:far': { pos: pathAt(0.12, 4.5, 4), target: pathAt(0.82, 2.8), fov: 36, to: { pos: pathAt(0.20, 4.2, 3) } },

  // --- Unified Coastal House ("The Room") shots looking out over the real 3D pines & sea!
  'room:wide': { pos: hW(2.15, 1.55, 2.45), target: hW(-0.35, 1.35, -3.4), fov: 54, to: { pos: hW(1.65, 1.52, 2.15) } },
  'room:window': { pos: hW(0.25, 1.62, -1.5), target: hW(-0.2, 1.3, -18), fov: 48, to: { pos: hW(0.15, 1.6, -2.1) } },
  'room:chair': { pos: hW(-1.65, 1.18, 0.65), target: hW(0.75, 0.65, -1.55), fov: 44, to: { pos: hW(-1.35, 1.14, 0.35) } },
  'room:floor': { pos: hW(-1.25, 0.35, 1.55), target: hW(0.4, 0.05, -1.2), fov: 52, roll: 3, to: { pos: hW(-0.95, 0.32, 1.15) } },
  // --- The water garden, on the sheltered side of the island
  'water:cover': { pos: [124, 5.2, 121], target: [139, 1.6, 40], fov: 46 },
  'water:high': { pos: [96, 34, 142], target: [134, 0, 70], fov: 50 },
  'water:bridge': { pos: [140, 1.9, 66], target: [154, 1.9, 46], fov: 40 },
  'water:west': { pos: [118, 3.4, 90], target: [84, 4.6, 85], fov: 50 },
  'water:room': { pos: [122.5, 2.4, 101], target: [112, 2.6, 111], fov: 46 },
  'water:inside': { pos: [113.6, 2.7, 112.6], target: [124, 1.4, 92], fov: 58 },
  'water:stall': { pos: [103.6, 5.4, 68.4], target: [101.2, 4.6, 62.6], fov: 44 },
  'water:harp': { pos: [129, 2.1, 92.6], target: [129, 3.1, 70], fov: 44 },
  'water:cherry': { pos: [156, 2.2, 86], target: [172, 5.2, 80], fov: 50 },
  'water:willow': { pos: [146, 2.0, 96], target: [159, 4.0, 109], fov: 48 },
  'water:lotus': { pos: [118.6, 1.7, 98.4], target: [108, 0.2, 101], fov: 48 },
  'room:curtain': { pos: hW(1.9, 1.72, -1.8), target: hW(1.45, 1.58, -3.35), fov: 42, roll: 3, to: { pos: hW(1.8, 1.68, -2.1), roll: -2 } },
};

// All shots now live in the single unified coastal world!
export function worldOf() {
  return 'sea';
}
