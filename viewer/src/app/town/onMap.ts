import { homesFor } from './houses.ts';
import type { Point } from '../mapView.ts';

/** On a screen, in pixels across: less than the first is a dot, less than the second a silhouette. */
export const silhouetteFrom = 14;
export const planFrom = 60;

/** At most so many towns are drawn at once, and so many of them in full. */
export const mostTowns = 40;
export const mostPlans = 10;

export type Detail = 'dot' | 'silhouette' | 'plan';

/** How wide a town is drawn, on a map 100 wide. Far more than life, or nobody would see it. */
export function widthFor(peak: number, nearest: number): number {
  const wide = 1.5 + 3.1 * Math.min(1, Math.max(0, (Math.sqrt(homesFor(peak)) - 4) / 55));
  return Math.min(wide, nearest * 0.8);
}

/** How wide a town is drawn in the relief if it has the room, in kilometres: a hamlet some thirteen, a great city sixty. */
export const widthInRelief = (peak: number): number => 13 + 47 * Math.min(1, Math.max(0, (Math.sqrt(homesFor(peak)) - 4) / 55));

/** The width of every town in the relief. */
export function widthsInRelief(towns: readonly Placed[]): Map<string, number> {
  const [around, down] = [400.3, 200.15];
  return new Map(towns.map((town) => {
    let nearest = Infinity;
    for (const other of towns) {
      if (other === town) continue;
      const dx = other.x - town.x;
      const narrow = Math.sin((Math.PI * (town.y + other.y)) / 200);
      nearest = Math.min(nearest, Math.hypot((dx - 100 * Math.round(dx / 100)) * around * narrow, (other.y - town.y) * down));
    }
    return [town.id, Math.min(widthInRelief(town.peak), Math.max(2, nearest * 0.8))];
  }));
}

export interface Placed { id: string; x: number; y: number; peak: number }

/** The width of every town. Two neighbours never lie on one another. */
export function townWidths(towns: readonly Placed[], periodic: boolean): Map<string, number> {
  return new Map(towns.map((town) => {
    let nearest = Infinity;
    for (const other of towns) {
      if (other === town) continue;
      let dx = other.x - town.x;
      if (periodic) dx -= 100 * Math.round(dx / 100);
      nearest = Math.min(nearest, Math.hypot(dx, other.y - town.y));
    }
    return [town.id, widthFor(town.peak, nearest)];
  }));
}

export const detailFor = (pixels: number): Detail =>
  (pixels < silhouetteFrom ? 'dot' : pixels < planFrom ? 'silhouette' : 'plan');

/** What to draw of each town in view, the widest first. */
export function chooseTowns<T extends { pixels: number }>(inView: readonly T[]): { town: T; detail: Detail }[] {
  let plans = 0;
  return inView.filter(({ pixels }) => pixels >= silhouetteFrom)
    .sort((a, b) => b.pixels - a.pixels)
    .slice(0, mostTowns)
    .map((town) => {
      const full = detailFor(town.pixels) === 'plan' && plans < mostPlans;
      if (full) plans++;
      return { town, detail: full ? 'plan' : 'silhouette' };
    });
}

/** In the relief, `whole` has what is only seen from near, such as merlons and every tree. */
export type ReliefDetail = 'whole' | 'simple';
export const reliefFrom = 30;
export const wholeFrom = 190;
export const mostInRelief = 26;
export const mostWhole = 7;

/** With `few`, for a small computer, there are fewer than half as many. */
export function chooseInRelief<T extends { pixels: number }>(inView: readonly T[], few = false): { town: T; detail: ReliefDetail }[] {
  return inView.filter(({ pixels }) => pixels >= reliefFrom)
    .sort((a, b) => b.pixels - a.pixels)
    .slice(0, few ? 11 : mostInRelief)
    .map((town, i) => ({ town, detail: town.pixels >= wholeFrom && i < (few ? 2 : mostWhole) ? 'whole' : 'simple' }));
}

/**
 * How a plan lies on the globe: where one step east and one step south on the ground go on the screen.
 * The world is 360 degrees by 180 on a square map, so a step east is shorter the nearer it is to a pole.
 */
export function onGlobe(at: Point, project: (point: Point) => Point | null): { matrix: number[]; pixels: number; wide: number } | null {
  const centre = project(at);
  const step = 0.2;
  const narrow = Math.max(0.05, Math.cos((0.5 - at.y / 100) * Math.PI));
  const across = (step * 0.5) / narrow;
  const [east, south] = [project({ x: at.x + across, y: at.y }), project({ x: at.x, y: at.y + step })];
  if (!centre || !east || !south) return null;
  const [a, b, c, d] = [(east.x - centre.x) / step, (east.y - centre.y) / step, (south.x - centre.x) / step, (south.y - centre.y) / step];
  // Too close to the edge, a town is only a line.
  const [long, short] = [Math.max(Math.hypot(a, b), Math.hypot(c, d)), Math.abs(a * d - b * c)];
  return short < 0.3 * long * long ? null : { matrix: [a, b, c, d, centre.x, centre.y], pixels: Math.sqrt(short), wide: 2 * narrow };
}

/**
 * How far to turn a plan, in degrees, so that its shore faces the sea where a step east is `wide` times as long as
 * on the square map. A town keeps its shape on a globe and the map does not, so only one direction can be right.
 */
export function turnFor(sea: number | undefined, wide: number): number {
  if (sea === undefined || wide === 1) return 0;
  const there = Math.atan2(Math.sin(sea), Math.cos(sea) * wide);
  return (Math.atan2(Math.sin(there - sea), Math.cos(there - sea)) * 180) / Math.PI;
}
