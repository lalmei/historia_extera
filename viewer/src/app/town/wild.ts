import type { Overgrowth } from '../features/decay.ts';
import type { WildGround } from '../features/reclaim.ts';
import type { Tree } from './countryside.ts';
import type { Layout } from './layout.ts';
import type { TownState } from './state.ts';
import { distance, isInside, middle, type Point, type Polygon } from './watabou/geometry.ts';
import { riverWidth } from './watabou/plan.ts';

/** What grows over a town and its fields when nobody is left. None of it is drawn while the history lasts. */

/** How close together the plants stand, and how tall the tallest are beside a tree of the plan. */
const PLANTS: Record<WildGround, { apart: number; share: number; size: number } | null> = {
  Wood: { apart: 3.6, share: 0.8, size: 1.5 },
  Marsh: { apart: 5.5, share: 0.35, size: 0.8 },
  Heath: { apart: 4.5, share: 0.45, size: 0.55 },
  Grass: { apart: 7, share: 0.2, size: 0.6 },
  Dune: null,
  Ice: null,
};

/** So many at most, for the small computers. */
const MOST_PLANTS = 900;

/** The colour of the ground when it has grown over, and how much of it lies over the fields at each stage. */
const GROUND: Partial<Record<WildGround, string>> = { Dune: '#dcc48f', Ice: '#eef4f7', Marsh: '#7f9a72', Heath: '#a39a78' };
const COVER: Record<Overgrowth, number> = { 0: 0, 1: 0.4, 2: 0.75, 3: 1 };
const STREETS: Record<Overgrowth, number> = { 0: 1, 1: 0.7, 2: 0.4, 3: 0.15 };
const GROWN: Record<Overgrowth, { size: number; share: number }> = {
  0: { size: 0, share: 0 }, 1: { size: 0.4, share: 0.4 }, 2: { size: 0.7, share: 0.75 }, 3: { size: 1, share: 1 },
};

/** The same number for the same place every time, from 0 to 1. */
function chance(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function fromLine(a: Point, b: Point, v: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(v.x - a.x - t * dx, v.y - a.y - t * dy);
}

const sown = new WeakMap<Layout, Map<WildGround, (Tree & { late: number })[]>>();

/** Where plants come up: on the fields and between the houses first, then on the open land around, never in the water. */
function sow(layout: Layout, becomes: WildGround): (Tree & { late: number })[] {
  const known = sown.get(layout) ?? sown.set(layout, new Map()).get(layout)!;
  const before = known.get(becomes);
  if (before) return before;
  const kind = PLANTS[becomes];
  const all: (Tree & { late: number })[] = [];
  if (kind) {
    const { country, plan } = layout;
    const fields = country.fields.map(({ shape }) => ({ shape, at: middle(shape), far: Math.max(...shape.map((v) => distance(v, middle(shape)))) }));
    const reach = layout.radius * 1.18 + 7;
    const apart = Math.max(kind.apart, (2 * reach) / 60);
    const wet = (v: Point) => country.inSea(v)
      || plan.rivers.some(({ line }) => line.some((b, i) => i > 0 && fromLine(line[i - 1], b, v) < riverWidth / 2 + 0.9));
    const many = Math.ceil((2 * reach) / apart);
    for (let i = 0; i < many * many; i++) {
      if (chance(i, 1) > kind.share) continue;
      const at = {
        x: -reach + ((i % many) + 0.5 + (chance(i, 2) - 0.5) * 0.8) * apart,
        y: -reach + (Math.floor(i / many) + 0.5 + (chance(i, 3) - 0.5) * 0.8) * apart,
      };
      const open = distance(at, layout.heart) < layout.radius
        || fields.some(({ shape, at: heart, far }) => distance(at, heart) < far && isInside(shape, at));
      if (wet(at) || country.woods.some((wooded) => isInside(wooded, at))) continue;
      all.push({ at, size: kind.size * (0.75 + 0.5 * chance(i, 4)), late: open ? chance(i, 5) : 0.75 + 0.25 * chance(i, 5) });
    }
  }
  const every = Math.max(1, all.length / MOST_PLANTS);
  const kept = every === 1 ? all : all.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every));
  known.set(becomes, kept);
  return kept;
}

export interface Overgrown {
  plants: Tree[];
  fields: Polygon[];
  /** How much of the fields is hidden, from 0 to 1. */
  cover: number;
  /** How much of the streets still shows, from 1 to 0. */
  streets: number;
  /** The colour of the new ground. Without one it is that of the country. */
  ground?: string;
}

/** What has grown over the town by then, or null while there is nothing of it to see. */
export function overgrown(layout: Layout, { decay }: TownState): Overgrown | null {
  if (!decay?.fields || !decay.becomes) return null;
  const { size, share } = GROWN[decay.fields];
  return {
    plants: sow(layout, decay.becomes).filter(({ late }) => late < share).map((tree) => ({ at: tree.at, size: tree.size * size })),
    fields: layout.country.fields.map(({ shape }) => shape),
    cover: COVER[decay.fields],
    streets: STREETS[decay.fields],
    ground: GROUND[decay.becomes],
  };
}
