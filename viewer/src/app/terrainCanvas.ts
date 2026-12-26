import type { DecodedRaster } from './store';
import { FLAG_COAST, type Biome } from './types';

export type TerrainLayer = 'biome' | 'height' | 'habitability';
/** With the two a map can also draw finer than the chronicle's raster. */
export type GroundLayer = TerrainLayer | 'planet' | 'satellite';

const BIOME_COLOURS: Record<Biome, [number, number, number]> = {
  Ocean: [42, 74, 105],
  Lake: [74, 120, 158],
  Glacier: [236, 240, 244],
  Tundra: [168, 172, 158],
  Taiga: [70, 100, 82],
  TemperateForest: [70, 118, 74],
  Grassland: [140, 164, 90],
  Steppe: [176, 168, 112],
  Desert: [206, 186, 134],
  Savanna: [186, 170, 96],
  TropicalForest: [46, 106, 62],
  Wetland: [96, 122, 104],
  Alpine: [148, 146, 148],
};

/** Paint the exported terrain once at its native raster resolution. */
export function terrainCanvas(raster: DecodedRaster, layer: TerrainLayer = 'biome'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = raster.resolution;
  const context = canvas.getContext('2d');
  if (!context) return canvas;

  const { resolution } = raster;
  const image = context.createImageData(resolution, resolution);

  const span = Math.max(1e-6, raster.maxHeight - raster.minHeight);
  // Where sea level sits in the quantised 0–255 range.
  const seaByte = ((0 - raster.minHeight) / span) * 255;

  for (let i = 0; i < resolution * resolution; i++) {
    const heightByte = raster.height[i];
    const biome = raster.biomeAt(i);
    const submerged = heightByte < seaByte;

    let r: number;
    let g: number;
    let b: number;

    if (layer === 'height') {
      if (submerged) {
        const depth = seaByte <= 0 ? 0 : heightByte / seaByte;
        r = 18 + depth * 30;
        g = 40 + depth * 50;
        b = 78 + depth * 60;
      } else {
        const above = (heightByte - seaByte) / Math.max(1, 255 - seaByte);
        r = 96 + above * 150;
        g = 120 + above * 110;
        b = 84 + above * 100;
      }
    } else if (layer === 'habitability') {
      if (submerged) {
        [r, g, b] = [34, 52, 72];
      } else {
        // Painted from biome habitability as a stand-in, since per-pixel scores
        // are a region-level quantity rather than a raster plane.
        const habitable = !['Ocean', 'Lake', 'Glacier', 'Alpine'].includes(biome);
        const warm = ['Grassland', 'TemperateForest', 'Savanna', 'TropicalForest'].includes(
          biome,
        );
        if (!habitable) [r, g, b] = [110, 110, 116];
        else if (warm) [r, g, b] = [96, 152, 84];
        else [r, g, b] = [158, 150, 104];
      }
    } else {
      [r, g, b] = BIOME_COLOURS[biome] ?? [120, 120, 120];
      // Shade by elevation so relief reads through flat biome colour.
      if (!submerged) {
        const relief = 0.82 + ((heightByte - seaByte) / Math.max(1, 255 - seaByte)) * 0.42;
        r = Math.min(255, r * relief);
        g = Math.min(255, g * relief);
        b = Math.min(255, b * relief);
      }
    }

    if ((raster.flags[i] & FLAG_COAST) !== 0) {
      r = Math.min(255, r * 0.82);
      g = Math.min(255, g * 0.86);
      b = Math.min(255, b * 0.94);
    }

    const offset = i * 4;
    image.data[offset] = r;
    image.data[offset + 1] = g;
    image.data[offset + 2] = b;
    image.data[offset + 3] = 255;
  }

  context.putImageData(image, 0, 0);
  return canvas;
}
