// The planet's rivers as lines on a game map. The converter makes its own rivers from the heights: these are for the
// Azgaar file and the preview, and keep hills out of the valleys the planet's rivers made.
// @ts-check
import { bendOf } from './bend.mjs';
import { smooth } from './noise.mjs';

/** Dry most of the year: Regime.EPHEMERAL in Orogen's finish-hydro.js. */
const DRY = 3;
/** Hills keep this far from the water, in blocks. */
export const REACH = 200;
/** The largest rivers of a planet carry about this much, in cubic metres a second. */
const GREAT = 150_000;

/**
 * @typedef {{ x: Float32Array, y: Float32Array, size: Float32Array }} Line pixels, and how large the river is from 0 to 1
 */

/**
 * The lines that cross the map, drawn as curves. Two rivers that meet share a point, and still do here:
 * the curve goes through every point, and what bends it depends on the place alone.
 * @param {import('./source.mjs').Rivers} rivers @param {import('./frame.mjs').Frame} frame @param {number} seed
 */
export function linesOf(rivers, frame, seed) {
  const { start, lat, lon, q, regime } = rivers, { blocksPerPixel: bpp, width, height, round } = frame;
  const turn = frame.turn, bend = bendOf(frame, seed);
  /** @type {Line[]} */
  const lines = [];
  const margin = 2 * REACH / bpp + 200;
  for (let r = 0; r < start.length; r++) {
    const end = r + 1 < start.length ? start[r + 1] : lat.length;
    /** @type {{ x: number, y: number, size: number }[]} */
    let points = [];
    const flush = () => {
      if (points.length > 1 && points.some(({ x, y }) => x > -margin && x < width + margin && y > -margin && y < height + margin)) {
        // The whole planet closes on itself: a line over the seam is drawn at both edges.
        const shifts = round ? [0, -width, width] : [0];
        for (const shift of shifts) {
          const moved = shift ? points.map((p) => ({ ...p, x: p.x + shift })) : points;
          if (!shift || moved.some(({ x }) => x > -margin && x < width + margin)) lines.push(curve(moved));
        }
      }
      points = [];
    };
    for (let i = start[r]; i < end; i++) {
      let [x, y] = frame.pixel((lon[i] + 180) / 360, (90 - lat[i]) / 180);
      const last = points.at(-1);
      if (last) x -= turn * Math.round((x - last.x) / turn);
      points.push({ x, y, size: Math.min(1, Math.sqrt(q[i] / GREAT)) });
      if (regime?.[i] === DRY) flush();
    }
    flush();
  }
  return lines;

  /** @param {{ x: number, y: number, size: number }[]} points @returns {Line} */
  function curve(points) {
    /** @type {number[][]} */
    const [x, y, size] = [[], [], []];
    const add = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ s) => {
      const [bx, by] = bend.to(px, py);
      x.push(bx); y.push(by); size.push(s);
    };
    for (let i = 0; i + 1 < points.length; i++) {
      const [b, c] = [points[i], points[i + 1]], a = points[i - 1] ?? b, d = points[i + 2] ?? c;
      const steps = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / 3));
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const go = (/** @type {'x' | 'y'} */ k) =>
          0.5 * ((-t3 + 2 * t2 - t) * a[k] + (3 * t3 - 5 * t2 + 2) * b[k] + (-3 * t3 + 4 * t2 + t) * c[k] + (t3 - t2) * d[k]);
        add(go('x'), go('y'), b.size + (c.size - b.size) * t);
      }
    }
    const last = /** @type {typeof points[0]} */ (points.at(-1));
    add(last.x, last.y, last.size);
    return { x: Float32Array.from(x), y: Float32Array.from(y), size: Float32Array.from(size) };
  }
}

const depth = (/** @type {number} */ size) => 2 + 6 * size;

/**
 * The pieces of river near a tile, four numbers each: both ends in pixels of the tile.
 * @param {Line[]} lines @param {number} tile @param {number} reach in pixels
 * @returns {(x: number, y: number) => Float32Array}
 */
export function piecesByTile(lines, tile, reach) {
  /** @type {Map<string, number[]>} */
  const tiles = new Map();
  for (const { x, y } of lines) {
    for (let i = 0; i + 1 < x.length; i++) {
      const across = [x[i], x[i + 1]], down = [y[i], y[i + 1]];
      for (let ty = Math.floor((Math.min(...down) - reach) / tile); ty <= Math.floor((Math.max(...down) + reach) / tile); ty++) {
        for (let tx = Math.floor((Math.min(...across) - reach) / tile); tx <= Math.floor((Math.max(...across) + reach) / tile); tx++) {
          const key = tx + ',' + ty, list = tiles.get(key) ?? [];
          if (!list.length) tiles.set(key, list);
          list.push(x[i] - tx * tile, y[i] - ty * tile, x[i + 1] - tx * tile, y[i + 1] - ty * tile);
        }
      }
    }
  }
  return (tx, ty) => Float32Array.from(tiles.get(tx + ',' + ty) ?? []);
}
const PIECE = 4;

/**
 * How far each pixel of a tile is from the nearest river, as a share from 0 at the water to 1 beyond the valley.
 * Read on every eighth pixel at most, which hills cannot tell from the truth.
 * @param {{ w: number, h: number }} box @param {Float32Array} pieces @param {number} bpp
 */
export function calmOf({ w, h }, pieces, bpp) {
  const step = Math.max(1, Math.min(8, Math.floor(REACH / bpp / 10))), gw = Math.ceil(w / step) + 2, gh = Math.ceil(h / step) + 2, far = new Float32Array(gw * gh).fill(REACH);
  const reach = REACH / bpp;
  for (let p = 0; p < pieces.length; p += PIECE) {
    const [ax, ay, bx, by] = pieces.subarray(p, p + 4), dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1;
    const y1 = Math.min(gh - 1, Math.floor((Math.max(ay, by) + reach) / step)), x1 = Math.min(gw - 1, Math.floor((Math.max(ax, bx) + reach) / step));
    for (let j = Math.max(0, Math.ceil((Math.min(ay, by) - reach) / step)); j <= y1; j++) {
      for (let i = Math.max(0, Math.ceil((Math.min(ax, bx) - reach) / step)); i <= x1; i++) {
        const x = i * step - ax, y = j * step - ay, t = Math.min(1, Math.max(0, (x * dx + y * dy) / long));
        far[j * gw + i] = Math.min(far[j * gw + i], Math.hypot(x - t * dx, y - t * dy) * bpp);
      }
    }
  }
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    const u = x / step, v = y / step, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, k = j * gw + i;
    const d = (far[k] * (1 - fx) + far[k + 1] * fx) * (1 - fy) + (far[k + gw] * (1 - fx) + far[k + gw + 1] * fx) * fy;
    return smooth(10, REACH, d);
  };
}
