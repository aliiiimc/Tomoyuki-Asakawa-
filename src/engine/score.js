import * as THREE from 'three';
import { BASE, PRESETS } from '../data/moods.js';
import { SHOTS, worldOf } from '../data/shots.js';
import { album } from '../data/albums.js';
import { COLOR_KEYS } from './uniforms.js';

// ---------- mood state helpers
const colorCache = new Map();
function col(hex) {
  let c = colorCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex); // converted to linear by three's colour management
    colorCache.set(hex, c);
  }
  return c;
}

const resolved = {};
export function preset(name) {
  if (resolved[name]) return resolved[name];
  const p = PRESETS[name] || {};
  const m = {};
  for (const k of Object.keys(BASE)) {
    const v = k in p ? p[k] : BASE[k];
    m[k] = COLOR_KEYS.includes(k) ? col(v).clone() : v;
  }
  resolved[name] = m;
  return m;
}

export function newMood() {
  return copyMood({}, preset('cover'));
}

export function copyMood(dst, src) {
  for (const k in src) {
    if (src[k] instanceof THREE.Color) {
      if (!(dst[k] instanceof THREE.Color)) dst[k] = new THREE.Color();
      dst[k].copy(src[k]);
    } else dst[k] = src[k];
  }
  return dst;
}

export function lerpMood(dst, a, b, f) {
  for (const k in a) {
    if (a[k] instanceof THREE.Color) {
      if (!(dst[k] instanceof THREE.Color)) dst[k] = new THREE.Color();
      dst[k].copy(a[k]).lerp(b[k], f);
    } else dst[k] = a[k] + (b[k] - a[k]) * f;
  }
  return dst;
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const easeLong = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// ---------- user score (annotations), persisted locally
// Endless Tide keeps the key it has always had, so that no reading is lost.
const store = () => (album.id === 'tide' ? 'endless-tide-score-v1' : `endless-tide-score-${album.id}-v1`);
export function loadUserScore() {
  try {
    return JSON.parse(localStorage.getItem(store()) || '{}') || {};
  } catch {
    return {};
  }
}
export function saveUserScore(s) {
  try {
    localStorage.setItem(store(), JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

let userScore = loadUserScore();
export function getUserScore() {
  return userScore;
}
export function setUserScore(s) {
  userScore = s || {};
  saveUserScore(userScore);
  rebuild();
}

// ---------- absolute keyframe timelines
let moodKeys = [];
let shotKeys = [];
let whisperKeys = [];
let flashKeys = [];

/** Turn to another album's score. */
export function openScore() {
  userScore = loadUserScore();
  rebuild();
}

function rebuild() {
  moodKeys = [];
  shotKeys = [];
  whisperKeys = [];
  flashKeys = [];
  for (const tr of album.tracks) {
    const user = userScore[tr.n];
    const moods = user && user.length ? user : tr.moods;
    for (const [t, name, dur] of moods) moodKeys.push({ t: tr.start + t, m: preset(name), name, dur: dur ?? 8 });
    for (const [t, name, dur] of tr.shots) {
      if (!SHOTS[name]) console.warn('[score] unknown shot', name);
      shotKeys.push({ t: tr.start + t, s: SHOTS[name] || SHOTS.cover, name, world: worldOf(name), dur: dur ?? 20 });
    }
    for (const [t, text, hold] of tr.whispers || []) whisperKeys.push({ t: tr.start + t, text, hold });
    for (const [t, name, dur] of tr.flashes || []) flashKeys.push({ t: tr.start + t, s: SHOTS[name] || SHOTS.cover, name, world: worldOf(name), dur: dur ?? 0.4 });
  }
  moodKeys.sort((a, b) => a.t - b.t);
  shotKeys.sort((a, b) => a.t - b.t);
  flashKeys.sort((a, b) => a.t - b.t);
  shotKeys.forEach((k, i) => (k.next = i < shotKeys.length - 1 ? shotKeys[i + 1].t : k.t + 60));
}
rebuild();

const tmpA = newMood();
export function moodAt(t, out) {
  copyMood(out, moodKeys[0].m);
  for (let i = 1; i < moodKeys.length; i++) {
    const k = moodKeys[i];
    if (k.t > t) break;
    const f = k.dur <= 0 ? 1 : ease((t - k.t) / k.dur);
    if (f >= 1) copyMood(out, k.m);
    else lerpMood(out, copyMood(tmpA, out), k.m, f);
  }
  return out;
}

export function currentMoodName(t) {
  let name = moodKeys[0].name;
  for (const k of moodKeys) if (k.t <= t) name = k.name;
  return name;
}

// ---------- camera direction across worlds
// Returns { world, prev, mix, cut, flash, poses: { [world]: pose } }.
// A pose is { pos, target, fov, roll }. A key with dur 0 is a hard cut; a key that changes
// world with dur > 0 dissolves from the previous world into the new one.
function newPose() {
  return { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 42, roll: 0 };
}
const keyPose = newPose();
function poseOf(def, frac, out) {
  out.pos.set(...def.pos);
  out.target.set(...def.target);
  out.fov = def.fov;
  out.roll = def.roll || 0;
  const to = def.to;
  if (to && frac > 0) {
    const f = frac;
    if (to.pos) out.pos.lerp(vA.set(...to.pos), f);
    if (to.target) out.target.lerp(vB.set(...to.target), f);
    if (to.fov !== undefined) out.fov += (to.fov - out.fov) * f;
    if (to.roll !== undefined) out.roll += (to.roll - out.roll) * f;
  }
  return out;
}
function copyPose(d, s) {
  d.pos.copy(s.pos);
  d.target.copy(s.target);
  d.fov = s.fov;
  d.roll = s.roll;
  return d;
}
function lerpPose(d, s, f) {
  d.pos.lerp(s.pos, f);
  d.target.lerp(s.target, f);
  d.fov += (s.fov - d.fov) * f;
  d.roll += (s.roll - d.roll) * f;
}

const direction = { world: 'sea', prev: null, mix: 1, cut: 0, flash: 0, poses: {} };
export function cameraAt(t) {
  const d = direction;
  const poses = d.poses;
  let active = shotKeys[0].world;
  let prev = null;
  let transStart = 0, transDur = 0;
  let cut = 0;
  for (let i = 0; i < shotKeys.length; i++) {
    const k = shotKeys[i];
    if (k.t > t) break;
    const hold = Math.max(0.001, k.next - k.t);
    const frac = Math.min(1, (t - k.t) / hold);
    poseOf(k.s, frac, keyPose);
    if (!poses[k.world]) poses[k.world] = newPose();
    if (i === 0 || k.world !== active) {
      if (i > 0) {
        prev = active;
        transStart = k.t;
        transDur = k.dur;
      }
      active = k.world;
      copyPose(poses[k.world], keyPose);
      cut = i;
    } else if (k.dur <= 0) {
      copyPose(poses[k.world], keyPose);
      cut = i;
    } else {
      lerpPose(poses[k.world], keyPose, easeLong((t - k.t) / k.dur));
    }
  }
  let mix = 1;
  if (prev && transDur > 0) mix = ease((t - transStart) / transDur);
  d.world = active;
  d.prev = mix < 1 ? prev : null;
  d.mix = mix;
  d.cut = cut;
  d.flash = 0;
  // subliminal flashes override everything for a fraction of a second
  for (let i = 0; i < flashKeys.length; i++) {
    const f = flashKeys[i];
    if (f.t > t) break;
    if (t < f.t + f.dur) {
      if (!poses['flash:' + f.world]) poses['flash:' + f.world] = newPose();
      poseOf(f.s, (t - f.t) / Math.max(0.01, f.dur), poses['flash:' + f.world]);
      d.flashWorld = f.world;
      d.flash = 1 - (t - f.t) / Math.max(0.01, f.dur);
      d.cut = 10000 + i;
    }
  }
  return d;
}

const vA = new THREE.Vector3(), vB = new THREE.Vector3();
export function shotAt(t, out) {
  // out: { pos: Vector3, target: Vector3, fov }
  const s0 = shotKeys[0].s;
  out.pos.set(...s0.pos);
  out.target.set(...s0.target);
  out.fov = s0.fov;
  for (let i = 1; i < shotKeys.length; i++) {
    const k = shotKeys[i];
    if (k.t > t) break;
    const f = k.dur <= 0 ? 1 : easeLong((t - k.t) / k.dur);
    out.pos.lerp(vA.set(...k.s.pos), f);
    out.target.lerp(vB.set(...k.s.target), f);
    out.fov += (k.s.fov - out.fov) * f;
  }
  return out;
}

export function whispersAt(t) {
  const res = [];
  for (const w of whisperKeys) {
    if (t >= w.t - 1 && t <= w.t + w.hold + 3) res.push(w);
  }
  return res;
}

export function allWhispers() {
  return whisperKeys;
}
