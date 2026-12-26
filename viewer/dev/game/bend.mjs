// Bends a map a little, so that lines the planet draws straight are not straight on foot. Ground, rivers and towns
// all go through the same bend, and so stay where they were for each other.
// @ts-check
import { noise } from './noise.mjs';

/** How wide a bend is and how far it moves a place, in blocks. */
const BENDS = [[900, 60], [420, 34], [150, 12], [50, 3.5]];

/** @param {import('./frame.mjs').Frame} frame @param {number} seed */
export function bendOf(frame, seed) {
  const bpp = frame.blocksPerPixel, span = frame.round ? frame.width : 0;
  const layers = BENDS.filter(([wave]) => wave >= 4 * bpp).map(([wave, by], i) => ({
    by: by / bpp, x: noise(span, wave / bpp, seed * 7 + 101 + 2 * i), y: noise(span, wave / bpp, seed * 7 + 102 + 2 * i) }));
  /** @type {(x: number, y: number) => [number, number]} */
  const shift = (x, y) => {
    let dx = 0, dy = 0;
    for (const layer of layers) {
      dx += layer.by * layer.x(frame.left + x, frame.up + y);
      dy += layer.by * layer.y(frame.left + x, frame.up + y);
    }
    return [dx, dy];
  };
  /** @type {(x: number, y: number) => [number, number]} */
  const back = (x, y) => {
    let [dx, dy] = shift(x, y);
    for (let i = 0; i < 2; i++) [dx, dy] = shift(x - dx, y - dy);
    return [x - dx, y - dy];
  };
  return {
    /** No place moves further than this, in pixels. */
    most: Math.ceil(1.6 * layers.reduce((sum, { by }) => sum + by, 0)),
    /** Where a place of the planet comes to lie. @type {(x: number, y: number) => [number, number]} */
    to: (x, y) => { const [dx, dy] = shift(x, y); return [x + dx, y + dy]; },
    /** Which place of the planet lies at a pixel. @type {(x: number, y: number) => [number, number]} */
    from: back,
    /** The same for every pixel of a box, worked out on every fourth at most, the same ones whatever the box. @param {import('./tiff.mjs').Box} box */
    within: ({ x: left, y: up, w, h }) => {
      const step = bpp <= 3 ? 4 : 2, ox = (frame.left + left) % step, oy = (frame.up + up) % step;
      const gw = Math.ceil((w + ox) / step) + 2, gh = Math.ceil((h + oy) / step) + 2, dx = new Float64Array(gw * gh), dy = new Float64Array(gw * gh);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const x = left - ox + i * step, y = up - oy + j * step, [px, py] = back(x, y);
        dx[j * gw + i] = px - x; dy[j * gw + i] = py - y;
      }
      /** @type {(i: number, j: number) => [number, number]} */
      return (i, j) => {
        const u = (i + ox) / step, v = (j + oy) / step, fx = u % 1, fy = v % 1, k = Math.floor(v) * gw + Math.floor(u);
        const mix = (/** @type {Float64Array} */ f) => (f[k] * (1 - fx) + f[k + 1] * fx) * (1 - fy) + (f[k + gw] * (1 - fx) + f[k + gw + 1] * fx) * fy;
        return [left + i + mix(dx), up + j + mix(dy)];
      };
    },
  };
}
