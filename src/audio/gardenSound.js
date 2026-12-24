// The small sounds of the water garden, all made on the spot: the falls, three
// glass bells, a bush warbler in spring, bell crickets at night, and one cat.
export function createGardenSound(ctx, { out, close, reverb, noise }) {
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  out.connect(wet).connect(reverb);
  const gain = (value, to) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  };
  const filter = (type, frequency, Q, to) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    f.connect(to);
    return f;
  };
  const loop = () => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.playbackRate.value = 0.83 + Math.random() * 0.3;
    s.start(0, Math.random() * 0.5);
    return s;
  };

  // Water over stone: a body, a sparkle, and a gurgle that wanders between them.
  const stream = gain(0, out), body = loop(), spark = loop();
  body.connect(filter('lowpass', 620, 0.5, gain(0.42, stream)));
  spark.connect(filter('bandpass', 2300, 0.8, gain(0.20, stream)));
  const gurgle = filter('bandpass', 900, 5, gain(0.36, stream));
  body.connect(gurgle);
  for (const [hz, depth] of [[0.7, 240], [2.3, 190], [5.1, 90]]) {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    o.connect(gain(depth, gurgle.frequency));
    o.start();
  }

  const ping = (freq, level, decay, when, to, type = 'sine') => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(level, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    o.connect(g).connect(to);
    o.start(when);
    o.stop(when + decay + 0.05);
  };
  const BELLS = [2217, 2637, 2960]; // C#7 E7 F#7: whatever the wind plays is in tune
  function chime(level = 0.5) {
    const now = ctx.currentTime, n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const f = BELLS[Math.floor(Math.random() * 3)], t = now + i * (0.11 + 0.2 * Math.random()), k = level * (0.10 - 0.02 * i);
      ping(f, k, 1.7, t, out);
      ping(f * 2.71, k * 0.35, 0.6, t, out);
      ping(f * 1.004, k * 0.5, 1.2, t, out);
    }
  }

  // Uguisu: one long breath held on a single note, then the flourish.
  function warbler(level) {
    const now = ctx.currentTime + 0.05, o = ctx.createOscillator(), g = ctx.createGain(), base = 1480 + 160 * Math.random();
    o.frequency.setValueAtTime(base, now);
    o.frequency.setValueAtTime(base, now + 0.92);
    for (const [t, k] of [[0.98, 1.55], [1.06, 2.15], [1.13, 1.42], [1.20, 1.95], [1.30, 1.62], [1.42, 1.18]]) o.frequency.linearRampToValueAtTime(base * k, now + t);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.05 * level, now + 0.75);
    g.gain.linearRampToValueAtTime(0.0, now + 0.94);
    g.gain.linearRampToValueAtTime(0.10 * level, now + 1.0);
    g.gain.setValueAtTime(0.09 * level, now + 1.3);
    g.gain.linearRampToValueAtTime(0, now + 1.46);
    o.connect(g).connect(out);
    o.start(now);
    o.stop(now + 1.5);
  }
  // Suzumushi: a bell shaken very fast, very far away.
  function cricket(level) {
    const now = ctx.currentTime + 0.03, o = ctx.createOscillator(), trem = ctx.createOscillator(), g = ctx.createGain(), am = ctx.createGain(), long = 1.1 + Math.random() * 0.8;
    o.frequency.value = 4050 + 260 * Math.random();
    trem.frequency.value = 23 + 5 * Math.random();
    am.gain.value = 0.5;
    trem.connect(gain(0.5, am.gain));
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.018 * level, now + long * 0.45);
    g.gain.linearRampToValueAtTime(0, now + long);
    o.connect(am).connect(g).connect(out);
    for (const s of [o, trem]) { s.start(now); s.stop(now + long + 0.05); }
  }

  function purr(seconds = 9) {
    const now = ctx.currentTime, g = gain(0, close), low = filter('lowpass', 210, 1.1, g), am = gain(0.5, low), s = loop(), beat = ctx.createOscillator(), breath = ctx.createOscillator();
    s.connect(am);
    beat.type = 'sawtooth';
    beat.frequency.value = 25.5;
    beat.connect(gain(0.6, am.gain));
    breath.frequency.value = 0.42;
    breath.connect(gain(0.32, g.gain));
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.75, now + 0.9);
    g.gain.setValueAtTime(0.75, now + seconds - 2);
    g.gain.linearRampToValueAtTime(0, now + seconds);
    for (const o of [beat, breath]) { o.start(now); o.stop(now + seconds); }
    s.stop(now + seconds);
  }

  let bell = 2, song = 4, trill = 1;
  return {
    chime, purr,
    /** Eight times a second at most; everything here fades with distance. */
    update({ falls, bells, bird, cricket: night, gust, on }) {
      const now = ctx.currentTime;
      stream.gain.setTargetAtTime(on ? falls : 0, now, 0.6);
      if (!on) return;
      if (bells > 0.02 && now > bell) {
        if (gust > 0.42) chime(bells * (0.4 + 0.8 * gust));
        bell = now + 1.4 + Math.random() * 4.5;
      }
      if (bird > 0.05 && now > song) { warbler(bird * (0.35 + 0.65 * Math.random())); song = now + 7 + Math.random() * 16; }
      if (night > 0.05 && now > trill) { cricket(1.5 * night * (0.4 + 0.6 * Math.random())); trill = now + 0.5 + Math.random() * 1.8; }
    },
  };
}
