import type { DecodedRaster } from './store.ts';
import type { Point } from './mapView.ts';

export interface Surface {
  surface: HTMLCanvasElement;
  sea?: HTMLCanvasElement;
}

export interface Projection {
  project(point: Point): Point | null;
  ground(x: number, y: number): Point | null;
}

// Only library URLs can refer to a companion on the local server. A copied export
// from another origin must never pick up a local planet with the same basename.
export function companionName(source: string, base: string) {
  const url = new URL(source, base);
  if (url.origin !== new URL(base).origin) return;
  return /^\/worlds\/(world-s\d+-y\d+-c\d+-z\d+(?:-ewp)?(?:-p\d+)?-orogen\.json\.gz)$/.exec(url.pathname)?.[1];
}

/** The export uses square samples. Evolution expects two columns per row of latitude. */
export function planetRaster(raster: DecodedRaster) {
  const { resolution: h, minHeight, maxHeight } = raster;
  const w = h * 2;
  const heightM = new Float32Array(w * h);
  const ocean = new Uint8Array(w * h);
  const water = new Uint8Array(w * h);
  for (let i = 0; i < h * h; i++) {
    const biome = raster.biomeAt(i);
    const value = minHeight + (maxHeight - minHeight) * raster.height[i] / 255;
    heightM[2 * i] = heightM[2 * i + 1] = value;
    ocean[2 * i] = ocean[2 * i + 1] = Number(biome === 'Ocean');
    water[2 * i] = water[2 * i + 1] = Number(biome === 'Lake');
  }
  return { w, h, heightM, ocean, water };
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
