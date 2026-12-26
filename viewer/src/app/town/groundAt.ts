import { isPort } from '../ashore.ts';
import { seenAt } from '../mooring.ts';
import type { Land } from '../planetMap.ts';
import type { World } from '../store.ts';
import type { Settlement } from '../types.ts';

/** The ground a town stands on: its height in kilometres, its colour, and the colour of the sea beside it, if there is one. */
export interface TownGround {
  level: number;
  hue: string;
  sea?: string;
  /** Which way the sea lies, if there is any within sight: 0 is east, a quarter turn is south. */
  shore?: number;
}

interface Dug { h: Float32Array; sea: Uint8Array; wat: Uint8Array }

const ROUND = 16384;
const PIXEL = 40030 / ROUND;
/** A port lies this low, so that the water of its plan meets the sea. */
const QUAY = 0.012;
const kept = new WeakMap<Land, Map<string, Promise<TownGround>>>();

const place = (world: World, town: Settlement) => {
  const { minX, minZ, width, height } = world.export.world;
  const { x, z } = seenAt(world, town);
  return { x: ((x - minX) / width) * 100, y: ((z - minZ) / height) * 100 };
};

/** Reads the ground under a town so many kilometres wide, once for each way of painting it. */
export function groundAt(world: World, land: Land, town: Settlement, width: number): Promise<TownGround> {
  const known = kept.get(land) ?? kept.set(land, new Map()).get(land)!;
  const at = place(world, town);
  const name = [town.id, at.x, at.y].join();
  let found = known.get(name);
  if (!found) {
    const down = Math.max(4, Math.round(width / PIXEL));
    const across = Math.min(256, Math.round(down / Math.max(0.05, Math.sin((Math.PI * at.y) / 100))));
    const win = { W: ROUND, x0: Math.round((at.x / 100) * ROUND - across / 2), y0: Math.round((at.y / 200) * ROUND - down / 2), w: across, h: down };
    // Before the ground around it, which waits for this.
    found = land.dig(win, undefined, { order: -1 }).then((dug) => {
      const { h, sea, wat } = dug as Dug;
      const [dry, wet]: number[][] = [[], []];
      sea.forEach((is, i) => { if (is) wet.push(i); else if (!wat[i]) dry.push(i); });
      const pixels = land.paint?.(dug, win).getContext('2d')!.getImageData(0, 0, win.w, win.h).data;
      const mean = (of: number[]) => '#' + [0, 1, 2].map((c) =>
        Math.round(of.reduce((sum, i) => sum + pixels![4 * i + c], 0) / of.length).toString(16).padStart(2, '0')).join('');
      // On the higher ground there is, so that the town looks out from a terrace and not up from a pit.
      const heights = dry.map((i) => h[i]).sort((a, b) => a - b);
      let [east, south] = [0, 0];
      for (const i of wet) {
        const [dx, dy] = [((i % win.w) + 0.5) / win.w - 0.5, (Math.floor(i / win.w) + 0.5) / win.h - 0.5];
        const far = Math.hypot(dx, dy) || 1;
        east += dx / far;
        south += dy / far;
      }
      return {
        shore: Math.hypot(east, south) > 0.12 * wet.length + 2 ? Math.atan2(south, east) : undefined,
        level: isPort(town) || !dry.length ? QUAY : Math.max(QUAY, heights[Math.floor(heights.length * 0.62)]),
        hue: pixels && dry.length ? mean(dry) : '#7c8759',
        sea: pixels && wet.length > 3 ? mean(wet) : undefined,
      };
    });
    known.set(name, found);
  }
  return found;
}
groundAt.place = place;
