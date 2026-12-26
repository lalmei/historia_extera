import type { Point } from './mapView.ts';

/** The first two columns and the last of a 2D transform, as CSS wants them. */
export type Affine = [number, number, number, number, number, number];
export const STILL: Affine = [1, 0, 0, 1, 0, 0];

/** The transform that best takes each of `from` to its fellow in `to`, or null where they have too little in common. */
export function affineBetween(from: readonly Point[], to: readonly Point[]): Affine | null {
  const n = from.length;
  if (!n) return null;
  const mean = (list: readonly Point[]) => ({
    x: list.reduce((sum, { x }) => sum + x, 0) / n, y: list.reduce((sum, { y }) => sum + y, 0) / n,
  });
  const p = mean(from), q = mean(to);
  let [xx, xy, yy, ux, uy, vx, vy] = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = from[i].x - p.x, y = from[i].y - p.y, u = to[i].x - q.x, v = to[i].y - q.y;
    xx += x * x; xy += x * y; yy += y * y;
    ux += u * x; uy += u * y; vx += v * x; vy += v * y;
  }
  const det = xx * yy - xy * xy;
  // On a line, or nearly, they only say where to.
  if (n < 3 || det < 1e-3 * (xx + yy) ** 2) return [1, 0, 0, 1, q.x - p.x, q.y - p.y];
  const a = (ux * yy - uy * xy) / det, c = (uy * xx - ux * xy) / det;
  const b = (vx * yy - vy * xy) / det, d = (vy * xx - vx * xy) / det;
  const size = a * d - b * c;
  if (!(size > 0.1 && size < 10)) return null;
  return [a, b, c, d, q.x - a * p.x - c * p.y, q.y - b * p.x - d * p.y];
}

/** How long to leave the marks as they are after they took `cost` to draw, both in milliseconds. */
export const restAfter = (cost: number): number => (cost < 9 ? 0 : Math.min(600, 4 * cost));
