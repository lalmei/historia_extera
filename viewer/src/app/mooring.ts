import { drawnAt, isPort } from './ashore.ts';
import type { Land } from './planetMap.ts';
import type { World } from './store.ts';
import { widthInRelief } from './town/onMap.ts';

/** A place on the map in hundredths of its sides. */
export interface Spot { x: number; y: number }
type Place = { x: number; z: number };

const ROUND = 8192;
const PIXEL = 40030 / ROUND;
/** How far a town may be moved, in kilometres. */
const FAR = 95;

const moored = new WeakMap<World, Map<string, Place>>();
const named = ({ x, z }: Place) => `${x},${z}`;

/**
 * Where a place is seen on the ground of the maps. `drawnAt` knows only the coarse cells of the chronicle; on the fine
 * ground its ports can lie out at sea. Until `moorTowns` has looked, and for what it did not move, both are the same.
 */
export const seenAt = (world: World, place: Place): Place => moored.get(world)?.get(named(place)) ?? drawnAt(world, place);

/** Finds the shore for the ports and dry ground for the rest. The places count from when the result is given to `moor`. */
export async function moorTowns(world: World, land: Land): Promise<Map<string, Place>> {
  const { settlements, world: { minX, minZ, width, height } } = world.export;
  const towns = settlements.map((town) => {
    const { x, z } = drawnAt(world, town);
    return { id: town.id, peak: town.peakPopulation, x: ((x - minX) / width) * 100, y: ((z - minZ) / height) * 100, town };
  });
  const grounds = await Promise.all(towns.map(async ({ x, y }) => {
    const narrow = Math.max(0.05, Math.sin((Math.PI * y) / 100));
    const h = 2 * Math.ceil(FAR / PIXEL);
    const w = Math.min(512, 2 * Math.ceil(FAR / PIXEL / narrow));
    const [x0, y0] = [Math.floor((x / 100) * ROUND - w / 2), Math.floor((y / 200) * ROUND - h / 2)];
    const { sea, wat } = await land.dig({ W: ROUND, x0, y0, w, h }, undefined, { order: 0 }) as { sea: Uint8Array; wat: Uint8Array };
    return { w, h, x0, y0, narrow, sea, wat, x: (x / 100) * ROUND - x0, y: (y / 200) * ROUND - y0, pixel: PIXEL };
  }));

  // The largest first, and none on top of another. Those that stay are there from the start.
  const out = new Map<string, Place>();
  const put: (Spot & { wide: number })[] = [];
  const moves: number[] = [];
  towns.forEach((one, i) => {
    if (isPort(one.town) || isWet(grounds[i])) moves.push(i);
    else put.push({ x: (one.x / 100) * ROUND, y: (one.y / 200) * ROUND, wide: widthInRelief(one.peak) });
  });
  for (const i of moves.sort((a, b) => towns[b].peak - towns[a].peak || a - b)) {
    const { peak, town } = towns[i];
    const ground = grounds[i];
    const wide = widthInRelief(peak);
    const others = put.map((other) => ({
      x: other.x - ROUND * Math.round((other.x - ground.x0 - ground.x) / ROUND) - ground.x0, y: other.y - ground.y0, apart: 0.62 * (wide + other.wide),
    }));
    const at = berth(ground, isPort(town) ? 0.3 * wide : null, others) ?? ground;
    put.push({ x: ground.x0 + at.x, y: ground.y0 + at.y, wide });
    if (at !== ground) out.set(named(town), { x: minX + wrap((ground.x0 + at.x) / ROUND) * width, z: minZ + (((ground.y0 + at.y) * 2) / ROUND) * height });
  }
  return out;
}

export const moor = (world: World, places: Map<string, Place>) => { moored.set(world, places); };

const wrap = (share: number) => share - Math.floor(share);

/** The ground around a town, in pixels `pixel` kilometres wide, and where in it the town is. */
export interface Around { w: number; h: number; narrow: number; sea: Uint8Array; wat: Uint8Array; x: number; y: number; pixel: number }

const under = ({ w, h, x, y }: Around) => Math.min(h - 1, Math.max(0, Math.floor(y))) * w + Math.min(w - 1, Math.max(0, Math.floor(x)));
const isWet = (ground: Around) => Boolean(ground.sea[under(ground)] || ground.wat[under(ground)]);

/**
 * The best place for a town near where it was: on dry ground, `off` kilometres from the sea for a port, and as many
 * kilometres from others as they ask for. Null when there is none, or no shore to look for.
 */
export function berth(ground: Around, off: number | null, others: readonly (Spot & { apart: number })[] = []): Spot | null {
  const { w, h, narrow, sea, wat, x, y, pixel } = ground;
  // The water that touches land.
  const coast: number[] = [];
  for (let i = 0; i < sea.length; i++) {
    const c = i % w;
    if (sea[i] && (c && !sea[i - 1] || c < w - 1 && !sea[i + 1] || i >= w && !sea[i - w] || i < sea.length - w && !sea[i + w])) coast.push(i);
  }
  if (off !== null && !coast.length) return null;
  let [best, at]: [number, Spot | null] = [Infinity, null];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c;
      if (sea[i] || wat[i]) continue;
      const moved = Math.hypot((c + 0.5 - x) * narrow, r + 0.5 - y) * pixel;
      if (moved > FAR || moved >= best) continue;
      let cost = moved;
      if (off !== null) {
        let near = Infinity;
        for (const k of coast) near = Math.min(near, Math.hypot((c - (k % w)) * narrow, r - Math.floor(k / w)));
        cost += 2 * Math.abs(near * pixel - off);
      }
      for (const other of others) cost += 1.5 * Math.max(0, other.apart - Math.hypot((c + 0.5 - other.x) * narrow, r + 0.5 - other.y) * pixel);
      if (cost >= best) continue;
      // An islet no larger than its houses is no place for a town.
      let wet = 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [cc, rr] = [c + Math.round((dc * 2) / narrow), r + dr * 2];
        if (cc >= 0 && cc < w && rr >= 0 && rr < h && sea[rr * w + cc]) wet++;
      }
      cost += 12 * Math.max(0, wet - 1);
      if (cost < best) [best, at] = [cost, { x: c + 0.5, y: r + 0.5 }];
    }
  }
  return at;
}
