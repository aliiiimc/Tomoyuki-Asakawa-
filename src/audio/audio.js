// Generated sound: the sea (filtered noise in slow swells) and a plucked harp string
// (Karplus–Strong), used for interactions and for the "drift without music" mode.

// Japanese yo scale on D, across three octaves
const YO = [0, 2, 5, 7, 9];
const BASE_HZ = 146.83; // D3

export function createAudio() {
  let ctx = null;
  let master, seaGain, seaFilter, harpBus, reverb;
  let seaOn = false;
  let swellTimer = null;

  function ensure() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

    // reverb from a decaying noise impulse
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
    reverb.connect(wet).connect(master);

    harpBus = ctx.createGain();
    harpBus.gain.value = 0.32;
    harpBus.connect(master);
    harpBus.connect(reverb);

    // sea: brown noise -> lowpass, swelling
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
    src.connect(seaFilter).connect(seaGain).connect(master);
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

  // Karplus–Strong pluck rendered to a buffer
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
    const steps = YO.length * 3;
    const s = Math.max(0, Math.min(steps - 1, Math.floor(height * steps)));
    const freq = BASE_HZ * Math.pow(2, (Math.floor(s / YO.length) * 12 + YO[s % YO.length]) / 12);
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
    setMuted(m) {
      ensure();
      master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.3);
    },
  };
}
