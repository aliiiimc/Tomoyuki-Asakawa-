// Generated soundscape:
// - Swelling ocean waves (filtered brown noise)
// - Wind in gusts and steady rain, following the mood on screen
// - Plucked harp string (Karplus-Strong) with harmonically evolving Japanese scales
//   (yo for spring/hope, hirajoshi for memory/autumn/abyss, crystalline winter)
// - Smooth underwater low-pass absorption & surface plunge
// - Subtle procedural footsteps tailored to sand, grass, wood, rock, and water wading

import { gainOf } from './mix.js';
import { createGardenSound } from './gardenSound.js';

const SCALES = {
  yo: [0, 2, 5, 7, 9],         // bright open Japanese pentatonic (Spring / Hope / Winter)
  hirajoshi: [0, 2, 3, 7, 8],  // wistful minor Japanese pentatonic (Sorrow / Abyss / Michi)
  insen: [0, 1, 5, 7, 10],     // nocturnal contemplative (Deep / Rain)
};
const BASE_HZ = 146.83; // D3

export function createAudio(mix) {
  let ctx = null;
  let master, worldBus, underFilter, seaGain, seaShelter, seaFilter, harpBus, reverb, stepBus, wind, rain, garden;
  const faders = {}; // one gain per slider
  let noiseBuf = null;
  let seaOn = false;
  let lastAir = 0;
  let swellTimer = null;
  let isUnder = false, drowsy = 0;
  let scaleName = 'yo';

  function ensure() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.9;
    // Everything turned up at once must still not crackle.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.22;
    master.connect(limiter).connect(ctx.destination);

    // Master underwater absorption filter
    underFilter = ctx.createBiquadFilter();
    underFilter.type = 'lowpass';
    underFilter.frequency.value = 18000;
    underFilter.Q.value = 0.7;
    underFilter.connect(master);

    worldBus = ctx.createGain();
    worldBus.gain.value = 1.0;
    worldBus.connect(underFilter);

    // Long dreamy convolution reverb
    reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 4.5;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    reverb.connect(wet).connect(worldBus);

    harpBus = ctx.createGain();
    harpBus.gain.value = 0.32;
    for (const id of ['harp', 'sea', 'wind', 'rain', 'garden', 'steps']) {
      faders[id] = ctx.createGain();
      faders[id].gain.value = gainOf(mix[id]);
      faders[id].connect(worldBus);
    }
    harpBus.connect(faders.harp);
    faders.harp.connect(reverb);
    faders.sea.connect(reverb);

    stepBus = ctx.createGain();
    stepBus.gain.value = 0.16;
    stepBus.connect(faders.steps);

    // Short white noise buffer for footsteps & water splash
    const slen = Math.floor(ctx.sampleRate * 0.6);
    noiseBuf = ctx.createBuffer(1, slen, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < slen; i++) nd[i] = Math.random() * 2 - 1;

    // Ocean: brown noise -> lowpass, swelling
    const nlen = ctx.sampleRate * 6;
    const nb = ctx.createBuffer(2, nlen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = nb.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < nlen; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = nb;
    src.loop = true;
    seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 400;
    seaFilter.Q.value = 0.4;
    seaGain = ctx.createGain();
    seaGain.gain.value = 0;
    seaShelter = ctx.createGain();
    src.connect(seaFilter).connect(seaGain).connect(seaShelter).connect(faders.sea);
    src.start();
    makeAir();
    garden = createGardenSound(ctx, { out: faders.garden, close: faders.steps, reverb, noise: noiseBuf });
    return ctx;
  }

  function band(source, type, frequency, Q, level, out) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = Q;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(filter).connect(gain).connect(out);
    return { filter, gain };
  }

  // Wind: a low breath, and above it a hollow note that climbs with each gust.
  // Rain: a wide hiss, and the darker patter of drops on leaves and roof.
  function makeAir() {
    const len = ctx.sampleRate * 7;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let a = 0, b = 0, c = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.997 * a + 0.0297 * w;
        b = 0.963 * b + 0.0741 * w;
        c = 0.57 * c + 0.2527 * w;
        d[i] = (a + b + c + 0.18 * w) * 0.5;
      }
      // The end melts into the beginning, so the loop is never heard.
      const fade = Math.floor(ctx.sampleRate * 0.25);
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        d[len - fade + i] = d[len - fade + i] * Math.cos(t * Math.PI / 2) + d[i] * Math.sin(t * Math.PI / 2);
      }
      d.copyWithin(0, fade);
    }
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.loop = true;
    source.loopEnd = 7 - 0.25;
    const windOut = ctx.createGain(), rainOut = ctx.createGain();
    windOut.gain.value = rainOut.gain.value = 0;
    windOut.connect(faders.wind);
    rainOut.connect(faders.rain);
    wind = {
      out: windOut,
      breath: band(source, 'lowpass', 260, 0.3, 0.75, windOut),
      note: band(source, 'bandpass', 480, 2.4, 0.5, windOut),
      leaves: band(source, 'bandpass', 2600, 0.6, 0.1, windOut),
    };
    rain = {
      out: rainOut,
      hiss: band(source, 'highpass', 2400, 0.4, 0.9, rainOut),
      patter: band(source, 'bandpass', 900, 0.7, 0.35, rainOut),
    };
    source.start();
  }

  /** Once per frame: how hard it blows and rains, from 0 to 1. */
  function setAir({ blow, gust, fall, indoors, shelter = 0, falls = 0, bells = 0, bird = 0, cricket = 0 }) {
    if (!ctx || ctx.currentTime - lastAir < 0.12) return;
    lastAir = ctx.currentTime;
    const to = (param, value, time = 0.5) => param.setTargetAtTime(value, lastAir, time);
    const force = seaOn ? (0.07 + 0.65 * blow) * (0.35 + 0.95 * gust) : 0;
    to(wind.out.gain, force * (indoors ? 0.4 : 1), 0.7);
    to(wind.note.filter.frequency, 330 + 420 * gust * (0.4 + blow), 0.9);
    to(wind.note.gain.gain, 0.22 + 0.5 * gust * blow, 0.8);
    to(wind.leaves.gain.gain, indoors ? 0 : 0.05 + 0.2 * gust, 0.6);
    to(rain.out.gain, seaOn ? 0.34 * fall : 0, 0.9);
    to(rain.hiss.gain.gain, indoors ? 0.18 : 0.9);
    to(rain.patter.gain.gain, indoors ? 0.7 : 0.35);
    // Behind the bar the swell is only a rumour.
    to(seaShelter.gain, 1 - 0.82 * shelter, 1.2);
    garden.update({ falls, bells, bird, cricket, gust, on: seaOn });
  }

  function swell() {
    if (!ctx || !seaOn) return;
    const now = ctx.currentTime;
    const dur = 5 + Math.random() * 5;
    const peak = 0.35 + Math.random() * 0.35;
    seaGain.gain.cancelScheduledValues(now);
    seaGain.gain.setTargetAtTime(peak, now, dur * 0.25);
    seaGain.gain.setTargetAtTime(0.08, now + dur * 0.55, dur * 0.25);
    seaFilter.frequency.cancelScheduledValues(now);
    seaFilter.frequency.setTargetAtTime(900 + Math.random() * 900, now, dur * 0.2);
    seaFilter.frequency.setTargetAtTime(260, now + dur * 0.5, dur * 0.3);
    swellTimer = setTimeout(swell, dur * 1000);
  }

  function setSea(on) {
    ensure();
    if (on === seaOn) return;
    seaOn = on;
    clearTimeout(swellTimer);
    if (on) swell();
    else seaGain.gain.setTargetAtTime(0, ctx.currentTime, 1.2);
  }

  // Karplus-Strong plucked harp buffer cache
  const cache = new Map();
  function pluckBuffer(freq) {
    const key = Math.round(freq * 10);
    if (cache.has(key)) return cache.get(key);
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 3.2);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin((i / N) * Math.PI));
    let idx = 0;
    const damp = 0.4985 + Math.min(0.0013, freq / 400000);
    for (let i = 0; i < len; i++) {
      const next = (idx + 1) % N;
      const v = ring[idx];
      ring[idx] = (v + ring[next]) * damp;
      d[i] = v * Math.min(1, i / 40);
      idx = next;
    }
    // The ring can only hold a whole number of samples: say how far off it is.
    buf.tune = freq * (N + 0.5) / sr;
    cache.set(key, buf);
    return buf;
  }

  // A gut string drawn aside and let go: a triangle rather than a burst of
  // noise, so the note opens round and closes slowly.
  // One string is worked out for every whole tone; its neighbour is the same
  // one, a little tighter.
  const strings = new Map();
  const whole = (freq) => Math.round(6 * Math.log2(freq / BASE_HZ));
  function stringBuffer(key) {
    if (strings.has(key)) return strings.get(key);
    const freq = BASE_HZ * 2 ** (key / 6);
    const sr = ctx.sampleRate, N = Math.max(4, Math.round(sr / freq - 0.5));
    const len = Math.floor(sr * Math.min(6, 2.2 + 480 / freq)), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const ring = new Float32Array(N), at = Math.max(1, Math.round(N * 0.38));
    let mean = 0;
    for (let i = 0; i < N; i++) mean += ring[i] = (i < at ? i / at : (N - i) / (N - at)) + 0.10 * (Math.random() - 0.5);
    for (let i = 0; i < N; i++) ring[i] = (ring[i] - mean / N) * 1.5;
    // Low strings are damped by the wood, high ones by the air.
    const keep = Math.pow(0.001, 1 / (freq * Math.min(5.2, 1.4 + 420 / freq)));
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const next = (idx + 1) % N, v = ring[idx];
      ring[idx] = (0.5 * v + 0.5 * ring[next]) * keep;
      d[i] = v * Math.min(1, i / 60) * Math.min(1, (len - i) / 4000);
      idx = next;
    }
    buf.tune = (N + 0.5) / sr;
    strings.set(key, buf);
    return buf;
  }
  /** One note of the concert harp. `when` is a delay in seconds. */
  function string(freq, velocity = 0.6, pan = 0, when = 0) {
    ensure();
    if (ctx.state === 'suspended') ctx.resume();
    const src = ctx.createBufferSource(), g = ctx.createGain(), soft = ctx.createBiquadFilter();
    src.buffer = stringBuffer(whole(freq));
    src.playbackRate.value = freq * src.buffer.tune;
    soft.type = 'lowpass';
    soft.frequency.value = Math.min(12000, freq * (2.5 + 9 * velocity));
    g.gain.value = velocity * 1.15;
    src.connect(soft).connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      g.connect(p).connect(harpBus);
    } else g.connect(harpBus);
    src.start(ctx.currentTime + when);
  }

  /** Works out the strings before they are touched, one at a time. */
  function warmStrings(freqs) {
    if (!ctx) return;
    const missing = [...new Set(freqs.map(whole))].filter((k) => !strings.has(k));
    const next = () => {
      if (!missing.length) return;
      stringBuffer(missing.shift());
      setTimeout(next, 24);
    };
    next();
  }

  function pluck(height = 0.5, velocity = 0.7) {
    ensure();
    if (ctx.state === 'suspended') ctx.resume();
    const scale = SCALES[scaleName] || SCALES.yo;
    const steps = scale.length * 3;
    const s = Math.max(0, Math.min(steps - 1, Math.floor(height * steps)));
    const freq = BASE_HZ * Math.pow(2, (Math.floor(s / scale.length) * 12 + scale[s % scale.length]) / 12);
    const src = ctx.createBufferSource();
    src.buffer = pluckBuffer(freq);
    src.playbackRate.value = src.buffer.tune;
    const g = ctx.createGain();
    g.gain.value = velocity;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = (Math.random() - 0.5) * 0.6;
      src.connect(g).connect(pan).connect(harpBus);
    } else src.connect(g).connect(harpBus);
    src.start();
  }

  function playStep(surface = 'sand', strength = 0.6) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (surface === 'wood') {
      // Warm resonant cedar floorboard thump
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110 + Math.random() * 25, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.001, now);
      og.gain.linearRampToValueAtTime(0.28 * strength, now + 0.01);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(og).connect(stepBus);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (surface === 'water') {
      flt.type = 'bandpass';
      flt.frequency.value = 650 + Math.random() * 280;
      flt.Q.value = 1.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32 * strength, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    } else if (surface === 'grass') {
      flt.type = 'highpass';
      flt.frequency.value = 1800 + Math.random() * 500;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 * strength, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else if (surface === 'rock' || surface === 'path') {
      flt.type = 'bandpass';
      flt.frequency.value = 900 + Math.random() * 350;
      flt.Q.value = 1.8;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22 * strength, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else {
      // Soft coastal sand crunch
      flt.type = 'bandpass';
      flt.frequency.value = 1250 + Math.random() * 400;
      flt.Q.value = 0.9;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24 * strength, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    }
    src.connect(flt).connect(g).connect(stepBus);
    src.start(now);
    src.stop(now + 0.3);
  }

  function playSplash() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1600, now);
    flt.frequency.exponentialRampToValueAtTime(220, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    src.connect(flt).connect(g).connect(worldBus);
    src.start(now);
    src.stop(now + 0.6);
  }

  function setUnderwater(under) {
    if (!ctx || under === isUnder) return;
    isUnder = under;
    const now = ctx.currentTime;
    underFilter.frequency.cancelScheduledValues(now);
    underFilter.frequency.setTargetAtTime(under ? 340 : 18000, now, 0.25);
  }

  /** Half asleep, one hears from further away. */
  function setDrowse(k) {
    if (!ctx || Math.abs(k - drowsy) < 0.01) return;
    drowsy = k;
    if (!isUnder) underFilter.frequency.setTargetAtTime(18000 * Math.pow(0.05, k), ctx.currentTime, 0.4);
  }

  function setMoodScale(mood) {
    if (mood.rain > 0.35 || mood.photos > 0.3) scaleName = 'hirajoshi';
    else if (mood.stars > 0.5 || mood.snow > 0.4) scaleName = 'yo';
    else if (mood.warmth < -0.15) scaleName = 'insen';
    else scaleName = 'yo';
  }

  return {
    unlock() {
      ensure();
      if (ctx.state === 'suspended') ctx.resume();
    },
    setSea,
    setAir,
    setLevel(id, value) {
      mix[id] = value;
      if (faders[id]) faders[id].gain.setTargetAtTime(gainOf(value), ctx.currentTime, 0.06);
    },
    get seaOn() {
      return seaOn;
    },
    pluck,
    string,
    warmStrings,
    chime: (k) => ctx && garden.chime(k),
    purr: (seconds) => ctx && garden.purr(seconds),
    playStep,
    playSplash,
    setUnderwater,
    setDrowse,
    setMoodScale,
    setMuted(m) {
      ensure();
      master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.3);
    },
  };
}
