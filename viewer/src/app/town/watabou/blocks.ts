// SPDX-License-Identifier: GPL-3.0-only
// Ported from TownGeneratorOS by Oleg Dolya (watabou), https://github.com/watabou/TownGeneratorOS,
// commit 7fbc87a, GPL-3.0: see LICENSE in this folder. Changed for Historia Extera in 2026:
// written in TypeScript, recursion bounded, random stream passed in; halls, courts and parks left out.

import {
  add, area, between, centroid, compactness, cut, distance, dot, edges, findEdge, least, length, next,
  norm, rotate90, shrink, subtract, type Point, type Polygon,
} from './geometry.ts';
import type { Random } from './random.ts';

export const mainStreet = 2;
export const regularStreet = 1;
export const alley = 0.6;

const longestSide = (polygon: Polygon): Point =>
  least(polygon, (corner) => -distance(corner, next(polygon, corner)));

/** Cuts a block into plots along alleys, always across its longest side. */
export function alleys(
  block: Polygon, minArea: number, gridChaos: number, sizeChaos: number, empty: number, random: Random,
  split = true, depth = 0,
): Polygon[] {
  if (block.length < 3) return [];
  const from = longestSide(block);
  const to = next(block, from);
  const spread = 0.8 * gridChaos;
  const ratio = (1 - spread) / 2 + random.float() * spread;
  // Buildings stay close to rectangles even where the streets do not.
  const angle = (random.float() - 0.5) * (area(block) < minArea * 4 ? 0 : (Math.PI / 6) * gridChaos);

  const p1 = between(from, to, ratio);
  const d = subtract(to, from);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const p2 = { x: p1.x - (d.y * cos + d.x * sin), y: p1.y + (d.x * cos - d.y * sin) };
  const halves = cut(block, p1, p2, split ? alley : 0);

  const plots: Polygon[] = [];
  for (const half of halves) {
    const small = area(half) < minArea * 2 ** (4 * sizeChaos * (random.float() - 0.5));
    if (small || depth > 14 || halves.length === 1) {
      if (!random.bool(empty)) plots.push(half);
    } else {
      const again = area(half) > minArea / (random.float() * random.float());
      plots.push(...alleys(half, minArea, gridChaos, sizeChaos, empty, random, again, depth + 1));
    }
  }
  return plots;
}
