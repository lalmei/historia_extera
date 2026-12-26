// The valleys of a planet's great rivers, from their first town to the sea without a step up. The converter makes the
// water: this only makes sure that it finds the way the planet's rivers took.
// @ts-check
import { smooth } from './noise.mjs';

/** A great river carries at least this share of the largest there can be: 1,000 cubic metres a second. */
const GREAT = Math.sqrt(1000 / 150_000);
/** Half a valley, in blocks. */
export const VALLEY = 320;
/** Numbers for each piece of river: both ends in pixels of the tile, then how high they lie in grey. */
const PIECE = 6;

/** @typedef {{ x: Float32Array, y: Float32Array, high: Float32Array }} Valley pixels, and the height of the ground there in grey */

/**
 * @param {import('./rivers.mjs').Line[]} lines of the whole map @param {import('./frame.mjs').Frame} frame the whole map
 * @param {(x: number, y: number) => number} metres the planet's height at a pixel
 * @param {(x: number, y: number) => number[] | null} seaNear a pixel out at sea, if a river that ends at a pixel ends there
 * @param {import('./scale.mjs').Scale} scale
 * @returns {Valley[]}
 */
export function valleysOf(lines, frame, metres, seaNear, { grey, coast, block }) {
  const great = lines.filter(({ size }) => size[size.length - 1] >= GREAT);
  // Rivers that meet share a point, often in the middle of the larger one: every point is a place of its own, once.
  /** @type {Map<string, number>} */
  const places = new Map();
  const xs = /** @type {number[]} */ ([]), ys = /** @type {number[]} */ ([]);
  /** @type {number[][]} */
  const down = [];
  const own = great.map(({ x, y }) => Array.from(x, (v, i) => {
    const key = v + ',' + y[i];
    let at = places.get(key);
    if (at === undefined) { at = xs.length; places.set(key, at); xs.push(v); ys.push(y[i]); down.push([]); }
    return at;
  }));
  for (const line of own) for (let i = 0; i + 1 < line.length; i++) if (line[i] !== line[i + 1]) down[line[i]].push(line[i + 1]);
  // From the mouths up.
  /** @type {number[]} */
  const order = [], state = new Uint8Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    const stack = state[i] ? [] : [i];
    while (stack.length) {
      const at = stack[stack.length - 1];
      if (!state[at]) { state[at] = 1; for (const n of down[at]) if (!state[n]) stack.push(n); } else { stack.pop(); if (state[at] === 1) { state[at] = 2; order.push(at); } }
    }
  }
  // Blocks above the coast. At least a block in 2,500, for the water to run off; near the sea at most a block in 300, or
  // the river would end in a waterfall.
  const least = new Float64Array(xs.length), most = new Float64Array(xs.length).fill(Infinity);
  /** @type {Map<number, number[]>} */
  const mouths = new Map();
  for (const at of order) {
    least[at] = 0.6;
    const sea = down[at].length ? null : seaNear(xs[at], ys[at]);
    if (sea) { most[at] = 0.6; mouths.set(at, sea); }
    for (const n of down[at]) {
      const far = Math.hypot(xs[n] - xs[at], ys[n] - ys[at]) * frame.blocksPerPixel;
      least[at] = Math.max(least[at], least[n] + far / 2500);
      most[at] = Math.min(most[at], most[n] + far / 300);
    }
  }
  // And down again: never higher than before.
  const high = new Float64Array(xs.length).fill(Infinity);
  for (const at of order.reverse()) {
    const ground = grey(Math.max(0, metres(xs[at], ys[at])), false);
    high[at] = Math.max(Math.min(high[at], ground, coast + most[at] * block), coast + least[at] * block);
    for (const n of down[at]) high[n] = Math.min(high[n], high[at]);
  }
  // The planet's river stops where its coarse coast is. The valley goes on into the water, or a sill would close it.
  return great.map(({ x, y }, i) => {
    const line = own[i], sea = mouths.get(line[line.length - 1]), levels = line.map((at) => high[at]);
    return sea ? { x: Float32Array.from([...x, sea[0]]), y: Float32Array.from([...y, sea[1]]), high: Float32Array.from([...levels, levels[levels.length - 1]]) }
      : { x, y, high: Float32Array.from(levels) };
  });
}

/** The nearest great river to a place, within `most` pixels. @param {Valley[]} valleys @param {number} x @param {number} y @param {number} most */
export function nearest(valleys, x, y, most) {
  let best = most, at = /** @type {{ x: number, y: number, far: number } | null} */ (null);
  for (const line of valleys) for (let i = 0; i < line.x.length; i++) {
    const far = Math.hypot(line.x[i] - x, line.y[i] - y);
    if (far < best) { best = far; at = { x: line.x[i], y: line.y[i], far }; }
  }
  return at;
}

/** @param {Valley[]} valleys @param {number} tile @param {number} reach in pixels @returns {(x: number, y: number) => Float32Array} */
export function valleyPieces(valleys, tile, reach) {
  /** @type {Map<string, number[]>} */
  const tiles = new Map();
  for (const { x, y, high } of valleys) for (let i = 0; i + 1 < x.length; i++) {
    const x0 = Math.min(x[i], x[i + 1]) - reach, x1 = Math.max(x[i], x[i + 1]) + reach, y0 = Math.min(y[i], y[i + 1]) - reach, y1 = Math.max(y[i], y[i + 1]) + reach;
    for (let ty = Math.floor(y0 / tile); ty <= Math.floor(y1 / tile); ty++) for (let tx = Math.floor(x0 / tile); tx <= Math.floor(x1 / tile); tx++) {
      const key = tx + ',' + ty, list = tiles.get(key) ?? [];
      if (!list.length) tiles.set(key, list);
      list.push(x[i] - tx * tile, y[i] - ty * tile, x[i + 1] - tx * tile, y[i + 1] - ty * tile, high[i], high[i + 1]);
    }
  }
  return (tx, ty) => Float32Array.from(tiles.get(tx + ',' + ty) ?? []);
}

/**
 * Lays the valley into the ground of a tile.
 * @param {{ x: number, y: number, w: number, h: number }} box @param {Float32Array} pieces @param {import('./frame.mjs').Frame} frame @param {number} block
 * @returns {(i: number, j: number, value: number) => number} the height of a pixel in grey, from what it was
 */
export function valleyIn({ x: left, y: up, w, h }, pieces, frame, block) {
  if (!pieces.length) return (_i, _j, value) => value;
  const bpp = frame.blocksPerPixel, reach = VALLEY / bpp, step = Math.max(1, Math.min(4, Math.floor(8 / bpp)));
  const ox = (frame.left + left) % step, oy = (frame.up + up) % step, gw = Math.ceil((w + ox) / step) + 2, gh = Math.ceil((h + oy) / step) + 2;
  const far = new Float32Array(gw * gh).fill(reach), sum = new Float32Array(gw * gh), high = new Float32Array(gw * gh);
  for (let p = 0; p < pieces.length; p += PIECE) {
    const [ax, ay, bx, by, la, lb] = pieces.subarray(p, p + PIECE), dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1;
    const y1 = Math.min(gh - 1, Math.floor((Math.max(ay, by) + reach + oy) / step)), x1 = Math.min(gw - 1, Math.floor((Math.max(ax, bx) + reach + ox) / step));
    for (let j = Math.max(0, Math.ceil((Math.min(ay, by) - reach + oy) / step)); j <= y1; j++) for (let i = Math.max(0, Math.ceil((Math.min(ax, bx) - reach + ox) / step)); i <= x1; i++) {
      const x = i * step - ox - ax, y = j * step - oy - ay, t = Math.min(1, Math.max(0, (x * dx + y * dy) / long));
      const d2 = (x - t * dx) ** 2 + (y - t * dy) ** 2, k = j * gw + i, weight = 1 / ((d2 + 4) * (d2 + 4));
      far[k] = Math.min(far[k], Math.sqrt(d2)); sum[k] += weight; high[k] += weight * (la + (lb - la) * t);
    }
  }
  return (i, j, value) => {
    const u = (i + ox) / step, v = (j + oy) / step, fx = u % 1, fy = v % 1, k = Math.floor(v) * gw + Math.floor(u);
    const d = bpp * ((far[k] * (1 - fx) + far[k + 1] * fx) * (1 - fy) + (far[k + gw] * (1 - fx) + far[k + gw + 1] * fx) * fy);
    if (d >= VALLEY * 0.98) return value;
    let level = 0, all = 0;
    for (const [at, share] of [[k, (1 - fx) * (1 - fy)], [k + 1, fx * (1 - fy)], [k + gw, (1 - fx) * fy], [k + gw + 1, fx * fy]]) if (sum[at]) { level += (share * high[at]) / sum[at]; all += share; }
    if (!all) return value;
    // Lowest in the middle, by three blocks, then a floor that rises gently, then the sides.
    const floor = level / all + block * (3 * smooth(8, 26, d) + 0.02 * d);
    return floor + smooth(50, VALLEY * 0.95, d) * (value - floor);
  };
}
