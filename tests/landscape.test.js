import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, PRESETS } from '../src/data/moods.js';
import { COLOR_KEYS } from '../src/engine/uniforms.js';
import { createGovernor } from '../src/render/governor.js';
import { createGroundGeometry } from '../src/world/terrain.js';

test('every mood only uses known keys, with the type the shaders expect', () => {
  for (const [name, mood] of Object.entries(PRESETS)) {
    for (const [key, value] of Object.entries(mood)) {
      if (key === 'label') continue;
      assert.ok(key in BASE, `${name}.${key} is not declared in BASE`);
      if (COLOR_KEYS.includes(key)) assert.match(value, /^#[0-9a-f]{6}$/i, `${name}.${key}`);
      else assert.ok(Number.isFinite(value), `${name}.${key}`);
    }
  }
  for (const key of COLOR_KEYS) assert.match(BASE[key], /^#[0-9a-f]{6}$/i, key);
});

test('the frame-rate governor steps down when slow and never pulses', () => {
  const levels = [];
  const governor = createGovernor({ onChange: (level) => levels.push(level) });
  let now = 1;
  const run = (ms, frames) => { for (let i = 0; i < frames; i++) governor.tick(now += ms); };
  run(16, 1000);
  assert.deepEqual(levels, [], 'sixty frames a second need no help');
  run(40, 2000);
  assert.deepEqual(levels, [1, 2, 3]);
  for (let i = 0; i < 5; i++) { run(8, 400); run(40, 400); }
  assert.ok(levels.length <= 5, `kept changing: ${levels}`);
});

test('a forced quality is left alone', () => {
  const governor = createGovernor({ enabled: false, onChange: () => assert.fail('changed') });
  for (let now = 1; now < 40000; now += 50) governor.tick(now);
});

test('the relaxed ground shading stays finite and faces up on the turf', () => {
  const { normal, aBiome } = createGroundGeometry().attributes;
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Number.isFinite(normal.getX(i) + normal.getY(i) + normal.getZ(i)));
    if (aBiome.getY(i) > 0.95) assert.ok(normal.getY(i) > 0.3);
  }
});
