import './style.css';
import * as THREE from 'three';
import { U, COLOR_KEYS } from './engine/uniforms.js';
import { createClock } from './engine/clock.js';
import {
  newMood, copyMood, lerpMood, preset, moodAt, cameraAt, whispersAt, currentMoodName,
  getUserScore, setUserScore, openScore,
} from './engine/score.js';
import { ALBUMS, album, albumById, chooseAlbum, trackAt } from './data/albums.js';
import { SHOTS } from './data/shots.js';
import { createSky } from './scene/sky.js';
import { createOcean, waveHeightAt } from './scene/ocean.js';
import { createWeather } from './scene/weather.js';
import { createLights } from './scene/lights.js';
import { createPhotos } from './scene/photos.js';
import { createRays } from './scene/rays.js';
import { createLiving } from './scene/living.js';
import { createClouds } from './render/clouds.js';
import { createShadows } from './render/shadows.js';
import { createMirror } from './render/mirror.js';
import { createGovernor } from './render/governor.js';
import { onLayers, MIRROR } from './render/layers.js';
import { createMountains } from './world/mountains.js';
import { createTerrain, terrainHeight, LANDMARKS } from './world/terrain.js';
import { createFoliage } from './world/foliage.js';
import { createGarden } from './world/garden.js';
import { nearGarden, stillness } from './world/lagoon.js';
import { createHouse } from './world/house.js';
import { createWayfinder } from './ui/wayfinder.js';
import { createPlayerController } from './player/controller.js';
import { createHarpist } from './player/harpist.js';
import { createPost } from './post/post.js';
import { createAudio } from './audio/audio.js';
import { CHANNELS, DEFAULT_MIX, loadMix, saveMix } from './audio/mix.js';
import { createReverie } from './audio/reverie.js';
import { createUI, loadLights } from './ui/ui.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
const lowPower = params.get('quality') === 'low' || (params.get('quality') !== 'high' && (matchMedia('(pointer: coarse)').matches || innerWidth < 700));
if (chooseAlbum(params.get('album')).id !== ALBUMS[0].id) openScore();
const PR = Math.min(devicePixelRatio || 1, lowPower ? 1 : 1.5);

// ---------------------------------------------------------------- renderer & unified coastal scene
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: params.has('capture'),
});
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.15, 16000);

const clouds = createClouds(renderer, { lowPower });
const mirror = createMirror(renderer, scene);
const sky = createSky();
const mountains = onLayers(createMountains(renderer, { lowPower }), MIRROR);
const ocean = createOcean({ lowPower, mirror });
const terrain = createTerrain({ lowPower });
const foliage = createFoliage({ lowPower });
const garden = createGarden({ lowPower });
const house = createHouse(PR);
const weather = createWeather(PR);
const lights = createLights(PR);
const photos = createPhotos();
const rays = createRays({ lowPower });
const living = createLiving({ lowPower });

scene.add(
  sky,
  ocean,
  mountains,
  terrain,
  foliage.group,
  garden.group,
  house.group,
  weather.group,
  lights.group,
  photos.mesh,
  rays.group,
  living.group
);
const shadows = createShadows(renderer, scene, { lowPower });

const post = createPost(renderer, scene, camera, { lowPower });
let resolution = 1; // lowered by the governor when frames take too long
function resize() {
  const pr = PR * resolution;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight, pr);
  const half = lowPower ? 0.35 : 0.5;
  mirror.setSize(innerWidth * pr * half, innerHeight * pr * half);
}
resize();
addEventListener('resize', resize);

// Explicit quality in the URL is respected; otherwise fluidity comes first.
const governor = createGovernor({
  enabled: !params.has('quality') && !params.has('capture'),
  onChange(level) {
    resolution = [1, 0.85, 0.7, 0.58][level];
    foliage.field.setDensity([1, 0.8, 0.55, 0.35][level]);
    resize();
  },
});

// ---------------------------------------------------------------- state
const mix = loadMix();
const audio = createAudio(mix);
let phase = 'intro'; // intro | journey | end
let free = false;    // the Moods compass is driving the mood
let explore = false; // first-person free exploration mode
let compass = null;
let resumeAfterFree = false;
let generatedSound = true;
let snap = true;
let rest = 0; // how far the sleeve has settled at the end
let journeyAge = 0;

const mood = newMood();
const target = newMood();
const tmpMood = newMood();
const shot = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 42, roll: 0 };
const shotTarget = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 42, roll: 0 };
const camTarget = new THREE.Vector3();
// Critically damped springs. An exponential follow starts at full speed; a
// spring leaves and arrives gently, like a crane with real mass.
const flight = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0, roll: 0 };
function spring(x, v, goal, omega, dt) {
  const e = Math.exp(-omega * dt), d = x - goal, k = (v + omega * d) * dt;
  return [goal + (d + k) * e, (v - omega * k) * e];
}
function springVec(p, v, goal, omega, dt) {
  for (const a of ['x', 'y', 'z']) [p[a], v[a]] = spring(p[a], v[a], goal[a], omega, dt);
}
// Hand-held drift: incommensurable slow sines, never the same gesture twice.
const sway = (t, s) => 0.5 * Math.sin(t * 0.137 + s * 5.1) + 0.32 * Math.sin(t * 0.291 + s * 2.3) + 0.18 * Math.sin(t * 0.613 + s * 9.7);

const clock = createClock({
  mountId: 'yt',
  onEnded: () => endJourney(),
  onFallback: () => {
    ui.toast(`The recording could not be reached. The journey continues with a generated ${album.region === 'garden' ? 'harp' : 'sea'}.`, 5200);
    ui.showYT(false);
    if (generatedSound) audio.setSea(true);
  },
  onLength: () => {
    openScore();
    ui.drawTimeline();
  },
});

// ---------------------------------------------------------------- ripples (harp notes on the water)
let ripIdx = 0;
function addRipple(x, z, strength = 1) {
  U.uRipples.value[ripIdx].set(x, z, U.uTime.value, strength);
  ripIdx = (ripIdx + 1) % U.uRipples.value.length;
}

// ---------------------------------------------------------------- first-person player controller
const player = createPlayerController({
  canvas,
  camera,
  house,
  foliage,
  garden,
  home,
  onStep: (surf, strength) => {
    if (generatedSound) audio.playStep(surf, strength);
  },
  onInteract: (kind) => {
    if (kind === 'swing') {
      if (generatedSound) [0.42, 0.58, 0.72].forEach((h, i) => setTimeout(() => audio.pluck(h, 0.45), i * 160));
      ui.toast('The swing sways in the breeze', 2000);
    } else if (kind === 'chair') {
      if (generatedSound) audio.pluck(0.32, 0.35);
      ui.toast('Resting by the window', 2200);
    } else if (kind === 'bench') {
      if (generatedSound) audio.pluck(0.52, 0.4);
      ui.toast('Overlooking the endless tide', 2200);
    } else gardenGesture(kind);
  },
  onRipple: (x, z) => {
    addRipple(x, z, 1.3);
    garden.life.koi.call(x, z);
    if (generatedSound) audio.pluck(0.35 + Math.random() * 0.45, clock.mode === 'album' ? 0.35 : 0.65);
  },
  onPrompt: (kind) => ui.setPrompt(kind),
  onReset: () => {
    wayfinder.pointTo(null);
    ui.toast(album.region === 'garden' ? 'Back on the veranda' : 'Back on the beach');
  },
});

// ---------------------------------------------------------------- the water garden: hands, lanterns, sleep
function home() {
  return LANDMARKS.find((lm) => lm.id === album.home);
}
const regionOf = (p) => (nearGarden(p.x, p.z) ? 'garden' : 'coast');
const nearby = new THREE.Vector3();
const harpist = createHarpist({
  canvas,
  camera,
  garden,
  audio,
  sounding: () => generatedSound,
  reachable() {
    if (phase !== 'journey' || ui.panel) return false;
    if (explore) return player.sitting === 'harp' ? 'seated' : false;
    return camera.position.distanceTo(garden.harp.group.position) < 16 ? 'cinema' : false;
  },
  onNote(strength) {
    if (strength < 0.4 || Math.random() > 0.4) return;
    const a = Math.random() * 7, r = 5 + Math.random() * 4;
    addRipple(garden.harp.group.position.x + Math.cos(a) * r, garden.harp.group.position.z + Math.sin(a) * r, 0.4 + strength * 0.6);
  },
});
const reverie = createReverie((hz, strength, pan, delay) => harpist.play(hz, strength, pan, delay));

function gardenGesture(kind) {
  const pos = player.position, soft = (notes, gap = 170) => generatedSound && notes.forEach((h, i) => setTimeout(() => audio.pluck(h, 0.4), i * gap));
  if (kind === 'harp') {
    harpist.prepare();
    ui.toast(matchMedia('(any-pointer: coarse)').matches ? 'Slide a finger across the strings' : 'Sweep the mouse across the strings · Space for a glissando', 4600);
  } else if (kind === 'glissando') harpist.glissando();
  else if (kind === 'hammock') {
    if (generatedSound) audio.chime(0.6);
    ui.toast('Nothing to do until evening', 2800);
  } else if (kind === 'cat') {
    garden.life.pet();
    if (generatedSound) audio.purr(9);
    ui.toast('It pretends not to have noticed', 2600);
  } else if (kind === 'boat') {
    soft([0.4, 0.55]);
    ui.toast('The boat knows the way. Look around.', 3200);
  } else if (kind === 'flowers') {
    garden.play.take();
    soft([0.6, 0.72, 0.86], 110);
    ui.toast('For someone, or for the water', 3000);
  } else if (kind === 'offer') {
    const { x, z } = garden.play.offer(player.yaw, elapsed);
    garden.life.koi.call(x, z);
    setTimeout(() => {
      addRipple(x, z, 1.4);
      soft([0.5, 0.64, 0.8, 0.92], 150);
      for (let i = 0; i < 9; i++) garden.life.notes.emit(nearby.set(x, 0.2, z), { x: Math.random() - 0.5, y: 0.7, z: Math.random() - 0.5 });
    }, 820);
  } else if (kind === 'lantern') {
    const { x, z } = garden.play.release(pos, player.yaw);
    addRipple(x, z, 0.8);
    soft([0.3, 0.52, 0.68], 240);
    ui.toast('It goes where the water goes', 2800);
  }
}

// Lying down with nothing to look at, the eyes close by themselves. In the
// hammock, sleep takes you to the next piece, unless a recording is playing.
let drowse = 0, gaze = 0, lids = 0;
function updateSleep(dt) {
  const lying = explore && player.sitting === 'hammock' && !ui.panel, look = player.yaw + player.pitch;
  drowse = lying && Math.abs(look - gaze) < 1e-4 ? drowse + dt : lying ? Math.max(0, Math.min(8, drowse) - dt * 9) : 0;
  gaze = look;
  const blink = (at, w = 0.32) => Math.exp(-(((drowse - at) / w) ** 2));
  let shut = 0.5 * THREE.MathUtils.smoothstep(drowse, 9, 30) + 0.75 * blink(11) + 0.8 * blink(17.5, 0.5) + 0.6 * blink(25, 0.9);
  shut += THREE.MathUtils.smoothstep(drowse, 34, 41) * 0.7;
  shut = Math.min(1, shut);
  lids += (shut - lids) * (1 - Math.exp(-dt * (lying ? 9 : 5)));
  ui.setLids(lids);
  audio.setDrowse(THREE.MathUtils.smoothstep(drowse, 8, 38));
  if (drowse > 45) {
    drowse = 0;
    if (clock.mode !== 'drift') return;
    const next = album.tracks[trackAt(clock.time).n % album.tracks.length];
    clock.seek(next.start + 28);
    snap = true;
    ui.toast(`You slept a little. ${next.season}, already.`, 5200);
  }
}

// Whoever wanders over to the other record's shore hears about it.
let strayed = 0, inviteAt = 0;
function updateInvite(dt) {
  const { x, z } = player.position, there = album.region === 'garden' ? !nearGarden(x, z, 0.3) : nearGarden(x, z);
  if (explore && phase === 'journey' && there) strayed += dt;
  else {
    if (strayed) ui.setInvite(null);
    strayed = 0;
  }
  if (strayed > 3.5 && elapsed > inviteAt) {
    inviteAt = elapsed + 150;
    ui.setInvite(ALBUMS.find((a) => a.region === regionOf(player.position)) || null);
  }
}

const wayfinder = createWayfinder(player, house, foliage);
const walkHint = () => matchMedia('(any-pointer: coarse)').matches
  ? 'Stick to move · Drag to look · Tap compass'
  : 'WASD / ZQSD · Drag to look · P for Places';

function setExplore(on, landmark = null) {
  if (phase === 'end' && on) restartFromEnd(false);
  explore = on;
  player.setEnabled(on);
  if (on && landmark) {
    player.teleportTo(landmark);
    wayfinder.pointTo(null);
  }
  if (on) canvas.focus({ preventScroll: true });
  ui.setMode(on);
  if (!on) {
    snap = true;
    ui.setPrompt(null);
  }
  ui.wake();
}

// ---------------------------------------------------------------- UI
const ui = createUI({
  wayfinder,
  onGuide: (id) => {
    setExplore(true);
    wayfinder.pointTo(id);
  },
  onSeek: (s) => {
    clock.seek(s);
    snap = true;
    if (phase === 'end' && s < album.end - 1) restartFromEnd(false);
  },
  onPick: pickAlbum,
  onAlbum: playAlbum,
  linkOut: window.__NO_EMBED ? watchLink : null,
  onToggle: () => clock.toggle(),
  getTime: () => clock.time,
  getScore: getUserScore,
  setScore: (s) => setUserScore(s),
  currentMood: () => currentMoodName(clock.time),
  onPanel: (name) => {
    player.pause(!!name);
    if (name === 'moods') {
      free = true;
      resumeAfterFree = clock.playing;
      clock.pause();
    } else if (free && name !== 'moods') {
      free = false;
      compass = null;
      if (resumeAfterFree && phase === 'journey') clock.play();
    }
  },
  onCompass: (c) => (compass = c),
  onRelease: () => {
    const p = camera.position;
    addRipple(p.x + (Math.random() - 0.5) * 20, p.z - 40, 1.4);
    if (regionOf(p) === 'garden') garden.life.floats.release(p.x + fwd.x * 6, p.z + fwd.z * 6);
    if (generatedSound) [0.3, 0.45, 0.6].forEach((h, i) => setTimeout(() => audio.pluck(h, 0.5), i * 260));
  },
  onAgain: () => restartFromEnd(true),
  onSound: () => setSound(!generatedSound),
  getMix: () => ({ mix, on: generatedSound, album: clock.mode === 'album', quiet: clock.mode === 'album' && !audio.seaOn }),
  onMix: (id, value) => {
    if (id === 'album') {
      mix.album = value;
      clock.setVolume(value);
    } else {
      audio.setLevel(id, value);
      if (!generatedSound && value > 0) setSound(true);
      // Under the recording the coast stays silent until it is asked for.
      if (!audio.seaOn && value > 0 && CHANNELS.find((c) => c.id === id).ambient) audio.setSea(true);
    }
    saveMix(mix);
  },
  onMixHeard: (id) => {
    if (id === 'harp') audio.pluck(0.45, 0.6);
    if (id === 'steps') [0, 420].forEach((ms) => setTimeout(() => audio.playStep('sand', 0.8), ms));
  },
  onMixReset: () => {
    for (const { id } of CHANNELS) id === 'album' ? clock.setVolume(DEFAULT_MIX.album) : audio.setLevel(id, DEFAULT_MIX[id]);
    Object.assign(mix, DEFAULT_MIX);
    saveMix(mix);
  },
  onFull: () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  },
  onToggleMode: toggleMode,
  onTravel: (lm) => {
    setExplore(true, lm);
    ui.toast(`${lm.label} · ${lm.jp}`, 2400);
  },
});

function setSound(on) {
  generatedSound = on;
  audio.setMuted(!on);
  if (clock.mode === 'drift' && phase !== 'intro') audio.setSea(on);
  ui.setSoundButton(on);
}

function toggleMode() {
  if (ui.panel) ui.closePanel();
  const next = !explore;
  setExplore(next);
  ui.toast(next ? walkHint() : 'Cinema · Following the tide', 3100);
}

// ---------------------------------------------------------------- two records
let shown = album; // the one whose light the entrance is bathed in
const stopped = {}; // where each record was left
let following = false; // the sound comes from another tab
function watchLink(a, t = 0) { return `https://www.youtube.com/watch?v=${a.videoId}${t ? `&t=${t}s` : ''}`; }

function turnTo(id) {
  chooseAlbum(id);
  openScore();
  ui.setAlbum();
  const link = document.querySelector('a#btn-album');
  if (link) link.href = watchLink(album);
}

/** At the entrance: the island shows itself in the light of the record under the hand. */
function pickAlbum(id) {
  if (id === album.id) return;
  turnTo(id);
  ui.blink(() => {
    shown = album;
    snap = true;
  });
}

/** During the visit: another record, another piece, or simply the place it lives in. */
function playAlbum(id, start = null, visit = false, linked = false) {
  const other = id !== album.id;
  if (linked) followTab(id, start);
  else if (other && following) {
    following = false;
    setSound(true);
  }
  const turn = () => {
    if (phase === 'end') restartFromEnd(false);
    if (other) {
      stopped[album.id] = clock.time;
      turnTo(id);
      shown = album;
      clock.change(start ?? stopped[id] ?? album.walkFrom);
      ui.showYT(clock.mode === 'album');
      reverie.reset();
      ui.setInvite(null);
    } else if (start !== null) clock.seek(start);
    if (start !== null || other) {
      clock.play();
      journeyAge = 0;
    }
    snap = true;
    if (visit || (explore && regionOf(player.position) !== album.region)) setExplore(true, home());
    if (!linked && (other || visit)) ui.toast(`${album.title} · ${album.jp}`, 2800);
  };
  if (other || visit) ui.blink(turn);
  else turn();
}

function followTab(id, start = 0) {
  following = true;
  setSound(false);
  const at = start ? `${Math.floor(start / 60)}:${String(Math.floor(start % 60)).padStart(2, '0')}` : '0:00';
  ui.toast(`${albumById(id).title} opens in another tab: the island follows it from ${at}.`, 6000);
}

function hideIntro() {
  const intro = document.getElementById('intro');
  intro.inert = true;
  intro.classList.add('gone');
}

function begin(withAlbum, fromT = 0, startExplore = false) {
  audio.unlock();
  phase = 'journey';
  journeyAge = startExplore ? 99 : 0;
  hideIntro();
  ui.showHud(true);
  if (withAlbum) {
    ui.showYT(true);
    clock.setVolume(mix.album);
    clock.startAlbum(fromT);
    setTimeout(() => {
      if (clock.mode === 'album' && !clock.playing) ui.toast('Waiting for the album…', 4000);
    }, 2500);
  } else {
    clock.startDrift(fromT);
    if (generatedSound) audio.setSea(true);
  }
  if (startExplore) {
    setExplore(true, home());
    ui.toast(walkHint(), 4400);
  }
  ui.wake();
}

function endJourney() {
  if (phase !== 'journey') return;
  if (ui.panel) ui.closePanel();
  if (explore) setExplore(false);
  phase = 'end';
  ui.showEnd(true);
  ui.showHud(false);
  ui.setTitle(null);
  ui.setWhisper(null);
}

function restartFromEnd(play) {
  phase = 'journey';
  journeyAge = 0;
  ui.showEnd(false);
  ui.showHud(true);
  if (play) {
    clock.seek(0);
    clock.play();
  }
  snap = true;
}

if (window.__NO_EMBED) {
  const btn = document.getElementById('btn-album');
  const link = document.createElement('a');
  link.id = 'btn-album';
  link.className = btn.className;
  link.href = watchLink(album);
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Listen with the album ↗';
  btn.replaceWith(link);
  link.addEventListener('click', () => {
    begin(false);
    followTab(album.id);
  });
} else {
  document.getElementById('btn-album').addEventListener('click', () => begin(true));
}
document.getElementById('btn-explore')?.addEventListener('click', () => begin(false, album.walkFrom, true));
document.getElementById('btn-drift').addEventListener('click', () => begin(false));
document.getElementById('btn-end-explore')?.addEventListener('click', () => {
  restartFromEnd(false);
  clock.seek(album.walkAfter);
  clock.play();
  setExplore(true, home());
});

// keyboard shortcuts (respecting Explore mode movement keys!)
addEventListener('keydown', (e) => {
  if (phase === 'intro' || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') return ui.closePanel();
  if (e.target.closest?.('textarea,input,select,[contenteditable]')) return;
  if (e.code === 'Space' && e.target.closest?.('button,a')) return;
  // Tab outside pointer lock must reach native buttons and the timeline.
  if (k === 'v' || (e.code === 'Tab' && player.pointerLocked)) {
    e.preventDefault();
    toggleMode();
    return;
  }
  if (k === 'p') {
    ui.panel === 'places' ? ui.closePanel() : ui.openPanel('places');
    return;
  }
  if (k === 'n') ui.panel === 'albums' ? ui.closePanel() : ui.openPanel('albums');
  else if (k === 'm') ui.panel === 'moods' ? ui.closePanel() : ui.openPanel('moods');
  else if (k === 's' && !explore) ui.panel === 'score' ? ui.closePanel() : ui.openPanel('score');
  else if (k === 'a' && !explore) ui.panel === 'about' ? ui.closePanel() : ui.openPanel('about');
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  else if (/^[1-9]$/.test(k)) {
    const piece = album.tracks[Number(k) - 1];
    if (!piece) return;
    clock.seek(piece.start);
    snap = true;
  } else if (k === 'k') {
    clock.toggle();
  } else if (!explore) {
    if (k === ' ') {
      e.preventDefault();
      clock.toggle();
    } else if (k === 'arrowright') {
      clock.seek(clock.time + 10);
      snap = true;
    } else if (k === 'arrowleft') {
      clock.seek(clock.time - 10);
      snap = true;
    }
  }
});

// ---------------------------------------------------------------- Cinema water click & Tayutai hold
const raycaster = new THREE.Raycaster();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let pointerHeld = false;
canvas.addEventListener('pointerdown', (e) => {
  if (phase !== 'journey') return;
  if (harpist.press(e) || explore || ui.panel) return;
  pointerHeld = true;
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (U.uUnderwater.value < 0.5 && raycaster.ray.intersectPlane(waterPlane, hit) && hit.distanceTo(camera.position) < 1800) {
    addRipple(hit.x, hit.z, 1.2);
    garden.life.koi.call(hit.x, hit.z);
  }
  if (generatedSound) audio.pluck(1 - e.clientY / innerHeight, clock.mode === 'album' ? 0.35 : 0.7);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => addEventListener(ev, () => (pointerHeld = false)));

// ---------------------------------------------------------------- "Tayutai": the light you try to keep
const hold = { state: 'idle', dist: 34, alpha: 0, age: 0 };
const fwd = new THREE.Vector3();
function updateHold(t, dt) {
  const tr = album.tracks.find((x) => x.hold);
  if (!tr) {
    hold.state = 'idle';
    lights.heldA.value = hold.alpha = 0;
    return null;
  }
  const local = t - tr.start;
  const inWindow = !free && phase === 'journey' && local >= tr.hold.start && local < tr.hold.end;
  if (local < tr.hold.start - 2 || t >= tr.end + 5) {
    hold.state = 'idle';
    hold.dist = 34;
    hold.age = 0;
  }
  if (hold.state === 'idle' && inWindow) hold.state = 'present';
  if (hold.state === 'present' && local >= tr.hold.end) hold.state = 'leaving';

  let hintText = null;
  if (hold.state === 'present') {
    hold.age += dt;
    if (pointerHeld) hold.dist += (30 - hold.dist) * Math.min(1, dt * 0.8);
    else hold.dist += dt * (0.5 + hold.age * 0.012);
    if (hold.dist > 190) {
      hold.state = 'gone';
      if (generatedSound) audio.pluck(0.15, 0.4);
    }
    if (hold.age > 4 && hold.dist < 180) hintText = pointerHeld ? 'Keep holding' : 'Hold to keep it close';
  }
  if (hold.state === 'leaving') {
    hold.dist += dt * (2 + hold.dist * 0.02);
    hintText = local < tr.hold.end + 8 ? '…and let it go' : null;
    if (hold.dist > 320) hold.state = 'gone';
  }
  const visible = hold.state === 'present' || hold.state === 'leaving';
  hold.alpha += ((visible ? 1 : 0) - hold.alpha) * Math.min(1, dt * (visible ? 0.6 : 1.5));
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  lights.heldPos.value.set(camera.position.x + fwd.x * hold.dist, 0.7, camera.position.z + fwd.z * hold.dist);
  lights.heldA.value = hold.alpha * (pointerHeld && hold.state === 'present' ? 1.6 : 1.1);
  return hintText;
}

// ---------------------------------------------------------------- mood -> uniforms
function applyMood(m) {
  for (const k of COLOR_KEYS) U['u' + k[0].toUpperCase() + k.slice(1)].value.copy(m[k]);
  const el = THREE.MathUtils.degToRad(m.moonElev);
  const az = THREE.MathUtils.degToRad(m.moonAzim);
  U.uMoonDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  U.uMoonSize.value = m.moonSize;
  U.uMoonVisible.value = m.moonVisible;
  U.uSun.value = m.sun;
  U.uSunPower.value = m.sunPower;
  U.uCloudCover.value = m.cloudCover;
  U.uCloudDark.value = m.cloudDark;
  U.uCloudBreak.value = m.cloudBreak;
  U.uStars.value = m.stars;
  U.uGlitter.value = m.glitter;
  U.uGlitterWidth.value = m.glitterWidth;
  U.uWaveHeight.value = m.waveHeight;
  U.uChop.value = m.chop;
  U.uTremble.value = m.tremble;
  U.uWind.value = m.wind;
  U.uRain.value = m.rain;
  U.uSnow.value = m.snow;
  U.uRays.value = m.rays;
  U.uPines.value = m.pines;
  U.uFigure.value = m.figure;
  U.uFogDensity.value = m.fogDensity;
  U.uPlankton.value = m.plankton;
}

function compassMood(out) {
  copyMood(out, preset(album.mood));
  if (!compass) return out;
  let acc = compass.centre;
  album.compass.forEach((c, i) => {
    const w = compass.weights[i];
    if (w <= 0) return;
    acc += w;
    lerpMood(out, copyMood(tmpMood, out), preset(c.preset), w / acc);
  });
  return out;
}
function compassShot(out) {
  const base = SHOTS[album.shot];
  out.pos.set(...base.pos);
  out.target.set(...base.target);
  out.fov = base.fov;
  if (!compass) return out;
  let acc = compass.centre;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  album.compass.forEach((c, i) => {
    const w = compass.weights[i];
    acc += w;
    const f = w / acc;
    const s = SHOTS[c.shot];
    out.pos.lerp(a.set(...s.pos), f);
    out.target.lerp(b.set(...s.target), f);
    out.fov += (s.fov - out.fov) * f;
  });
  return out;
}

// ---------------------------------------------------------------- debug / capture / direct-link params
const forced = {
  t: params.has('t') ? Number(params.get('t')) : null,
  mood: params.get('mood'),
  shot: params.get('shot'),
  mode: params.get('mode'),
  place: params.get('place'),
};
if (params.get('ui') === '0') document.body.classList.add('no-ui');
if (forced.t !== null || forced.mode === 'explore' || forced.place) {
  hideIntro();
  phase = 'journey';
  journeyAge = 99;
  clock.startDrift(forced.t !== null ? forced.t : album.walkFrom + 7);
  if (params.has('still')) clock.pause();
  if (params.get('ui') !== '0') ui.showHud(true);
  if (forced.mode === 'explore' || forced.place) {
    const lm = LANDMARKS.find((x) => x.id === forced.place) || home();
    setExplore(true, lm);
  }
}

// ---------------------------------------------------------------- loop
let last = performance.now();
let elapsed = 0;
let wasUnder = false;
let splash = 0;
let noteTimer = 0;
let firstFrame = true;
let shadowed = false;
let mirrorAge = 9;
const mirrorGaze = new THREE.Quaternion(0, 0, 0, 0);
let lastCut = -1;
let snapCam = true;
const lightsTexts = () => loadLights().map((l) => l.text);

function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = Math.max(last, now);
  elapsed += dt;
  const t = phase === 'intro' ? 0 : clock.update(dt, elapsed);
  journeyAge += dt;

  // --- mood & cinema camera choreography
  let dir = null;
  let flash = 0;
  shotTarget.roll = 0;
  if (phase === 'intro') {
    copyMood(target, preset(shown.mood));
    target.glitter = 1.1;
    target.vignette = 0.42;
    const s = SHOTS[shown.shot];
    shotTarget.pos.set(...s.pos);
    shotTarget.target.set(...s.target);
    shotTarget.fov = s.fov;
  } else if (free) {
    compassMood(target);
    compassShot(shotTarget);
  } else {
    const tt = phase === 'end' ? album.end - 0.1 : t;
    moodAt(tt, target);
    dir = cameraAt(tt);
    const sp = dir.flash > 0 ? dir.poses['flash:' + dir.flashWorld] : dir.poses.sea;
    if (sp) {
      shotTarget.pos.copy(sp.pos);
      shotTarget.target.copy(sp.target);
      shotTarget.fov = sp.fov;
      shotTarget.roll = sp.roll;
    }
    if (dir.flash > 0 && !explore) flash = dir.flash;
    if (dir.cut !== lastCut) {
      lastCut = dir.cut;
      snapCam = true;
    }
  }
  if (forced.mood) copyMood(target, preset(forced.mood));
  if (forced.shot && SHOTS[forced.shot]) {
    const fs = SHOTS[forced.shot];
    shotTarget.pos.set(...fs.pos);
    shotTarget.target.set(...fs.target);
    shotTarget.fov = fs.fov;
    shotTarget.roll = fs.roll || 0;
  }

  // smoothing
  const km = snap ? 1 : 1 - Math.exp(-dt * (free ? 1.6 : 2.5));
  const kc = snap || snapCam ? 1 : 0;
  lerpMood(mood, copyMood(tmpMood, mood), target, km);
  if (kc === 1) {
    shot.pos.copy(shotTarget.pos);
    shot.target.copy(shotTarget.target);
    shot.fov = shotTarget.fov;
    shot.roll = shotTarget.roll;
    flight.pos.set(0, 0, 0);
    flight.target.set(0, 0, 0);
    flight.fov = flight.roll = 0;
    if (snap) clouds.reset();
  } else {
    const omega = free ? 1.5 : 3.2;
    springVec(shot.pos, flight.pos, shotTarget.pos, omega, dt);
    springVec(shot.target, flight.target, shotTarget.target, omega, dt);
    [shot.fov, flight.fov] = spring(shot.fov, flight.fov, shotTarget.fov, omega, dt);
    [shot.roll, flight.roll] = spring(shot.roll, flight.roll, shotTarget.roll, omega, dt);
  }
  snap = false;
  snapCam = false;

  // Buoyancy, immersion, atmosphere and rendering share this exact instant.
  U.uTime.value = elapsed;
  U.uWaveTime.value += dt * mood.waveSpeed;
  U.uCloudTime.value += dt * mood.cloudSpeed;
  applyMood(mood);

  // --- camera placement: EITHER free first-person Explore OR choreographed Cinema
  if (explore && phase === 'journey') {
    player.update(dt);
  } else {
    const drift = 1 + mood.waveHeight * 0.35;
    const isInterior = house.isInside(shot.pos);
    // Near the ground a metre of drift is a stumble: the hand gets steadier.
    const height = shot.pos.y - Math.max(0, terrainHeight(shot.pos.x, shot.pos.z));
    const steady = THREE.MathUtils.clamp(Math.abs(height) / 9, 0.1, 1);
    const dScale = reducedMotion.matches ? 0 : isInterior ? 0.08 : steady;
    camera.position.copy(shot.pos);
    camera.position.x += sway(elapsed, 1) * 1.2 * drift * dScale;
    camera.position.y += sway(elapsed, 2) * 0.45 * drift * dScale;
    camera.position.z += sway(elapsed, 3) * 1.0 * drift * dScale;
    if (shot.pos.y > 0.6 && !isInterior) {
      const surf = waveHeightAt(camera.position.x, camera.position.z);
      // No swell reaches the lagoon: there the lens may graze the water.
      const minY = surf + 1.1 - 0.7 * stillness(camera.position.x, camera.position.z);
      if (camera.position.y < minY) camera.position.y += (minY - camera.position.y) * 0.85;
    }
    if (!isInterior) camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.4);
    camTarget.copy(shot.target);
    // Drift in angle rather than in metres: the same calm hand, near or far.
    const reach = shot.pos.distanceTo(shot.target) * 0.0062 * dScale;
    camTarget.x += sway(elapsed, 4) * reach;
    camTarget.y += sway(elapsed, 5) * reach * 0.8;
    camera.lookAt(camTarget);
    camera.rotateZ(THREE.MathUtils.degToRad(shot.roll + sway(elapsed, 6) * 0.35 * dScale));
    if (Math.abs(camera.fov - shot.fov) > 0.01) {
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }
  }
  sky.position.copy(camera.position);
  U.uEye.value.copy(camera.position);

  // --- underwater state & splash audio/FX
  const depth = waveHeightAt(camera.position.x, camera.position.z) - camera.position.y;
  const under = depth > (wasUnder ? -0.08 : 0.08);
  if (explore) wayfinder.update(depth);
  // Only a real plunge splashes, not a cut to another shot or a jump in time.
  if (firstFrame || kc === 1) wasUnder = under;
  if (under !== wasUnder && phase !== 'intro') {
    splash = 1;
    if (generatedSound) audio.playSplash();
  }
  wasUnder = under;
  if (splash > 0) splash = Math.max(0, splash - dt * 1.1);
  U.uUnderwater.value = THREE.MathUtils.smoothstep(depth, -0.18, 0.18);
  U.uDepth.value = Math.max(0, depth);
  audio.setUnderwater(under);
  audio.setMoodScale(mood);
  harpist.tune(mood.sun < 0.5 ? 'night' : album.region === 'garden' && trackAt(t).n > 1 ? 'open' : 'day');
  harpist.update(dt);
  // The same slow fronts that cross the grass, heard from where one stands.
  audio.setAir({
    blow: mood.wind,
    gust: THREE.MathUtils.smoothstep(sway(elapsed * 2.1, 1) + 0.5 * sway(elapsed * 5.3, 4), -0.7, 1.0),
    fall: mood.rain,
    indoors: house.isInside(camera.position),
    ...garden.hear(camera.position, mood),
  });

  // --- uniforms & living world updates
  camera.getWorldDirection(fwd);
  U.uTrembleCenter.value.set(camera.position.x + fwd.x * 55, camera.position.z + fwd.z * 55);

  foliage.update(dt, mood, elapsed, camera.position, explore);
  garden.update(dt, mood, elapsed, camera, explore);
  updateSleep(dt);
  updateInvite(dt);
  house.update && house.update(elapsed, mood);
  weather.update(camera, mood);
  lights.update(camera, mood, dt);
  photos.update(camera, mood, explore);
  rays.update(camera, mood);
  living.update(mood);
  mountains.visible = U.uUnderwater.value < 1;

  // --- automatic harp rings & generated harp
  if (phase !== 'intro' && !under) {
    const rate = mood.ripples * 0.42;
    if (Math.random() < rate * dt) {
      const d = 30 + Math.random() * 220;
      const side = (Math.random() - 0.5) * (40 + d * 0.5);
      addRipple(camera.position.x + fwd.x * d - fwd.z * side, camera.position.z + fwd.z * d + fwd.x * side, 0.5 + Math.random() * 0.6);
    }
  }
  const improvising = phase === 'journey' && clock.mode === 'drift' && clock.playing && generatedSound && !free;
  if (improvising && album.region === 'garden') {
    // The harp of the garden plays by itself, and is silent while someone is at it.
    if (!harpist.busy && player.sitting !== 'harp') reverie.tick(dt, trackAt(t).n);
  } else if (improvising) {
    noteTimer -= dt;
    if (noteTimer <= 0) {
      const busy = 0.1 + mood.ripples * 0.45 + mood.sparks * 0.3 + mood.fireflies * 0.3 + mood.falling * 1.2 + mood.flute * 0.2;
      noteTimer = (0.6 + Math.random() * 2.4) / busy;
      const bright = Math.min(1, mood.glitter / 1.6) * (1 - mood.rain * 0.4);
      audio.pluck(Math.random() * (0.25 + 0.6 * bright) + (mood.falling > 0.5 ? 0.3 : 0), 0.35 + Math.random() * 0.3);
      if (mood.ripples > 0.05 && !under) addRipple(camera.position.x + fwd.x * 60 + (Math.random() - 0.5) * 60, camera.position.z + fwd.z * 60, 0.8);
    }
  }

  // --- Tayutai hold interaction (in Cinema mode)
  const holdHint = phase === 'journey' && !explore ? updateHold(t, dt) : null;

  // --- cover frame (hidden during Explore mode so you're never boxed in)
  let coverVis = 0;
  let coverOpen = 1;
  if (phase === 'journey' && !free && !explore) {
    const closeStart = album.end - 22;
    if (t < 24) {
      coverVis = Math.min(1, journeyAge / 1.2);
      coverOpen = Math.max(0, Math.min(1, (t - 12) / 11));
    } else if (t > closeStart) {
      coverVis = 1;
      coverOpen = 1 - Math.max(0, Math.min(1, (t - closeStart) / 13));
    }
  } else if (phase === 'end') {
    coverVis = 1;
    coverOpen = 0;
  }
  rest = phase === 'end' ? Math.min(1, rest + dt / 3.2) : 0;
  ui.setCover(coverVis, coverOpen, rest);

  // --- text overlays
  if (phase === 'journey' && !free && !explore) {
    const tr = trackAt(t);
    const local = t - tr.start;
    const showTitle = tr.n === 1 ? t > 27 && t < 50 : local > 2.5 && local < 21;
    ui.setTitle(showTitle ? tr : null);
    let w = whispersAt(t).find((x) => t >= x.t && t <= x.t + x.hold);
    let text = w ? w.text : null;
    if (!text && tr === album.tracks[album.lights] && local > album.lightsAfter && local < tr.duration - 24) {
      const lt = lightsTexts();
      if (lt.length) {
        const since = local - album.lightsAfter, i = Math.floor(since / 9);
        if (since % 9 < 7.5) text = `“${lt[i % lt.length]}”`;
      }
    }
    ui.setWhisper(text);
    ui.setHint(holdHint);
    ui.setTime(t, clock.playing);
  } else {
    ui.setTitle(null);
    ui.setWhisper(null);
    ui.setHint(null);
    if (phase === 'journey') ui.setTime(t, clock.playing);
  }

  post.apply(mood, {
    time: elapsed,
    fade: phase === 'intro' ? 0.06 : 0,
    splash: reducedMotion.matches ? 0 : splash,
    underwater: U.uUnderwater.value,
    flash: reducedMotion.matches ? 0 : flash,
    moonDir: U.uMoonDir.value,
  });
  // The sky, the shadows and the reflection are ready before the frame is.
  clouds.update();
  if (U.uUnderwater.value < 1 || !shadowed) {
    shadowed = true; // the maps must exist even for a first frame in the deep
    shadows.update(camera.position);
    // Every other frame is enough for a reflection, unless the gaze is turning.
    const turned = 1 - Math.abs(mirrorGaze.dot(camera.quaternion)) > 2e-6;
    if (camera.position.y > 0.05 && (turned || ++mirrorAge > 1)) {
      mirrorAge = 0;
      mirrorGaze.copy(camera.quaternion);
      mirror.update(camera);
    }
  }
  post.render();
  governor.tick(now);

  if (firstFrame) {
    firstFrame = false;
    const l = document.getElementById('loading');
    if (l) l.textContent = '';
    document.body.classList.add('ready');
  }
  requestAnimationFrame(frame);
}

setInterval(() => ui.refreshScore(), 1000);

window.__tide = {
  garden, harpist, ui, audio, clock,
  get album() { return album; },
  playAlbum, SHOTS, U, mood, camera, lights, renderer, scene, player, post, governor, clouds, shadows, mirror,
  seek: (s) => (clock.seek(s), (snap = true)),
  view: (o) => (Object.assign(forced, o), (snap = true)), // { shot, mood }
  explore: (on, place) => setExplore(on, place ? LANDMARKS.find((x) => x.id === place) : null),
};

ui.setAlbum();
ui.setSoundButton(generatedSound);
requestAnimationFrame(frame);
