import type { Tree } from './countryside.ts';
import type { Climate } from './facts.ts';
import { seedOf, type Layout } from './layout.ts';
import { paintOf, type Paint } from './painted.ts';
import { keepStands, outOfFive, roofed, templesStand, type TownState } from './state.ts';
import { reachOf } from './svg.ts';
import { add, between, distance, isInside, middle, norm, rotate90, scale, subtract, type Point, type Polygon } from './watabou/geometry.ts';
import { riverWidth, type Wall, type WardKind } from './watabou/plan.ts';
import { randomFrom } from './watabou/random.ts';
import { fromLine, overgrown } from './wild.ts';

/**
 * A town with its heights, in units of its plan: x to the east, y to the north, z up from the ground at 0.
 * Faces run counter-clockwise when seen from outside.
 */
export interface Solid {
  position: Float32Array;
  /** Four numbers a vertex, the last one unused. */
  normal: Int8Array;
  /** Red, green, blue, and 255 for the wall of a house, which can have windows. */
  colour: Uint8Array;
  /** For the wall of a house: how far along it, and how high over the ground. */
  wall: Float32Array;
  index: Uint32Array;
}

type Vec = readonly [number, number, number];
export type Colour = readonly [number, number, number];

export const parse = (hex: string): Colour => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Colour;
export const shaded = ([r, g, b]: Colour, by: number): Colour => [r, g, b].map((c) => Math.min(255, Math.round(c * by))) as unknown as Colour;
const mixed = (a: Colour, b: Colour, share: number): Colour => a.map((c, i) => Math.round(c * share + b[i] * (1 - share))) as unknown as Colour;

/** What houses are built of. */
const plaster: Record<Climate, Colour[]> = {
  temperate: ['#d9ccb2', '#cbb999', '#c4a988', '#b9ae9f'].map(parse),
  cold: ['#a98a6c', '#96775c', '#b7a083', '#a39b8f'].map(parse),
  snow: ['#8f755e', '#7d6551', '#a08a74', '#9a968f'].map(parse),
  dry: ['#dcc398', '#cfb285', '#e2cda8', '#c9a77b'].map(parse),
  tropical: ['#c0a273', '#b18f62', '#cdb388', '#a98d6a'].map(parse),
};
const timber = parse('#8a6a50');
const bark = parse('#5f4a3a');
const gloom = parse('#2a2522');
const stony = parse('#8d8a82');

const heights = { wall: 1.9, more: 1, rich: 0.7, rampart: 3.4, tower: 4.9, gate: 4.6, keep: 6.4, nave: 0.62, merlon: 0.55 };
const rich: ReadonlySet<WardKind> = new Set(['Market', 'Merchants', 'Patricians']);
const mostTrees = 1500;

/** Numbers that grow as they are written. */
export class Shape {
  private position: Float32Array;
  private normal: Int8Array;
  private colour: Uint8Array;
  private along: Float32Array;
  private index: Uint32Array;
  /** How many there are. */
  vertices = 0;
  /** What the last number of a colour is where nothing else is asked for. */
  kind = 0;
  private corners = 0;

  /** `room`: about how many vertices to expect. */
  constructor(room: number) {
    this.position = new Float32Array(3 * room);
    this.normal = new Int8Array(4 * room);
    this.colour = new Uint8Array(4 * room);
    this.along = new Float32Array(2 * room);
    this.index = new Uint32Array(2 * room);
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, [r, g, b]: Colour, kind = this.kind, u = 0, v = 0): number {
    const at = this.vertices++;
    if (3 * at === this.position.length) {
      this.position = grown(this.position);
      this.normal = grown(this.normal);
      this.colour = grown(this.colour);
      this.along = grown(this.along);
    }
    this.position[3 * at] = x; this.position[3 * at + 1] = y; this.position[3 * at + 2] = z;
    this.normal[4 * at] = Math.round(nx * 127); this.normal[4 * at + 1] = Math.round(ny * 127); this.normal[4 * at + 2] = Math.round(nz * 127);
    this.colour[4 * at] = r; this.colour[4 * at + 1] = g; this.colour[4 * at + 2] = b; this.colour[4 * at + 3] = kind;
    this.along[2 * at] = u; this.along[2 * at + 1] = v;
    return at;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.corners + 3 > this.index.length) this.index = grown(this.index);
    this.index[this.corners++] = a; this.index[this.corners++] = b; this.index[this.corners++] = c;
  }

  /** A flat convex face, turned to look the way of `out`. */
  face(points: readonly Vec[], out: Vec, colour: Colour): void {
    const [a, b, c] = points;
    let [nx, ny, nz] = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const long = Math.hypot(nx, ny, nz);
    if (long < 1e-9) return;
    const turned = nx * out[0] + ny * out[1] + nz * out[2] < 0;
    const by = (turned ? -1 : 1) / long;
    nx *= by; ny *= by; nz *= by;
    const first = this.vertices;
    for (const [x, y, z] of points) this.vertex(x, y, z, nx, ny, nz, colour);
    for (let i = 2; i < points.length; i++) {
      if (turned) this.triangle(first, first + i, first + i - 1);
      else this.triangle(first, first + i - 1, first + i);
    }
  }

  /** The sides of a block over a ring that runs counter-clockwise. */
  sides(ring: readonly Vec2[], low: number, high: number, colour: Colour, kind = 0): void {
    let far = 0;
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.hypot(dx, dy);
      if (long < 1e-6) continue;
      const [nx, ny] = [dy / long, -dx / long];
      const end = far + long;
      const [u0, u1, v0, v1] = kind ? [far, end, low, high] : [0, 0, 0, 0];
      const at = this.vertex(a[0], a[1], low, nx, ny, 0, colour, kind, u0, v0);
      this.vertex(b[0], b[1], low, nx, ny, 0, colour, kind, u1, v0);
      this.vertex(b[0], b[1], high, nx, ny, 0, colour, kind, u1, v1);
      this.vertex(a[0], a[1], high, nx, ny, 0, colour, kind, u0, v1);
      this.triangle(at, at + 1, at + 2);
      this.triangle(at, at + 2, at + 3);
      far = end;
    }
  }

  top(ring: readonly Vec2[], z: number, colour: Colour): void {
    this.face(ring.map(([x, y]) => [x, y, z] as const), up, colour);
  }

  block(ring: readonly Vec2[], low: number, high: number, colour: Colour, lid = colour): void {
    this.sides(ring, low, high, colour);
    this.top(ring, high, lid);
  }

  /** A roof with one point over a ring that runs counter-clockwise. */
  peak(ring: readonly Vec2[], low: number, high: number, colour: Colour): void {
    const [x, y] = heartOf(ring);
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      this.face([[a[0], a[1], low], [b[0], b[1], low], [x, y, high]], up, colour);
    }
  }

  /** A round top with soft light over it. */
  ball(x: number, y: number, z: number, wide: number, tall: number, colour: Colour): void {
    const first = this.vertices;
    for (const [nx, ny, nz] of globe) this.vertex(x + nx * wide, y + ny * wide, z + nz * tall, nx, ny, nz, colour);
    for (let i = 0; i < globeFaces.length; i += 3) this.triangle(first + globeFaces[i], first + globeFaces[i + 1], first + globeFaces[i + 2]);
  }

  done(): Solid {
    return {
      position: this.position.slice(0, 3 * this.vertices), normal: this.normal.slice(0, 4 * this.vertices),
      colour: this.colour.slice(0, 4 * this.vertices), wall: this.along.slice(0, 2 * this.vertices), index: this.index.slice(0, this.corners),
    };
  }
}

export type Vec2 = readonly [number, number];
const up: Vec = [0, 0, 1];

function grown<T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(old: T): T {
  const next = new (old.constructor as new (size: number) => T)(old.length * 2);
  next.set(old);
  return next;
}

const golden = (1 + Math.sqrt(5)) / 2;
const globe = [[-1, golden, 0], [1, golden, 0], [-1, -golden, 0], [1, -golden, 0], [0, -1, golden], [0, 1, golden], [0, -1, -golden], [0, 1, -golden],
  [golden, 0, -1], [golden, 0, 1], [-golden, 0, -1], [-golden, 0, 1]].map((v) => v.map((c) => c / Math.hypot(1, golden)));
const globeFaces = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
  3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];

const heartOf = (ring: readonly Vec2[]): Vec2 => [ring.reduce((sum, v) => sum + v[0], 0) / ring.length, ring.reduce((sum, v) => sum + v[1], 0) / ring.length];

/** A shape of the plan, whose y runs south, as a ring that runs counter-clockwise. */
function ringOf(shape: Polygon): Vec2[] {
  const ring = shape.map(({ x, y }): Vec2 => [x, -y]);
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    twice += a[0] * b[1] - a[1] * b[0];
  }
  return twice < 0 ? ring.reverse() : ring;
}

/** The same ring wider or narrower round its middle. */
function widened(ring: readonly Vec2[], by: number): Vec2[] {
  const [x, y] = heartOf(ring);
  return ring.map((v) => {
    const long = Math.hypot(v[0] - x, v[1] - y) || 1;
    return [v[0] + ((v[0] - x) / long) * by, v[1] + ((v[1] - y) / long) * by];
  });
}

const round = ({ x, y }: Point, r: number, sides: number): Vec2[] => Array.from({ length: sides }, (_, i) => {
  const angle = ((i + 0.5) / sides) * Math.PI * 2;
  return [x + Math.cos(angle) * r, -y + Math.sin(angle) * r];
});

/** A bar along a line, in the plan. */
function bar(from: Point, to: Point, wide: number): Polygon {
  const side = scale(rotate90(norm(subtract(to, from))), wide / 2);
  return [add(from, side), add(to, side), subtract(to, side), subtract(from, side)];
}

/** The same number for the same thing whatever else is built, from 0 to 1. */
function chance(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Everything of a town that stands up from the ground in a year. `simple` is for one seen from afar. */
export function solidTown(layout: Layout, state: TownState, detail: 'whole' | 'simple'): Solid {
  const { plan, houses, temples, castle, country, facts } = layout;
  const paint = paintOf(layout);
  const whole = detail === 'whole';
  const shape = new Shape((whole ? 24_000 : 6_000) + state.most * (whole ? 38 : 31));
  const reach = reachOf(layout) * 0.97;
  const stone = parse(paint.stone);
  const roofs = paint.roofs.map(parse);
  const walls = plaster[facts.land.climate];
  const near = (v: Point) => v.x * v.x + v.y * v.y < reach * reach;

  const living = roofed(state);
  const low = state.decay?.houses === 'Footings' ? 0.35 : 1;
  houses.forEach((house, i) => {
    if (i >= state.most || !near(house.shape[0])) return;
    const colour = shaded(walls[Math.floor(chance(i, 1) * walls.length)], 0.92 + 0.14 * chance(i, 2));
    if (i >= living) {
      if ((i - living) % 5 < outOfFive(state)) broken(shape, house.shape, mixed(colour, stony, 0.4), i, low);
      return;
    }
    const high = heights.wall + heights.more * chance(i, 3) + (rich.has(plan.wards[house.ward]?.kind) ? heights.rich : 0);
    // The roof the painted plan gives the same house.
    const roof = shaded(roofs[(i * 11 + Math.floor(i / 5) * 3 + house.ward) % roofs.length], 0.93 + 0.12 * chance(i, 4));
    const ring = ringOf(house.shape);
    shape.sides(ring, 0, high, colour, 255);
    if (paint.flat) flatRoof(shape, ring, high, colour, roof, whole);
    else if (house.ridge) gable(shape, house.shape, house.ridge, high, 0.42, colour, roof, 0.16);
    else shape.peak(widened(ring, 0.2), high - 0.08, high + 1, roof);
    if (whole && !paint.flat && facts.land.climate !== 'tropical' && chance(i, 5) < 0.3) {
      const at = between(house.shape[0], house.shape[2], 0.34);
      shape.block(ringOf(square(at, 0.42)), high, high + 1.35, mixed(stone, timber, 0.6));
    }
  });

  temples.slice(0, state.temples).forEach((parts, k) => {
    if (!templesStand(state)) return parts.forEach((part, i) => broken(shape, part, stone, 9000 + 10 * k + i, state.decay?.temples === 'Footings' ? 0.35 : 1));
    temple(shape, parts, paint, roofs[0]);
  });
  if (state.citadel) {
    castle.forEach((part, i) => {
      if (!keepStands(state)) broken(shape, part, stone, 9500 + i, state.decay?.keep === 'Footings' ? 0.35 : 1);
      else keep(shape, part, stone, i ? heights.keep * 0.72 : heights.keep, whole);
    });
  }
  const thick = Math.min(1.7, Math.max(1.05, layout.radius / 45));
  if (plan.wall && state.walls !== 'none') rampart(shape, plan.wall, thick, state.walls === 'stand', paint, whole);
  if (plan.castle && state.citadel) rampart(shape, plan.castle, thick, keepStands(state), paint, whole, 1.3);

  if (state.market && !state.ruins && whole) {
    shape.block(round(layout.heart, 0.95, 8), 0, 0.55, stone, parse(paint.water));
    shape.block(round(layout.heart, 0.22, 5), 0.55, 1.5, stone);
  }

  // The streets and roads of the year, and so the bridges somebody crosses.
  const gates = plan.wall?.gates.length ?? plan.streets.length;
  const used = new Set(state.ways.flatMap((one, i) => (one === 'none' ? [] : [plan.gateOf[i]])));
  const walked = [
    ...plan.streets.filter((_, i) => (i < gates ? plan.wall !== null && state.walls === 'stand' || used.has(i) || i === 0 : state.citadel)),
    ...plan.roads.flatMap((road, i) => (road && state.ways[i] !== 'none' ? [road] : [])),
  ];
  const wood = mixed(timber, stone, paint.flat ? 0.3 : 0.75);
  for (const { from, to } of plan.bridges) {
    if (state.decay?.bridges !== false && walked.some((line) => line.includes(from) && line.includes(to))) bridge(shape, from, to, wood, whole);
  }
  if (!state.ruins) for (const [from, to] of country.piers) shape.block(ringOf(bar(from, to, 0.95)), 0, 0.35, timber);

  plant(shape, treesOf(layout), paint, whole);
  const wild = overgrown(layout, state);
  if (wild) plant(shape, wild.plants, paint, whole);
  return shape.done();
}

const square = (at: Point, side: number): Polygon =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: at.x + (x * side) / 2, y: at.y + (y * side) / 2 }));

/** Two slopes over four walls. The ridge runs between the middles of the short sides, as on the painted plan. */
export function gable(out: Shape, [p0, p1, p2, p3]: Polygon, ridge: readonly [Point, Point], low: number, steep: number, wall: Colour, roof: Colour, eave: number): void {
  const long = distance(p0, p1) > distance(p1, p2);
  // The corners so that the first and the last pair lie under the ends of the ridge.
  const [a, b, c, d] = long ? [p1, p2, p3, p0] : [p0, p1, p2, p3];
  const [one, other] = ridge;
  const rise = low + Math.max(0.5, distance(a, b) * steep);
  const heart = middle([a, b, c, d]);
  const on = (v: Point, z: number): Vec => [v.x, -v.y, z];
  for (const [left, right, tip] of [[a, b, one], [c, d, other]] as const) {
    out.face([on(left, low), on(right, low), on(tip, rise)], [tip.x - heart.x, heart.y - tip.y, 0], wall);
  }
  const beyond = scale(norm(subtract(one, other)), eave);
  const [top, foot] = [add(one, beyond), subtract(other, beyond)];
  const drop = eave * steep * 2;
  for (const [front, back, inner] of [[b, c, a], [a, d, b]] as const) {
    const outward = scale(norm(subtract(front, inner)), eave);
    out.face([on(add(add(front, outward), beyond), low - drop), on(subtract(add(back, outward), beyond), low - drop), on(foot, rise), on(top, rise)], up, roof);
  }
}

/** A roof to walk on, a little below its rim. */
function flatRoof(out: Shape, ring: readonly Vec2[], high: number, wall: Colour, roof: Colour, rim: boolean): void {
  if (!rim) return out.top(ring, high, roof);
  const [x, y] = heartOf(ring);
  const inner = ring.map(([a, b]): Vec2 => [a + (x - a) * 0.14, b + (y - b) * 0.14]);
  ring.forEach((a, i) => {
    const k = (i + 1) % ring.length;
    out.face([[...a, high], [...ring[k], high], [...inner[k], high], [...inner[i], high]], up, wall);
    out.face([[...inner[i], high], [...inner[k], high], [...inner[k], high - 0.3], [...inner[i], high - 0.3]],
      [x - (inner[i][0] + inner[k][0]) / 2, y - (inner[i][1] + inner[k][1]) / 2, 0], wall);
  });
  out.top(inner, high - 0.3, roof);
}

/** What is left of a building without its roof: pieces of its walls. */
function broken(out: Shape, plot: Polygon, colour: Colour, seed: number, low = 1): void {
  plot.forEach((a, i) => {
    const b = plot[(i + 1) % plot.length];
    const long = distance(a, b);
    if (chance(seed, 20 + i) < 0.2 || long < 0.6) return;
    const [from, to] = [0.14 * chance(seed, 30 + i), 1 - 0.55 * chance(seed, 40 + i)];
    out.block(ringOf(bar(between(a, b, from), between(a, b, to), 0.32)), 0, (0.35 + 0.9 * chance(seed, 50 + i)) * low, colour);
  });
}

/** A nave, and where there is a transept a tower over their crossing. */
function temple(out: Shape, parts: Polygon[], paint: Paint, roof: Colour): void {
  const colour = mixed(parse(paint.temple), parse(paint.stone), 0.45);
  const wide = (part: Polygon) => Math.min(distance(part[0], part[1]), distance(part[1], part[2]));
  const span = wide(parts[0]);
  const high = Math.max(3, span * heights.nave + 1.8);
  const cover = shaded(mixed(roof, parse(paint.temple), 0.45), 0.9);
  parts.forEach((part, i) => {
    const low = high - 0.25 * i;
    const ring = ringOf(part);
    out.sides(ring, 0, low, colour, 255);
    if (paint.flat) return out.top(ring, low, shaded(colour, 1.05));
    const [a, b, c, d] = part;
    const ridge = distance(a, b) > distance(b, c) ? [between(b, c), between(d, a)] as const : [between(a, b), between(c, d)] as const;
    gable(out, part, [...ridge], low, 0.55, colour, cover, 0.18);
  });
  const at = middle(parts[parts.length - 1]);
  const r = Math.max(0.7, paint.flat ? span * 0.42 : wide(parts[parts.length - 1]) * (parts.length > 1 ? 0.5 : 0.3));
  if (paint.flat) {
    out.block(round(at, r * 1.15, 8), high, high + 0.7, colour);
    out.ball(at.x, -at.y, high + 0.7, r * 1.15, r * 1.15, shaded(parse(paint.light), 0.95));
    return;
  }
  const tower = high + span * 0.62 + 1.4;
  const ring = round(at, r, parts.length > 1 ? 8 : 4);
  out.sides(ring, high * 0.8, tower, colour);
  out.peak(widened(ring, 0.18), tower, tower + r * 3.2, cover);
}

/** Teeth along the top of a wall. */
function merlons(out: Shape, from: Point, to: Point, high: number, colour: Colour, deep = 0.32): void {
  const long = distance(from, to);
  const many = Math.floor(long / 1.25);
  for (let i = 0; i < many; i++) {
    const [a, b] = [(i + 0.25) / many, (i + 0.75) / many];
    out.block(ringOf(bar(between(from, to, a), between(from, to, b), deep)), high, high + heights.merlon, colour);
  }
}

function tower(out: Shape, at: Point, r: number, high: number, stone: Colour, paint: Paint, whole: boolean): void {
  const ring = round(at, r, 8);
  if (!paint.flat) {
    out.sides(ring, 0, high, stone);
    out.peak(widened(ring, 0.22), high, high + r * 1.9, shaded(parse(paint.roofs[paint.roofs.length - 1]), 0.85));
    return;
  }
  out.block(ring, 0, high, stone);
  if (!whole) return;
  for (let i = 0; i < 8; i += 2) out.block(ringOf(square({ x: ring[i][0], y: -ring[i][1] }, r * 0.42)), high, high + heights.merlon, stone);
}

/** A strong house with towers at its corners. */
function keep(out: Shape, plot: Polygon, stone: Colour, high: number, whole: boolean): void {
  const ring = ringOf(plot);
  out.sides(ring, 0, high, stone, 255);
  out.top(ring, high, shaded(stone, 0.88));
  plot.forEach((a, i) => {
    const r = Math.min(1.1, distance(plot[0], plot[2]) * 0.09);
    out.block(round(a, r, 8), 0, high + 1.3, shaded(stone, 0.96));
    if (whole) merlons(out, a, plot[(i + 1) % plot.length], high, stone);
  });
}

function rampart(out: Shape, line: Wall, thick: number, stands: boolean, paint: Paint, whole: boolean, great = 1): void {
  const stone = parse(paint.stone);
  const { shape } = line;
  const heart = middle(shape);
  const high = heights.rampart * great ** 0.5;
  shape.forEach((a, i) => {
    if (!line.stands[i]) return;
    const b = shape[(i + 1) % shape.length];
    const long = distance(a, b);
    if (long < 0.05) return;
    if (!stands) {
      // Heaps with gaps between them.
      const many = Math.max(1, Math.round(long / 1.5));
      for (let k = 0; k < many; k++) {
        const seed = 131 * i + k;
        if (chance(seed, 60) < 0.35) continue;
        out.block(ringOf(bar(between(a, b, k / many), between(a, b, (k + 0.85) / many), thick * (0.5 + 0.3 * chance(seed, 61)))),
          0, 0.3 + 1.3 * chance(seed, 62) ** 2, shaded(stone, 0.8 + 0.16 * chance(seed, 63)));
      }
      return;
    }
    // A little beyond its ends, so that there is no gap where it turns.
    const further = scale(norm(subtract(b, a)), thick * 0.25);
    out.block(ringOf(bar(subtract(a, further), add(b, further), thick)), 0, high, stone, shaded(stone, 0.9));
    if (!whole) return;
    let side = scale(rotate90(norm(subtract(b, a))), thick / 2 - 0.16);
    if (distance(add(between(a, b), side), heart) < distance(between(a, b), heart)) side = scale(side, -1);
    merlons(out, add(a, side), add(b, side), high, stone);
  });
  if (!stands) return;
  for (const at of line.towers) tower(out, at, thick * 1.05 * great, heights.tower * great ** 0.5, stone, paint, whole);
  for (const at of line.gates) {
    const i = shape.indexOf(at);
    const u = norm(subtract(shape[(i + 1) % shape.length], shape[(i + shape.length - 1) % shape.length]));
    const [half, deep, top] = [thick * 1.35, thick * 1.7, heights.gate * great ** 0.5];
    const [from, to] = [subtract(at, scale(u, half)), add(at, scale(u, half))];
    out.block(ringOf(bar(from, to, deep)), 0, top, shaded(stone, 1.04), shaded(stone, 0.9));
    const outward = scale(rotate90(u), deep / 2 + 0.03);
    for (const way of [1, -1]) {
      // A dark arch on either side.
      const foot = add(at, scale(outward, way));
      const wide = thick * 0.52;
      const arch = [[-1, 0], [1, 0], [1, 0.62], [0.7, 0.86], [0, 1], [-0.7, 0.86], [-1, 0.62]].map(([x, z]): Vec => {
        const v = add(foot, scale(u, x * wide));
        return [v.x, -v.y, z * top * 0.6];
      });
      out.face(arch, [outward.x * way, -outward.y * way, 0], gloom);
    }
    if (whole) for (const way of [1, -1]) merlons(out, add(from, scale(outward, way * 0.85)), add(to, scale(outward, way * 0.85)), top, stone);
  }
}

/** A deck that rises to the middle of the river. */
function bridge(out: Shape, from: Point, to: Point, colour: Colour, whole: boolean): void {
  const side = scale(rotate90(norm(subtract(to, from))), 0.85);
  const pieces = whole ? 6 : 2;
  const rise = (t: number) => 0.12 + 0.75 * Math.sin(Math.PI * t);
  const on = (v: Point, z: number): Vec => [v.x, -v.y, z];
  for (let i = 0; i < pieces; i++) {
    const [s, t] = [i / pieces, (i + 1) / pieces];
    const [a, b] = [between(from, to, s), between(from, to, t)];
    out.face([on(add(a, side), rise(s)), on(add(b, side), rise(t)), on(subtract(b, side), rise(t)), on(subtract(a, side), rise(s))], up, colour);
    for (const way of [1, -1]) {
      const [p, q] = [add(a, scale(side, way)), add(b, scale(side, way))];
      const [low, more] = [Math.max(0, rise(s) - 0.4), Math.max(0, rise(t) - 0.4)];
      const rail = whole ? 0.42 : 0;
      const outer = [on(p, low), on(q, more), on(q, rise(t) + rail), on(p, rise(s) + rail)];
      out.face(outer, [side.x * way, -side.y * way, 0], shaded(colour, 0.88));
      if (rail) out.face([on(p, rise(s)), on(q, rise(t)), on(q, rise(t) + rail), on(p, rise(s) + rail)], [-side.x * way, side.y * way, 0], shaded(colour, 0.88));
    }
  }
}

const planted = new WeakMap<Layout, Tree[]>();

/** The trees of the plan, and those within its woods, which the plan paints as one mass. The years do not change them. */
function treesOf(layout: Layout): Tree[] {
  const known = planted.get(layout);
  if (known) return known;
  const { country, plan, facts } = layout;
  const random = randomFrom(seedOf(facts.seed, facts.id, -3));
  const reach = reachOf(layout) * 0.97;
  const dry = (v: Point) => Math.hypot(v.x, v.y) < reach && !country.inSea(v)
    && !plan.rivers.some(({ line }) => line.some((b, i) => i > 0 && fromLine(line[i - 1], b, v) < riverWidth / 2 + 0.9));
  const within: Tree[] = [];
  for (const wood of country.woods) {
    const [xs, ys] = [wood.map((v) => v.x), wood.map((v) => v.y)];
    for (let y = Math.min(...ys) + 1.3; y < Math.max(...ys); y += 2.6) {
      for (let x = Math.min(...xs) + 1.3; x < Math.max(...xs); x += 2.6) {
        const [dx, dy, size] = [random.float() - 0.5, random.float() - 0.5, 1.35 + random.float() * 0.75];
        const at = { x: x + dx * 1.7, y: y + dy * 1.7 };
        if (isInside(wood, at)) within.push({ at, size });
      }
    }
  }
  const all = [...country.trees, ...country.orchards, ...country.canopy, ...within].filter(({ at }) => dry(at));
  planted.set(layout, all);
  return all;
}

function plant(out: Shape, all: readonly Tree[], paint: Paint, whole: boolean): void {
  const colours = paint.trees.map(parse);
  const every = Math.max(whole ? 1 : 3, all.length / mostTrees);
  const larger = Math.min(1.7, Math.sqrt(every));
  for (let k = 0; k < all.length; k += every) {
    const i = Math.floor(k);
    const { at, size } = all[i];
    const r = size * larger * 0.92;
    const colour = shaded(colours[(i * 7 + Math.floor(i / 4)) % colours.length], 0.88 + 0.2 * chance(i, 6));
    const [x, y] = [at.x, -at.y];
    if (paint.pointed) {
      if (whole) out.sides(round(at, 0.16 * r, 3), 0, 0.6 * r, bark);
      cone(out, x, y, whole ? 0.45 * r : 0, r * 0.85, r * 3.1, colour);
    } else {
      if (whole) out.sides(round(at, 0.17 * r, 3), 0, 0.95 * r, bark);
      const tall = r * (0.95 + 0.25 * chance(i, 7));
      out.ball(x, y, tall + (whole ? 0.45 * r : 0), r, tall, colour);
    }
  }
}

export function cone(out: Shape, x: number, y: number, low: number, r: number, tall: number, colour: Colour, sides = 6): void {
  const slope = Math.hypot(r, tall);
  const [flat, high] = [tall / slope, r / slope];
  for (let i = 0; i < sides; i++) {
    const [a, b] = [i, i + 1].map((k) => (k / sides) * Math.PI * 2);
    const m = (a + b) / 2;
    const at = out.vertex(x + Math.cos(a) * r, y + Math.sin(a) * r, low, Math.cos(a) * flat, Math.sin(a) * flat, high, colour);
    out.vertex(x + Math.cos(b) * r, y + Math.sin(b) * r, low, Math.cos(b) * flat, Math.sin(b) * flat, high, colour);
    out.vertex(x, y, low + tall, Math.cos(m) * flat, Math.sin(m) * flat, high, colour);
    out.triangle(at, at + 1, at + 2);
  }
}
