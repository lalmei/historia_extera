import type { DecodedRaster } from './store.ts';
import type { Point } from './mapView.ts';
import type { CloudCover, PlanetTerrain } from './evolution/terrain.ts';

export interface Surface {
  surface: HTMLCanvasElement;
  sea?: HTMLCanvasElement;
  /** Over the globe, drifting. */
  clouds?: CloudCover;
  /** Draws what is seen from near, finer than the surface. */
  fine?: FineGround;
  /** Heights and pictures of any window of the ground, for the relief. */
  land?: Land;
}

/** What public/orogen/historia-detail.js gives historia-land.js. */
export interface Land {
  /** Whether it is painted as seen from space, which clouds belong to. */
  space?: boolean;
  dig(window: object, signal?: AbortSignal, ticket?: { order: number }): Promise<object>;
  paint?(ground: object, window: object): HTMLCanvasElement;
}

/** A tile of the ground, as public/orogen/historia-detail.js paints it. */
export interface GroundTile { L: number; tx: number; ty: number }

export interface FineGround {
  tiles: { onTile: (() => void) | null };
  want(places: ([number, number] | null)[], pixels: number): unknown;
  rest(): void;
  painted(): GroundTile[];
  paint(tile: GroundTile): HTMLCanvasElement;
  size: { tile: number; slot: number };
}

export interface Projection {
  project(point: Point): Point | null;
  ground(x: number, y: number): Point | null;
}

// Only library URLs can refer to a companion on the local server. A copied export
// from another origin must never pick up a local planet with the same basename.
export function companionName(source: string, base: string, root = import.meta.env?.BASE_URL ?? '/') {
  const url = new URL(source, base);
  const home = root.replace(/\/?$/, '/');
  if (url.origin !== new URL(base).origin || !url.pathname.startsWith(home)) return;
  return /^worlds\/(world-s\d+-y\d+-c\d+-z\d+(?:-ewp)?(?:-ways)?(?:-f[0-9a-f]+)?(?:-h\d+)?(?:-g\d+)?(?:-d[0-9a-f]{8})?(?:-p\d+)?-orogen\.json\.gz)$/.exec(url.pathname.slice(home.length))?.[1];
}

/** What a planet's surface is painted from: two columns per row of latitude, from the north-west. */
export interface PlanetRaster {
  w: number;
  h: number;
  heightM: ArrayLike<number>;
  ocean: ArrayLike<number>;
  water: ArrayLike<number>;
}

/** The planet's own relief where the engine exported it, or else the square samples every world has. */
export function reliefOf(raster: DecodedRaster): PlanetRaster {
  if (raster.relief) return raster.relief;
  const { resolution: n, minHeight, maxHeight } = raster;
  const heightM = new Float32Array(n * n), ocean = new Uint8Array(n * n), water = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const biome = raster.biomeAt(i);
    heightM[i] = minHeight + (maxHeight - minHeight) * raster.height[i] / 255;
    ocean[i] = Number(biome === 'Ocean');
    water[i] = Number(biome === 'Lake');
  }
  return { w: n, h: n, heightM, ocean, water };
}

/** The same with two columns to a row, the square samples stretched. */
export function planetRaster(raster: DecodedRaster): PlanetRaster {
  const relief = reliefOf(raster), { w: n, h } = relief;
  if (n === 2 * h) return relief;
  const stretch = (samples: ArrayLike<number>, out: Float32Array | Uint8Array) => {
    for (let i = 0; i < n * h; i++) out[2 * i] = out[2 * i + 1] = samples[i];
    return out;
  };
  return {
    w: 2 * n, h,
    heightM: stretch(relief.heightM, new Float32Array(2 * n * h)),
    ocean: stretch(relief.ocean, new Uint8Array(2 * n * h)),
    water: stretch(relief.water, new Uint8Array(2 * n * h)),
  };
}

/** A region has one marker even when several armies fought there in one year.
 * Give the battle chosen in the inspector priority over the first one recorded. */
export function regionalBattles<T extends { id: string; regionId: string }>(
  battles: readonly T[], selected?: string,
) {
  const markers = new Map<string, T>();
  for (const battle of battles) {
    if (!markers.has(battle.regionId) || battle.id === selected) markers.set(battle.regionId, battle);
  }
  return [...markers.values()];
}

/** The finest relief a planet's terrain carries. */
export function terrainRaster({ width, height, heightM, ocean, lake, travel }: PlanetTerrain): PlanetRaster {
  return travel
    ? { w: travel.width, h: travel.height, heightM: travel.heightM, ocean: travel.ocean, water: travel.water }
    : { w: width, h: height, heightM, ocean, water: lake };
}

/** Undo the engine's packing: steps from the cell to the west, low bytes before high ones. */
export function unpackRelief(width: number, height: number, elevation: Uint8Array, lakes: Uint8Array): PlanetRaster | undefined {
  const cells = width * height;
  if (!cells || width !== 2 * height || elevation.length !== 2 * cells || lakes.length !== Math.ceil(cells / 8)) return;
  const heightM = new Int16Array(cells), ocean = new Uint8Array(cells), water = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    // An Int16Array wraps as the engine's two's complement does.
    heightM[i] = (i % width ? heightM[i - 1] : 0) + (elevation[i] | elevation[cells + i] << 8);
    ocean[i] = Number(heightM[i] < 0);
    water[i] = lakes[i >> 3] >> (i & 7) & 1;
  }
  return { w: width, h: height, heightM, ocean, water };
}

/** An SVG path in percent, cut where it crosses the antimeridian rather than drawn back across the world. */
export function pathRuns(points: readonly (readonly [number, number])[]) {
  let last: number | undefined;
  return points.map(([x, y]) => {
    const command = last === undefined || Math.abs(x - last) > 0.5 ? 'M' : 'L';
    last = x;
    return command + +(x * 100).toFixed(3) + ' ' + +(y * 100).toFixed(3);
  }).join('');
}
