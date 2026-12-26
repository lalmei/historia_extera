// SPDX-License-Identifier: GPL-3.0-only
// Ported from TownGeneratorOS by Oleg Dolya (watabou), https://github.com/watabou/TownGeneratorOS,
// commit 7fbc87a, GPL-3.0: see LICENSE in this folder. Changed for Historia Extera in 2026:
// written in TypeScript, reduced to the cells and their relaxation.

import { distance, middle, point, type Point, type Polygon } from './geometry.ts';

interface Triangle { p1: Point; p2: Point; p3: Point; c: Point; r: number }
interface Cell { seed: Point; shape: Polygon }

function triangle(p1: Point, second: Point, third: Point): Triangle {
  const s = (second.x - p1.x) * (second.y + p1.y) + (third.x - second.x) * (third.y + second.y)
    + (p1.x - third.x) * (p1.y + third.y);
  const p2 = s > 0 ? second : third;
  const p3 = s > 0 ? third : second;

  // The centre of the circle through the three corners.
  const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
  const [a, b, e] = [p1, p2, p3].map((p) => p.x * p.x + p.y * p.y);
  const c = point(
    (a * (p2.y - p3.y) + b * (p3.y - p1.y) + e * (p1.y - p2.y)) / d,
    (a * (p3.x - p2.x) + b * (p1.x - p3.x) + e * (p2.x - p1.x)) / d,
  );
  return { p1, p2, p3, c, r: distance(c, p1) };
}

const hasEdge = (t: Triangle, a: Point, b: Point) =>
  (t.p1 === a && t.p2 === b) || (t.p2 === a && t.p3 === b) || (t.p3 === a && t.p1 === b);

/** The closed cells around the points, in the order of the points. Neighbours share their corners. */
export function cells(points: readonly Point[]): Cell[] {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const dx = (maxX - minX) / 4;
  const dy = (maxY - minY) / 4;
  const frame = [
    point(minX - dx, minY - dy), point(minX - dx, maxY + dy), point(maxX + dx, minY - dy), point(maxX + dx, maxY + dy),
  ];
  let triangles = [triangle(frame[0], frame[1], frame[2]), triangle(frame[1], frame[2], frame[3])];

  for (const p of points) {
    const split = triangles.filter((t) => distance(p, t.c) < t.r);
    if (split.length === 0) continue;

    const a: Point[] = [];
    const b: Point[] = [];
    for (const t of split) {
      for (const [from, to] of [[t.p1, t.p2], [t.p2, t.p3], [t.p3, t.p1]]) {
        if (split.some((other) => other !== t && hasEdge(other, to, from))) continue;
        a.push(from);
        b.push(to);
      }
    }

    const gone = new Set(split);
    triangles = triangles.filter((t) => !gone.has(t));
    let index = 0;
    for (let i = 0; i < a.length; i++) {
      triangles.push(triangle(p, a[index], b[index]));
      index = a.indexOf(b[index]);
      if (index <= 0) break;
    }
  }

  const around = new Map<Point, Triangle[]>(points.map((p) => [p, []]));
  for (const t of triangles) for (const p of [t.p1, t.p2, t.p3]) around.get(p)?.push(t);
  const open = (t: Triangle) => frame.includes(t.p1) || frame.includes(t.p2) || frame.includes(t.p3);

  const result: Cell[] = [];
  for (const [seed, own] of around) {
    if (own.length < 3 || own.some(open)) continue;
    const angle = new Map(own.map((t) => [t, Math.atan2(t.c.y - seed.y, t.c.x - seed.x)]));
    result.push({ seed, shape: own.sort((s, t) => angle.get(s)! - angle.get(t)!).map((t) => t.c) });
  }
  return result;
}

/** Moves some of the points to the middle of their cells, which evens the cells out. */
export function relax(points: readonly Point[], chosen: readonly Point[]): Point[] {
  const moved = new Map(cells(points).filter((cell) => chosen.includes(cell.seed))
    .map((cell) => [cell.seed, middle(cell.shape)]));
  return points.map((p) => moved.get(p) ?? p);
}
