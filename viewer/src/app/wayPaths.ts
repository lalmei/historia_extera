import type { Point } from './mapView.ts';

const at = (x: number, y: number) => `${Math.round(x * 1000) / 1000} ${Math.round(y * 1000) / 1000}`;

/** A line on the square map, cut where it leaves by one edge and comes back by the other. */
export function pathOf(line: readonly Point[], periodic: boolean): string {
  let d = '';
  let turn = 0;
  for (let i = 0; i < line.length; i++) {
    const { x, y } = line[i];
    const here = periodic ? Math.floor(x / 100) : 0;
    if (i === 0) {
      turn = here;
      d = `M${at(x - turn * 100, y)}`;
      continue;
    }
    if (here !== turn) {
      const last = line[i - 1];
      const edge = here > turn ? (turn + 1) * 100 : turn * 100;
      const across = last.y + ((y - last.y) * (edge - last.x)) / (x - last.x);
      d += `L${at(edge - turn * 100, across)}M${at(edge - here * 100, across)}`;
      turn = here;
    }
    d += `L${at(x - turn * 100, y)}`;
  }
  return d;
}

/** A line as a globe shows it, broken where it goes behind. */
export function seenPath(line: readonly Point[], project: (point: Point) => Point | null): string {
  let d = '';
  let drawing = false;
  for (const point of line) {
    const seen = project(point);
    if (seen) d += `${drawing ? 'L' : 'M'}${at(seen.x, seen.y)}`;
    drawing = seen !== null;
  }
  // A single point is no line.
  return d.includes('L') ? d : '';
}
