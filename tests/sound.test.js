import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANNELS, DEFAULT_MIX, gainOf, loadMix, saveMix } from '../src/audio/mix.js';
import { RANGES, decodeRanges } from '../src/world/ranges.js';
import packed from '../src/data/ranges.js';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';

const shelf = (text) => {
  const items = { value: text };
  return { getItem: () => items.value ?? null, setItem: (_, v) => (items.value = v) };
};

test('the sound balance survives a visit, and any damaged copy of it', () => {
  const store = shelf();
  assert.deepEqual(loadMix(store), DEFAULT_MIX);
  saveMix({ ...DEFAULT_MIX, wind: 12 }, store);
  assert.equal(loadMix(store).wind, 12);
  assert.deepEqual(loadMix(shelf('{"sea":900,"harp":"loud","rain":null}')), { ...DEFAULT_MIX, sea: 100 });
  assert.deepEqual(loadMix(shelf('not json')), DEFAULT_MIX);
  assert.deepEqual(loadMix({ getItem() { throw new Error('blocked'); } }), DEFAULT_MIX);
});

test('a slider goes from silence, through the original balance, to louder', () => {
  assert.equal(gainOf(0), 0);
  assert.equal(gainOf(70), 1);
  assert.ok(gainOf(100) > 1.9 && gainOf(100) < 2.2);
  assert.deepEqual(CHANNELS.map((c) => c.id).sort(), Object.keys(DEFAULT_MIX).sort());
});

test('the carved ranges leave the horizon open under the moon', () => {
  const heights = decodeRanges(unzlibSync(Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))));
  const { width: W, height: H, PEAK, FUJI } = RANGES;
  const highest = (from, to) => {
    let top = -Infinity;
    for (let i = Math.round((from / 360 + 0.5) * W); i <= Math.round((to / 360 + 0.5) * W); i++)
      for (let j = 0; j < H; j++) top = Math.max(top, heights[j * W + i]);
    return top;
  };
  assert.equal(heights.length, W * H);
  assert.ok(heights.every((h) => h >= -41 && h <= PEAK));
  assert.ok(highest(-2, 12) <= 0, 'land under the path of light');
  assert.ok(highest(FUJI.azimuth - 2, FUJI.azimuth + 2) > 1100, 'the volcano');
  assert.ok(highest(-120, -60) > 1200 && highest(60, 120) > 1200, 'the two ranges');
});
