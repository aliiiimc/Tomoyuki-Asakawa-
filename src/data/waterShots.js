import { terrainHeight } from '../world/terrain.js';
import { CHERRY, FALLS, GINKGO, STAGE, STALL, STREAMERS, VERANDA } from '../world/lagoon.js';

// Cameras of the water garden. Slow, low and close: a visitor's eye, never a
// drone's, except when a piece begins or ends.
const g = (x, z, eye) => [x, Math.max(0, terrainHeight(x, z)) + eye, z];
const local = ({ x, z, rotY }, y0) => (a, y, b) => [x + a * Math.cos(rotY) + b * Math.sin(rotY), y0 + y, z - a * Math.sin(rotY) + b * Math.cos(rotY)];
const v = local(VERANDA, VERANDA.y); // the lagoon is towards -z
const s = local(STALL, terrainHeight(STALL.x, STALL.z)); // the buyers stand at +z
const deck = (a, y, b) => [STAGE.x + a, STAGE.y + y, STAGE.z + b];

export const WATER_SHOTS = {
  'water:cover': { pos: [124, 5.2, 121], target: [139, 1.6, 40], fov: 46 },
  'water:coverNear': { pos: [124.4, 3.6, 113], target: [133, 1.4, 60], fov: 44 },
  'water:high': { pos: [106, 30, 142], target: [134, 0, 72], fov: 50, to: { pos: [116, 26, 138] } },

  // --- South: the veranda, summer
  'water:room': { pos: [122.5, 2.4, 101], target: [112, 2.6, 111], fov: 46, to: { pos: [120.4, 2.2, 102.4] } },
  'water:inside': { pos: v(-0.4, 1.35, 1.9), target: v(0.8, 0.75, -20), fov: 56, to: { pos: v(0.5, 1.30, 1.2) } },
  'water:bells': { pos: v(0.1, 1.55, -0.6), target: v(0.75, 2.12, -4.6), fov: 40, to: { pos: v(-0.7, 1.6, -0.7), target: v(-0.2, 2.1, -4.6) } },
  'water:cat': { pos: v(-0.36, 0.40, 1.52), target: v(-1.22, 0.20, 0.62), fov: 34, to: { pos: v(-0.62, 0.32, 1.44), target: v(-1.20, 0.20, 0.66) } },
  'water:tea': { pos: v(-0.2, 0.92, 2.3), target: v(1.0, 0.34, 0.6), fov: 34, to: { pos: v(0.25, 0.86, 2.4), target: v(1.05, 0.38, 0.4) } },
  'water:lotus': { pos: [118.6, 1.3, 98.4], target: [109, 0.1, 100.6], fov: 44, to: { pos: [116.6, 1.05, 98.0], target: [108, 0.1, 98.6] } },
  'water:below': { pos: [117.8, -1.5, 99.6], target: [114.6, -0.35, 102.6], fov: 64, to: { pos: [116.6, -1.3, 100.8], target: [113.4, -0.1, 103.4] } },
  'water:rainview': { pos: v(-1.9, 1.3, 1.5), target: v(3.2, 0.5, -16), fov: 50, to: { pos: v(-1.5, 1.28, 0.9) } },
  'water:koi': { pos: [125.2, 3.3, 103.2], target: [123.2, -0.4, 98.6], fov: 46, to: { pos: [125.2, 2.9, 101.6], target: [123.4, -0.4, 96.6] } },
  'water:planks': { pos: [121.8, 2.0, 111.0], target: [128.6, 1.3, 88], fov: 46, to: { pos: [122.4, 1.95, 106.6], target: [129.2, 1.7, 84] } },

  // --- West: maples, the falls, autumn
  'water:west': { pos: [118, 3.4, 90], target: [84, 4.6, 85], fov: 50, to: { pos: [111, 2.6, 89.4] } },
  'water:westFar': { pos: [127.4, 1.5, 88.5], target: [84, 5.4, 84], fov: 34, to: { pos: [125, 1.4, 91] } },
  'water:falls': { pos: [96.6, 1.3, 89.6], target: [81.6, 4.0, FALLS.z], fov: 44, to: { pos: [94.2, 1.5, 87.6], target: [81.6, 4.4, FALLS.z] } },
  'water:leaves': { pos: [107.6, 4.8, 90.6], target: [102.0, 0, 86.8], fov: 46, roll: -5, to: { pos: [105.8, 3.2, 87.4], target: [99.6, 0, 84.4], roll: 6 } },
  'water:leavesLow': { pos: [101.6, 0.62, 93.4], target: [88, 2.4, 88], fov: 40, to: { pos: [100.2, 0.6, 90.8] } },
  'water:westWalk': { pos: g(91.0, 110.2, 1.65), target: g(88.0, 92, 2.0), fov: 48, to: { pos: g(90.2, 104.6, 1.65), target: g(87.4, 86, 2.0) } },
  'water:ginkgo': { pos: g(85.6, 80.6, 1.5), target: [GINKGO.x, terrainHeight(GINKGO.x, GINKGO.z) + 6.5, GINKGO.z], fov: 62, roll: -4, to: { pos: g(86.4, 78.4, 1.5), roll: 4 } },
  'water:maple': { pos: g(97.0, 97.0, 1.5), target: [93.4, 5.2, 91.6], fov: 58, roll: 3, to: { pos: g(96.4, 95.0, 1.5), target: [92.0, 5.6, 90.6], roll: -3 } },
  'water:lantern': { pos: g(99.0, 103.6, 1.25), target: [93.6, 1.9, 99.4], fov: 40, to: { pos: g(98.4, 101.6, 1.15), target: [93.8, 1.9, 100.4] } },
  'water:crane': { pos: [108.8, 0.95, 75.6], target: [103.4, 0.95, 71.5], fov: 30, to: { pos: [107.8, 0.85, 76.0] } },

  // --- North: the stall, the plum trees and the bridge, winter
  'water:bridge': { pos: [140, 1.9, 66], target: [154, 1.9, 46], fov: 40, to: { pos: [143.4, 1.4, 62.6], target: [153.6, 2.4, 48] } },
  'water:bridgeLow': { pos: [149.6, 0.8, 63.5], target: [153.2, 3.4, 47], fov: 48, to: { pos: [151.2, 0.7, 58.6], target: [153.6, 3.9, 44] } },
  'water:onBridge': { pos: [152.6, 6.5, 50.3], target: [131, 1.4, 84], fov: 48, to: { pos: [150.8, 6.3, 50.3], target: [128, 1.4, 84] } },
  'water:stall': { pos: s(1.7, 1.75, 4.3), target: s(-0.35, 1.25, -0.4), fov: 48, to: { pos: s(-0.4, 1.7, 4.1), target: s(-0.4, 1.25, -0.4) } },
  'water:flowers': { pos: s(-1.2, 1.55, 1.75), target: s(-0.55, 1.15, 0.0), fov: 40, to: { pos: s(0.9, 1.5, 1.7), target: s(0.6, 1.2, 0.0) } },
  'water:ribbon': { pos: s(0.52, 1.74, 0.92), target: s(0.98, 1.36, -0.30), fov: 34, to: { pos: s(0.82, 1.68, 0.78), target: s(1.0, 1.38, -0.30) } },
  'water:stallFar': { pos: s(3.6, 2.4, 5.4), target: s(-0.6, 1.5, -0.4), fov: 40, to: { pos: s(2.4, 2.2, 4.9) } },
  'water:plum': { pos: g(115.4, 55.4, 1.4), target: [109.0, 6.6, 49.4], fov: 46, to: { pos: g(113.6, 55.6, 1.4) } },
  'water:camellia': { pos: g(121.4, 51.8, 1.15), target: g(118.2, 48.2, 1.0), fov: 40, to: { pos: g(120.0, 52.2, 1.1) } },

  // --- The middle: the deck, the boat, the harp
  'water:boat': { pos: [140.4, 0.95, 91.8], target: [131, 1.5, 83.6], fov: 42, to: { pos: [138.6, 0.85, 92.8] } },
  'water:stage': { pos: [121.6, 1.7, 90.8], target: [129.6, 2.6, 82.4], fov: 50, to: { pos: [124.4, 1.6, 92.0] } },
  'water:harpFar': { pos: [129.2, 1.35, 104.5], target: [129.1, 2.9, 80], fov: 34, to: { pos: [129.1, 1.45, 98.4], target: [129.05, 3.4, 80] } },
  'water:harp': { pos: [129, 1.9, 94.6], target: [129, 3.35, 79.8], fov: 44, to: { pos: [129, 2.0, 91.4], target: [129, 3.4, 79.8] } },
  'water:gate': { pos: [129.0, 1.55, 97.5], target: [129.02, 3.5, 79.8], fov: 30, to: { pos: [129, 1.75, 92.6], target: [129, 3.55, 79.8] } },
  'water:strings': { pos: deck(-0.75, 1.35, 2.15), target: deck(0.12, 1.18, 0.1), fov: 40, to: { pos: deck(0.55, 1.3, 2.1), target: deck(0.05, 1.22, 0.1) } },
  'water:floating': { pos: [142.6, 0.7, 94.0], target: [127.5, 1.7, 78], fov: 46, to: { pos: [139.8, 0.62, 95.4], target: [126.5, 1.8, 78] } },
  'water:moonRoad': { pos: [126.4, 1.05, 98.6], target: [128.9, 3.0, 78], fov: 40, to: { pos: [128.9, 1.2, 95.2], target: [129.0, 3.3, 76] } },
  'water:jellies': { pos: [138.6, -1.5, 98.2], target: [133.8, -0.75, 93.6], fov: 60, to: { pos: [136.6, -1.35, 96.4], target: [132.0, -0.6, 92.4] } },
  'water:koiNight': { pos: [131.5, 2.6, 91.6], target: [135.4, -0.4, 88.4], fov: 48, to: { pos: [132.6, 2.2, 91.8], target: [136.6, -0.4, 90.4] } },
  'water:lamps': { pos: [128.6, 1.9, 70.5], target: [118.6, 1.7, 108], fov: 46, to: { pos: [126.8, 1.7, 71.0], target: [117, 1.8, 108] } },
  'water:nightHigh': { pos: [141.5, 11, 118.5], target: [127, 0.6, 76], fov: 46, to: { pos: [135.5, 9, 119.5] } },

  // --- East: cherry, willow, carp streamers, spring
  'water:eastDawn': { pos: [147.5, 1.0, 92.5], target: [171, 4.0, 77], fov: 48, to: { pos: [150.5, 0.9, 90.0] } },
  'water:cherry': { pos: [155, 1.9, 87.2], target: [170, 5.4, 80.2], fov: 54, to: { pos: [158.6, 1.8, 86.2] } },
  'water:underCherry': { pos: g(172.8, 83.6, 1.4), target: [CHERRY.x - 0.6, 8.8, CHERRY.z - 0.4], fov: 66, roll: -8, to: { pos: g(171.2, 83.9, 1.4), roll: 8 } },
  'water:petals': { pos: g(169.0, 86.6, 0.9), target: [172.6, 3.4, 78.6], fov: 52, to: { pos: g(167.6, 85.4, 0.95) } },
  'water:streamers': { pos: g(169.6, 100.8, 1.3), target: [STREAMERS.x + 1.4, 8.4, STREAMERS.z + 0.8], fov: 50, to: { pos: g(171.0, 99.0, 1.3) } },
  'water:mills': { pos: g(172.6, 69.2, 1.15), target: g(175.2, 74.2, 1.05), fov: 44, to: { pos: g(172.8, 71.4, 1.1), target: g(175.3, 77.4, 1.05) } },
  'water:willow': { pos: [146, 2.0, 96], target: [158, 4.4, 108.6], fov: 50, to: { pos: [148.4, 1.8, 97.4] } },
  'water:swallow': { pos: [118, 1.5, 74], target: [170, 5, 86], fov: 58, roll: 5, to: { pos: [139.5, 1.3, 71.4], target: [184, 6, 92], roll: -5 } },
  'water:round': { pos: [141.5, 9.0, 118.4], target: [131, 1.4, 80], fov: 46, to: { pos: [146.5, 6.4, 114.6], target: [137, 1.6, 68] } },
};
