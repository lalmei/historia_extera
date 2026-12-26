// Hills that somebody on foot can see, far below what the planet holds, made with the tools of Azgaar's Fantasy Map
// Generator. Like its templates, each region has its own mix: single hills of all sizes, long ranges with spurs, low ground.
// @ts-check
import { randomOf, reliefOf } from './fmg-relief.mjs';
import { noise } from './noise.mjs';

/** One cell, in blocks. */
const CELL = 20;
/** One feature for every square of this many cells on a side. */
const SQUARE = 26;

/**
 * The whole map's hills, whatever part of it is drawn. A height of 60 is a hill of full height.
 * @param {{ width: number, height: number, blocks: number }} size @param {boolean} round @param {number} seed
 */
export function hillsOf({ width, height, blocks }, round, seed) {
  // An even number of rows would not matter; a whole number of cells around does.
  const cols = Math.max(64, Math.round(blocks / CELL)), rows = Math.ceil((((height / width) * blocks) / CELL) / 0.866) + 4;
  const random = randomOf(seed * 7 + 401), { heights, addHill, addRange, smooth } = reliefOf(cols, rows, round, random);
  const kind = noise(round ? cols : 0, 150, seed * 7 + 402), strength = noise(round ? cols : 0, 110, seed * 7 + 403);
  const between = (/** @type {number} */ a, /** @type {number} */ b) => a + (b - a) * random();
  for (let sy = 0; sy < rows; sy += SQUARE) for (let sx = 0; sx < cols; sx += SQUARE) {
    const x = sx + random() * SQUARE, y = sy + random() * SQUARE, which = kind(x, y) + between(-0.12, 0.12);
    // From 0.25 where the land is calm to 1.
    const high = Math.min(1, Math.max(0.25, 0.65 + 1.1 * strength(x, y)));
    if (which < -0.16) {
      const long = between(30, 130), way = random() * 2 * Math.PI, sign = random() < 0.25 ? -1 : 1;
      if (random() < 0.6) addRange([x, y], [x + long * Math.cos(way), y + long * Math.sin(way)], high * between(25, 60), between(0.86, 0.93), sign);
      else addHill(x, y, high * between(20, 50), between(0.82, 0.92));
    } else if (which < 0.12) {
      addHill(x, y, high * between(15, 40), between(0.86, 0.945), random() < 0.3 ? -1 : 1);
    } else {
      addHill(x, y, high * between(45, 95), between(0.9, 0.95));
      for (let n = Math.floor(between(1, 5)); n > 0; n--) addHill(x + between(-25, 25), y + between(-25, 25), high * between(12, 45), between(0.74, 0.91));
      if (random() < 0.35) addHill(x + between(-20, 20), y + between(-20, 20), high * between(15, 35), between(0.78, 0.9), -1);
    }
  }
  smooth(); smooth();
  // Straight rows are easier to read, and workers can share them.
  const shared = new Float32Array(new SharedArrayBuffer(4 * cols * rows));
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const left = x ? x - 1 : round ? cols - 1 : 0;
    shared[y * cols + x] = y & 1 ? (heights[y * cols + x] + heights[y * cols + left]) / 2 : heights[y * cols + x];
  }
  return { field: shared, cols, rows, round, cellsPerPixel: cols / width };
}
/** @typedef {ReturnType<typeof hillsOf>} Hills */

/** Reads them as one smooth surface, at a pixel of the whole map. @param {Hills} hills */
export function hillAt({ field, cols, rows, round, cellsPerPixel }) {
  const across = new Float64Array(4), down = new Float64Array(4);
  const spread = (/** @type {number} */ t, /** @type {Float64Array} */ to) => {
    const t2 = t * t, t3 = t2 * t, u = 1 - t;
    to[0] = (u * u * u) / 6; to[1] = (3 * t3 - 6 * t2 + 4) / 6; to[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6; to[3] = t3 / 6;
  };
  return (/** @type {number} */ px, /** @type {number} */ py) => {
    const u = px * cellsPerPixel, v = (py * cellsPerPixel) / 0.866, i = Math.floor(u), j = Math.floor(v);
    spread(u - i, across); spread(v - j, down);
    let sum = 0;
    for (let b = 0; b < 4; b++) {
      const row = Math.min(rows - 1, Math.max(0, j - 1 + b)) * cols;
      for (let a = 0; a < 4; a++) {
        const c = i - 1 + a;
        sum += across[a] * down[b] * field[row + (round ? ((c % cols) + cols) % cols : Math.min(cols - 1, Math.max(0, c)))];
      }
    }
    return sum / 60;
  };
}
