import { drawnAt } from './ashore.ts';
import type { World } from './store.ts';
import type { EntityId, Settlement, TradeRoute } from './types.ts';

/** How a stretch is travelled. */
export type WayKind = 'land' | 'river' | 'sea';

/** The way a route took from a year on, from its first town to its second, in cells of the map's raster. */
export interface Course { since: number; kind: WayKind; highSea: boolean; cells: number[] }

/** A stretch between two forks, with the routes that share it. */
export interface Stretch { kind: WayKind; line: Point[]; uses: Use[] }
export interface Use { route: TradeRoute; from: number; until: number }
export interface Point { x: number; z: number }

export interface Ways {
  courses: Map<EntityId, Course[]>;
  stretches: Stretch[];
  /** The way of a route in a year, in world units and in one piece across the seam. */
  lineOf: (route: EntityId, year: number) => Point[] | null;
}

/** How long a yard has to have been at work before its ships leave the coast. */
export const SEASONED = 40;
/** The widest water crossed out of sight of land, in world units, without and with such ships. */
const CROSSING = 64;
const HIGH_SEA = 320;

/** What a cell costs to cross, over 10 for easy ground, by the raster's biome number. */
const GROUND = [0, 0, 40, 6, 3, 2, 0, 0, 5, 0, 7, 14, 6];
const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];

const found = new WeakMap<World, Ways>();

/**
 * The ways of a world, found once.
 *
 * The export says which towns traded and how, and gives the line of a made road only. The rest is worked out here
 * from the ground: the cheapest way over it, where a way already used is cheaper than new ground. It is a drawing.
 * Routes are taken in the order they opened, so no way follows one that was not there yet.
 */
export function waysOf(world: World): Ways {
  const known = found.get(world);
  if (known) return known;
  const made = findWays(world);
  found.set(world, made);
  return made;
}

function findWays(world: World): Ways {
  const { export: data } = world;
  const ground = new Ground(world);
  const towns = new Map(data.settlements.map((town) => [town.id, town]));
  const spots = new Map<number, Point>();
  const cellOf = (town: Settlement) => {
    const at = drawnAt(world, town);
    const cell = ground.cellAt(at);
    if (!spots.has(cell)) spots.set(cell, at);
    return cell;
  };

  const courses = new Map<EntityId, Course[]>();
  const routes = [...data.tradeRoutes].sort((a, b) => a.foundedYear - b.foundedYear || Number(a.id.slice(4)) - Number(b.id.slice(4)));
  for (const route of routes) {
    const [a, b] = [towns.get(route.settlementAId), towns.get(route.settlementBId)];
    if (!a || !b) continue;
    const taken = coursesOf(ground, route, cellOf(a), cellOf(b), highSeaYears(route, [a, b]));
    taken.forEach(({ cells }) => ground.tread(cells));
    courses.set(route.id, taken);
  }

  // The rest of the towns, so that a way through one goes to its middle.
  data.settlements.forEach(cellOf);
  const { stretches, cut } = share(ground, routes, courses, spots);
  return {
    courses,
    stretches,
    lineOf: (id, year) => {
      const course = courses.get(id)?.findLast(({ since }, i) => i === 0 || since <= year);
      return course ? join(cut(course), data.world.eastWestPeriodic ? data.world.width : 0) : null;
    },
  };
}

/** The years in which one of the two towns had ships fit for the high sea, as [from, until) by turns. */
function highSeaYears(route: TradeRoute, ends: Settlement[]): [number, number][] {
  const end = route.endedYear ?? Infinity;
  const spans = ends.flatMap((town) => (town.practices ?? [])
    .filter(({ craft }) => craft === 'Shipwright')
    .map(({ sinceYear, lostYear }): [number, number] => [Math.max(sinceYear + SEASONED, route.foundedYear), Math.min(lostYear ?? Infinity, end)]))
    .filter(([from, until]) => from < until)
    .sort((x, y) => x[0] - y[0]);
  const joined: [number, number][] = [];
  for (const span of spans) {
    const last = joined.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else joined.push([...span]);
  }
  return joined;
}

function coursesOf(ground: Ground, route: TradeRoute, a: number, b: number, highSea: [number, number][]): Course[] {
  const since = route.foundedYear;
  const byLand = (): Course[] => {
    const cells = ground.search(a, b, 'land', 0, route)
      ?? ground.search(a, b, 'land', CROSSING, route) ?? ground.search(a, b, 'land', HIGH_SEA, route);
    return cells ? [{ since, kind: 'land', highSea: false, cells }] : [];
  };

  if (route.mode === 'River') {
    const cells = ground.search(a, b, 'river', 0, route);
    // Two towns can stand on two rivers. Then the way between them is a land way.
    return cells && ground.part(cells, 'river') > 0.4 ? [{ since, kind: 'river', highSea: false, cells }] : byLand();
  }
  if (route.mode !== 'Coastal') return byLand();

  const coast = ground.search(a, b, 'sea', CROSSING, route);
  const open = highSea.length || !coast ? ground.search(a, b, 'sea', HIGH_SEA, route) : null;
  const usual = coast ?? open;
  if (!usual || ground.part(usual, 'sea') < 0.5) return byLand();

  const courses: Course[] = [{ since, kind: 'sea', highSea: !coast, cells: usual }];
  // A passage barely shorter is not worth losing sight of land for.
  if (!coast || !open || ground.length(open) > ground.length(coast) * 0.9) return courses;
  for (const [from, until] of highSea) {
    const out: Course = { since: from, kind: 'sea', highSea: true, cells: open };
    if (from <= since) courses[0] = out;
    else courses.push(out);
    if (until < (route.endedYear ?? Infinity)) courses.push({ since: until, kind: 'sea', highSea: false, cells: coast });
  }
  return courses;
}

/** The raster as ground to cross. All costs are whole numbers, so every browser finds the same way. */
class Ground {
  readonly size: number;
  private readonly world: World;
  private readonly periodic: boolean;
  private readonly wet: Uint8Array;
  /** Steps of 3, or 4 across a corner, from a cell of water to the nearest land. */
  private readonly offshore: Int32Array;
  private readonly river: Float32Array;
  private readonly rough: Float32Array;
  private readonly land: Int32Array;
  private readonly used: Uint8Array;
  private readonly beside: Uint8Array;
  private readonly bridged: Uint8Array;

  constructor(world: World) {
    const { raster, export: { world: map } } = world;
    this.world = world;
    this.size = raster.resolution;
    this.periodic = map.eastWestPeriodic;
    const count = this.size * this.size;
    this.wet = Uint8Array.from(raster.biome, (biome) => Number(biome <= 1));
    this.offshore = this.distances(this.wet);
    this.river = this.rivers();
    this.rough = new Float32Array(count);
    this.land = new Int32Array(count);
    this.used = new Uint8Array(count);
    this.beside = new Uint8Array(count);
    this.bridged = new Uint8Array(count);
    this.relief();
  }

  cellAt({ x, z }: Point): number {
    const { minX, minZ, width, height } = this.world.export.world;
    const col = Math.floor(((x - minX) / width) * this.size);
    const row = Math.min(this.size - 1, Math.max(0, Math.floor(((z - minZ) / height) * this.size)));
    return this.at(this.periodic ? col : Math.min(this.size - 1, Math.max(0, col)), row);
  }

  /** The middle of a cell. */
  pointOf(cell: number): Point {
    const { minX, minZ, width, height } = this.world.export.world;
    return { x: minX + (((cell % this.size) + 0.5) / this.size) * width, z: minZ + ((Math.floor(cell / this.size) + 0.5) / this.size) * height };
  }

  /** Later routes find a way easier where others went, and have no reason to make their own next to it. */
  tread(cells: readonly number[]): void {
    for (const cell of cells) {
      this.used[cell] = 1;
      if (this.river[cell]) this.bridged[cell] = 1;
      for (let q = 0; q < 8; q++) {
        const next = this.step(cell, q);
        if (next >= 0) this.beside[next] = 1;
      }
    }
  }

  part(cells: readonly number[], of: 'river' | 'sea'): number {
    return cells.filter((cell) => (of === 'sea' ? this.wet[cell] : this.river[cell] > 0.02)).length / cells.length;
  }

  length(cells: readonly number[]): number {
    let long = 0;
    for (let i = 1; i < cells.length; i++) {
      const straight = Math.abs(cells[i] - cells[i - 1]) === this.size || Math.floor(cells[i] / this.size) === Math.floor(cells[i - 1] / this.size);
      long += straight ? 1 : Math.SQRT2;
    }
    return long;
  }

  private at(col: number, row: number): number {
    if (row < 0 || row >= this.size) return -1;
    if (this.periodic) return row * this.size + (((col % this.size) + this.size) % this.size);
    return col < 0 || col >= this.size ? -1 : row * this.size + col;
  }

  step(cell: number, q: number): number {
    return this.at((cell % this.size) + DX[q], Math.floor(cell / this.size) + DY[q]);
  }

  private apart(a: number, b: number): number {
    const dx = Math.abs((a % this.size) - (b % this.size));
    return Math.max(this.periodic ? Math.min(dx, this.size - dx) : dx, Math.abs(Math.floor(a / this.size) - Math.floor(b / this.size)));
  }

  private distances(mask: Uint8Array): Int32Array {
    const out = Int32Array.from(mask, (one) => (one ? 1e6 : 0));
    // Twice, for what reaches a cell across the seam.
    for (let round = 0; round < 2; round++) {
      for (const way of [1, -1]) {
        for (let k = 0; k < out.length; k++) {
          const i = way > 0 ? k : out.length - 1 - k;
          const [x, y] = [i % this.size, Math.floor(i / this.size)];
          for (const [dx, dy, cost] of [[-way, 0, 3], [0, -way, 3], [-way, -way, 4], [way, -way, 4]]) {
            const j = this.at(x + dx, y + dy);
            if (j >= 0 && out[j] + cost < out[i]) out[i] = out[j] + cost;
          }
        }
      }
    }
    return out;
  }

  /** The recorded rivers as cells, closed at the corners so that no way slips through. */
  private rivers(): Float32Array {
    const { rivers, width } = this.world.export.world;
    const out = new Float32Array(this.size * this.size);
    const mark = (cell: number, strength: number) => { if (cell >= 0) out[cell] = Math.max(out[cell], strength); };
    for (const reach of rivers) {
      let dx = reach.x2 - reach.x1;
      if (this.periodic) dx -= width * Math.round(dx / width);
      const dz = reach.z2 - reach.z1;
      const steps = Math.max(1, Math.ceil((Math.hypot(dx, dz) / width) * this.size * 4));
      let last = -1;
      for (let i = 0; i <= steps; i++) {
        const cell = this.cellAt({ x: reach.x1 + (dx * i) / steps, z: reach.z1 + (dz * i) / steps });
        mark(cell, reach.strength);
        if (last >= 0 && last % this.size !== cell % this.size && Math.floor(last / this.size) !== Math.floor(cell / this.size)) {
          mark(this.at(last % this.size, Math.floor(cell / this.size)), reach.strength);
        }
        last = cell;
      }
    }
    return out;
  }

  /** Steepness and height over the country around, against what is usual in this world, whose units have no scale. */
  private relief(): void {
    const { raster } = this.world;
    const over = new Float32Array(this.land.length);
    for (let i = 0; i < this.land.length; i++) {
      if (this.wet[i]) continue;
      const [x, y] = [i % this.size, Math.floor(i / this.size)];
      let [low, high, sum, count] = [raster.height[i], raster.height[i], 0, 0];
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const j = this.at(x + dx, y + dy);
          if (j < 0 || this.wet[j]) continue;
          const here = raster.height[j];
          sum += here;
          count++;
          if (Math.abs(dx) < 2 && Math.abs(dy) < 2) [low, high] = [Math.min(low, here), Math.max(high, here)];
        }
      }
      this.rough[i] = high - low;
      over[i] = raster.height[i] - sum / count;
    }
    const usual = (values: Float32Array) => {
      const sorted = values.filter((_, i) => !this.wet[i]).map(Math.abs).sort();
      return Math.max(1e-6, sorted[Math.floor(sorted.length * 0.9)] ?? 1);
    };
    const [steep, tall] = [usual(this.rough), usual(over)];
    for (let i = 0; i < this.land.length; i++) {
      if (this.wet[i]) continue;
      this.rough[i] = Math.min(2, this.rough[i] / steep);
      const up = Math.max(-1, Math.min(2, over[i] / tall));
      this.land[i] = Math.max(6, Math.round(10 + 22 * this.rough[i] ** 2 + (up > 0 ? 14 : 3) * up + (GROUND[raster.biome[i]] ?? 0)));
    }
  }

  /** The cells within reach of a made road. The recorded line stays true and only gains detail. */
  private corridor(route: TradeRoute): Uint8Array | null {
    const points = route.road?.points;
    if (!points) return null;
    const { width } = this.world.export.world;
    const out = new Uint8Array(this.land.length);
    const wide = Math.ceil((64 / width) * this.size);
    for (let i = 2; i < points.length; i += 2) {
      let dx = points[i] - points[i - 2];
      if (this.periodic) dx -= width * Math.round(dx / width);
      const dz = points[i + 1] - points[i - 1];
      const steps = Math.max(1, Math.ceil((Math.hypot(dx, dz) / width) * this.size));
      for (let k = 0; k <= steps; k++) {
        const middle = this.cellAt({ x: points[i - 2] + (dx * k) / steps, z: points[i - 1] + (dz * k) / steps });
        for (let v = -wide; v <= wide; v++) {
          for (let u = -wide; u <= wide; u++) {
            const cell = this.at((middle % this.size) + u, Math.floor(middle / this.size) + v);
            if (cell >= 0) out[cell] = 1;
          }
        }
      }
    }
    return out;
  }

  /** The cheapest way, or null. `crossing` is the widest water it may cross out of sight of land, in world units. */
  search(from: number, to: number, kind: WayKind, crossing: number, route: TradeRoute): number[] | null {
    if (from === to) return [from];
    const { size, wet, offshore, river, rough, land, used, beside } = this;
    const near = kind === 'sea' ? null : this.corridor(route);
    const limit = (crossing / 2 / this.world.export.world.width) * size * 3 + 3;

    const toll = (cell: number): number => {
      const end = cell === from || cell === to;
      if (kind === 'sea') {
        // From the town down to its water, and no further over land.
        if (!wet[cell]) return this.apart(cell, from) <= 2 || this.apart(cell, to) <= 2 ? land[cell] * 6 : -1;
        if (offshore[cell] > limit && !end) return -1;
        const cost = offshore[cell] <= 3 ? 10 : 8;
        return used[cell] ? cost / 2 : beside[cell] ? cost + 2 : cost;
      }
      if (wet[cell]) return end ? 10 : crossing > 0 && offshore[cell] <= limit ? 14 : -1;
      if (kind === 'river' && river[cell] > 0.02) return 2 + (rough[cell] > 1 ? 8 : 0);
      const cost = land[cell] * (near && !near[cell] ? 2 : 1);
      return used[cell] ? Math.max(3, Math.floor(cost / 2)) : beside[cell] ? Math.floor(cost * 1.3) : cost;
    };

    const [endX, endY] = [to % size, Math.floor(to / size)];
    const least = kind === 'land' ? 3 : 2;
    const ahead = (cell: number) => {
      let dx = Math.abs((cell % size) - endX);
      if (this.periodic) dx = Math.min(dx, size - dx);
      const dy = Math.abs(Math.floor(cell / size) - endY);
      return least * 2 * (3 * Math.max(dx, dy) + Math.min(dx, dy));
    };

    const cost = new Int32Array(land.length).fill(0x7fffffff);
    const before = new Int32Array(land.length).fill(-1);
    const done = new Uint8Array(land.length);
    const queue = new Queue();
    cost[from] = 0;
    queue.push(ahead(from) * land.length + from);
    while (queue.size) {
      const cell = queue.pop() % land.length;
      if (done[cell]) continue;
      done[cell] = 1;
      if (cell === to) break;
      const here = toll(cell);
      for (let q = 0; q < 8; q++) {
        const next = this.step(cell, q);
        if (next < 0 || done[next]) continue;
        const there = toll(next);
        if (there < 0) continue;
        let sum = cost[cell] + (q & 1 ? 4 : 3) * (here + there);
        // A ford or a bridge, unless there is one.
        if (kind === 'land' && river[next] && !river[cell] && !this.bridged[next]) sum += Math.round(120 + 900 * Math.sqrt(river[next]));
        // Loading a ferry, or a boat.
        if (kind !== 'sea' && wet[cell] !== wet[next]) sum += 900;
        if (kind === 'river' && river[cell] > 0.02 !== river[next] > 0.02) sum += 150;
        if (sum >= cost[next]) continue;
        cost[next] = sum;
        before[next] = cell;
        // The cell itself breaks ties, so the order never depends on the queue.
        queue.push((sum + ahead(next)) * land.length + next);
      }
    }
    if (cost[to] === 0x7fffffff) return null;
    const cells: number[] = [];
    for (let cell = to; cell >= 0; cell = before[cell]) cells.push(cell);
    return cells.reverse();
  }
}

/** The smallest number first. */
class Queue {
  private readonly heap: number[] = [];
  get size(): number { return this.heap.length; }

  push(key: number): void {
    const { heap } = this;
    let i = heap.length;
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (heap[up] <= key) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = key;
  }

  pop(): number {
    const { heap } = this;
    const top = heap[0];
    const key = heap.pop()!;
    if (!heap.length) return top;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= heap.length) break;
      if (down + 1 < heap.length && heap[down + 1] < heap[down]) down++;
      if (heap[down] >= key) break;
      heap[i] = heap[down];
      i = down;
    }
    heap[i] = key;
    return top;
  }
}

/**
 * Cuts all courses where they meet or part, so that a shared stretch is one line however many routes use it.
 */
function share(ground: Ground, routes: readonly TradeRoute[], courses: ReadonlyMap<EntityId, Course[]>, spots: ReadonlyMap<number, Point>) {
  const ties = new Map<number, Set<number>>();
  const tie = (a: number, b: number) => (ties.get(a) ?? ties.set(a, new Set()).get(a)!).add(b);
  const all = [...courses.values()].flat();
  for (const { cells } of all) {
    for (let i = 1; i < cells.length; i++) {
      tie(cells[i - 1], cells[i]);
      tie(cells[i], cells[i - 1]);
    }
  }
  const forks = (cell: number) => spots.has(cell) || ties.get(cell)?.size !== 2;

  const lines = new Map<string, Point[]>();
  const pieces = ({ cells }: Course) => {
    const out: { key: string; line: Point[]; turned: boolean }[] = [];
    let start = 0;
    for (let i = 1; i < cells.length; i++) {
      if (i < cells.length - 1 && !forks(cells[i])) continue;
      const piece = cells.slice(start, i + 1);
      start = i;
      const turned = piece[0] > piece.at(-1)! || (piece[0] === piece.at(-1) && piece[1] > piece.at(-2)!);
      if (turned) piece.reverse();
      const key = `${piece[0]}/${piece[1]}/${piece.at(-1)}`;
      if (!lines.has(key)) lines.set(key, smooth(piece.map((cell) => spots.get(cell) ?? ground.pointOf(cell)), ground));
      out.push({ key, line: lines.get(key)!, turned });
    }
    return out;
  };

  const stretches = new Map<string, Stretch>();
  for (const route of routes) {
    const taken = courses.get(route.id) ?? [];
    taken.forEach((course, i) => {
      for (const { key, line } of pieces(course)) {
        const name = `${course.kind}/${key}`;
        let stretch = stretches.get(name);
        if (!stretch) stretches.set(name, stretch = { kind: course.kind, line, uses: [] });
        stretch.uses.push({ route, from: course.since, until: taken[i + 1]?.since ?? Infinity });
      }
    });
  }
  return {
    stretches: [...stretches.values()],
    cut: (course: Course) => pieces(course).map(({ line, turned }) => (turned ? [...line].reverse() : line)),
  };
}

/** The steps of a line of cells taken out, and its corners rounded. */
function smooth(points: Point[], ground: Ground): Point[] {
  const cell = Math.abs(ground.pointOf(1).x - ground.pointOf(0).x);
  const period = cell * ground.size;
  const flat = points.map((point) => ({ ...point }));
  for (let i = 1; i < flat.length; i++) flat[i].x -= period * Math.round((flat[i].x - flat[i - 1].x) / period);

  const keep = new Uint8Array(flat.length);
  keep[0] = keep[flat.length - 1] = 1;
  const cut = (a: number, b: number) => {
    const [p, q] = [flat[a], flat[b]];
    const long = Math.hypot(q.x - p.x, q.z - p.z);
    let [most, at] = [0.6 * cell, -1];
    for (let i = a + 1; i < b; i++) {
      const off = long < 1e-9 ? Math.hypot(flat[i].x - p.x, flat[i].z - p.z)
        : Math.abs((q.x - p.x) * (p.z - flat[i].z) - (p.x - flat[i].x) * (q.z - p.z)) / long;
      if (off > most) [most, at] = [off, i];
    }
    if (at < 0) return;
    keep[at] = 1;
    cut(a, at);
    cut(at, b);
  };
  cut(0, flat.length - 1);

  let line = flat.filter((_, i) => keep[i]);
  for (let round = 0; round < 2 && line.length > 2; round++) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      if (i > 1) next.push({ x: p.x * 0.75 + q.x * 0.25, z: p.z * 0.75 + q.z * 0.25 });
      if (i < line.length - 1) next.push({ x: p.x * 0.25 + q.x * 0.75, z: p.z * 0.25 + q.z * 0.75 });
    }
    next.push(line.at(-1)!);
    line = next;
  }
  return line;
}

/** Pieces that follow one another as one line, without a jump at the seam. */
function join(pieces: readonly Point[][], period: number): Point[] {
  const out: Point[] = [];
  for (const piece of pieces) {
    const last = out.at(-1);
    const shift = last && period ? period * Math.round((last.x - piece[0].x) / period) : 0;
    out.push(...piece.slice(last ? 1 : 0).map(({ x, z }) => ({ x: x + shift, z })));
  }
  return out;
}

/**
 * The stretches as public/orogen/historia-ways.js takes them: in fractions of the world, the oldest first, and the towns.
 * `moved` has the towns that are seen elsewhere than the ways found them, by their place in the export.
 */
export function linesOf(world: World, { stretches }: Ways, moved: ReadonlyMap<string, Point> = new Map()) {
  const { settlements, world: { minX, minZ, width, height } } = world.export;
  const born = (stretch: Stretch) => Math.min(...stretch.uses.map(({ from }) => from));
  const order = stretches.map((_, i) => i).sort((a, b) => born(stretches[a]) - born(stretches[b]) || a - b);
  const flat = (points: readonly Point[]) => Float32Array.from(points.flatMap(({ x, z }) => [(x - minX) / width, (z - minZ) / height]));
  const name = (at: Point, turn: number) => `${(at.x - turn * width).toFixed(3)},${at.z.toFixed(3)}`;
  const now = new Map(settlements.flatMap((town) => {
    const to = moved.get(`${town.x},${town.z}`);
    return to ? [[name(drawnAt(world, town), 0), to] as const] : [];
  }));
  // An end goes with its town, also when it lies a turn further round.
  const end = (at: Point) => {
    for (const turn of [0, 1, -1]) {
      const to = now.get(name(at, turn));
      if (to) return { x: to.x + turn * width, z: to.z };
    }
    return at;
  };
  return {
    order,
    lines: order.map((i) => {
      const { kind, line } = stretches[i];
      return { kind, points: flat(line.map((at, k) => (k === 0 || k === line.length - 1 ? end(at) : at))) };
    }),
    towns: flat(settlements.map((town) => moved.get(`${town.x},${town.z}`) ?? drawnAt(world, town))),
  };
}

/** The stretches along the lines found for them on finer ground, in the `order` they were asked for. */
export function alongGround(world: World, { stretches }: Ways, order: readonly number[], lines: readonly Float32Array[]): Stretch[] {
  const { minX, minZ, width, height } = world.export.world;
  const out = [...stretches];
  lines.forEach((points, k) => {
    const line: Point[] = [];
    for (let i = 0; i < points.length; i += 2) line.push({ x: minX + points[i] * width, z: minZ + points[i + 1] * height });
    out[order[k]] = { ...stretches[order[k]], line };
  });
  return out;
}

/** What a stretch was in a year: how good its best way was, and how much went over it. */
export type WayState = 'path' | 'track' | 'paved' | 'disused';

export function stretchAt(stretch: Stretch, year: number, traffic: (route: TradeRoute) => number | undefined):
  { state: WayState; traffic: number; routes: TradeRoute[] } | null {
  const rank: WayState[] = ['disused', 'path', 'track', 'paved'];
  let best = -1;
  let sum = 0;
  const routes = new Set<TradeRoute>();
  for (const { route, from, until } of stretch.uses) {
    if (year < from || year >= until) continue;
    const { road, endedYear } = route;
    const open = endedYear === undefined || endedYear >= year;
    const built = road !== undefined && road.builtYear <= year;
    // Ships leave nothing behind them, and a path nobody walks grows over.
    if (!open && !built) continue;
    const state = !open ? 'disused' : !built ? 'path' : road.pavedYear !== undefined && road.pavedYear <= year ? 'paved' : 'track';
    best = Math.max(best, rank.indexOf(state));
    if (open) sum += traffic(route) ?? 0.3;
    routes.add(route);
  }
  return best < 0 ? null : { state: rank[best], traffic: Math.min(1.2, sum), routes: [...routes] };
}
