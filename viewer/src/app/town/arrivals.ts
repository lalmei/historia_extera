import type { Decay } from '../features/decay.ts';
import type { World } from '../store.ts';
import { stretchAt, type Stretch } from '../ways.ts';
import type { WayState } from './facts.ts';
import type { Point, Polygon } from './watabou/geometry.ts';

/** A road of the world where it comes to a town, from the edge of the plan outwards. */
export interface Arrival { line: Polygon; state: WayState }
/** A road beside a town, in kilometres east and south of it. */
interface Beside { stretch: Stretch; line: Polygon }

/** From here outwards, in reaches of the plan, a road is the world's and no longer the plan's. */
const EDGE = 0.8;

const known = new WeakMap<readonly Stretch[], Map<string, Beside[]>>();

/** The land ways that come within so many kilometres of a place, given in hundredths of the map. */
export function waysBeside(world: World, ways: readonly Stretch[], at: Point, km: number): Beside[] {
  const near = known.get(ways) ?? known.set(ways, new Map()).get(ways)!;
  const name = [at.x, at.y, km].join();
  let found = near.get(name);
  if (!found) {
    const { minX, minZ, width, height } = world.export.world;
    const narrow = Math.max(0.05, Math.sin((Math.PI * at.y) / 100));
    found = ways.flatMap((stretch) => {
      if (stretch.kind !== 'land') return [];
      let turn: number | undefined;
      const line = stretch.line.map(({ x, z }) => {
        const dx = (x - minX) / width - at.x / 100;
        turn ??= Math.round(dx);
        return { x: (dx - turn) * 40030 * narrow, y: ((z - minZ) / height - at.y / 100) * 20015 };
      });
      const fine = inSteps(line, km / 8);
      return fine.some(({ x, y }) => Math.hypot(x, y) < km) ? [{ stretch, line: fine }] : [];
    });
    near.set(name, found);
  }
  return found;
}

/** `later` is the year in which its abandoned roads are looked at, when it lies after the one of the history. */
export const statesOf = (beside: readonly Beside[], year: number, decay?: Decay | null, later = year): (WayState | null)[] =>
  beside.map(({ stretch }) => {
    const now = stretchAt(stretch, year, () => undefined);
    return !now || (now.state === 'disused' && decay?.waySeen(now.routes.map(({ id }) => id), later) === 0) ? null : now.state;
  });

/** Those roads as the plan sees them, which is turned by so many degrees and has `scale` units to the kilometre. */
export function arrivalsOf(beside: readonly Beside[], states: readonly (WayState | null)[], reach: number, scale: number, turn: number): Arrival[] {
  const [cos, sin] = [Math.cos((-turn * Math.PI) / 180) * scale, Math.sin((-turn * Math.PI) / 180) * scale];
  return beside.flatMap(({ line }, i) => {
    const state = states[i];
    if (!state) return [];
    const plan = line.map(({ x, y }) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
    return [plan, [...plan].reverse()].flatMap((one) => outward(one, reach).map((line) => ({ line, state })));
  });
}

/** Every part of a line that leaves the town for good, from where it does so. */
function outward(line: Polygon, reach: number): Polygon[] {
  const out: Polygon[] = [];
  for (let i = 1; i < line.length; i++) {
    const far = (k: number) => Math.hypot(line[k].x, line[k].y) / reach;
    if (far(i - 1) >= EDGE || far(i) < EDGE) continue;
    let end = i;
    while (end + 1 < line.length && far(end) >= EDGE && far(end) < 1.5) end++;
    if (far(end) >= 1) out.push(line.slice(i, end + 1));
  }
  return out;
}

function inSteps(line: Polygon, step: number): Polygon {
  return line.flatMap((to, i) => {
    if (!i) return [to];
    const from = line[i - 1];
    const many = Math.max(1, Math.min(200, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step)));
    return Array.from({ length: many }, (_, k) => {
      const t = (k + 1) / many;
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    });
  });
}

type Road = { road: Polygon; state: WayState };

/**
 * The roads of the plan, and those of the world led in to them: each to the nearest place on a road or at a gate that it
 * can reach without wading through a river.
 */
export function joined(roads: readonly Road[], arrivals: readonly Arrival[], reach: number, gates: Polygon, rivers: readonly Polygon[]): Road[] {
  const inner = roads.map(({ road, state }) => {
    const end = road.findIndex(({ x, y }) => Math.hypot(x, y) > 0.68 * reach);
    return { road: end < 0 ? road : road.slice(0, Math.max(2, end)), state };
  });
  const places = [...gates, ...inner.flatMap(({ road }) => inSteps(road, reach / 12))];
  return [...inner, ...arrivals.map(({ line, state }) => {
    const [from] = line;
    let [least, best] = [Infinity, { x: from.x * 0.4, y: from.y * 0.4 }];
    for (const at of places) {
      const wades = rivers.some((river) => river.some((v, i) => i > 0 && crosses(at, from, river[i - 1], v)));
      const far = Math.hypot(at.x - from.x, at.y - from.y) + (wades ? 2 * reach : 0);
      if (far < least) [least, best] = [far, at];
    }
    return { road: [best, ...line], state };
  })];
}

function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
