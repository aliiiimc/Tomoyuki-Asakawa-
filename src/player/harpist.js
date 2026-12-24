import * as THREE from 'three';
import { STRINGS } from '../world/harp.js';
import { STAGE } from '../world/lagoon.js';

// A harp has seven strings to the octave, C D E F G A B, and seven pedals that
// raise or lower each of them. Set the way a harpist would before a glissando,
// two neighbours may give the same note and no wrong one is left.
// Semitones from D, one row per pedal setting.
const PEDALS = {
  day: [-3, 0, 2, 4, 4, 7, 9], // C flat, D, E, F sharp, G flat, A, B
  open: [-1, 0, 2, 4, 5, 7, 9], // D major
  night: [-2, 0, 3, 3, 5, 7, 10], // C, D, E sharp, F, G, A, B sharp
};
const D2 = 73.42;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Hands for the harp of the garden: the visitor's, and the ones nobody sees. */
export function createHarpist({ canvas, camera, garden, audio, sounding, reachable, onNote }) {
  const { harp, life } = garden;
  let pedals = PEDALS.day, last = null, held = false, quiet = 0;
  const p = new THREE.Vector2(), away = new THREE.Vector3();
  const pitch = (i) => D2 * 2 ** ((pedals[i % 7] + 12 * Math.floor(i / 7)) / 12);
  const near = () => camera.position.distanceTo(harp.group.position) < 70;

  function show(i, strength) {
    if (!near()) return;
    harp.pluck(i, strength);
    const from = harp.middle(i);
    away.set(from.x - STAGE.x, 0.25, from.z - STAGE.z).multiplyScalar(0.5).add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5));
    life.notes.emit(from, away, 1 - i / STRINGS);
    onNote?.(strength);
  }
  function touch(i, strength) {
    show(i, strength);
    if (sounding()) audio.string(pitch(i), strength, (i / STRINGS - 0.5) * 1.1);
    quiet = 7;
  }
  const at = (e, out) => out.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);

  /** Returns true when the finger found a string. */
  function press(e) {
    if (!reachable()) return false;
    at(e, p);
    last = { x: p.x, y: p.y, time: e.timeStamp };
    held = true;
    const i = harp.nearest(p, camera, e.pointerType === 'mouse' ? 0.03 : 0.055);
    if (i >= 0) touch(i, 0.72);
    return i >= 0;
  }
  canvas.addEventListener('pointermove', (e) => {
    // Seated, a mouse only has to brush the strings; elsewhere one must press.
    const can = reachable();
    if (!can || (!held && (can !== 'seated' || e.pointerType !== 'mouse'))) { last = null; return; }
    at(e, p);
    if (last) {
      const pace = Math.hypot((p.x - last.x) * camera.aspect, p.y - last.y) / Math.max(8, e.timeStamp - last.time) * 1000;
      const hits = harp.sweep(last, p, camera);
      for (const i of hits) touch(i, clamp((held ? 0.40 : 0.22) + pace * 0.09, 0.2, 0.95) / (1 + hits.length * 0.03));
    }
    last = { x: p.x, y: p.y, time: e.timeStamp };
  });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = false; last = null; });

  let run = null, upward = true; // a glissando under way: up the first time, down the next
  return {
    press,
    /** The pedals follow the light. */
    tune(name) {
      if (PEDALS[name] === pedals) return;
      pedals = PEDALS[name] || PEDALS.day;
    },
    prepare: () => audio.warmStrings(Array.from({ length: STRINGS }, (_, i) => pitch(i))),
    glissando() {
      run = upward ? { at: 2, step: 1, clock: 0 } : { at: STRINGS - 3, step: -1, clock: 0 };
      upward = !upward;
    },
    /** A note played by the generated music: the nearest string answers it. */
    play(hz, strength, pan, delay) {
      if (sounding()) audio.string(hz, strength, pan, delay);
      const semitone = 12 * Math.log2(hz / D2), octave = Math.floor((semitone + 3) / 12);
      let best = 0, least = 99;
      for (let k = 0; k < 7; k++) { const d = Math.abs(pedals[k] + 12 * octave - semitone); if (d < least) { least = d; best = k + 7 * octave; } }
      if (best >= 0 && best < STRINGS) show(best, strength);
    },
    get busy() { return quiet > 0; },
    update(dt) {
      quiet = Math.max(0, quiet - dt);
      if (!run) return;
      run.clock += dt;
      while (run.clock > 0.042) {
        run.clock -= 0.042;
        touch(run.at, 0.34 + 0.34 * (1 - Math.abs((run.at / STRINGS) * 2 - 1)));
        run.at += run.step;
        if (run.at < 2 || run.at > STRINGS - 3) { run = null; return; }
      }
    },
  };
}
