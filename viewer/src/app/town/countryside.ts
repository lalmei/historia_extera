import type { TownFacts } from './facts.ts';
import { Ground, homesFor, type House } from './houses.ts';
import { alleys } from './watabou/blocks.ts';
import {
  add, area, compactness, distance, dot, edges, isInside, middle, norm, point, rotate90, scale, shrink, subtract,
  type Point, type Polygon,
} from './watabou/geometry.ts';
import type { Plan } from './watabou/plan.ts';
import type { Random } from './watabou/random.ts';

export interface Field { shape: Polygon; furrows: [Point, Point][] }

export interface Tree { at: Point; size: number }

export interface Countryside {
  fields: Field[];
  /** Whole pieces of ground under trees. */
  woods: Polygon[];
  /** Single trees and small groves. */
  trees: Tree[];
  piers: [Point, Point][];
  /** The trees one can tell apart at the edge of the woods. */
  canopy: Tree[];
  /** Fruit trees, in rows. */
  orchards: Tree[];
  /** Where land meets sea, from one end to the other. Empty without a sea. */
  shore: Polygon;
  /** On which side of that line the sea is: 1 for its left. */
  seaSide: number;
  inSea: (v: Point) => boolean;
}

/** Everything around the houses. None of it changes with the years. */
export function countryside(facts: TownFacts, plan: Plan, houses: House[], heart: Point, random: Random): Countryside {
  const ground = new Ground();
  for (const house of houses) ground.take(house.shape);
  const built = Math.max(12, ...houses.map((house) => distance(middle(house.shape), heart)));
  const { woods: wooded, arable } = facts.land;
  const share = arable * (facts.trade === 'Farming' ? 1 : facts.trade === 'Other' ? 0.85 : 0.65);

  const fields: Field[] = [];
  const woods: Polygon[] = [];
  const trees: Tree[] = [];
  const orchards: Tree[] = [];
  // So many mouths, so much ploughed land, the nearest first.
  const most = Math.round(8 + Math.min(260, homesFor(facts.peak) * 0.55) * share * 1.4);
  const lived = new Map<number, House[]>();
  for (const house of houses) {
    const there = lived.get(house.ward);
    if (there) there.push(house);
    else lived.set(house.ward, [house]);
  }
  const grove = (at: Point) => {
    const many = random.int(1, 5);
    for (let i = 0; i < many; i++) {
      const tree = { at: point(at.x + (random.float() - 0.5) * 4, at.y + (random.float() - 0.5) * 4), size: 1.05 + random.float() * 0.75 };
      const around = square(tree.at, tree.size * 2);
      if (ground.isFree(around)) trees.push(tree);
    }
  };

  const nearest = plan.wards.map((ward, index) => ({ ward, index, away: distance(middle(ward.shape), heart) }))
    .sort((a, b) => a.away - b.away);
  nearest.forEach(({ ward, index }) => {
    const { block } = ward;
    if (block.length < 3 || ward.kind === 'Castle') return;
    const at = middle(block);
    if (ward.turn !== null) {
      // Yards and gardens behind the houses.
      if (ward.kind === 'Market') return;
      const many = ward.kind === 'Park' ? 9 : ward.walled ? 0 : random.int(1, 6);
      for (let i = 0; i < many; i++) {
        const spot = add(at, scale(subtract(block[random.int(0, block.length)], at), random.float() * 0.7));
        if (isInside(block, spot)) grove(spot);
      }
      return;
    }

    const angle = Math.atan2(at.y - heart.y, at.x - heart.x);
    const sector = wooded[Math.floor(((angle / (2 * Math.PI) + 1) % 1) * 8)];
    const away = distance(at, heart) / built;
    if (!lived.has(index) && away > 1.1 && random.float() < sector * Math.min(1.5, away)) {
      woods.push(ward.shape);
      return;
    }
    if (fields.length < most && random.float() < share && compactness(block) > 0.5) {
      for (const plot of alleys(block, 120, 0.25, 0.3, 0.1, random)) {
        const shape = plot.length > 2 ? shrink(plot, plot.map(() => 0.5)) : [];
        if (shape.length > 2 && area(shape) > 25 && compactness(shape) > 0.4 && ground.isFree(square(middle(shape), 1)) && clear(shape, lived.get(index) ?? [])) {
          if (random.bool(0.13)) orchards.push(...rowsOf(shape, random));
          else fields.push({ shape, furrows: furrows(shape, random) });
        }
      }
    }
    const many = random.int(1, 4 + Math.round(sector * 14));
    for (let i = 0; i < many; i++) grove(add(at, scale(subtract(block[random.int(0, block.length)], at), random.float() * 0.9)));
  });

  const onField = (v: Point) => fields.some(({ shape }) => isInside(shape, v));
  return {
    fields, woods, trees: trees.filter(({ at }) => !onField(at)), piers: piersOf(facts, plan),
    orchards, canopy: canopyOf(woods, heart, built * 2.1 + 14, random, ground), shore: coastOf(plan), seaSide: -1,
    inSea: inSeaOf(plan),
  };
}

export const inSeaOf = (plan: Plan) => (v: Point): boolean => plan.sea.some((shape) => isInside(shape, v));

const square = (at: Point, side: number): Polygon =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => point(at.x + (x * side) / 2, at.y + (y * side) / 2));

function clear(shape: Polygon, houses: House[]): boolean {
  return !houses.some((house) => house.shape.some((v) => isInside(shape, v))
    || shape.some((v) => isInside(house.shape, v)) || isInside(shape, middle(house.shape)));
}

/** Lines across a field, along its longest side most of the time. */
function furrows(shape: Polygon, random: Random): [Point, Point][] {
  const [a, b] = edges(shape).reduce((best, one) => (distance(...one) > distance(...best) ? one : best));
  const u = random.bool(0.75) ? norm(subtract(b, a)) : rotate90(norm(subtract(b, a)));
  const n = rotate90(u);
  const off = shape.map((v) => dot(v, n));
  const lines: [Point, Point][] = [];
  for (let at = Math.min(...off) + 0.9; at < Math.max(...off) - 0.5; at += 1.15) {
    const hits = edges(shape).flatMap(([p, q]) => {
      const [from, to] = [dot(p, n) - at, dot(q, n) - at];
      return from * to < 0 ? [dot(add(p, scale(subtract(q, p), from / (from - to))), u)] : [];
    });
    if (hits.length !== 2) continue;
    const [low, high] = [Math.min(...hits) + 0.5, Math.max(...hits) - 0.5];
    if (high - low > 1) lines.push([add(scale(u, low), scale(n, at)), add(scale(u, high), scale(n, at))]);
  }
  return lines;
}

/** The sides where land meets sea, with the sea on the right hand of the land. */
function shoreOf(plan: Plan): { from: Point; to: Point; kind: string; turn: number | null }[] {
  const wet = new Set(plan.sea.flatMap((shape) => edges(shape).map(([a, b]) => `${a.x},${a.y}/${b.x},${b.y}`)));
  return plan.wards.flatMap((ward) => edges(ward.shape)
    .filter(([a, b]) => wet.has(`${b.x},${b.y}/${a.x},${a.y}`))
    .map(([from, to]) => ({ from, to, kind: ward.kind, turn: ward.turn })));
}

function piersOf(facts: TownFacts, plan: Plan): [Point, Point][] {
  if (facts.trade !== 'Fishing' && facts.trade !== 'Trade') return [];
  const shore = shoreOf(plan).filter(({ turn }) => turn !== null);
  const quays = shore.filter(({ kind }) => kind === 'Harbour');
  return (quays.length ? quays : shore.slice(0, 2)).flatMap(({ from, to }) => {
    const out = scale(rotate90(norm(subtract(to, from))), -1);
    const many = Math.max(1, Math.min(4, Math.floor(distance(from, to) / 8)));
    return Array.from({ length: many }, (_, i): [Point, Point] => {
      const at = add(from, scale(subtract(to, from), (i + 0.5) / many));
      return [at, add(at, scale(out, 5 + (i % 2) * 2))];
    });
  });
}

/** The longest line of shore, joined from the sides of the wards. */
function coastOf(plan: Plan): Polygon {
  const next = new Map(shoreOf(plan).map(({ from, to }) => [from, to]));
  const reached = new Set(next.values());
  let best: Polygon = [];
  for (const start of next.keys()) {
    if (reached.has(start)) continue;
    const line = [start];
    for (let v = next.get(start); v && line.length <= next.size; v = next.get(v)) line.push(v);
    if (line.length > best.length) best = line;
  }
  return best;
}

/** Three rows of trees along the edge of the woods. Further in, one crown hides the next. */
function canopyOf(woods: Polygon[], heart: Point, reach: number, random: Random, ground: Ground): Tree[] {
  const shared = new Set(woods.flatMap((shape) => edges(shape).map(([a, b]) => `${a.x},${a.y}/${b.x},${b.y}`)));
  const trees: Tree[] = [];
  for (const shape of woods) {
    for (const [a, b] of edges(shape)) {
      if (shared.has(`${b.x},${b.y}/${a.x},${a.y}`)) continue;
      const side = subtract(b, a);
      const long = distance(a, b);
      const inward = rotate90(norm(side));
      for (let row = 0; row < 3; row++) {
        for (let at = random.float() * 1.5; at < long; at += 1.9 + random.float() * 0.9) {
          const spot = add(add(a, scale(side, at / long)), scale(inward, row * 1.9 - 0.6 + random.float() * 1.3));
          const size = 1.3 + random.float() * 0.8;
          if (distance(spot, heart) < reach && ground.isFree(square(spot, size * 1.7))) trees.push({ at: spot, size });
        }
      }
    }
  }
  return trees;
}

/** Trees in rows, on the same ground a field would have. */
function rowsOf(shape: Polygon, random: Random): Tree[] {
  const [a, b] = edges(shape).reduce((best, one) => (distance(...one) > distance(...best) ? one : best));
  const u = norm(subtract(b, a));
  const inner = shrink(shape, shape.map(() => 0.9));
  const trees: Tree[] = [];
  for (let y = 1; y < 30; y += 2.5) {
    for (let x = -30; x < 60; x += 2.5) {
      const at = add(a, add(scale(u, x + (random.float() - 0.5) * 0.5), scale(rotate90(u), y + (random.float() - 0.5) * 0.5)));
      if (isInside(inner, at)) trees.push({ at, size: 0.95 + random.float() * 0.2 });
    }
  }
  return trees;
}
