// The places of a history on a game map.
// @ts-check
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { toPlanet } from './frame.mjs';
import { smooth } from './noise.mjs';
import { nearest } from './valleys.mjs';

/** One house for five people, as on the plans of the viewer. */
const HOUSEHOLD = 5;

/** @param {string} path */
export function readWorld(path) {
  const bytes = readFileSync(path);
  return JSON.parse((/\.gz$/i.test(path) ? gunzipSync(bytes) : bytes).toString('utf8'));
}

/**
 * @typedef {{ id: string, name: string, realm: string, realmId: string, tier: string, people: number, radius: number,
 *   founded: number, abandoned?: number | null, x: number, y: number }} Town places in pixels of the frame, sizes in blocks
 */

/**
 * @param {any} world @param {import('./frame.mjs').Part} cut the part of the planet the history was run on
 * @param {import('./frame.mjs').Frame} frame @returns {Town[]}
 */
export function townsOf(world, cut, frame) {
  const { minX, minZ, width, height } = world.world;
  const realms = new Map(world.civilizations.map((/** @type {any} */ c) => [c.id, c.name]));
  return world.settlements.flatMap((/** @type {any} */ s) => {
    const [px, py] = toPlanet(cut, (s.x - minX) / width, (s.z - minZ) / height), [x, y] = frame.pixel(px, py);
    if (!(x >= 0 && y >= 0 && x <= frame.width - 1 && y <= frame.height - 1)) return [];
    const people = s.population || s.peakPopulation || 0;
    // A house and its yard take about 15 blocks each way.
    const radius = Math.max(24, 8.5 * Math.sqrt(Math.max(1, (s.peakPopulation ?? people) / HOUSEHOLD)));
    return [{ id: s.id, name: s.name, realm: realms.get(s.civilizationId) ?? '', realmId: s.civilizationId, tier: s.tier, people, radius,
      founded: s.foundedYear, abandoned: s.abandonedYear, x, y }];
  });
}


/**
 * Makes the ground of a town gentler, without ever touching the sea.
 * @param {Uint16Array} grey @param {import('./tiff.mjs').Box} box @param {Town} town @param {number} sea grey of the coast
 * @param {number} bpp blocks per pixel @param {number} unit one block of grey
 * @param {{ x: Float32Array, y: Float32Array }[]} [rivers] great rivers, which keep their beds
 */
export function level(grey, box, town, sea, bpp, unit, rivers = []) {
  const beds = rivers.flatMap(({ x, y }) => Array.from(x, (v, i) => [v - box.x, y[i] - box.y]).filter(([a, b]) => a > -9 && b > -9 && a < box.w + 9 && b < box.h + 9));
  const inside = town.radius / bpp, cx = town.x - box.x, cy = town.y - box.y;
  let sum = 0, n = 0;
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    if (Math.hypot(x - cx, y - cy) <= inside && grey[y * box.w + x] > sea) { sum += grey[y * box.w + x]; n++; }
  }
  if (!n) return;
  const mean = sum / n;
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    const i = y * box.w + x, far = Math.hypot(x - cx, y - cy) / inside;
    if (far >= 2 || grey[i] < sea) continue;
    let t = far <= 1 ? 1 : 0.5 + 0.5 * Math.cos((far - 1) * Math.PI);
    if (beds.length) t *= smooth(22, 60, bpp * Math.min(...beds.map(([a, b]) => Math.hypot(a - x, b - y))));
    grey[i] = Math.max(Math.ceil(sea + unit), Math.round(grey[i] + 0.75 * t * (mean - grey[i])));
  }
}

/**
 * A town of the history within 700 blocks of a great river stands on its bank. The history sees the ground in squares of
 * 100 blocks and more, and knows only that the river is near.
 * @param {Town} town @param {import('./valleys.mjs').Valley[]} valleys in the same pixels @param {number} bpp
 */
export function toBank(town, valleys, bpp) {
  const river = nearest(valleys, town.x, town.y, 700 / bpp);
  if (!river) return;
  const far = (0.9 * town.radius + 25) / bpp, k = far / Math.max(river.far, 1e-6);
  if (river.far > far) { town.x = river.x + (town.x - river.x) * k; town.y = river.y + (town.y - river.y) * k; }
}
