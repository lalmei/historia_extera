import type { Habitat } from './stoneAgeModel.ts';
import type { PlanetTerrain } from './terrain.ts';

export interface Route {
  to: number;
  km: number;
  /** Travel effort in equivalent kilometres of easy terrain. */
  cost: number;
  peak: number;
  /** Kilometres at sea in all, and in the longest stretch between landings. */
  sea: number;
  hop: number;
  coastal: boolean;
  /** Pixel centres in travel order. Wrap x at the antimeridian when drawing. */
  points: [number, number][];
}

/** A strait: the widest gap people cross as soon as they have boats and navigation. */
export const STRAIT_KM = 60;
/** The longest voyage over open sea, for a community that has mastered both. */
export const MAX_SEA_KM = 300;

// Multi-source Dijkstra from the potential residential centres. The two
// cheapest fronts meeting on land (or across a strait) define a corridor.
// Other centres become staging points instead of disappearing inside a route.
export function routes(cells: Habitat[], terrain: PlanetTerrain, periodic: boolean) {
  const { width: w, height: h, heightM: z, ocean } = terrain.travel ?? terrain;
  const water = terrain.travel?.water ?? terrain.lake;
  const n = w * h;
  const owner = new Int32Array(n).fill(-1),
    cost = new Float64Array(n).fill(Infinity);
  const km = new Float32Array(n),
    peak = new Float32Array(n),
    shore = new Float32Array(n);
  const parent = new Int32Array(n).fill(-1);
  const heap: number[] = [],
    pos = new Int32Array(n).fill(-1);
  function put(k: number, i: number) {
    heap[k] = i;
    pos[i] = k;
  }
  function push(i: number) {
    let k = pos[i] < 0 ? heap.length : pos[i];
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (cost[heap[p]] <= cost[i]) break;
      put(k, heap[p]);
      k = p;
    }
    put(k, i);
  }
  function pop() {
    const first = heap[0],
      last = heap.pop()!;
    pos[first] = -2;
    if (heap.length) {
      let k = 0;
      while (2 * k + 1 < heap.length) {
        let j = 2 * k + 1;
        if (j + 1 < heap.length && cost[heap[j + 1]] < cost[heap[j]]) j++;
        if (cost[last] <= cost[heap[j]]) break;
        put(k, heap[j]);
        k = j;
      }
      put(k, last);
    }
    return first;
  }
  // Match surfaceOf's half-pixel offset. At higher resolutions rounding
  // down the region centre directly can place the source offshore.
  function sample(f: number, coarse: number, fine: number) {
    return Math.floor(((Math.floor(f * coarse) + 0.5) / coarse) * fine);
  }
  cells.forEach((c, id) => {
    const i = sample(c.y, terrain.height, h) * w + sample(c.x, terrain.width, w);
    if (ocean[i] || water[i] || z[i] > 5400) return;
    owner[i] = id;
    cost[i] = 0;
    peak[i] = Math.max(0, z[i]);
    push(i);
  });
  const dy = (Math.PI * 6371) / h;
  const dx = Float64Array.from(
    { length: h },
    (_, y) => (Math.sin((Math.PI * (y + 0.5)) / h) * 2 * Math.PI * 6371) / w,
  );
  function next(i: number, dir: number) {
    if (dir === 1 && i % w === w - 1) return periodic ? i + 1 - w : -1;
    if (dir === -1 && i % w === 0) return periodic ? i - 1 + w : -1;
    return i + dir;
  }
  const dirs = [1, -1, w, -w];
  type Link = Omit<Route, 'points'> & { a: number; b: number };
  const links = cells.map(() => new Map<number, Link>());
  function join(a: number, b: number, length: number, total: number, sea: number, hop = sea) {
    const from = owner[a],
      to = owner[b];
    if (to < 0 || from === to) return;
    // One expedition can provision only a finite chain of temporary camps.
    if (length > 2400 || total > 6200) return;
    const key = sea ? ~to : to;
    if ((links[from].get(key)?.cost ?? Infinity) <= total) return;
    const route = {
      to,
      km: length,
      cost: total,
      peak: Math.max(peak[a], peak[b]),
      sea,
      hop,
      coastal: sea > 0 || shore[a] + shore[b] > length * 0.22,
      a,
      b,
    };
    links[from].set(key, route);
    links[to].set(sea ? ~from : from, { ...route, to: from, a: b, b: a });
  }
  // Transit can cross arid, cold and barren ground. Transporting water
  // and provisions there costs more than following a productive valley.
  const burden = new Float32Array(terrain.width * terrain.height);
  for (let i = 0; i < burden.length; i++) {
    const food = terrain.food ? terrain.food.wild[i] + terrain.food.fish[i] : 0.15;
    burden[i] =
      Math.max(0, 1 - terrain.rainfallMm[i] / 400) +
      Math.max(0, 5 - terrain.temperatureC[i]) / 25 +
      0.45 * Math.max(0, 1 - food / 0.15);
  }
  function friction(i: number) {
    const j =
      Math.floor(((Math.floor(i / w) + 0.5) * terrain.height) / h) * terrain.width +
      Math.floor((((i % w) + 0.5) * terrain.width) / w);
    return burden[j] + (Math.max(0, z[i]) / 2400) ** 3;
  }
  const beaches: number[] = [];
  while (heap.length) {
    const a = pop(),
      y = Math.floor(a / w);
    const beach = dirs.some((dir) => ocean[next(a, dir)]);
    // Low shore cells approximate places where a dugout could be carried
    // to the water. A coast flag alone does not make a cliff a landing site.
    if (beach && z[a] <= 250) beaches.push(a);
    const here = friction(a);
    for (const dir of dirs) {
      const b = next(a, dir);
      if (b < 0 || b >= n || water[b] || ocean[b] || z[b] > 5400) continue;
      const step = Math.abs(dir) === 1 ? dx[y] : dy;
      const effort = step * (1 + 0.5 * (here + friction(b))) + Math.abs(z[b] - z[a]) * 0.012;
      if (pos[b] === -2) {
        join(a, b, km[a] + step + km[b], cost[a] + effort + cost[b], 0);
        continue;
      }
      if (cost[a] + effort >= cost[b] || cost[a] + effort > 6200) continue;
      owner[b] = owner[a];
      parent[b] = a;
      cost[b] = cost[a] + effort;
      km[b] = km[a] + step;
      peak[b] = Math.max(peak[a], z[b]);
      shore[b] = shore[a] + (beach ? step : 0);
      push(b);
    }
  }
  for (const a of beaches)
    for (const dir of dirs) {
      let b = next(a, dir),
        sea = 0;
      const step = Math.abs(dir) === 1 ? dx[Math.floor(a / w)] : dy;
      while (ocean[b] && sea <= STRAIT_KM) {
        sea += step;
        b = next(b, dir);
      }
      if (sea > 0 && sea <= STRAIT_KM && b >= 0 && b < n && owner[b] >= 0 && z[b] <= 250)
        join(a, b, km[a] + sea + step + km[b], cost[a] + sea * 3 + step + cost[b], sea);
    }
  const land = voyages();

  // Lands that no overland route or strait connects can still be a voyage
  // apart. Carry the same fronts on from the beaches, over open water and
  // across the islands too small to hold a region, where crews land and rest.
  // Skill limits the longest hop. Effort counts all the sea along the way.
  function voyages() {
    const land = cells.map(() => -1);
    for (let i = 0; i < cells.length; i++) {
      if (land[i] >= 0) continue;
      land[i] = i;
      const members = [i];
      for (const m of members)
        for (const { to } of links[m].values())
          if (land[to] < 0) {
            land[to] = i;
            members.push(to);
          }
    }
    const atSea = new Float32Array(n),
      leg = new Float32Array(n),
      longest = new Float32Array(n);
    function step(a: number, b: number, length: number) {
      const wet = ocean[a] && ocean[b] ? length : ocean[a] || ocean[b] ? length / 2 : 0;
      // Between water and land, only a low shore will do.
      if (wet && z[ocean[a] ? b : a] > 250 && !(ocean[a] && ocean[b])) return;
      const dry = length - wet;
      const effort = wet * 3 + (dry && dry * (1 + 0.5 * (ocean[a] ? friction(b) : friction(a))));
      if (pos[b] === -2) {
        if (land[owner[a]] === land[owner[b]]) return;
        const hop = Math.max(longest[a], longest[b], leg[a] + wet + leg[b]);
        if (hop <= MAX_SEA_KM)
          join(a, b, km[a] + length + km[b], cost[a] + effort + cost[b], atSea[a] + wet + atSea[b], hop);
        return;
      }
      const total = cost[a] + effort,
        hop = leg[a] + wet;
      if (total >= cost[b] || total > 6200 || hop > MAX_SEA_KM || km[a] + length > 2400) return;
      owner[b] = owner[a];
      parent[b] = a;
      cost[b] = total;
      km[b] = km[a] + length;
      peak[b] = ocean[b] ? peak[a] : Math.max(peak[a], z[b]);
      atSea[b] = atSea[a] + wet;
      leg[b] = ocean[b] ? hop : 0;
      longest[b] = Math.max(longest[a], hop);
      push(b);
    }
    const across = (a: number, dir: number) => (Math.abs(dir) === 1 ? dx[Math.floor(a / w)] : dy);
    for (const a of beaches)
      for (const dir of dirs) {
        const b = next(a, dir);
        if (ocean[b]) step(a, b, across(a, dir));
      }
    while (heap.length) {
      const a = pop();
      for (const dir of dirs) {
        const b = next(a, dir);
        if (b >= 0 && b < n && !water[b] && (ocean[b] || z[b] <= 5400)) step(a, b, across(a, dir));
      }
      if (!ocean[a]) continue;
      for (const ns of [w, -w])
        for (const ew of [1, -1]) {
          const side = next(a, ew),
            b = side < 0 ? -1 : side + ns;
          // Never slip between two lands that touch at a corner.
          if (b >= 0 && b < n && ocean[side] && ocean[a + ns] && ocean[b])
            step(a, b, Math.hypot(across(a, 1), dy));
        }
    }
    return land;
  }
  function trace(i: number) {
    const points: Route['points'] = [];
    while (i >= 0) {
      points.push([((i % w) + 0.5) / w, (Math.floor(i / w) + 0.5) / h]);
      i = parent[i];
    }
    return points;
  }
  cells.forEach((cell, i) => {
    cell.routes = Array.from(links[i].values(), ({ a, b, ...route }) => ({
      ...route,
      points: trace(a).reverse().concat(trace(b)),
    }));
  });
  // The people nearest the best beach need not be sailors. Coastal neighbours
  // can march to it, through that community, and put to sea from there.
  const marches = cells.map((cell, i) => {
    const found = new Map<number, Route>();
    if (!cell.coast) return found;
    for (const walk of cell.routes!) {
      if (walk.sea) continue;
      for (const sail of cells[walk.to].routes!) {
        if (land[sail.to] === land[i] || links[i].has(~sail.to)) continue;
        const km = walk.km + sail.km,
          cost = walk.cost + sail.cost;
        if (km > 2400 || cost > 6200 || cost >= (found.get(sail.to)?.cost ?? Infinity)) continue;
        const points = walk.points.concat(sail.points.slice(1));
        found.set(sail.to, { ...sail, km, cost, peak: Math.max(walk.peak, sail.peak), points });
      }
    }
    return found;
  });
  marches.forEach((found, i) => cells[i].routes!.push(...found.values()));
}
