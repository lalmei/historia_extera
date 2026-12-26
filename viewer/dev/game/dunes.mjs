// Seas of sand: great dunes with a gentle back to the wind and a steep front, and small ones on their backs.
// @ts-check
import { noise, smooth } from './noise.mjs';

/** Great dunes, then small ones: from crest to crest and from foot to crest, in blocks. */
const GREAT = { wave: 210, high: 32 }, SMALL = { wave: 62, high: 4.5 };
/** The part of a dune, along the wind, that is its gentle back. Its front then falls at about 33 degrees at the steepest. */
const BACK = 0.74;

/**
 * How much of each pixel of the climate is flat desert, soft at its edges: sand gathers there and not in the hills.
 * Where the climate was made desert on purpose it is 1.5, and nearly all of it sand.
 * @param {ReturnType<typeof import('./climate.mjs').landClimate>} land @param {number} desert the number of that biome
 */
export function sandOf({ w, h, biome, made }, desert) {
  /** @type {Float32Array} */
  let field = Float32Array.from(biome, (b, i) => (b === desert ? 1 + 0.5 * made[i] : 0));
  for (let pass = 0; pass < 2; pass++) {
    const from = field;
    field = new Float32Array(new SharedArrayBuffer(4 * w * h));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += from[Math.min(h - 1, Math.max(0, y + j)) * w + ((x + i + w) % w)];
      field[y * w + x] = sum / 9;
    }
  }
  return { field, w, h };
}
/** @typedef {ReturnType<typeof sandOf>} Sand */

/** @param {import('./frame.mjs').Frame} frame @param {Sand} sand @param {number} seed */
export function dunesOf(frame, { field, w, h }, seed) {
  const bpp = frame.blocksPerPixel, span = frame.round ? frame.width : 0, s = seed * 7 + 501;
  const wave = (/** @type {number} */ blocks, /** @type {number} */ k) => noise(span, Math.max(4, blocks / bpp), s + k);
  const seas = wave(5200, 0), shore = wave(700, 1), sway = [wave(1400, 2), wave(520, 3), wave(240, 4)], tall = wave(650, 5), low = wave(240, 6);
  // One wind for the whole map, from the north-east like the trade winds, give or take. The crests bend by themselves.
  const way = Math.PI * (0.72 + 0.12 * Math.sin(seed)), wx = Math.cos(way), wy = Math.sin(way);
  // On a map that closes on itself a whole number of waves must fit around it.
  const across = (/** @type {number} */ blocks) => {
    const k = (wx * bpp) / blocks;
    return [span ? Math.round(k * span) / span : k, (wy * bpp) / blocks];
  };
  const [gx, gy] = across(GREAT.wave), [lx, ly] = across(SMALL.wave);
  const seen = [GREAT.wave, SMALL.wave].map((blocks) => smooth(6 * bpp, 12 * bpp, blocks));
  const shape = (/** @type {number} */ phase) => {
    const t = phase - Math.floor(phase), up = t < BACK ? t / BACK : (1 - t) / (1 - BACK);
    // Hollow at the foot and sharp at the crest.
    return up * (0.45 + 0.55 * up);
  };
  const desert = (/** @type {number} */ px, /** @type {number} */ py) => {
    const u = px * w - 0.5, v = Math.min(h - 1.001, Math.max(0, py * h - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    const at = (/** @type {number} */ x, /** @type {number} */ y) => field[y * w + ((x % w) + w) % w];
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
  /**
   * How much of the ground is sand, from 0 to 1, and how high the sand lies, in blocks.
   * @param {number} x @param {number} y pixels of the whole map @param {number} px @param {number} py shares of the planet
   * @param {number} erg what the planet itself knows of its sand seas, from 0 to 1 @param {number} rugged
   * @returns {[number, number]}
   */
  return (x, y, px, py, erg, rugged) => {
    if (!seen[0]) return [0, 0];
    const sandy = desert(px, py), dry = smooth(0.35, 0.95, sandy) * smooth(0.3, 0.12, rugged);
    if (dry <= 0) return [0, 0];
    // Half the desert is sand. The rest is bare gravel and rock, as in the Sahara.
    const much = dry * smooth(-0.1, 0.1, seas(x, y) + 0.22 * shore(x, y) + 0.9 * erg + 0.4 * smooth(1, 1.4, sandy));
    if (much <= 0) return [0, 0];
    const wide = 170 * sway[0](x, y) + 105 * sway[1](x, y), bend = wide + 42 * sway[2](x, y);
    const high = smooth(-0.55, 0.5, tall(x, y) + 0.45 * low(x, y));
    const great = GREAT.high * (0.12 + 0.88 * high) * shape(x * gx + y * gy + bend / GREAT.wave);
    const small = SMALL.high * seen[1] * shape(x * lx + y * ly + (0.4 * wide + 24 * sway[2](y, x)) / SMALL.wave) * (0.3 + 0.7 * Math.abs(low(x, y)));
    return [much, much * seen[0] * (great + small)];
  };
}
