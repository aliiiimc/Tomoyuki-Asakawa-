import test from 'node:test';
import assert from 'node:assert/strict';
import { createOcean, waveHeightAt } from '../src/scene/ocean.js';
import { createMarineLife } from '../src/scene/marine.js';
import { terrainHeight, shoreZ } from '../src/world/terrain.js';
import { U } from '../src/engine/uniforms.js';

test('ocean covers the eye through the horizon with upward, nondegenerate faces', () => {
  for (const lowPower of [true, false]) {
    const { geometry, material } = createOcean({ lowPower });
    const pos = geometry.attributes.position;
    const index = geometry.index.array;
    assert.equal(pos.getX(0), 0);
    assert.equal(pos.getZ(0), 0);
    assert.ok(geometry.boundingSphere.radius > 6400);
    assert.ok(index.length / 3 < (lowPower ? 25000 : 70000));
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      const ux = pos.getX(b) - pos.getX(a), uz = pos.getZ(b) - pos.getZ(a);
      const vx = pos.getX(c) - pos.getX(a), vz = pos.getZ(c) - pos.getZ(a);
      assert.ok(uz * vx - ux * vz > 0, 'invalid face ' + i / 3);
    }
    assert.equal(material.forceSinglePass, true);
    let disposed = 0;
    for (const key of ['uBathymetry', 'uSeaDetail']) {
      material.uniforms[key].value.addEventListener('dispose', () => disposed++);
    }
    geometry.dispose();
    material.dispose();
    assert.equal(disposed, 2);
  }
});

test('swash remains continuous across the strand and smaller than the swell', t => {
  const previousTime = U.uWaveTime.value;
  t.after(() => { U.uWaveTime.value = previousTime; });
  let beachPeak = 0, deepPeak = 0;
  const x = -150, shore = shoreZ(x);
  for (let i = 0; i < 240; i++) {
    U.uWaveTime.value = i * 0.25;
    beachPeak = Math.max(beachPeak, Math.abs(waveHeightAt(x, shore)));
    deepPeak = Math.max(deepPeak, Math.abs(waveHeightAt(x, -220)));
    const a = waveHeightAt(x, shore + 1.999), b = waveHeightAt(x, shore + 2.001);
    assert.ok(Math.abs(a - b) < 0.01);
  }
  assert.ok(beachPeak > 0.03 && beachPeak < 0.35);
  assert.ok(deepPeak > 1);
});

test('all shoal orbits clear both the seabed and the waterline', () => {
  for (const lowPower of [true, false]) {
    const group = createMarineLife(lowPower);
    const fish = group.children.find(child => child.geometry.isInstancedBufferGeometry);
    const { aCentre: c, aOrbit: r } = fish.geometry.attributes;
    for (let i = 0; i < fish.geometry.instanceCount; i++) {
      for (let j = 0; j < 64; j++) {
        const angle = Math.PI * j / 32;
        const x = c.getX(i) + r.getX(i) * Math.sin(angle);
        const z = c.getZ(i) + r.getY(i) * Math.cos(angle);
        assert.ok(c.getY(i) < -1);
        assert.ok(c.getY(i) > terrainHeight(x, z) + 1);
      }
    }
    for (const child of group.children) {
      child.geometry.dispose();
      child.material.dispose();
    }
  }
});
