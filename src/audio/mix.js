// The listener's own balance between the sounds of the coast. Kept apart from
// the audio engine so that it can be read, stored and tested without one.
export const CHANNELS = [
  { id: 'album', label: 'Album' }, // only while the recording plays
  { id: 'harp', label: 'Harp' },
  { id: 'sea', label: 'Sea', ambient: true },
  { id: 'wind', label: 'Wind', ambient: true },
  { id: 'rain', label: 'Rain', ambient: true },
  { id: 'garden', label: 'Garden', ambient: true }, // the falls, the glass bells, birds and crickets
  { id: 'steps', label: 'Footsteps' },
];
// 70 is the balance the coast was mixed at; there is room above it.
export const DEFAULT_MIX = { album: 100, harp: 70, sea: 70, wind: 70, rain: 70, garden: 70, steps: 70 };

const STORE = 'endless-tide-mix-v1';
const clean = (v, fallback) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : fallback);

// Merely naming localStorage throws in a sandboxed frame: keep it inside the try.
export function loadMix(storage) {
  let saved = {};
  try {
    saved = JSON.parse((storage || localStorage).getItem(STORE)) || {};
  } catch {
    /* storage unavailable */
  }
  return Object.fromEntries(CHANNELS.map(({ id }) => [id, clean(saved[id], DEFAULT_MIX[id])]));
}
export function saveMix(mix, storage) {
  try {
    (storage || localStorage).setItem(STORE, JSON.stringify(mix));
  } catch {
    /* storage unavailable */
  }
}
/** Ears hear ratios: a square law gives the slider an even travel. */
export const gainOf = (value) => (value / 70) ** 2;
