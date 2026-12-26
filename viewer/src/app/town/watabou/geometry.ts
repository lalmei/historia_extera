// SPDX-License-Identifier: GPL-3.0-only
// Ported from TownGeneratorOS by Oleg Dolya (watabou), https://github.com/watabou/TownGeneratorOS,
// commit 7fbc87a, GPL-3.0: see LICENSE in this folder. Changed for Historia Extera in 2026:
// written in TypeScript, polygons are plain arrays, unused functions left out, endless loops bounded.

/** A corner. Neighbouring wards share the very same object, so moving it moves them all. */
export interface Point { x: number; y: number }
export type Polygon = Point[];

const delta = 0.000001;

export const point = (x: number, y: number): Point => ({ x, y });
export const add = (a: Point, b: Point): Point => point(a.x + b.x, a.y + b.y);
export const subtract = (a: Point, b: Point): Point => point(a.x - b.x, a.y - b.y);
export const scale = (a: Point, f: number): Point => point(a.x * f, a.y * f);
export const length = (a: Point): number => Math.hypot(a.x, a.y);
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const rotate90 = (a: Point): Point => point(-a.y, a.x);
export const between = (a: Point, b: Point, ratio = 0.5): Point =>
  point(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio);

export function norm(a: Point, to = 1): Point {
  const size = length(a);
  return size === 0 ? point(0, 0) : scale(a, to / size);
}

export function moveTo(target: Point, from: Point): void {
  target.x = from.x;
  target.y = from.y;
}

/** The element with the lowest measure, the first one when several share it. */
export function least<T>(items: readonly T[], measure: (item: T) => number): T {
  let best = items[0];
  let low = measure(best);
  for (let i = 1; i < items.length; i++) {
    const value = measure(items[i]);
    if (value < low) {
      best = items[i];
      low = value;
    }
  }
  return best;
}

export function edges(polygon: Polygon): [Point, Point][] {
  return polygon.map((corner, i) => [corner, polygon[(i + 1) % polygon.length]]);
}

export function area(polygon: Polygon): number {
  let sum = 0;
  let a = polygon[polygon.length - 1];
  for (const b of polygon) {
    sum += cross(a, b);
    a = b;
  }
  return sum / 2;
}

export function perimeter(polygon: Polygon): number {
  let sum = 0;
  let a = polygon[polygon.length - 1];
  for (const b of polygon) {
    sum += distance(a, b);
    a = b;
  }
  return sum;
}

/** 1 for a circle, 0.79 for a square, 0.6 for a triangle. */
export function compactness(polygon: Polygon): number {
  const around = perimeter(polygon);
  return (4 * Math.PI * area(polygon)) / (around * around);
}

export function middle(polygon: Polygon): Point {
  let sum = point(0, 0);
  for (const corner of polygon) sum = add(sum, corner);
  return scale(sum, 1 / polygon.length);
}

export function centroid(polygon: Polygon): Point {
  let x = 0;
  let y = 0;
  let twice = 0;
  for (const [a, b] of edges(polygon)) {
    const f = cross(a, b);
    twice += f;
    x += (a.x + b.x) * f;
    y += (a.y + b.y) * f;
  }
  return Math.abs(twice) < delta ? middle(polygon) : point(x / (3 * twice), y / (3 * twice));
}

/** From the nearest corner, not from the nearest side. */
export function cornerDistance(polygon: Polygon, to: Point): number {
  return Math.min(...polygon.map((corner) => distance(corner, to)));
}

export function isConvex(polygon: Polygon): boolean {
  const n = polygon.length;
  return polygon.every((corner, i) =>
    cross(subtract(corner, polygon[(i + n - 1) % n]), subtract(polygon[(i + 1) % n], corner)) > 0);
}

export function next(polygon: Polygon, corner: Point): Point {
  return polygon[(polygon.indexOf(corner) + 1) % polygon.length];
}

export function previous(polygon: Polygon, corner: Point): Point {
  return polygon[(polygon.indexOf(corner) + polygon.length - 1) % polygon.length];
}

export function smoothCorner(polygon: Polygon, corner: Point, f = 1): Point {
  return scale(add(add(previous(polygon, corner), scale(corner, f)), next(polygon, corner)), 1 / (2 + f));
}

export function findEdge(polygon: Polygon, a: Point, b: Point): number {
  const index = polygon.indexOf(a);
  return index !== -1 && polygon[(index + 1) % polygon.length] === b ? index : -1;
}

export function borders(polygon: Polygon, other: Polygon): boolean {
  return edges(polygon).some(([a, b]) => findEdge(other, b, a) !== -1 || findEdge(other, a, b) !== -1);
}

export function distanceToLine(from: Point, along: Point, to: Point): number {
  return (along.x * to.y - along.y * to.x + (from.y + along.y) * from.x - (from.x + along.x) * from.y) / length(along);
}

/** How far along each of two lines they meet, or null when they are parallel. */
function meeting(a: Point, da: Point, b: Point, db: Point): Point | null {
  const d = cross(da, db);
  if (d === 0) return null;
  const second = (da.y * (b.x - a.x) - da.x * (b.y - a.y)) / d;
  const first = da.x !== 0 ? (b.x - a.x + db.x * second) / da.x : (b.y - a.y + db.y * second) / da.y;
  return point(first, second);
}

/** The two halves left and right of a line, or the polygon alone when the line misses it. */
export function cut(polygon: Polygon, p1: Point, p2: Point, gap = 0): Polygon[] {
  const along = subtract(p2, p1);
  const hits: { edge: number; ratio: number }[] = [];
  // The same as `meeting`, written out: a city is cut thousands of times.
  for (let edge = 0; edge < polygon.length; edge++) {
    const corner = polygon[edge];
    const after = polygon[edge + 1 === polygon.length ? 0 : edge + 1];
    const [dx, dy] = [after.x - corner.x, after.y - corner.y];
    const d = along.x * dy - along.y * dx;
    if (d === 0) continue;
    const second = (along.y * (corner.x - p1.x) - along.x * (corner.y - p1.y)) / d;
    if (second < 0 || second > 1) continue;
    hits.push({ edge, ratio: along.x !== 0 ? (corner.x - p1.x + dx * second) / along.x : (corner.y - p1.y + dy * second) / along.y });
  }
  if (hits.length !== 2) return [polygon.slice()];

  const [one, two] = hits;
  const point1 = add(p1, scale(along, one.ratio));
  const point2 = add(p1, scale(along, two.ratio));
  let half1 = [point1, ...polygon.slice(one.edge + 1, two.edge + 1), point2];
  let half2 = [point2, ...polygon.slice(two.edge + 1), ...polygon.slice(0, one.edge + 1), point1];
  if (gap > 0) {
    half1 = peel(half1, point2, gap / 2);
    half2 = peel(half2, point1, gap / 2);
  }

  const side = subtract(polygon[(one.edge + 1) % polygon.length], polygon[one.edge]);
  return cross(along, side) > 0 ? [half1, half2] : [half2, half1];
}

/** Takes a strip off one side, the one that begins at `corner`. */
function peel(polygon: Polygon, corner: Point, d: number): Polygon {
  const end = next(polygon, corner);
  const inward = norm(rotate90(subtract(end, corner)), d);
  return cut(polygon, add(corner, inward), add(end, inward))[0];
}

/** Moves each side inwards by its own distance. For convex polygons. */
export function shrink(polygon: Polygon, by: readonly number[]): Polygon {
  let result = polygon.slice();
  edges(polygon).forEach(([a, b], i) => {
    if (by[i] <= 0) return;
    const inward = norm(rotate90(subtract(b, a)), by[i]);
    result = cut(result, add(a, inward), add(b, inward))[0];
  });
  return result;
}

/** The same for any polygon: the sides are moved, then the largest sound part is kept. */
export function buffer(polygon: Polygon, by: readonly number[]): Polygon {
  const q: Polygon = [];
  edges(polygon).forEach(([a, b], i) => {
    const inward = by[i] === 0 ? null : norm(rotate90(subtract(b, a)), by[i]);
    q.push(inward ? add(a, inward) : a, inward ? add(b, inward) : b);
  });

  let from = 0;
  for (let round = 0; round < 200; round++) {
    const found = firstCrossing(q, from);
    if (!found) break;
    q.splice(found.j + 1, 0, found.at);
    q.splice(found.i + 1, 0, found.at);
    from = found.i;
  }

  const left = new Set(q.map((_, i) => i));
  let best: Polygon = [];
  let bestArea = -Infinity;
  for (const start of q.keys()) {
    if (!left.has(start)) continue;
    const part: Polygon = [];
    let i = start;
    do {
      part.push(q[i]);
      left.delete(i);
      const following = (i + 1) % q.length;
      let same = q.indexOf(q[following]);
      if (same === following) same = q.lastIndexOf(q[following]);
      i = same;
    } while (i !== start && part.length <= q.length);
    const size = area(part);
    if (size > bestArea) {
      best = part;
      bestArea = size;
    }
  }
  return best;
}

function firstCrossing(q: Polygon, from: number): { i: number; j: number; at: Point } | null {
  const n = q.length;
  const inside = (value: number) => value > delta && value < 1 - delta;
  for (let i = from; i < n - 2; i++) {
    const along = subtract(q[i + 1], q[i]);
    for (let j = i + 2; j < (i > 0 ? n : n - 1); j++) {
      const hit = meeting(q[i], along, q[j], subtract(q[(j + 1) % n], q[j]));
      if (hit && inside(hit.x) && inside(hit.y)) return { i, j, at: add(q[i], scale(along, hit.x)) };
    }
  }
  return null;
}

/** How much each corner weighs at a point inside. The weights add up to 1. */
export function weights(polygon: Polygon, at: Point): number[] {
  const near = polygon.map((corner) => 1 / Math.max(delta, distance(corner, at)));
  const sum = near.reduce((total, one) => total + one, 0);
  return near.map((one) => one / sum);
}

export function rectangle(width: number, height: number, angle: number, at: Point): Polygon {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * width) / 2;
    const y = (sy * height) / 2;
    return point(at.x + x * cos - y * sin, at.y + y * cos + x * sin);
  });
}

export function isInside(polygon: Polygon, at: Point): boolean {
  let inside = false;
  let a = polygon[polygon.length - 1];
  for (const b of polygon) {
    if (a.y > at.y !== b.y > at.y && at.x < ((b.x - a.x) * (at.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    a = b;
  }
  return inside;
}
