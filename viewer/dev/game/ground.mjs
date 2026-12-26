// The heights of one tile of a game map: Orogen's own detail, then hills that somebody on foot can see.
// @ts-check
import { fineWindow } from '../../public/orogen/v2/js/finish/fine-detail.js';
import { bendOf } from './bend.mjs';
import { dunesOf } from './dunes.mjs';
import { hillAt } from './hills.mjs';
import { smooth } from './noise.mjs';
import { calmOf } from './rivers.mjs';
import { valleyIn } from './valleys.mjs';
import { scaleOf, to16 } from './scale.mjs';

/** Pixels on a side. Every export is cut the same way, so the number of cores never shows. */
export const TILE = 1000;

/**
 * The window of the planet that covers a tile. Rows of the map are rows of the window. Columns may be closer together,
 * as a part of the planet may be wider than high and still make a square map.
 * @param {import('./frame.mjs').Frame} frame @param {import('./tiff.mjs').Box} box @param {number} [around] pixels to add on each side
 */
export function windowOf(frame, box, around = 0) {
  const [x0, y0] = frame.place(0, 0), [x1, y1] = frame.place(frame.width - 1, frame.height - 1);
  const across = (x1 - x0) / (frame.width - 1), down = (y1 - y0) / (frame.height - 1);
  const H = 2 * Math.round(1 / Math.abs(down) / 2), W = 2 * H;
  const column = (/** @type {number} */ c) => (x0 + c * across) * W - 0.5, row = (/** @type {number} */ r) => (y0 + r * down) * H - 0.5;
  const cs = [column(box.x - around), column(box.x + box.w - 1 + around)].sort((a, b) => a - b), rs = [row(box.y - around), row(box.y + box.h - 1 + around)].sort((a, b) => a - b);
  const left = Math.floor(cs[0]) - 1, up = Math.floor(rs[0]);
  return { win: { W, x0: left, y0: up, w: Math.ceil(cs[1]) + 2 - left, h: Math.ceil(rs[1]) + 2 - up }, column, row };
}

/**
 * @typedef {{ box: import('./tiff.mjs').Box, coast: number, top: number, hills: number, field?: import('./hills.mjs').Hills, sand?: import('./dunes.mjs').Sand,
 *   seed: number, detail: any, pieces: Float32Array, valleys: Float32Array }} GroundJob
 */

/** @param {GroundJob} job @param {import('./frame.mjs').Frame} frame */
export function groundOf({ box, coast, top, hills, field, sand, seed, detail, pieces, valleys }, frame) {
  const bend = bendOf(frame, seed), { win, column, row } = windowOf(frame, box, bend.most), { grey, block } = scaleOf({ coast, top });
  // Orogen draws dunes too, 3 km apart: on a map for a game that is a crest every 30 blocks. Ours take their place.
  const bare = sand && detail.d?.erg ? { ...detail, d: { ...detail.d, erg: new Uint8Array(detail.d.erg.length) } } : detail;
  const fine = /** @type {NonNullable<ReturnType<typeof fineWindow>>} */ (fineWindow(bare, win)), out = new Uint16Array(box.w * box.h), bpp = frame.blocksPerPixel;
  const hill = field ? hillAt(field) : () => 0, calm = calmOf(box, pieces, bpp), rugged = driver(detail.d, 'rugged'), erg = driver(detail.d, 'erg');
  /** @type {ReturnType<typeof dunesOf>} */
  const dunes = sand ? dunesOf(frame, sand, seed) : () => [0, 0];
  const from = bend.within(box), valley = valleyIn(box, valleys, frame, block);
  for (let j = 0; j < box.h; j++) {
    for (let i = 0; i < box.w; i++) {
      const [bx, by] = from(i, j);
      const u = Math.min(win.w - 1.001, Math.max(0, column(bx) - win.x0)), v = Math.min(win.h - 1.001, Math.max(0, row(by) - win.y0));
      const k = Math.floor(v) * win.w + Math.floor(u), f = u % 1, g = v % 1, near = k + (f < 0.5 ? 0 : 1) + (g < 0.5 ? 0 : win.w);
      const sea = fine.sea[near] === 1;
      let m = 0, weight = 0;
      for (const [at, share] of [[k, (1 - f) * (1 - g)], [k + 1, f * (1 - g)], [k + win.w, (1 - f) * g], [k + win.w + 1, f * g]]) {
        if ((fine.sea[at] === 1) === sea) { m += share * fine.h[at]; weight += share; }
      }
      m *= 1000 / weight;
      let value = grey(m, sea);
      const above = (value - coast) / block;
      if (!sea && hills && !fine.wat[near]) {
        const px = (win.x0 + u + 0.5) / win.W, py = (win.y0 + v + 0.5) / (win.W / 2);
        // 10 blocks from foot to crest on plains, 40 in broken country.
        const broken = rugged(px, py), height = 10 + 30 * smooth(0.04, 0.45, broken), room = smooth(2, 24, above) * calm(i, j);
        if (room > 0) {
          const x = frame.left + bx, y = frame.up + by, [much, high] = dunes(x, y, px, py, erg(px, py), broken);
          value = Math.max(coast + block, value + room * hills * (height * (1 - 0.8 * much) * hill(x, y) + high) * block);
        }
      }
      if (!sea) value = Math.max(coast + block / 2, valley(i, j, value));
      out[j * box.w + i] = to16(value);
    }
  }
  return out;
}

/** A share from 0 to 1 of one of Orogen's fields, at a share of the planet. @param {any} d @param {string} name */
function driver(d, name) {
  const field = d?.[name];
  if (!field) return () => 0;
  const W = d.fw ?? d.w, H = d.fh ?? d.h, x0 = d.x0 ?? 0, y0 = d.y0 ?? 0;
  const at = (/** @type {number} */ x, /** @type {number} */ y) =>
    field[Math.min(d.h - 1, Math.max(0, y - y0)) * d.w + Math.min(d.w - 1, (((x - x0) % W) + W) % W)];
  return (/** @type {number} */ px, /** @type {number} */ py) => {
    const u = px * W - 0.5, v = Math.min(H - 1, Math.max(0, py * H - 0.5)), i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    return ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy) / 255;
  };
}
