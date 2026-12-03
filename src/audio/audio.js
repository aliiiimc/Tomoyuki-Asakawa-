// Generated soundscape:
// - Swelling ocean waves (filtered brown noise)
// - Plucked harp string (Karplus-Strong) with harmonically evolving Japanese scales
//   (yo for spring/hope, hirajoshi for memory/autumn/abyss, crystalline winter)
// - Smooth underwater low-pass absorption & surface plunge
// - Subtle procedural footsteps tailored to sand, grass, wood, rock, and water wading

const SCALES = {
  yo: [0, 2, 5, 7, 9],         // bright open Japanese pentatonic (Spring / Hope / Winter)
  hirajoshi: [0, 2, 3, 7, 8],  // wistful minor Japanese pentatonic (Sorrow / Abyss / Michi)
  insen: [0, 1, 5, 7, 10],     // nocturnal contemplative (Deep / Rain)
};
const BASE_HZ = 146.83; // D3

export function createAudio() {
  let ctx = null;
  let master, worldBus, underFilter, seaGain, seaFilter, harpBus, reverb, stepBus;
  let noiseBuf = null;
  let seaOn = false;
  let swellTimer = null;
  let isUnder = false;
  let scaleName = 'yo';

  function ensure() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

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
    harpBus.connect(worldBus);
    harpBus.connect(reverb);

    stepBus = ctx.createGain();
    stepBus.gain.value = 0.16;
    stepBus.connect(worldBus);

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
    src.connect(seaFilter).connect(seaGain).connect(worldBus);
    seaGain.connect(reverb);
    src.start();
    return ctx;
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
    cache.set(key, buf);
    return buf;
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
    get seaOn() {
      return seaOn;
    },
    pluck,
    playStep,
    playSplash,
    setUnderwater,
    setMoodScale,
    setMuted(m) {
      ensure();
      master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.3);
    },
  };
}
