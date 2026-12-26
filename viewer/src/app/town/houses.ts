import type { TownFacts } from './facts.ts';
import {
  add, cross, distance, dot, edges, isInside, length, middle, norm, point, rotate90, scale, subtract, type Point, type Polygon,
} from './watabou/geometry.ts';
import { alleys, mainStreet, regularStreet } from './watabou/blocks.ts';
import type { Front, Plan, Ward, WardKind } from './watabou/plan.ts';
import type { Random } from './watabou/random.ts';

/** One house for so many people, in a hamlet as in a capital. */
export const household = 5;

export const homesFor = (people: number): number => (people <= 0 ? 0 : Math.max(1, Math.round(people / household)));

export interface House {
  shape: Polygon;
  /** Index in `plan.wards`. */
  ward: number;
  /** The ridge of the roof, for a house of four sides. */
  ridge: [Point, Point] | null;
  /** The side of the ward it looks on, or null for a house in a yard. */
  front: Front | null;
}

interface Candidate extends House { cost: number }

/** The ground a house takes, on average, in each kind of ward. */
const footprint: Record<WardKind, number> = {
  Market: 10, Temple: 9, Castle: 0, Craftsmen: 8, Merchants: 10.5, Barracks: 13, Patricians: 15, Slums: 5.5, Park: 11,
  Gate: 7.5, Harbour: 11, Works: 9, Houses: 8, Farm: 8.5,
};

/** Finds what stands near a place without looking at the whole town. */
export class Ground {
  private readonly cells = new Map<string, Polygon[]>();
  private readonly size = 8;

  private *near(shape: Polygon): Generator<string> {
    const [xs, ys] = [shape.map((v) => v.x), shape.map((v) => v.y)];
    for (let x = Math.floor(Math.min(...xs) / this.size); x <= Math.floor(Math.max(...xs) / this.size); x++) {
      for (let y = Math.floor(Math.min(...ys) / this.size); y <= Math.floor(Math.max(...ys) / this.size); y++) yield `${x},${y}`;
    }
  }

  take(shape: Polygon): void {
    for (const cell of this.near(shape)) {
      const there = this.cells.get(cell);
      if (there) there.push(shape);
      else this.cells.set(cell, [shape]);
    }
  }

  /** For convex shapes. */
  isFree(shape: Polygon): boolean {
    for (const cell of this.near(shape)) {
      if (this.cells.get(cell)?.some((other) => overlap(shape, other))) return false;
    }
    return true;
  }
}

function overlap(a: Polygon, b: Polygon): boolean {
  for (const [one, other] of [[a, b], [b, a]]) {
    for (let i = 0; i < one.length; i++) {
      const v = one[i];
      const out = rotate90(subtract(one[(i + 1) % one.length], v));
      const along = (shape: Polygon) => shape.map((corner) => dot(subtract(corner, v), out));
      const [mine, theirs] = [along(one), along(other)];
      if (Math.max(...mine) <= Math.min(...theirs) + 1e-6 || Math.max(...theirs) <= Math.min(...mine) + 1e-6) return false;
    }
  }
  return true;
}

/**
 * The houses of a town at its peak, in the order they were built.
 *
 * Every place where one could stand is found first. The best ones are kept: near the heart, then along the roads.
 */
export function buildHouses(facts: TownFacts, plan: Plan, heart: Point, random: Random): { houses: House[]; temples: Polygon[][] } {
  const wanted = homesFor(facts.peak);
  const ground = new Ground();
  // Nothing is built on a road, even where it turns towards a bridge.
  for (const way of [...plan.streets, ...plan.roads, ...plan.bridges.map(({ from, to }) => [from, to])]) {
    way?.forEach((to, i) => {
      if (i === 0 || distance(way[i - 1], to) < 0.1) return;
      const along = subtract(to, way[i - 1]);
      // In pieces, so that a long road does not claim the ground beside it.
      const many = Math.ceil(length(along) / 8);
      for (let k = 0; k < many; k++) {
        ground.take(box(add(way[i - 1], scale(along, (k + 0.5) / many)), Math.atan2(along.y, along.x), length(along) / many, 1.8));
      }
    });
  }
  const temples = churches(facts, plan, heart, wanted, ground);

  const inner = plan.wards.filter((ward) => ward.turn !== null && ward.kind !== 'Castle');
  const closed = inner.filter((ward) => ward.walled);
  const last = inner.length ? Math.max(...inner.map((ward) => ward.turn!)) : 0;
  // A village is only its roads and lanes. A town fills its heart, and all that its walls enclose.
  const isDense = (ward: Ward) => ward.kind !== 'Market' && ward.kind !== 'Park' && ward.kind !== 'Temple'
    && ward.turn !== null && (ward.walled || (wanted > 300 && ward.turn < last * (wanted > 1000 ? 0.85 : 0.6)));

  const lots = (stretch: number) => plan.wards.map((ward, index) => (isDense(ward) && ward.block.length > 2
    ? alleys(ward.block, footprint[ward.kind] * stretch * 1.25, 0.45, 0.45, 0.03, random)
      .flatMap((lot) => {
        const shape = squared(lot);
        return shape && ground.isFree(shape) ? [{ shape, index }] : [];
      })
    : []));
  // Houses inside the walls grow a little when there are fewer of them than the ground can hold.
  let dense = lots(1);
  const room = dense.reduce((sum, ward) => sum + ward.length, 0);
  if (closed.length && room > wanted * 0.92) dense = lots(Math.min(1.7, room / (wanted * 0.92)));

  const edge = Math.max(1, ...closed.flatMap((ward) => ward.shape.map((v) => distance(v, heart))));
  const farmhouses: Candidate[] = [];
  const candidates: Candidate[] = [];
  const put = (shape: Polygon, ward: number, front: Front | null, factor: number, extra = 0) => {
    const { walled } = plan.wards[ward];
    const away = distance(middle(shape), heart);
    const cost = (walled ? away * 0.55 : closed.length ? edge * 0.42 + away * factor : away * factor)
      * (0.88 + random.float() * 0.24) + extra;
    candidates.push({ shape, ward, front, cost, ridge: ridgeOf(shape) });
  };

  for (const { shape, index } of dense.flat()) {
    ground.take(shape);
    put(shape, index, frontOf(plan.wards[index], shape), 0.8);
  }
  plan.wards.forEach((ward, index) => {
    if (ward.kind === 'Castle' || isDense(ward) || (ward.kind === 'Market' && ward.turn === 0)) return;
    for (const front of ward.fronts) {
      for (const shape of row(ward, front, ground, random)) put(shape, index, front, front.main ? 0.62 : 1);
    }
  });

  // A few live out among their fields.
  const out = plan.wards.map((ward, index) => ({ ward, index })).filter(({ ward }) => ward.turn === null && ward.block.length > 2);
  candidates.sort((a, b) => a.cost - b.cost);
  const close = candidates.slice(0, wanted).map(({ shape }) => distance(middle(shape), heart)).sort((a, b) => a - b);
  const far = Math.max(16, close[Math.floor(close.length * 0.9)] ?? 0) * 1.5;
  const lonely = Math.min(Math.round(wanted * 0.05) + (wanted > 12 ? 1 : 0), out.length);
  for (let i = 0; i < lonely * 30 && farmhouses.length < lonely; i++) {
    const { ward, index } = out[random.int(0, out.length)];
    const centre = middle(ward.block);
    const corner = ward.block[random.int(0, ward.block.length)];
    const at = add(centre, scale(subtract(corner, centre), 0.3 + random.float() * 0.45));
    const shape = box(at, random.float() * Math.PI, 3.4 + random.float(), 2.3 + random.float() * 0.5);
    if (distance(at, heart) > far || !shape.every((v) => isInside(ward.block, v)) || !ground.isFree(shape)) continue;
    ground.take(shape);
    farmhouses.push({ shape, ward: index, front: null, cost: 0, ridge: ridgeOf(shape) });
  }

  const houses: House[] = candidates.slice(0, Math.max(0, wanted - farmhouses.length));
  farmhouses.forEach((house, i) =>
    houses.splice(Math.round(houses.length * (0.15 + (0.8 * (i + random.float())) / farmhouses.length)), 0, house));
  return { houses, temples };
}

/** How far from square a corner of a house may be, as a cosine. */
const askew = Math.cos((78 * Math.PI) / 180);

const cosineAt = (shape: Polygon, i: number) => {
  const n = shape.length;
  return dot(norm(subtract(shape[(i + n - 1) % n], shape[i])), norm(subtract(shape[(i + 1) % n], shape[i])));
};

/** Four walls that meet nearly square. Nobody builds a house with a point. */
export const isSquare = (shape: Polygon): boolean =>
  shape.length === 4 && shape.every((_, i) => Math.abs(cosineAt(shape, i)) <= askew + 1e-6);

/**
 * The house on a plot: the plot itself when it is square, or the largest rectangle that stands against one of its
 * sides. The rest is yard. Null when no useful house fits.
 */
export function squared(plot: Polygon, narrow = 1.25): Polygon | null {
  const isGood = (shape: Polygon) => Math.min(distance(shape[0], shape[1]), distance(shape[1], shape[2])) >= narrow
    && Math.min(distance(shape[2], shape[3]), distance(shape[3], shape[0])) >= narrow;
  if (isSquare(plot)) return isGood(plot) ? plot : null;

  let best: Polygon | null = null;
  let most = 0;
  for (const [a, b] of edges(plot)) {
    if (distance(a, b) < narrow) continue;
    const u = norm(subtract(b, a));
    const inward = rotate90(u);
    const into = plot.map((v) => (v.x - a.x) * inward.x + (v.y - a.y) * inward.y);
    const along = plot.map((v) => (v.x - a.x) * u.x + (v.y - a.y) * u.y);
    const deepest = Math.max(...into);
    // How far the plot reaches along this side, at some depth.
    const reach = (depth: number): [number, number] | null => {
      let [low, high, hits] = [Infinity, -Infinity, 0];
      for (let i = 0; i < plot.length; i++) {
        const j = i + 1 === plot.length ? 0 : i + 1;
        const [from, to] = [into[i] - depth, into[j] - depth];
        if (from * to >= 0) continue;
        const at = along[i] + ((along[j] - along[i]) * from) / (from - to);
        [low, high] = [Math.min(low, at), Math.max(high, at)];
        hits++;
      }
      return hits === 2 ? [low, high] : null;
    };
    const front = reach(deepest * 0.01);
    if (!front) continue;
    for (let i = 3; i < 20; i++) {
      const depth = (deepest * i) / 20;
      const back = reach(depth);
      if (!back) continue;
      const [from, to] = [Math.max(front[0], back[0]), Math.min(front[1], back[1])];
      if ((to - from) * depth <= most) continue;
      const corner = (x: number, y: number) => add(a, add(scale(u, x), scale(inward, y)));
      const shape = [corner(from, deepest * 0.01), corner(to, deepest * 0.01), corner(to, depth), corner(from, depth)];
      if (to - from < narrow || !isGood(shape)) continue;
      most = (to - from) * depth;
      best = shape;
    }
  }
  return best;
}

/** The keep of a castle: two wings that meet square. */
export function keepOn(block: Polygon): Polygon[] {
  const ground = squared(block, 2);
  if (!ground) return [];
  const at = (x: number, y: number) => {
    const near = add(ground[0], scale(subtract(ground[1], ground[0]), x));
    return add(near, scale(subtract(ground[3], ground[0]), y));
  };
  const wing = (x1: number, y1: number, x2: number, y2: number) => [at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)];
  return [wing(0.04, 0.08, 0.96, 0.52), wing(0.04, 0.08, 0.44, 0.94)];
}

/** Houses side by side along a street, with a gap now and then. */
function row(ward: Ward, front: Front, ground: Ground, random: Random): Polygon[] {
  const side = subtract(front.to, front.from);
  const long = length(side);
  const u = norm(side);
  const inward = rotate90(u);
  const set = (front.main ? mainStreet : regularStreet) / 2 + 0.25;
  const typical = Math.sqrt(footprint[ward.kind]);
  const built: Polygon[] = [];

  let at = 0.6 + random.float();
  while (at < long - 1.5) {
    const wide = typical * (0.8 + random.float() * 0.55);
    const deep = typical * (0.75 + random.float() * 0.5);
    const back = set + random.float() ** 3 * 1.1;
    const from = add(front.from, add(scale(u, at), scale(inward, back)));
    const corner = (along: number, into: number) => add(from, add(scale(u, along), scale(inward, into)));
    const shape = [corner(0, 0), corner(wide, 0), corner(wide, deep), corner(0, deep)];
    if (shape.every((v) => isInside(ward.block, v) || isInside(ward.shape, v) && nearLine(front, v, set + 0.5)) && ground.isFree(shape)) {
      ground.take(shape);
      built.push(shape);
      at += wide + (random.bool(front.main ? 0.1 : 0.2) ? 1 + random.float() * 3 : 0.06);
    } else {
      at += 0.9;
    }
  }
  return built;
}

const nearLine = ({ from, to }: Front, v: Point, least: number) =>
  Math.abs(cross(norm(subtract(to, from)), subtract(v, from))) < least;

function frontOf(ward: Ward, shape: Polygon): Front | null {
  const at = middle(shape);
  return ward.fronts.find((front) => nearLine(front, at, 4)) ?? null;
}

/** A church with its transept, or a chapel in a small place. The plot around it stays open. */
function churches(facts: TownFacts, plan: Plan, heart: Point, homes: number, ground: Ground): Polygon[][] {
  if (facts.temples.length === 0) return [];
  const wards = plan.wards.filter((ward) => ward.kind === 'Temple')
    .sort((a, b) => distance(middle(a.shape), heart) - distance(middle(b.shape), heart));
  return wards.flatMap((ward, i) => {
    const plot = ward.block.length > 2 ? squared(ward.block, 2) : null;
    if (!plot) return [];
    // As large as the town deserves and the plot allows, along its longer side.
    const [w, h] = [subtract(plot[1], plot[0]), subtract(plot[3], plot[0])];
    const [long, short] = length(w) >= length(h) ? [w, h] : [h, w];
    const angle = Math.atan2(long.y, long.x);
    const deep = homes < 120 ? 0.42 : 0.78;
    const wanted = Math.min(15, Math.max(4.6, Math.sqrt(homes) * 0.42)) * (i === 0 ? 1 : 0.75);
    const at = middle(plot);
    let size = Math.min(wanted, (length(long) - 0.8) * 0.94, ((length(short) - 0.8) * 0.94) / deep);
    while (size > 2 && !ground.isFree(box(at, angle, size, size * deep))) size *= 0.9;
    const nave = box(at, angle, size, size * 0.4);
    const across = box(add(at, scale(norm(long), size * 0.14)), angle, size * 0.3, size * 0.78);
    ground.take(box(at, angle, size + 1.4, size * deep + 1.4));
    return [homes < 120 ? [nave] : [nave, across]];
  });
}

export function box(at: Point, angle: number, wide: number, deep: number): Polygon {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const [x, y] = [(sx * wide) / 2, (sy * deep) / 2];
    return point(at.x + x * cos - y * sin, at.y + x * sin + y * cos);
  });
}

function ridgeOf(shape: Polygon): [Point, Point] | null {
  if (shape.length !== 4) return null;
  const mid = (i: number) => scale(add(shape[i], shape[(i + 1) % 4]), 0.5);
  return distance(shape[0], shape[1]) > distance(shape[1], shape[2]) ? [mid(1), mid(3)] : [mid(0), mid(2)];
}
