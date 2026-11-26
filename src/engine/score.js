import * as THREE from 'three';
import { BASE, PRESETS } from '../data/moods.js';
import { SHOTS } from '../data/shots.js';
import { TRACKS } from '../data/tracks.js';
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
const STORE = 'endless-tide-score-v1';
export function loadUserScore() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || '{}') || {};
  } catch {
    return {};
  }
}
export function saveUserScore(s) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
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

function rebuild() {
  moodKeys = [];
  shotKeys = [];
  whisperKeys = [];
  for (const tr of TRACKS) {
    const user = userScore[tr.n];
    const moods = user && user.length ? user : tr.moods;
    for (const [t, name, dur] of moods) moodKeys.push({ t: tr.start + t, m: preset(name), name, dur: dur ?? 8 });
    for (const [t, name, dur] of tr.shots) shotKeys.push({ t: tr.start + t, s: SHOTS[name], name, dur: dur ?? 20 });
    for (const [t, text, hold] of tr.whispers || []) whisperKeys.push({ t: tr.start + t, text, hold });
  }
  moodKeys.sort((a, b) => a.t - b.t);
  shotKeys.sort((a, b) => a.t - b.t);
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
