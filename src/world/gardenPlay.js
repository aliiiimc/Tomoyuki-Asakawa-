import * as THREE from 'three';
import { bouquetGeometry, CAT, HOOKS, stallWorld, verandaWorld } from './gardenCraft.js';
import { craftMaterial } from './craft.js';
import { modeller, CLOTH, GLOW, TIMBER } from './kit.js';
import { BOAT, STAGE, STALL, VERANDA, shoreDistance } from './lagoon.js';
import { terrainHeight } from './terrain.js';
import { waveHeightAt } from '../scene/ocean.js';

// Everything a visitor can do in the garden. A place says where it is, how
// near one must come, and, if one settles there, where the eyes rest.
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// One slow round of the lagoon: out past the islet, along every shore, home.
export const COURSE = new THREE.CatmullRomCurve3([
  [BOAT.x, BOAT.z], [137.4, 90.6], [142.6, 94.6], [149.0, 94.6], [154.0, 90.6], [154.2, 85.0], [149.6, 82.6], [142.4, 83.4], [138.2, 79.4], [135.6, 73.4],
  [128.4, 69.6], [119.0, 69.8], [110.4, 74.0], [104.6, 80.6], [102.8, 88.0], [106.0, 94.6], [112.4, 95.4], [117.2, 90.6], [120.2, 82.6], [124.6, 75.6], [132.4, 74.0], [136.6, 79.0],
].map(([x, z]) => V(x, 0, z)), true, 'centripetal');
const LAP = COURSE.getLength(), PACE = 0.72;

function lanternStack() {
  const m = modeller(21);
  m.ink([0.34, 0.24, 0.15], TIMBER).box(0.92, 0.04, 0.46, 0, 0.16, 0);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0.04, 0.16, 0.04, a * 0.40, 0.08, b * 0.17);
  for (const [x, y, s, t] of [[-0.25, 0.18, 1, 0.1], [0.19, 0.18, 1, -0.2], [-0.03, 0.51, 0.92, 0.5]]) m.at(x, y, 0, () => {
    m.ink([0.55, 0.40, 0.25], TIMBER).box(0.31, 0.025, 0.31, 0, 0.012, 0).ink([0.05, 0.04, 0.035], TIMBER);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(0.013, 0.3, 0.013, a * 0.12, 0.17, b * 0.12);
    m.ink([1.0, 0.66, 0.36], GLOW).box(0.232, 0.27, 0.232, 0, 0.175, 0, 0, 0, 0, 0.003);
  }, { ry: t, s });
  m.ink([0.5, 0.42, 0.3], CLOTH);
  return m.build();
}

export function gardenPlay({ boat, hammock, harp, life }) {
  const group = new THREE.Group(), craft = craftMaterial();
  group.name = 'Water garden · things to do';
  const stack = new THREE.Mesh(lanternStack(), craft);
  stack.name = 'Water garden · lanterns to set afloat';
  stack.position.set(STAGE.x - 2.9, STAGE.y, STAGE.z + 0.9);
  stack.rotation.y = 1.35;
  group.add(stack);

  // Flowers: one bunch for the hand, a few on the water.
  const posy = bouquetGeometry(), hand = new THREE.Mesh(posy, craft);
  hand.name = 'Water garden · flowers in hand';
  hand.visible = false;
  hand.frustumCulled = false;
  group.add(hand);
  const afloat = Array.from({ length: 4 }, () => {
    const mesh = new THREE.Mesh(posy, craft);
    mesh.visible = false;
    mesh.name = 'Water garden · flowers on the water';
    group.add(mesh);
    return { mesh, born: -1, from: V(0, 0, 0), to: V(0, 0, 0), turn: 0 };
  });
  let nextPosy = 0, carrying = 0, offered = V(0, 0, 0);

  // The boat goes round whether or not anyone is in it, and waits at the deck.
  let way = 0, sailing = false, aboard = false, speed = 0;
  const ahead = V(0, 0, 0);
  function sail(dt, t) {
    const near = Math.min(way, LAP - way);
    const wish = sailing ? PACE * Math.min(1, 0.25 + near / 5) : 0;
    speed += (wish - speed) * Math.min(1, dt * 0.6);
    way += speed * dt;
    if (way >= LAP) { way = 0; if (!aboard) { sailing = false; speed = 0; } }
    const u = way / LAP, p = COURSE.getPointAt(u % 1);
    COURSE.getTangentAt((u + 0.012) % 1, ahead);
    const rest = Math.min(1, near / 4);
    const heading = Math.atan2(-ahead.x, -ahead.z), home = 0.5, d = Math.atan2(Math.sin(heading - home), Math.cos(heading - home));
    boat.position.set(p.x, 0.6 * waveHeightAt(p.x, p.z) + 0.012 * Math.sin(t * 0.9), p.z);
    boat.rotation.set(0.01 * Math.sin(t * 0.7) - 0.012 * speed, home + d * rest + 0.03 * Math.sin(t * 0.19) * (1 - rest), 0.014 * Math.sin(t * 0.83 + 1) + (aboard ? 0.012 * Math.sin(t * 0.47) : 0));
  }

  const cot = HOOKS[0].clone().lerp(HOOKS[1], 0.5), catAt = verandaWorld(...CAT.at);
  const berth = V(BOAT.x - 1.5, 0, BOAT.z - 0.6);
  const front = stallWorld(-0.2, 1.7);
  const places = [
    {
      kind: 'hammock', at: verandaWorld(0.3, 0, -0.5), reach: 2.1,
      seat: {
        enter: () => ({ yaw: VERANDA.rotY + 0.52, pitch: 0.06 }),
        eye: (out) => { const s = hammock.rotation.x; return out.copy(verandaWorld(0.95, 0.98, -1.5 + 0.9 * s)); },
        roll: () => 0.10 + hammock.rotation.x * 0.8,
      },
    },
    { kind: 'cat', at: catAt, reach: 1.7 },
    {
      kind: 'harp', at: V(STAGE.x + 0.4, STAGE.y, STAGE.z + 0.8), reach: 2.5,
      seat: { still: true, enter: () => ({ yaw: 0, pitch: -0.055 }), eye: (out) => out.set(STAGE.x + 0.06, STAGE.y + 1.34, STAGE.z + 2.42) },
    },
    {
      kind: 'boat', at: berth, reach: 2.4, afloat: true,
      seat: {
        enter: () => { aboard = sailing = true; return { yaw: boat.rotation.y, pitch: -0.03 }; },
        eye: (out) => out.set(0, 1.02, 0.55).applyEuler(boat.rotation).add(boat.position),
        turn: () => boat.rotation.y,
        roll: () => boat.rotation.z,
        // Step back on the deck if it is there, or let yourself into the water.
        leave: (standing) => {
          aboard = false;
          if (Math.min(way, LAP - way) < 4) return standing;
          return V(1.25, 0.5, 0).applyEuler(boat.rotation).add(boat.position).setY(0.5);
        },
      },
    },
    { kind: 'lantern', at: stack.position, reach: 1.7 },
    { kind: 'flowers', at: V(front.x, 0, front.z), reach: 2.7, when: () => !carrying },
  ];

  const water = V(0, 0, 0);
  /** Where the flowers would land, if there is water within a step or two of here. */
  function shoreAhead(pos, yaw) {
    for (const far of [1.7, 2.6]) for (const turn of [0, 0.7, -0.7]) {
      const x = pos.x - Math.sin(yaw + turn) * far, z = pos.z - Math.cos(yaw + turn) * far;
      if (terrainHeight(x, z) < -0.25 && shoreDistance(x, z) < -0.5 && Math.hypot(x - STAGE.x, z - STAGE.z) > 4.6) return water.set(x, 0, z);
    }
    return null;
  }

  const spot = V(0, 0, 0), tilt = new THREE.Quaternion();
  return {
    group,
    get carrying() { return carrying > 0; },
    get aboard() { return aboard; },
    /** The nearest thing to do from here, or null. */
    nearest(pos, yaw, swimming) {
      let best = null, least = 1;
      for (const p of places) {
        if (p.when && !p.when()) continue;
        if (swimming && !p.afloat) continue;
        const at = p.kind === 'boat' && way > 0.01 ? boat.position : p.at, d = Math.hypot(pos.x - at.x, pos.z - at.z) / p.reach;
        if (d < least) { least = d; best = p; }
      }
      if (!best && carrying && !swimming && shoreAhead(pos, yaw)) best = { kind: 'offer', at: water };
      return best;
    },
    take() { carrying = 0.001; },
    /** Lets the flowers go; returns where they touch the water. */
    offer(yaw, t) {
      const posyOut = afloat[nextPosy++ % afloat.length];
      posyOut.from.copy(hand.position);
      posyOut.to.copy(water);
      posyOut.born = t;
      posyOut.turn = yaw;
      posyOut.mesh.visible = true;
      carrying = 0;
      hand.visible = false;
      return offered.copy(water);
    },
    release(pos, yaw) {
      const spotAt = shoreAhead(pos, yaw) || V(STAGE.x - 4.9, 0, STAGE.z + 1.4);
      life.floats.release(spotAt.x, spotAt.z);
      return spotAt;
    },
    update(dt, t, camera, walking) {
      sail(dt, t);
      if (carrying) {
        carrying = Math.min(1, carrying + dt * 1.6);
        hand.visible = walking;
        const e = 1 - (1 - carrying) ** 3;
        spot.set(0.235, -0.36 - 0.35 * (1 - e) + 0.004 * Math.sin(t * 1.4), -0.62).applyQuaternion(camera.quaternion);
        hand.position.copy(camera.position).add(spot);
        hand.quaternion.copy(camera.quaternion).multiply(tilt.setFromEuler(new THREE.Euler(-0.42 + 0.02 * Math.sin(t * 1.1), 0.4, -0.22)));
        hand.scale.setScalar(0.62);
      }
      for (const f of afloat) if (f.mesh.visible) {
        const age = t - f.born, k = Math.min(1, age / 0.9), drift = Math.max(0, age - 0.9);
        f.mesh.position.lerpVectors(f.from, f.to, k);
        f.mesh.position.y = (1 - k) * f.from.y + 0.75 * Math.sin(k * Math.PI) * (1 - k) + k * (waveHeightAt(f.to.x, f.to.z) + 0.045);
        f.mesh.position.x += 0.05 * drift * Math.exp(-drift / 60);
        f.mesh.position.z -= 0.035 * drift * Math.exp(-drift / 60);
        f.mesh.rotation.set(-0.5 - 0.95 * k + 0.03 * Math.sin(t * 0.8), f.turn + drift * 0.05, 0.05 * Math.sin(t * 0.7), 'YXZ');
        f.mesh.scale.setScalar(0.62 + 0.5 * k);
        if (age > 90) { f.mesh.scale.multiplyScalar(Math.max(0.001, 1 - (age - 90) / 4)); if (age > 94) f.mesh.visible = false; }
      }
    },
    _course: { LAP, get way() { return way; }, set way(v) { way = v; } },
  };
}
