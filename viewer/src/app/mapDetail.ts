import { BIOME_ORDER, type Biome } from './types.ts';

/** The kind of country of each place, as its number in `BIOME_ORDER`, over the whole world. */
export interface Cover { w: number; h: number; kind: Uint8Array }

/** Metres above which no tree grows (Biome.cs). */
const TREE_LINE = 2100;
const WATERS = [BIOME_ORDER.indexOf('Ocean'), BIOME_ORDER.indexOf('Lake')];

/** The country a climate makes, by the engine's own rules (Biome.cs), for a planet whose chronicle has not begun. */
export function biomeOf(metres: number, celsius: number, rainMm: number): Biome {
  const rain = Math.min(1, rainMm / 2000);
  if (metres >= TREE_LINE) return celsius < -8 ? 'Glacier' : 'Alpine';
  if (celsius < -10) return 'Glacier';
  if (celsius < -2) return 'Tundra';
  if (rain > 0.88 && metres < 220) return 'Wetland';
  if (celsius < 6) return rain < 0.25 ? 'Steppe' : 'Taiga';
  if (celsius < 20) return rain < 0.18 ? 'Desert' : rain < 0.38 ? 'Steppe' : rain < 0.58 ? 'Grassland' : 'TemperateForest';
  return rain < 0.2 ? 'Desert' : rain < 0.48 ? 'Savanna' : 'TropicalForest';
}

/**
 * The cover with its waters given to the land beside them, ring by ring. A coast drawn finer than the samples has land
 * where they saw the sea, and it is the country behind it that reaches the shore.
 */
export function landCover(w: number, h: number, at: (index: number) => number): Cover {
  const kind = Uint8Array.from({ length: w * h }, (_, i) => at(i));
  const dry = Uint8Array.from(kind, k => Number(!WATERS.includes(k)));
  let edge: number[] = [];
  for (let i = 0; i < w * h; i++) if (dry[i]) edge.push(i);
  while (edge.length) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % w, row = i - x;
      for (const beside of [row + (x + 1) % w, row + (x + w - 1) % w, i - w, i + w]) {
        if (beside < 0 || beside >= w * h || dry[beside]) continue;
        dry[beside] = 1;
        kind[beside] = kind[i];
        next.push(beside);
      }
    }
    edge = next;
  }
  return { w, h, kind };
}

/** The part of the world a view shows, in fractions from the north-west corner. `x` may lie past an edge. */
export interface Window { x: number; y: number; width: number; height: number }

/**
 * The window that holds the places a view sees, each as degrees east and north or null off the planet, with a margin
 * around it. None when most of the view is off the planet, or when the window would be nearly all of the world.
 */
export function windowOf(places: readonly (readonly [number, number] | null)[], margin = 0.15): Window | undefined {
  const seen = places.filter(place => place !== null);
  if (seen.length < 0.6 * places.length) return;
  const middle = seen[seen.length >> 1][0];
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const [longitude, latitude] of seen) {
    const near = longitude - 360 * Math.round((longitude - middle) / 360);
    west = Math.min(west, near);
    east = Math.max(east, near);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  const width = (east - west) * (1 + 2 * margin) / 360, height = (north - south) * (1 + 2 * margin) / 180;
  if (!(width > 0) || !(height > 0) || width > 0.45) return;
  const x = (west + 180) / 360 - margin * (east - west) / 360;
  const top = (90 - north) / 180 - margin * (north - south) / 180;
  const y = Math.max(0, top);
  return { x, y, width, height: Math.min(1, top + height) - y };
}

/** How wide roads and borders are drawn on the ground of a globe, thinner in steps as the reader comes closer. */
export const groundLines = (zoom: number, steps = 1.5) =>
  0.37 * 2 ** (-0.75 / steps * Math.round(steps * Math.log2(Math.max(1, zoom))));

/** Stretches of river as historia-ground.js takes them: both ends as fractions of the world, and the size, up to one. */
export function riverStretches(
  rivers: readonly { x1: number; z1: number; x2: number; z2: number; strength: number }[],
  { minX, minZ, width, height }: { minX: number; minZ: number; width: number; height: number },
): Float32Array {
  return Float32Array.from(rivers.flatMap(({ x1, z1, x2, z2, strength }) =>
    [(x1 - minX) / width, (z1 - minZ) / height, (x2 - minX) / width, (z2 - minZ) / height, strength]));
}

interface Reach { x1: number; z1: number; x2: number; z2: number; strength: number }

/**
 * Each stretch of river as a curve, in 0–100 space. The engine's rivers go from cell to cell, and a corner at every cell
 * looks like a canal. A stretch runs from its own middle round the corner to the middle of the next.
 */
export function riverPaths(world: { rivers: readonly Reach[]; minX: number; minZ: number; width: number; height: number }) {
  const at = (x: number, z: number) =>
    `${+((x - world.minX) / world.width * 100).toFixed(3)} ${+((z - world.minZ) / world.height * 100).toFixed(3)}`;
  const middle = ({ x1, z1, x2, z2 }: Reach) => at((x1 + x2) / 2, (z1 + z2) / 2);
  const starts = new Map(world.rivers.map(reach => [`${reach.x1},${reach.z1}`, reach]));
  const ends = new Set(world.rivers.map(reach => `${reach.x2},${reach.z2}`));
  return world.rivers.map(reach => {
    const next = starts.get(`${reach.x2},${reach.z2}`);
    const source = ends.has(`${reach.x1},${reach.z1}`) ? '' : `M${at(reach.x1, reach.z1)}L${middle(reach)}`;
    const corner = at(reach.x2, reach.z2);
    return { strength: reach.strength, path: `${source}M${middle(reach)}${next ? `Q${corner} ${middle(next)}` : `L${corner}`}` };
  });
}
