import test from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/world/house.js';
import { createFoliage } from '../src/world/foliage.js';
import { BENCH_POS, GARDEN_POS, PIER_POS, terrainHeight } from '../src/world/terrain.js';

// Rendering is exercised in the browser. Here exercise the *real meshes* and
// their collision queries without requiring a DOM, external canvas or WebGL.
function texturesOnly(t) {
  const noop = () => {};
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    arc: noop, quadraticCurveTo: noop, translate: noop, rotate: noop, scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }),
    beginPath: noop, bezierCurveTo: noop, clip: noop, closePath: noop, ellipse: noop,
    fill: noop, fillRect: noop, lineTo: noop, moveTo: noop, putImageData: noop,
    rect: noop, restore: noop, roundRect: noop, save: noop, stroke: noop,
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
}

test('the house is enterable, with solid furniture and railings', (t) => {
  texturesOnly(t);
  const house = createHouse(1);
  for (const [x, z] of [[.75, -1.55], [2.58, -.54], [-1.55, 5], [-1.75, -2.55]]) {
    assert.ok(house.resolveCollision(house.toWorld(x, 1.68, z), .32));
  }
  for (let z = 6.1; z > -2.2; z -= .08) {
    const p = house.toWorld(0, 1.68, z);
    assert.ok(!house.resolveCollision(p, .32), 'blocked doorway at z=' + z);
    assert.ok(Number.isFinite(house.getFloorHeight(p.x, p.z)));
  }
  assert.ok(house.isInside(house.chairWorld));
  assert.ok(!house.isInside(house.toWorld(0, 1.68, 5)));
});

test('the ramp, pier and swing are accessible at both detail levels', (t) => {
  texturesOnly(t);
  for (const lowPower of [true, false]) {
    const world = createFoliage({ lowPower });
    const start = world.swingPos.clone();
    world.pushSwing(.95);
    world.update(.02, { wind: .12, figure: .15 }, 3, start, true);
    assert.ok(world.swingPos.distanceTo(start) > .01);
    assert.ok(!world.resolveCollision(start));
    for (const { x, z } of [GARDEN_POS, BENCH_POS]) {
      assert.ok(world.resolveCollision({ x, z, y: terrainHeight(x, z) + 1.68 }));
    }
    for (let dz = -16; dz < 8.68; dz += .05) {
      const x = PIER_POS.x, z = PIER_POS.z + dz, y = world.getPierFloorHeight(x, z);
      assert.ok(Number.isFinite(y));
      assert.ok(!world.resolveCollision({ x, z, y: y + 1.68 }), 'blocked pier at z=' + dz);
    }
    world.group.traverse((part) => {
      if (part.isMesh) assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
    });
  }
});
