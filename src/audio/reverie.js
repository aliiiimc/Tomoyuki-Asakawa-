// What the harp plays in the water garden when there is no recording: a slow
// improvisation that follows the piece on the clock. Broken chords below, a
// line above that prefers small steps, and rests. Nothing here quotes the
// album: only its tempo of breathing.

const D3 = 146.83;
// Degrees in semitones from D; a chord is a bass note and what rings over it.
const STYLES = {
  1: { beat: 0.92, metre: 3, scale: [0, 2, 4, 7, 9], chords: [[-12, 0, 4, 7, 14], [-5, 2, 7, 11, 14], [-10, 5, 9, 12, 16], [-5, 4, 7, 9, 14]], rest: 0.34 },
  2: { beat: 0.80, metre: 4, scale: [0, 2, 4, 7, 9, 11], chords: [[-12, 0, 7, 11, 16], [-3, 0, 4, 7, 12], [-7, 0, 5, 9, 16], [-5, 2, 7, 9, 14]], rest: 0.26 },
  3: { beat: 0.56, metre: 4, scale: [0, 2, 4, 5, 7, 9], chords: [[-12, 4, 7, 12, 16], [-3, 4, 9, 12, 16], [-10, 5, 9, 14, 17], [-5, 5, 7, 11, 14]], rest: 0.18 },
  4: { beat: 1.06, metre: 4, scale: [0, 3, 5, 7, 10], chords: [[-12, 0, 3, 7, 14], [-4, 0, 3, 8, 15], [-7, 0, 5, 8, 12], [-2, 2, 5, 10, 14]], rest: 0.38 },
  5: { beat: 0.66, metre: 3, scale: [0, 2, 4, 7, 9, 11], chords: [[-7, 0, 5, 9, 16], [-12, 0, 4, 7, 16], [-5, 2, 7, 11, 14], [-3, 0, 4, 9, 16]], rest: 0.2 },
};

export function createReverie(play, random = Math.random) {
  let wait = 0, step = 0, bar = 0, at = 5, held = 0;
  const hz = (semitone) => D3 * 2 ** (semitone / 12);
  return {
    reset() { wait = 0.4; step = bar = 0; },
    tick(dt, piece) {
      wait -= dt;
      if (wait > 0) return;
      const s = STYLES[piece] || STYLES[1], eighths = s.metre * 2, chord = s.chords[Math.floor(bar / 2) % s.chords.length];
      const human = () => 0.012 + 0.02 * random();
      if (step === 0) play(hz(chord[0]), 0.44 + 0.1 * random(), -0.35, 0);
      // The hand rolls up the chord and comes back down.
      const roll = [1, 2, 3, 4, 3, 2, 3, 4][step % 8];
      if (step > 0 && random() > s.rest) play(hz(chord[roll]), 0.24 + 0.12 * random(), -0.1 + 0.08 * roll, human());
      if (held > 0) held--;
      else if (step % 2 === 0 && random() > s.rest * 1.25) {
        const n = s.scale.length;
        at = Math.max(1, Math.min(2 * n + 1, at + [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(random() * 8)]));
        const top = 12 + 12 * Math.floor(at / n) + s.scale[at % n];
        play(hz(top), 0.42 + 0.16 * random(), 0.3, human());
        if (random() < 0.12) play(hz(top + 12), 0.2, 0.45, 0.06 + human());
        held = [0, 1, 1, 3][Math.floor(random() * 4)];
      }
      step++;
      if (step >= eighths) { step = 0; bar++; }
      // Every eighth bar the breath is longer.
      wait += s.beat / 2 * (1 + 0.04 * (random() - 0.5)) + (step === 0 && bar % 8 === 0 ? s.beat : 0);
      if (wait < 0) wait = 0.05;
    },
  };
}
