// The lie of the far ranges, shared by the tool that sculpts them
// (tools/bake-mountains.mjs) and by the code that draws them (mountains.js).
// Heights are kept on a polar map around the island: columns are bearings,
// rows are distances from R0 to R1.
export const RANGES = {
  R0: 2300,
  R1: 9900,
  PEAK: 1900,
  STEP: 0.75, // metres per stored unit
  width: 2048,
  height: 512,
  // Alone to the left of the moon: the cone Hokusai put behind his wave.
  FUJI: { azimuth: -26.5, distance: 7700, height: 1390 },
};

/** Undo the bake's prediction: residual bytes to heights in metres. */
export function decodeRanges(bytes, { width: W, height: H, STEP } = RANGES) {
  const N = W * H, map = new Int16Array(N), out = new Float32Array(N);
  for (let j = 0, k = 0; j < H; j++) {
    for (let i = 0; i < W; i++, k++) {
      const z = bytes[k] | (bytes[k + N] << 8);
      const e = z & 1 ? -((z + 1) >> 1) : z >> 1;
      map[k] = e + (i ? map[k - 1] : 0) + (j ? map[k - W] : 0) - (i && j ? map[k - W - 1] : 0);
      out[k] = map[k] * STEP;
    }
  }
  return out;
}
