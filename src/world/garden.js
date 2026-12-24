import * as THREE from 'three';
import { obstacleField } from './coastalCraft.js';
import { craftMaterial, duskUniform, lampUniform } from './craft.js';
import { boatGeometry, bridgeFloor, buildGardenCraft, hammockGeometry, HOOKS, planksFloor, slabFloor, stageFloor, stallContacts, steppingFloor, verandaFloor, verandaWorld } from './gardenCraft.js';
import { gardenPlants } from './gardenPlants.js';
import { gardenLife } from './gardenLife.js';
import { createHarp } from './harp.js';
import { contactShadows } from './contact.js';
import { gardenPlay } from './gardenPlay.js';
import { onLayers, MIRROR, SHADOW } from '../render/layers.js';
import { FALLS, ISLET, LAGOON, STAGE, nearGarden, shoreDistance } from './lagoon.js';
import { terrainHeight } from './terrain.js';

/** The water garden: everything around, on and in the lagoon. */
export function createGarden({ lowPower = false } = {}) {
  const group = new THREE.Group();
  group.name = 'Water garden';
  const obstacles = obstacleField(), craft = craftMaterial(), contacts = [];
  // Whatever stands on the ground darkens it: without that it seems to hover.
  const solid = (x, z, y0, y1, r) => {
    obstacles.add(x, z, y0, y1, r);
    if (r < 1.4 && terrainHeight(x, z) > 0.05) contacts.push([x, z, r * 1.9 + 0.12, r * 1.9 + 0.12, 0, 0.62]);
  };
  const plants = gardenPlants(solid, { lowPower });
  for (const [name, geometry] of buildGardenCraft(solid)) {
    const mesh = new THREE.Mesh(geometry, craft);
    mesh.name = name;
    group.add(mesh);
  }
  contacts.push(...stallContacts());
  const footing = contactShadows(contacts);
  const wood = new THREE.Mesh(plants.wood, craft);
  wood.name = 'Water garden · trunks';
  group.add(wood, plants.group);

  const hammock = new THREE.Mesh(hammockGeometry(), craft);
  hammock.name = 'Water garden · hammock';
  hammock.position.copy(HOOKS[0]).lerp(HOOKS[1], 0.5);
  hammock.rotation.y = Math.atan2(-(HOOKS[1].z - HOOKS[0].z), HOOKS[1].x - HOOKS[0].x);
  hammock.rotation.order = 'YXZ';
  const boat = new THREE.Mesh(boatGeometry(), craft);
  boat.name = 'Water garden · boat';
  const harp = createHarp(), life = gardenLife({ lowPower });
  const play = gardenPlay({ boat, hammock, harp, life });
  group.add(hammock, boat, harp.group, life.solid, play.group);
  onLayers(group, SHADOW, MIRROR);
  group.add(life.group, footing);
  // What lies flat on the water or hides in the grass has no reflection worth
  // drawing twice, and nothing this small is worth drawing at all from the hill.
  const fine = [];
  group.traverse((o) => {
    if (/ferns|lotus|afternoon room|cat$|irises|reeds|windmills/.test(o.name) && o.isMesh) fine.push(o);
    if (/ferns|lotus raft|lotus cup|cat$/.test(o.name)) o.layers.disable(MIRROR);
    if (/ferns|windmills/.test(o.name)) o.layers.disable(SHADOW);
    if (lowPower && /irises|reeds|stones|flower stall|afternoon room|lotus/.test(o.name)) o.layers.disable(MIRROR);
    if (lowPower && /irises|reeds|lotus flower/.test(o.name)) o.layers.disable(SHADOW);
  });

  // The eight lamps that light what stands around them.
  const w1 = verandaWorld(2.5, 0.3, 0.35), w2 = verandaWorld(-2.45, 0.3, 1.85);
  [[STAGE.x + 2.37, STAGE.y + 0.3, STAGE.z + 2.37], [STAGE.x - 2.37, STAGE.y + 0.3, STAGE.z - 2.37], [w1.x, w1.y, w1.z], [w2.x, w2.y, w2.z],
    [ISLET.x - 0.5, terrainHeight(ISLET.x - 0.5, ISLET.z) + 0.85, ISLET.z + 0.1], [95.6, terrainHeight(95.6, 101.5) + 0.7, 101.5], [168.4, terrainHeight(168.4, 71) + 0.7, 71], [101.2, terrainHeight(101.6, 63.2) + 2.1, 64.2],
  ].forEach((p, i) => lampUniform.value[i].set(...p, 1));

  const boards = [stageFloor, planksFloor, bridgeFloor, verandaFloor], stones = [slabFloor, steppingFloor];
  const floor = { y: 0, wood: true }, porch = verandaWorld(0, 0, 0);
  return {
    group, hammock, boat, plants, harp, life, play,
    /** What there is to stand on besides the ground: { y, wood } or null. */
    floorAt(x, z) {
      if (!nearGarden(x, z)) return null;
      for (const f of boards) { const y = f(x, z); if (y !== null) { floor.y = y; floor.wood = true; return floor; } }
      for (const f of stones) { const y = f(x, z); if (y !== null) { floor.y = y; floor.wood = false; return floor; } }
      return null;
    },
    /** How the place sounds from here, each from 0 to 1. */
    hear(p, mood) {
      const d = shoreDistance(p.x, p.z), shelter = Math.min(1, Math.max(0, (34 - d) / 30));
      const falls = Math.hypot(p.x - FALLS.mouth, p.z - FALLS.z, p.y - 1), bell = Math.hypot(p.x - porch.x, p.z - porch.z);
      const day = mood.sun * (1 - mood.rain) * (1 - Math.min(1, mood.snow * 3)) * shelter;
      return { shelter, falls: shelter * 0.9 / (1 + (falls / 9) ** 2), bells: shelter / (1 + (bell / 8) ** 2), bird: day * mood.blossom * 0.9, cricket: (1 - mood.sun) * shelter * (1 - mood.rain) };
    },
    resolveCollision: obstacles.resolveCollision,
    update(dt, mood, t, camera, walking) {
      const eye = camera.position, near = Math.hypot(eye.x - LAGOON.x, eye.z - LAGOON.z);
      group.visible = near < (lowPower ? 230 : 340);
      life.solid.visible = near < 170;
      for (const o of fine) o.visible = near < (lowPower ? 84 : 128);
      life.update(dt, mood, t, near);
      duskUniform.value = 1 - 0.78 * mood.sun * Math.min(1, mood.sunPower);
      plants.uOpen.value = 0.12 + 0.88 * mood.sun;
      hammock.rotation.x = 0.045 * Math.sin(t * 1.25) * (0.5 + mood.wind);
      play.update(dt, t, camera, walking);
    },
  };
}
