import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOTS } from '../src/data/shots.js';
import {
  HERO_PINES, HOUSE_FLOOR_Y, HOUSE_POS, LANDMARKS, PATH_SAMPLES, TRAILS,
  createGroundGeometry, crest, pathInfo, shoreZ, surfaceType, terrainHeight,
} from '../src/world/terrain.js';
import { createStoneGeometry } from '../src/world/groundStones.js';

test('collision lies on the rendered triangles on both sides of every grid diagonal', () => {
  const geo = createGroundGeometry();
  const p = geo.attributes.position;
  const index = geo.index.array;
  const biome = geo.attributes.aBiome;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const x = 0.23 * p.getX(a) + 0.4 * p.getX(b) + 0.37 * p.getX(c);
    const z = 0.23 * p.getZ(a) + 0.4 * p.getZ(b) + 0.37 * p.getZ(c);
    const y = 0.23 * p.getY(a) + 0.4 * p.getY(b) + 0.37 * p.getY(c);
    assert.ok(Math.abs(terrainHeight(x, z) - y) < 1e-5);
  }
  for (let i = 0; i < p.count; i++) {
    assert.ok(geo.attributes.normal.getY(i) > 0);
    assert.ok(Math.abs(biome.getX(i) + biome.getY(i) + biome.getZ(i) - 1) < 1e-5);
  }
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  assert.ok(min.z < -460 && min.x < -320 && max.z > 240 && max.x > 210);
  geo.dispose();
});

test('the island closes on all sides and the west strand follows the ocean', () => {
  for (let x = -320; x <= 210; x++) {
    assert.ok(terrainHeight(x, -460) < 0 && terrainHeight(x, 240) < 0);
  }
  for (let z = -460; z <= 240; z++) {
    assert.ok(terrainHeight(-320, z) < 0 && terrainHeight(210, z) < 0);
  }
  for (let x = -220; x <= -70; x += 1) {
    assert.ok(Math.abs(terrainHeight(x, shoreZ(x))) < 0.025);
  }
  assert.ok(terrainHeight(-70, -160) < -75);
  assert.ok(terrainHeight(-98, -181) > -35);
});

test('the six starts, camera cuts, house threshold and cover pines stay above ground', () => {
  for (const { id, pos: [x, y, z] } of LANDMARKS) {
    assert.ok(y - terrainHeight(x, z) >= 1.5, id);
  }
  for (const [name, shot] of Object.entries(SHOTS)) {
    for (const [x, y, z] of [shot.pos, shot.to?.pos].filter(Boolean)) {
      assert.ok(y - terrainHeight(x, z) > 0.20, name);
    }
  }
  for (const { u } of HERO_PINES) {
    const { x, y, z } = crest(u);
    assert.ok(Math.abs(y - terrainHeight(x, z)) < 0.20);
  }
  for (const [x, z] of [[HOUSE_POS.x, HOUSE_POS.z], [48.1, 80]]) {
    assert.ok(Math.abs(HOUSE_FLOOR_Y - terrainHeight(x, z) - 0.55) < 0.005);
  }
});

test('Michi and its spurs stay connected, dry and walkable between waypoints', () => {
  assert.equal(PATH_SAMPLES.length, 49);
  for (const points of TRAILS) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1];
      const dx = points[i][0] - x, dz = points[i][1] - z;
      const step = Math.hypot(dx, dz) / 32;
      let previous = terrainHeight(x, z);
      for (let k = 1; k <= 32; k++) {
        const px = x + dx * k / 32, pz = z + dz * k / 32;
        const h = terrainHeight(px, pz);
        assert.ok(pathInfo(px, pz).dist < 1e-6);
        assert.equal(surfaceType(px, pz, h), 'path');
        assert.ok(Math.abs(h - previous) / step < 1);
        previous = h;
      }
    }
  }
});

test('bevels are grounded in both detail modes; only beach gravel is reduced', () => {
  const low = createStoneGeometry(TRAILS, terrainHeight, shoreZ, true);
  const high = createStoneGeometry(TRAILS, terrainHeight, shoreZ, false);
  const p = high.attributes.position;
  assert.ok(low.attributes.position.count < p.count);
  assert.deepEqual(low.attributes.position.array, p.array.subarray(0, low.attributes.position.array.length));
  for (let i = 0; i < p.count; ++i) {
    const height = p.getY(i) - terrainHeight(p.getX(i), p.getZ(i));
    assert.ok(height >= -0.015 && height < 0.10);
  }
  low.dispose();
  high.dispose();
});
