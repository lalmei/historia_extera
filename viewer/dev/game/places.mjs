// Two wishes for one town of a game map: to stand between the arms of a river, and to have a plain of salt nearby.
// @ts-check
import { noise, smooth } from './noise.mjs';

/** How far a town may be moved, and how far up the arms it may stand, in blocks. */
const MOVE = 6000, UP = 3500;
/** Half the plain of salt, how far its edge comes and goes, and the open ground between it and the town, in blocks. */
export const SALT = 600, EDGE = 0.4, GAP = 350;

/**
 * Moves a town between the two arms of a great river, just above the place where they meet, where both leave room for it.
 * @param {import('./towns.mjs').Town} town @param {import('./valleys.mjs').Valley[]} valleys @param {number} bpp
 * @returns {boolean} whether there is such a place near
 */
export function betweenArms(town, valleys, bpp) {
  /** @type {Map<string, { x: number, y: number, up: string[] }>} */
  const places = new Map();
  for (const { x, y } of valleys) for (let i = 0; i < x.length; i++) {
    const key = x[i] + ',' + y[i], place = places.get(key) ?? { x: x[i], y: y[i], up: [] }, before = i ? x[i - 1] + ',' + y[i - 1] : key;
    if (before !== key && !place.up.includes(before)) place.up.push(before);
    places.set(key, place);
  }
  const at = (/** @type {string} */ key) => /** @type {{ x: number, y: number, up: string[] }} */ (places.get(key));
  /** One arm from the meeting upwards, a point every 20 blocks. @param {string} from @param {string} first */
  const arm = (from, first) => {
    const points = [[at(from).x, at(from).y]], seen = new Set([from]);
    let key = first, went = 0;
    while (went < UP && !seen.has(key)) {
      seen.add(key);
      const [px, py] = points[points.length - 1], { x, y, up } = at(key), far = Math.hypot(x - px, y - py), steps = Math.max(1, Math.round((far * bpp) / 20));
      for (let k = 1; k <= steps; k++) points.push([px + ((x - px) * k) / steps, py + ((y - py) * k) / steps]);
      went += far * bpp;
      if (!up.length) break;
      key = up[0];
    }
    return points;
  };
  const room = (0.9 * town.radius + 25) / bpp;
  let best = Infinity, spot = /** @type {number[] | null} */ (null);
  for (const [key, { x, y, up }] of places) {
    const move = Math.hypot(x - town.x, y - town.y);
    if (up.length < 2 || move > MOVE / bpp || move >= best) continue;
    const [one, two] = [arm(key, up[0]), arm(key, up[1])], all = [...one, ...two];
    for (const [ax, ay] of one) {
      let near = two[0], far = Infinity;
      for (const p of two) { const d = Math.hypot(p[0] - ax, p[1] - ay); if (d < far) { far = d; near = p; } }
      const mx = (ax + near[0]) / 2, my = (ay + near[1]) / 2;
      if (all.some(([px, py]) => Math.hypot(px - mx, py - my) < room)) continue;
      best = move;
      spot = [mx, my];
      break;
    }
  }
  if (spot) [town.x, town.y] = spot;
  return !!spot;
}

/**
 * The flattest place for a plain of salt within reach of a town: on dry land, off the great rivers and away from other towns.
 * @param {import('./towns.mjs').Town} town @param {import('./towns.mjs').Town[]} towns @param {import('./valleys.mjs').Valley[]} valleys
 * @param {(x: number, y: number) => number} metres height of the land at a pixel, below 0 at sea @param {number} bpp @param {number} seed
 * @returns {{ x: number, y: number, reach: number, share: (x: number, y: number) => number } | null} share: 1 on the salt, 0 outside
 */
export function saltPlain(town, towns, valleys, metres, bpp, seed) {
  const wide = (SALT * (1 + EDGE)) / bpp;
  let best = Infinity, spot = /** @type {number[] | null} */ (null);
  for (let extra = 0; extra <= 1000; extra += 100) for (let turn = 0; turn < 32; turn++) {
    const far = (town.radius + GAP + extra) / bpp + wide, way = (turn / 32) * 2 * Math.PI, x = town.x + far * Math.cos(way), y = town.y + far * Math.sin(way);
    if (towns.some((t) => t !== town && Math.hypot(t.x - x, t.y - y) < wide + (1.3 * t.radius) / bpp)) continue;
    // The valley keeps its own banks.
    if (valleys.some((v) => v.x.some((vx, i) => Math.hypot(vx - x, v.y[i] - y) < wide + 220 / bpp))) continue;
    let low = Infinity, high = -Infinity;
    for (let ring = 0; ring <= 3; ring++) for (let k = 0; k < 16; k++) {
      const m = metres(x + (ring / 3) * wide * Math.cos(k * 0.3927), y + (ring / 3) * wide * Math.sin(k * 0.3927));
      low = Math.min(low, m); high = Math.max(high, m);
    }
    // Near the town first: 100 blocks further is worth 50 m of relief.
    const cost = high - low + extra / 2;
    if (low > 0 && cost < best) { best = cost; spot = [x, y]; }
  }
  if (!spot) return null;
  const [x, y] = spot, bays = noise(0, 700 / bpp, seed * 7 + 601), teeth = noise(0, 160 / bpp, seed * 7 + 602);
  return { x, y, reach: (1.45 * SALT * (1 + EDGE)) / bpp,
    share: (px, py) => smooth(1.4, 1, (Math.hypot(px - x, py - y) * bpp) / (SALT * (1 + EDGE * (0.75 * bays(px, py) + 0.35 * teeth(px, py))))) };
}

/**
 * Makes the salt flat, and lets the ground around come down or up to it. A salt lake that dried is the flattest ground there is.
 * @param {Uint16Array} grey @param {import('./tiff.mjs').Box} box @param {NonNullable<ReturnType<typeof saltPlain>>} salt @param {number} sea grey of the coast @param {number} unit one block of grey
 */
export function flatten(grey, box, salt, sea, unit) {
  const under = [], shares = new Float32Array(grey.length);
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    const i = y * box.w + x;
    if (grey[i] < sea) continue;
    shares[i] = salt.share(box.x + x, box.y + y);
    if (shares[i] >= 1) under.push(grey[i]);
  }
  // Low, as water gathered there, but not in a pit.
  const level = Math.max(Math.ceil(sea + unit), under.sort((a, b) => a - b)[Math.floor(under.length * 0.3)] ?? 0);
  for (let i = 0; i < grey.length; i++) if (shares[i] > 0) grey[i] = Math.round(grey[i] + shares[i] * (level - grey[i]));
}
