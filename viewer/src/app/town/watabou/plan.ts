// SPDX-License-Identifier: GPL-3.0-only
// Ported from TownGeneratorOS by Oleg Dolya (watabou), https://github.com/watabou/TownGeneratorOS,
// commit 7fbc87a, GPL-3.0: see LICENSE in this folder. Changed for Historia Extera in 2026:
// written in TypeScript; walls, citadel, market, temples, trades and gates come from the caller instead of a coin
// toss; walls can leave suburbs outside; sea, rivers and bridges are new; failures are reported, not retried here;
// houses are left to the caller, which knows how many people live here.

import { alley, mainStreet, regularStreet } from './blocks.ts';
import {
  add, area, between, borders, buffer, centroid, compactness, cornerDistance, cross, distance, distanceToLine, dot,
  edges, findEdge, isConvex, isInside, least, length, middle, moveTo, next, norm, perimeter, point, previous, rectangle, rotate90, scale,
  shrink, smoothCorner, subtract, weights, type Point, type Polygon,
} from './geometry.ts';
import { randomFrom, type Random } from './random.ts';
import { cells, relax } from './voronoi.ts';

export type WardKind =
  | 'Market' | 'Temple' | 'Castle' | 'Craftsmen' | 'Merchants' | 'Barracks' | 'Patricians' | 'Slums' | 'Park' | 'Gate'
  | 'Harbour' | 'Works' | 'Houses' | 'Farm';

/** One side of a ward that houses can look on. */
export interface Front { from: Point; to: Point; main: boolean }

export type Trade = 'Farming' | 'Fishing' | 'Mining' | 'Crafts' | 'Trade' | 'Military' | 'Other';

/** Directions are angles in radians on a map with y down: 0 is east, a quarter turn is south. */
export interface Water {
  sea?: number;
  /** A river comes from one side and leaves by another, passing the centre on the side `near`. */
  river?: { from: number; to: number; near: number };
  /** Where a second river comes from, before it joins the first. */
  joined?: number;
}

export interface PlanInput {
  seed: number;
  wards: number;
  /** How many wards the walls went round, or null for a town that never had any. */
  walled: number | null;
  citadel: boolean;
  market: boolean;
  temples: number;
  trade: Trade;
  /** The direction of every road out. */
  ways: number[];
  /** A gate may look the wrong way when no better one is left. */
  loose?: boolean;
  /** A road may be missing when the ground leaves no room for one. */
  roadless?: boolean;
  water: Water;
}

export interface Ward {
  kind: WardKind;
  shape: Polygon;
  /** Its turn in the growth of the town, from 0. Null for the countryside. */
  turn: number | null;
  /** True when the ward is there for the town's trade, so it was plain houses before. */
  forTrade: boolean;
  /** Inside the walls. */
  walled: boolean;
  /** What is left of the ward without its streets, its quays and the foot of the wall. */
  block: Polygon;
  fronts: Front[];
}

export interface Wall { shape: Polygon; stands: boolean[]; gates: Point[]; towers: Point[] }

export interface Plan {
  radius: number;
  wards: Ward[];
  wall: Wall | null;
  castle: Wall | null;
  /** The first ones start at the gates of the wall, in the same order, the last one at the citadel. */
  streets: Polygon[];
  /** For each entry of `ways`, which gate it leaves by. */
  gateOf: number[];
  /** One for each entry of `ways`: the road outside, or null when the ground left no room for one. */
  roads: (Polygon | null)[];
  sea: Polygon[];
  rivers: { line: Polygon; widens: boolean }[];
  /** From one bank to the other. A street that crosses has both points. */
  bridges: { from: Point; to: Point }[];
}

export const riverWidth = 5;
const quay = 1.6;
/** From the middle of a river to a wall beside it. */
const bank = riverWidth / 2 + 1.4;
/** From the middle of a river to the end of a bridge. */
const landing = riverWidth / 2 + 1.2;

interface Patch {
  shape: Polygon;
  sea: boolean;
  /** Inside the walls, or anywhere in the town when it has none. */
  core: boolean;
  city: boolean;
  ward: Ward | null;
}

class NoPlan extends Error {}

/** Throws when this seed gives a shape no town can have. The caller tries another. */
export function plan(input: PlanInput): Plan {
  return new Town(input).result();
}

class Town {
  readonly input: PlanInput;
  readonly random: Random;
  patches: Patch[] = [];
  /** In the order the town grew. The citadel is not one of them. */
  inner: Patch[] = [];
  citadel: Patch | null = null;
  plaza: Patch | null = null;
  centre: Point = point(0, 0);
  border: Wall = { shape: [], stands: [], gates: [], towers: [] };
  castle: Wall | null = null;
  streets: Polygon[] = [];
  roads: (Polygon | null)[] = [];
  arteries: Polygon[] = [];
  rivers: { line: Polygon; widens: boolean }[] = [];
  gateOf: number[] = [];

  constructor(input: PlanInput) {
    this.input = input;
    this.random = randomFrom(input.seed);
    this.lay();
    this.settle();
    this.joinCorners();
    this.wearCoast();
    this.flow();
    this.wallIn();
    this.pave();
    this.assign();
  }

  result(): Plan {
    const { input, border, castle, rivers } = this;
    const { streets, roads, bridges } = this.span();
    let radius = 0;
    for (const patch of this.patches) if (patch.city) for (const v of patch.shape) radius = Math.max(radius, length(v));
    return {
      radius,
      wards: this.patches.flatMap((patch) => patch.ward ?? []),
      wall: input.walled === null ? null : this.ashore(border),
      castle: castle && this.ashore(castle),
      streets,
      gateOf: this.gateOf,
      roads,
      sea: this.patches.filter((patch) => patch.sea).map((patch) => patch.shape),
      rivers,
      bridges,
    };
  }

  /** The cells of the ground, and which of them lie in the sea. */
  private lay(): void {
    const { random, input: { wards, water } } = this;
    const turn = random.float() * 2 * Math.PI;
    let points = Array.from({ length: wards * 4 + 40 }, (_, i) => {
      const angle = turn + Math.sqrt(i) * 5;
      const radius = i === 0 ? 0 : 10 + i * (2 + random.float());
      return point(Math.cos(angle) * radius, Math.sin(angle) * radius);
    });
    for (let i = 0; i < 3; i++) points = relax(points, [points[0], points[1], points[2], points[wards]]);
    points.sort((a, b) => length(a) - length(b));

    const shore = Math.max(16, (10 + wards * 2.5) * 0.45);
    const out = water.sea === undefined ? null : point(Math.cos(water.sea), Math.sin(water.sea));
    this.patches = cells(points).map(({ shape }) => ({
      shape, core: false, city: false, ward: null, sea: out !== null && dot(middle(shape), out) > shore,
    }));
  }

  /** Which cells the town takes, nearest first, each next to one it already has. */
  private settle(): void {
    const { wards, walled, citadel } = this.input;
    const taken: Patch[] = [];
    const wanted = wards + (citadel ? 1 : 0);
    const land = this.patches.filter((patch) => !patch.sea);
    while (taken.length < wanted) {
      const found = land.find((patch) => !taken.includes(patch)
        && (taken.length === 0 || taken.some((other) => borders(patch.shape, other.shape))));
      if (!found) throw new NoPlan('Not enough land');
      taken.push(found);
    }

    const walls = Math.min(wards, walled ?? wards);
    if (citadel) [this.citadel] = taken.splice(walls, 1);
    this.inner = taken;
    taken.forEach((patch, i) => {
      patch.city = true;
      patch.core = i < walls;
    });
    if (this.citadel) this.citadel.city = true;
    if (this.input.market) this.plaza = taken[0];
  }

  /** Joins corners that are too close for a street to turn. */
  private joinCorners(): void {
    for (const patch of [...this.inner, ...(this.citadel ? [this.citadel] : [])]) {
      for (let i = 0; i < patch.shape.length; i++) {
        const a = patch.shape[i];
        const b = patch.shape[(i + 1) % patch.shape.length];
        if (a !== b && distance(a, b) < 8) this.merge(a, b);
      }
    }
    if (this.patches.some((patch) => patch.shape.length < 3)) throw new NoPlan('A ward was lost');
    this.centre = least(this.inner[0].shape, length);
  }

  private merge(a: Point, b: Point): void {
    moveTo(a, between(a, b));
    for (const patch of this.at(b)) {
      patch.shape = patch.shape.map((v) => (v === b ? a : v)).filter((v, i, all) => all.indexOf(v) === i);
    }
  }

  private at(corner: Point): Patch[] {
    return this.patches.filter((patch) => patch.shape.includes(corner));
  }

  /** Takes the corners off the coast, which follows the edges of the wards. */
  private wearCoast(): void {
    const sea = this.patches.filter((patch) => patch.sea);
    const land = this.patches.filter((patch) => !patch.sea);
    const beside = new Map<Point, Point[]>();
    for (const { shape } of sea) {
      for (const [a, b] of edges(shape)) {
        if (!land.some((patch) => findEdge(patch.shape, b, a) !== -1)) continue;
        beside.set(a, [...(beside.get(a) ?? []), b]);
        beside.set(b, [...(beside.get(b) ?? []), a]);
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const worn = [...beside].flatMap(([v, near]) => (near.length === 2 ? [[v, smoothOf(near[0], v, near[1], 2)]] : []));
      for (const [v, to] of worn) moveTo(v, to);
    }
  }

  // --- Water ------------------------------------------------------------------------------------

  /** Rivers run between wards, so that no house has to be cut by one. */
  private flow(): void {
    const { river, joined, sea } = this.input.water;
    if (!river) return;

    const reach = 10 + this.input.wards * 2.5;
    const kept = new Set([...(this.input.wards > 1 ? this.inner[0].shape : []), ...(this.citadel?.shape ?? [])]);
    const land = this.patches.filter((patch) => !patch.sea);
    const links = network(land, (a, b) => (kept.has(a) || kept.has(b) ? null : distance(a, b)));
    const ground = [...links.keys()].filter((v) => !kept.has(v));
    const toward = (angle: number, far: number) =>
      least(ground, (v) => distance(v, point(Math.cos(angle) * far, Math.sin(angle) * far)));
    const shore = new Set(this.patches.filter((patch) => patch.sea).flatMap((patch) => patch.shape));

    const bend = toward(river.near, Math.max(14, reach * 0.5));
    const mouth = sea === undefined
      ? toward(river.to, reach * 4)
      : least(ground.filter((v) => shore.has(v)), (v) => distance(v, bend));
    const first = shortest(links, toward(river.from, reach * 4), bend);
    const last = shortest(links, bend, mouth, new Set(first?.slice(0, -1)));
    if (!first || !last) throw new NoPlan('No room for the river');
    let line = [...first, ...last.slice(1)];
    if (sea !== undefined) line = line.slice(0, line.findIndex((v) => shore.has(v)) + 1);
    // It would rise on the beach itself.
    if (line.length < 2) throw new NoPlan('No course for the river');
    this.rivers.push({ line, widens: sea !== undefined });

    if (joined !== undefined) {
      const source = toward(joined, reach * 4);
      const meets = least(line.slice(2, -2).filter((v) => length(v) < reach * 1.5), (v) => distance(v, source));
      const second = meets && shortest(links, source, meets, new Set(line.filter((v) => v !== meets)));
      if (!second) throw new NoPlan('No room for the second river');
      this.rivers.push({ line: second, widens: false });
    }

    for (const each of this.rivers) this.narrow(each.line);
    for (const each of this.rivers) {
      const smooth = each.line.map((v, i) =>
        (i === 0 || i === each.line.length - 1 ? v : smoothOf(each.line[i - 1], v, each.line[i + 1], 2)));
      each.line.forEach((v, i) => moveTo(v, smooth[i]));
    }
  }

  /**
   * Makes places to cross. Three wards meet at a corner, so a street that reaches a river has nowhere to go on the
   * far bank. Where one street comes from each side to neighbouring corners, the two corners become one.
   */
  private narrow(line: Polygon): void {
    const water = new Set(this.rivers.flatMap((river) => river.line));
    for (let i = 1; i < line.length - 2; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const sideOf = (corner: Point) => {
        const banks = this.at(corner).flatMap(({ shape }) => [next(shape, corner), previous(shape, corner)]);
        const way = banks.find((v) => !water.has(v));
        return way ? Math.sign(cross(subtract(b, a), subtract(way, corner))) : 0;
      };
      if (sideOf(a) * sideOf(b) >= 0) continue;
      const beside = this.patches.filter(({ shape }) => findEdge(shape, a, b) !== -1 || findEdge(shape, b, a) !== -1);
      if (beside.some(({ shape }) => shape.length < 5) || this.citadel?.shape.includes(b)) continue;
      this.merge(a, b);
      line.splice(i + 1, 1);
    }
  }

  private isRiver(a: Point, b: Point): boolean {
    return this.rivers.some(({ line }) => {
      const i = line.indexOf(a);
      return i !== -1 && (line[i + 1] === b || line[i - 1] === b);
    });
  }

  /**
   * The streets as they are walked. Wards meet in the middle of a river, so the network does too. A street that
   * crosses there goes straight over the water, from bank to bank. One that only passes stays on its own bank.
   */
  private span(): { streets: Polygon[]; roads: (Polygon | null)[]; bridges: Plan['bridges'] } {
    const banks = new Map<Point, { left: Point; right: Point; over: Point }>();
    for (const { line } of this.rivers) {
      line.forEach((v, i) => {
        if (i === 0 || i === line.length - 1 || banks.has(v)) return;
        const over = norm(rotate90(subtract(line[i + 1], line[i - 1])));
        banks.set(v, { over, left: add(v, scale(over, landing)), right: subtract(v, scale(over, landing)) });
      });
    }
    // By the sea, a street keeps to the land.
    const sea = this.patches.filter((patch) => patch.sea);
    const inland = (v: Point): Point => {
      const beside = sea.filter(({ shape }) => shape.includes(v));
      if (beside.length === 0) return v;
      const away = beside.map(({ shape }) => {
        const [a, b] = [norm(subtract(previous(shape, v), v)), norm(subtract(next(shape, v), v))];
        return norm(add(a, b));
      }).reduce(add);
      const land = this.at(v).filter((patch) => !patch.sea).map(({ shape }) => norm(subtract(middle(shape), v))).reduce(add, point(0, 0));
      return add(v, norm(length(land) > 0.2 ? land : scale(away, -1), 2.6));
    };
    const moved = new Map<Point, Point>();
    const sides = new Map<Point, Set<number>>();
    const walk = (line: Polygon): Polygon => line.flatMap((v, i) => {
      const bank = banks.get(v);
      if (!bank) {
        if (!moved.has(v)) moved.set(v, inland(v));
        return [moved.get(v)!];
      }
      const sideOf = (to: Point | undefined) => (to ? Math.sign(dot(bank.over, subtract(to, v))) || 1 : 0);
      const [from, to] = [sideOf(line[i - 1]) || sideOf(line[i + 1]), sideOf(line[i + 1]) || sideOf(line[i - 1])];
      sides.set(v, (sides.get(v) ?? new Set()).add(from).add(to));
      const at = (side: number) => (side > 0 ? bank.left : bank.right);
      return from === to ? [at(from)] : [at(from), at(to)];
    });
    const streets = this.streets.map(walk);
    const roads = this.roads.map((road) => road && walk(road));
    const bridges = [...sides].flatMap(([v, both]) =>
      (both.size === 2 ? [{ from: banks.get(v)!.left, to: banks.get(v)!.right }] : []));
    return { streets, roads, bridges };
  }

  // --- Walls ------------------------------------------------------------------------------------

  private wallIn(): void {
    const core = this.inner.filter((patch) => patch.core);
    const reserved = this.citadel?.shape ?? [];
    const walls = this.input.walled !== null;
    this.border = this.wallAround(core, reserved, walls, this.input.ways);

    const radius = Math.max(...this.inner.flatMap((patch) => patch.shape.map(length)));
    this.patches = this.patches.filter((patch) => cornerDistance(patch.shape, this.centre) < radius * 2.6);

    if (this.citadel) {
      const shape = this.citadel.shape;
      if (compactness(shape) < 0.72) throw new NoPlan('The citadel is too thin');
      // Its gate looks into the town, never out of it.
      const outward = shape.filter((v) => this.at(v).some((patch) => patch !== this.citadel && !patch.core));
      this.castle = this.wallAround([this.citadel], outward, true, null);
    }
  }

  /** Walls stand on the bank and not in the river they follow. */
  private ashore(wall: Wall): Wall {
    const { shape } = wall;
    const wet = edges(shape).map(([a, b]) => this.isRiver(a, b));
    const moved = new Map(shape.map((v, i) => {
      const [before, after] = [(i + shape.length - 1) % shape.length, (i + 1) % shape.length];
      if (!wet[i] && !wet[before]) return [v, v];
      const inward = norm(rotate90(subtract(wet[i] ? shape[after] : v, wet[before] ? shape[before] : v)), bank);
      return [v, add(v, inward)];
    }));
    return { ...wall, shape: shape.map((v) => moved.get(v)!), towers: wall.towers.map((v) => moved.get(v)!), gates: wall.gates.map((v) => moved.get(v)!) };
  }

  private wallAround(patches: Patch[], reserved: Polygon, walls: boolean, ways: number[] | null): Wall {
    let shape = patches[0].shape;
    if (patches.length > 1) {
      shape = outline(patches);
      if (walls) {
        const f = Math.min(1, 40 / patches.length);
        const smooth = shape.map((v) => (reserved.includes(v) ? v : smoothCorner(shape, v, f)));
        shape.forEach((v, i) => moveTo(v, smooth[i]));
      }
    }

    const sea = this.patches.filter((patch) => patch.sea);
    const stands = edges(shape).map(([a, b]) => !sea.some((patch) => findEdge(patch.shape, b, a) !== -1));
    const wet = new Set([...sea.flatMap((patch) => patch.shape), ...this.rivers.flatMap(({ line }) => line)]);
    let entrances = shape.filter((v) => !reserved.includes(v) && !wet.has(v)
      && (patches.length === 1 || patches.filter((patch) => patch.shape.includes(v)).length > 1));
    if (entrances.length === 0) throw new NoPlan('No way in');

    const gates: Point[] = [];
    const angleOf = (v: Point) => Math.atan2(v.y - this.centre.y, v.x - this.centre.x);
    if (ways === null || ways.length === 0) {
      const gate = entrances[this.random.int(0, entrances.length)];
      gates.push(gate);
    } else {
      // The straightest way first, so that two roads do not fight over a gate that suits only one.
      for (const way of ways) {
        const gate = entrances.length ? least(entrances, (v) => apart(angleOf(v), way)) : null;
        if (gate && apart(angleOf(gate), way) < Math.PI / 3) {
          gates.push(gate);
          // No two gates side by side.
          const i = shape.indexOf(gate);
          const near = [shape[(i + 1) % shape.length], shape[(i + shape.length - 1) % shape.length], gate];
          entrances = entrances.filter((v) => !near.includes(v));
        }
      }
      if (gates.length === 0) throw new NoPlan('No gate on the right side');
      const nearest = ways.map((way) => least(gates, (v) => apart(angleOf(v), way)));
      if (!this.input.loose && nearest.some((gate, i) => apart(angleOf(gate), ways[i]) > Math.PI / 2)) throw new NoPlan('A road has no gate');
      this.gateOf = nearest.map((gate) => gates.indexOf(gate));
    }

    for (const gate of gates) this.openWay(gate, shape, patches, reserved);
    if (walls) for (const gate of gates) moveTo(gate, smoothCorner(shape, gate));

    const towers = walls
      ? shape.filter((v, i) => !gates.includes(v) && (stands[i] || stands[(i + shape.length - 1) % shape.length]))
      : [];
    return { shape, stands, gates, towers };
  }

  /** Splits the ground outside a gate when no path leads away from it. */
  private openWay(gate: Point, shape: Polygon, patches: Patch[], reserved: Polygon): void {
    const outside = this.at(gate).filter((patch) => !patches.includes(patch));
    if (outside.length !== 1 || outside[0] === this.citadel || outside[0].sea || outside[0].shape.length <= 3) return;

    const [outer] = outside;
    const wall = subtract(next(shape, gate), previous(shape, gate));
    const out = point(wall.y, -wall.x);
    const far = least(outer.shape, (v) => {
      if (v === gate || shape.includes(v) || reserved.includes(v)) return Infinity;
      const way = subtract(v, gate);
      return -dot(way, out) / length(way);
    });
    let [from, to] = [outer.shape.indexOf(gate), outer.shape.indexOf(far)];
    if (from > to) [from, to] = [to, from];
    if (to - from < 2 || (from === 0 && to === outer.shape.length - 1)) return;
    const halves = [outer.shape.slice(from, to + 1), [...outer.shape.slice(to), ...outer.shape.slice(0, from + 1)]];
    outer.shape = halves[0];
    const other: Patch = { ...outer, shape: halves[1] };
    this.patches.push(other);
    if (outer.city) this.inner.splice(this.inner.indexOf(outer) + 1, 0, other);
  }

  // --- Streets ----------------------------------------------------------------------------------

  private pave(): void {
    const { border, castle, plaza, citadel } = this;
    const gates = [...border.gates, ...(castle?.gates ?? [])];
    const blocked = new Set([
      ...(citadel?.shape ?? []), ...(this.input.walled === null ? [] : border.shape),
    ].filter((v) => !gates.includes(v)));
    const shore = new Set(this.patches.filter((patch) => patch.sea).flatMap((patch) => patch.shape));
    // None crosses where two rivers meet or where one begins.
    const wet = new Set(this.rivers.flatMap(({ line }) => line));
    for (const { line } of this.rivers) for (const v of [line[0], line[line.length - 1]]) blocked.add(v);
    const cost = (a: Point, b: Point) => (blocked.has(a) || blocked.has(b) || this.isRiver(a, b)
      ? null
      : distance(a, b) * (shore.has(a) || shore.has(b) ? 2.5 : wet.has(a) || wet.has(b) ? 1.6 : 1));

    const inside = network(this.patches.filter((patch) => patch.core), cost);
    for (const gate of gates) {
      const end = plaza ? least(plaza.shape, (v) => distance(v, gate)) : this.centre;
      const street = shortest(inside, gate, end);
      if (!street) throw new NoPlan('A gate leads nowhere');
      this.streets.push(street);
    }

    const outside = network(this.patches.filter((patch) => !patch.core && !patch.sea && patch !== citadel), cost);
    const radius = Math.max(...this.inner.flatMap((patch) => patch.shape.map(length)));
    this.roads = this.input.ways.map((way, i) => {
      const far = scale(point(Math.cos(way), Math.sin(way)), radius * 1.9);
      const land = [...outside.keys()].filter((v) => !blocked.has(v) && !wet.has(v) && !shore.has(v) && outside.get(v)!.size > 0);
      if (land.length === 0) return null;
      const road = shortest(outside, border.gates[this.gateOf[i]], least(land, (v) => distance(v, far)));
      if (!road && !this.input.roadless) throw new NoPlan('A road leads nowhere');
      return road && this.leave(road, radius);
    });

    this.arteries = arteries([...this.streets, ...this.roads.flatMap((road) => (road ? [road] : []))], plaza?.shape);
    for (const way of this.arteries) {
      const smooth = way.map((v, i) =>
        (i === 0 || i === way.length - 1 ? v : smoothOf(way[i - 1], v, way[i + 1], 3)));
      way.forEach((v, i) => moveTo(v, smooth[i]));
    }
  }

  /** Carries a road on past the last ward, as long as it stays dry. */
  private leave(road: Polygon, radius: number): Polygon {
    if (road.length < 2) return road;
    const last = road[road.length - 1];
    const u = norm(last);
    const water = [...this.patches.filter((patch) => patch.sea).map((patch) => patch.shape)];
    const river = this.rivers.flatMap(({ line }) => line);
    let far = 0;
    for (let step = 4; step <= radius * 1.6; step += 4) {
      const at = add(last, scale(u, step));
      if (water.some((shape) => isInside(shape, at)) || river.some((v) => distance(v, at) < 14)) break;
      far = step;
    }
    return far > 0 ? [...road, add(last, scale(u, far))] : road;
  }

  // --- Wards ------------------------------------------------------------------------------------

  private assign(): void {
    const { random, input } = this;
    const free = new Set(this.inner);
    const give = (patch: Patch, kind: WardKind, forTrade = false) => {
      patch.ward = this.ward(patch, kind, this.inner.indexOf(patch), forTrade);
      free.delete(patch);
    };
    const best = (measure: (patch: Patch) => number) => (free.size ? least([...free], measure) : null);

    if (this.plaza) give(this.plaza, 'Market');
    const heart = this.plaza ? middle(this.plaza.shape) : this.centre;
    const near = (patch: Patch) => cornerDistance(patch.shape, heart);
    const byPlaza = (patch: Patch) => this.plaza !== null && borders(patch.shape, this.plaza.shape);

    for (let i = 0; i < input.temples && free.size > 1; i++) {
      give(best((patch) => (byPlaza(patch) ? -1 / area(patch.shape) : near(patch) * area(patch.shape)))!, 'Temple');
    }

    const shore = new Set([...this.patches.filter((patch) => patch.sea).flatMap((patch) => patch.shape),
      ...this.rivers.flatMap(({ line }) => line)]);
    if (input.trade === 'Fishing' || (input.trade === 'Trade' && input.water.sea !== undefined)) {
      for (let i = 0; i < (input.wards < 10 ? 1 : 2); i++) {
        const patch = best((one) => (one.shape.filter((v) => shore.has(v)).length > 1 ? near(one) : Infinity));
        if (patch && patch.shape.some((v) => shore.has(v))) give(patch, 'Harbour', true);
      }
    }
    if (input.trade === 'Mining') {
      const patch = best((one) => (one.shape.some((v) => this.border.gates.includes(v)) ? -near(one) : Infinity));
      if (patch) give(patch, 'Works', true);
    }

    for (const gate of this.border.gates) {
      for (const patch of this.at(gate)) {
        if (free.has(patch) && random.bool(input.walled === null ? 0.2 : 0.5)) give(patch, 'Gate');
      }
    }

    const order = wardOrder(input.trade);
    for (let i = 0; i < Math.trunc(order.length / 10); i++) {
      const at = random.int(0, order.length - 1);
      [order[at], order[at + 1]] = [order[at + 1], order[at]];
    }
    while (free.size > 0) {
      const { kind, forTrade } = order.shift() ?? { kind: 'Slums' as const, forTrade: false };
      const has = (patch: Patch, other: WardKind) =>
        this.patches.filter(({ ward, shape }) => ward?.kind === other && borders(shape, patch.shape)).length;
      const rate: Partial<Record<WardKind, (patch: Patch) => number>> = {
        Merchants: near,
        Slums: (patch) => -near(patch),
        Patricians: (patch) => has(patch, 'Slums') - has(patch, 'Park'),
        Market: (patch) => (has(patch, 'Market') ? Infinity : area(patch.shape)),
        Barracks: (patch) => (this.citadel && borders(patch.shape, this.citadel.shape) ? 0 : 1),
      };
      const left = [...free];
      give(rate[kind] ? best(rate[kind])! : left[random.int(0, left.length)], kind, forTrade);
    }

    if (this.citadel) this.citadel.ward = this.ward(this.citadel, 'Castle', 0);
    for (const patch of this.patches) if (!patch.ward && !patch.sea) patch.ward = this.ward(patch, 'Farm', null);

    for (const patch of this.patches) if (patch.ward) Object.assign(patch.ward, this.ground(patch));
    if (this.citadel?.ward) {
      this.citadel.ward.block = shrink(this.citadel.shape, this.citadel.shape.map(() => mainStreet * 1.6));
    }
  }

  private ward(patch: Patch, kind: WardKind, turn: number | null, forTrade = false): Ward {
    const walled = this.input.walled !== null && patch.core;
    return { kind, shape: patch.shape, turn, forTrade, walled, block: [], fronts: [] };
  }

  /** The ward without its streets, its quays and the foot of the wall, and the sides with a street. */
  private ground(patch: Patch): { block: Polygon; fronts: Front[] } {
    const walls = this.input.walled !== null;
    const inside = patch.city && (!walls || patch.core);
    const wall = this.border;
    const fronts: Front[] = [];
    const by = edges(patch.shape).map(([a, b]) => {
      if (this.isRiver(a, b)) {
        return walls && patch.core && findEdge(wall.shape, a, b) !== -1 ? bank + mainStreet : riverWidth / 2 + quay;
      }
      if (this.patches.some((other) => other.sea && findEdge(other.shape, b, a) !== -1)) return quay;
      const i = Math.max(findEdge(wall.shape, a, b), findEdge(wall.shape, b, a));
      if (walls && i !== -1 && wall.stands[i]) return mainStreet / 2 + 0.4;
      if (this.citadel && patch !== this.citadel && findEdge(this.citadel.shape, b, a) !== -1) return mainStreet / 2 + 0.8;
      const main = (inside && this.plaza !== null && findEdge(this.plaza.shape, b, a) !== -1)
        || this.arteries.some((way) => way.includes(a) && way.includes(b));
      fronts.push({ from: a, to: b, main });
      return (main ? mainStreet : inside ? regularStreet : alley) / 2;
    });
    return { block: isConvex(patch.shape) ? shrink(patch.shape, by) : buffer(patch.shape, by), fronts };
  }
}

/** The usual order of the original, with the trade of the town given its share. */
function wardOrder(trade: Trade): { kind: WardKind; forTrade: boolean }[] {
  const usual = 'HCMHHHCHHHHCHPHSCSPKSHHCSHHCHSCRPKMH';
  const names: Record<string, WardKind> = {
    H: 'Houses', C: 'Craftsmen', M: 'Merchants', P: 'Patricians', S: 'Slums', R: 'Park', K: 'Market',
  };
  const own: Partial<Record<Trade, { kind: WardKind; every: number }>> = {
    Crafts: { kind: 'Craftsmen', every: 2 }, Trade: { kind: 'Merchants', every: 3 }, Military: { kind: 'Barracks', every: 4 },
  };
  let plain = 0;
  return [...usual].map((letter) => {
    const mine = own[trade];
    if (letter === 'H' && mine && plain++ % mine.every === 0) return { kind: mine.kind, forTrade: true };
    return { kind: names[letter], forTrade: false };
  });
}

const smoothOf = (before: Point, at: Point, after: Point, f: number): Point =>
  scale(add(add(before, scale(at, f)), after), 1 / (2 + f));

export function apart(a: number, b: number): number {
  const turn = Math.abs(a - b) % (2 * Math.PI);
  return Math.min(turn, 2 * Math.PI - turn);
}

/** The line around a group of wards. A gap left inside the group is not part of it. */
function outline(patches: Patch[]): Polygon {
  const from: Point[] = [];
  const to: Point[] = [];
  for (const { shape } of patches) {
    for (const [a, b] of edges(shape)) {
      if (patches.some((other) => findEdge(other.shape, b, a) !== -1)) continue;
      from.push(a);
      to.push(b);
    }
  }
  const left = new Set(from.keys());
  let best: Polygon = [];
  while (left.size > 0) {
    const [start] = left;
    const loop: Polygon = [];
    let i = start;
    while (left.delete(i)) {
      loop.push(from[i]);
      i = from.findIndex((v, at) => v === to[i] && (left.has(at) || at === start));
      if (i === -1) throw new NoPlan('The town has no edge');
    }
    if (perimeter(loop) > (best.length ? perimeter(best) : 0)) best = loop;
  }
  if (new Set(best).size !== best.length) throw new NoPlan('The edge of the town touches itself');
  return best;
}

type Network = Map<Point, Map<Point, number>>;

function network(patches: Patch[], cost: (a: Point, b: Point) => number | null): Network {
  const links: Network = new Map();
  const of = (v: Point) => links.get(v) ?? links.set(v, new Map()).get(v)!;
  for (const { shape } of patches) {
    for (const [a, b] of edges(shape)) {
      const price = cost(a, b);
      const [one, other] = [of(a), of(b)];
      if (price === null) continue;
      one.set(b, price);
      other.set(a, price);
    }
  }
  return links;
}

function shortest(links: Network, from: Point, to: Point, closed: ReadonlySet<Point> = new Set()): Polygon | null {
  const price = new Map([[from, 0]]);
  const cameFrom = new Map<Point, Point>();
  const open = new Set([from]);
  while (open.size > 0) {
    const current = least([...open], (v) => price.get(v)!);
    if (current === to) {
      const path = [current];
      for (let v = cameFrom.get(current); v; v = cameFrom.get(v)) path.unshift(v);
      return path;
    }
    open.delete(current);
    for (const [v, step] of links.get(current) ?? []) {
      const total = price.get(current)! + step;
      if (closed.has(v) || total >= (price.get(v) ?? Infinity)) continue;
      price.set(v, total);
      cameFrom.set(v, current);
      open.add(v);
    }
  }
  return null;
}

/** Streets and roads as one set of lines, without the parts they share or the sides of the market. */
function arteries(ways: Polygon[], plaza: Polygon | undefined): Polygon[] {
  const seen = new Map<Point, Set<Point>>();
  const lines: Polygon[] = [];
  for (const way of ways) {
    let line: Polygon = [];
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]];
      const known = seen.get(a)?.has(b) || seen.get(b)?.has(a) || (plaza?.includes(a) && plaza.includes(b));
      if (known) {
        if (line.length) lines.push(line);
        line = [];
        continue;
      }
      seen.set(a, (seen.get(a) ?? new Set()).add(b));
      if (!line.length) line = [a];
      line.push(b);
    }
    if (line.length) lines.push(line);
  }
  return lines;
}
