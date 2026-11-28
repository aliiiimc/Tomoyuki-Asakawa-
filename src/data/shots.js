// Camera vocabulary. Water is the plane y = 0; the open sea lies toward -z;
// the hill rises on the right, its ridge running down to the water on the left;
// a beach runs off to the left of the hill.
// pos / target in world units (~ metres), fov in degrees, roll in degrees.
// `to` = where the camera drifts while the shot is held (pos / target / fov / roll).
// Names with a prefix ("garden:swing") belong to the memory worlds.

import { beachEye, shoreZ } from '../scene/shore.js';
import { pineBase, crest } from '../scene/land.js';
import { GARDEN_SHOTS } from '../worlds/garden.js';
import { PATH_SHOTS } from '../worlds/path.js';
import { ROOM_SHOTS } from '../worlds/room.js';

const pA = pineBase(0.58);
const pB = pineBase(0.8);
const top = crest(0.93);

const SEA = {
  cover: { pos: [0, 40, 64], target: [-12, 2, -260], fov: 42 },
  coverNear: { pos: [-8, 32, 40], target: [-18, 3, -260], fov: 40 },
  open: { pos: [-42, 19, -24], target: [-52, 5, -320], fov: 45 },
  drift: { pos: [-72, 12, -52], target: [-86, 7, -360], fov: 46 },
  low: { pos: [-56, 3.4, -72], target: [-60, 2.6, -340], fov: 42 },
  lowClose: { pos: [-58, 1.7, -96], target: [-60, 1.5, -340], fov: 34 },
  swell: { pos: [-62, 8, -84], target: [-72, 11, -340], fov: 52 },
  high: { pos: [-50, 130, 40], target: [-72, 0, -420], fov: 52 },
  hill: { pos: [30, 38, 42], target: [-30, 12, -160], fov: 44 },
  tearsShot: { pos: [12, 30, 54], target: [-22, 8, -200], fov: 40 },
  sorrow: { pos: [-30, 9, -12], target: [-40, 7, -320], fov: 40 },
  sorrowClose: { pos: [-36, 4.2, -42], target: [-40, 4, -320], fov: 38 },
  figure: { pos: [-9.6, 13.7, 6.4], target: [-38, 14, -200], fov: 34 },
  pullback: { pos: [20, 120, 200], target: [-30, 0, -150], fov: 50 },
  vast: { pos: [40, 420, 700], target: [-60, 0, -300], fov: 55 },
  dive: { pos: [-70, 6, -120], target: [-75, -20, -320], fov: 50 },
  under: { pos: [-70, -14, -140], target: [-72, -35, -320], fov: 55 },
  deep: { pos: [-70, -70, -160], target: [-70, -110, -330], fov: 58 },
  ascend: { pos: [-70, -45, -160], target: [-68, 40, -250], fov: 60 },
  emerge: { pos: [-70, 2.2, -170], target: [-80, 4, -450], fov: 46 },
  horizon: { pos: [-40, 6, -60], target: [-50, 8, -420], fov: 44 },
  starsWide: { pos: [-30, 10, -30], target: [-40, 42, -420], fov: 58 },

  // --- new: the beach
  beach: { pos: beachEye(-150, 7), target: [-160, 2, -320], fov: 44, to: { pos: beachEye(-156, 5) } },
  beachLeft: { pos: beachEye(-120, 5), target: [-420, 1, shoreZ(-420) - 25], fov: 42, roll: -2, to: { pos: beachEye(-130, 4) } },
  beachRight: { pos: beachEye(-230, 4), target: [10, 16, -6], fov: 34, to: { pos: beachEye(-222, 4) } },
  foam: { pos: beachEye(-170, 3.5, 1.3), target: [-171, 0, shoreZ(-171) - 7], fov: 52, to: { pos: beachEye(-176, 2.5, 1.2) } },
  dunes: { pos: beachEye(-190, 70, 2.4), target: [-175, 1, -300], fov: 40, to: { pos: beachEye(-182, 64, 2.4) } },
  beachSnow: { pos: beachEye(-260, 18, 1.6), target: [-250, 4, -300], fov: 46, to: { pos: beachEye(-252, 15, 1.6) } },

  // --- new: the hill and its pines
  pineFrame: { pos: [pA[0] + 3.5, pA[1] + 4.6, pA[2] + 7], target: [pA[0] - 30, pA[1] - 6, pA[2] - 200], fov: 44, to: { pos: [pA[0] + 2.5, pA[1] + 4.4, pA[2] + 6] } },
  pineLook: { pos: [pB[0] + 2, pB[1] + 1.6, pB[2] + 5], target: [pB[0] - 1, pB[1] + 9, pB[2] - 1], fov: 58, roll: 6, to: { pos: [pB[0] + 3, pB[1] + 1.6, pB[2] + 4], roll: -4 } },
  hillTop: { pos: [top.x - 1, top.y + 2.5, top.z + 3], target: [top.x - 40, 0, top.z - 70], fov: 56, to: { pos: [top.x - 2, top.y + 2.2, top.z + 1], target: [top.x - 50, 0, top.z - 80] } },
  cliffBelow: { pos: [8, 1.6, -40], target: [16, 26, 4], fov: 54, roll: -5, to: { pos: [4, 1.6, -44] } },
  backHill: { pos: [-40, 3, -150], target: [15, 18, 12], fov: 40, to: { pos: [-32, 3, -146] } },

  // --- new: moving shots over the water
  skim: { pos: [-48, 1.3, -40], target: [-60, 1.2, -400], fov: 50, to: { pos: [-62, 1.3, -170], target: [-72, 1.2, -520] } },
  overhead: { pos: [-60, 150, -150], target: [-60, 0, -152], fov: 50, roll: 0, to: { roll: 40, pos: [-62, 130, -160], target: [-62, 0, -162] } },
  dutch: { pos: [-64, 6, -70], target: [-74, 7, -340], fov: 48, roll: 9, to: { roll: -6, pos: [-66, 7, -80] } },
  orbit: { pos: [-10, 24, 20], target: [-40, 6, -120], fov: 44, to: { pos: [-70, 20, 10], target: [-50, 6, -120] } },
};

export const SHOTS = { ...SEA };
for (const [world, list] of [['garden', GARDEN_SHOTS], ['path', PATH_SHOTS], ['room', ROOM_SHOTS]]) {
  for (const [k, v] of Object.entries(list)) SHOTS[`${world}:${k}`] = v;
}

export function worldOf(name) {
  const i = name.indexOf(':');
  return i < 0 ? 'sea' : name.slice(0, i);
}
