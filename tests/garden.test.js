import test from 'node:test';
import assert from 'node:assert/strict';
import { ALBUMS, album, chooseAlbum, setLength, trackAt } from '../src/data/albums.js';
import { PRESETS } from '../src/data/moods.js';
import { SHOTS } from '../src/data/shots.js';
import { LANDMARKS, terrainHeight } from '../src/world/terrain.js';
import { BRIDGE, ISLET, PLANKS, STAGE } from '../src/world/lagoon.js';
import { createGarden } from '../src/world/garden.js';
import { COURSE } from '../src/world/gardenPlay.js';

function texturesOnly(t) {
  const noop = () => {}, stops = { addColorStop: noop };
  const known = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => stops, createRadialGradient: () => stops,
  };
  const ctx = new Proxy(known, { get: (o, k) => o[k] ?? noop, set: () => true });
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
}

test('both scores only call for moods, cameras and places that exist, in order', () => {
  assert.equal(new Set(ALBUMS.map((a) => a.videoId)).size, 2);
  for (const a of ALBUMS) {
    assert.match(a.videoId, /^[\w-]{11}$/);
    assert.ok(PRESETS[a.mood] && SHOTS[a.shot], a.id);
    assert.ok(LANDMARKS.some((l) => l.id === a.home), a.home);
    assert.ok(a.tracks[a.lights], 'the piece that carries the visitors’ lights');
    a.tracks.forEach((t, i) => {
      assert.equal(t.n, i + 1);
      assert.equal(t.start, i ? a.tracks[i - 1].end : 0);
      for (const [kind, cues, names] of [['mood', t.moods, PRESETS], ['shot', t.shots, SHOTS]]) {
        let last = -1;
        assert.equal(cues[0][0], 0, `${t.title}: first ${kind}`);
        for (const [at, name] of cues) {
          assert.ok(at > last && at < t.duration, `${t.title} ${kind} at ${at}`);
          assert.ok(names[name], `${t.title}: ${kind} ${name}`);
          last = at;
        }
      }
    });
  }
});

test('turning to the other album changes what plays, and only its length is learnt', (t) => {
  const [tide, dream] = ALBUMS, before = dream.end;
  t.after(() => {
    dream.measured = false;
    setLength(dream, before);
    dream.measured = false;
    chooseAlbum('tide');
  });
  assert.equal(album, tide);
  assert.equal(trackAt(800).n, tide.tracks.findLast((x) => x.start <= 800).n);
  chooseAlbum('dream');
  assert.equal(album, dream);
  assert.equal(trackAt(800), dream.tracks[2]);
  chooseAlbum('no such record');
  assert.equal(album, dream);
  // An advertisement, or a player that does not know yet, teaches nothing.
  assert.equal(setLength(dream, 0), false);
  assert.equal(setLength(dream, 30), false);
  assert.equal(setLength(dream, 1534.2), true);
  assert.equal(dream.end, 1534.2);
  assert.equal(dream.tracks.at(-1).end, 1534.2);
  assert.equal(setLength(tide, 100000), false);
});

test('one can walk from the veranda to the harp, and over the red bridge', (t) => {
  texturesOnly(t);
  for (const lowPower of [true, false]) {
    const garden = createGarden({ lowPower });
    const height = (x, z) => Math.max(garden.floorAt(x, z)?.y ?? -9, terrainHeight(x, z));
    const walk = (points, name) => {
      let y = null;
      for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1], [bx, bz] = points[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.12);
        for (let k = 0; k <= n; k++) {
          const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, h = height(x, z);
          assert.ok(h > 0.3, `${name} gets wet at ${x.toFixed(1)}, ${z.toFixed(1)}`);
          assert.ok(y === null || Math.abs(h - y) < 0.42, `${name}: a step of ${Math.abs(h - y).toFixed(2)} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
          y = h;
        }
      }
    };
    walk([...PLANKS.slice(1), [STAGE.x, STAGE.z + 1.6]], 'the zigzag bridge');
    walk([[BRIDGE.x - BRIDGE.length / 2 + 0.3, BRIDGE.z], [BRIDGE.x + BRIDGE.length / 2 - 0.3, BRIDGE.z]], 'the red bridge');
    // Whoever is sent to a place must not wake up inside a tree or a lantern.
    for (const l of LANDMARKS.filter((x) => x.region === 'garden')) {
      const p = { x: l.pos[0], y: l.pos[1] - 1.7, z: l.pos[2] };
      garden.resolveCollision(p, 0.32);
      assert.ok(Math.hypot(p.x - l.pos[0], p.z - l.pos[2]) < 0.05, `${l.id} starts inside something`);
    }
  }
});

test('the boat finds water all the way round, and runs into nothing', () => {
  for (let i = 0; i < 400; i++) {
    const { x, z } = COURSE.getPointAt(i / 400);
    assert.ok(terrainHeight(x, z) < -0.45, `aground at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.ok(Math.hypot(x - ISLET.x, z - ISLET.z) > ISLET.r + 0.8, 'islet');
    assert.ok(Math.hypot(x - STAGE.x, z - STAGE.z) > STAGE.radius + 0.7, `deck at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    for (let k = 1; k < PLANKS.length; k++) {
      const [ax, az] = PLANKS[k - 1], [bx, bz] = PLANKS[k], u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      assert.ok(Math.hypot(x - ax - (bx - ax) * u, z - az - (bz - az) * u) > 1.3, `planks at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
});

test('no vertex is left without a normal, or its pixel would poison the bloom', (t) => {
  texturesOnly(t);
  createGarden({ lowPower: true }).group.traverse((o) => {
    const n = o.isMesh && o.geometry.attributes.normal;
    if (!n) return;
    for (let i = 0; i < n.count; i++) assert.ok(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.1, `${o.name}, vertex ${i}`);
  });
});
