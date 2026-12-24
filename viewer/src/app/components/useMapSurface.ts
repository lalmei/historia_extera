import { useEffect, useMemo, useState } from 'react';
import { companionName, planetRaster, type Surface } from '../planetMap';
import { planetURL } from '../evolution/planet';
import type { DecodedRaster } from '../store';
import { terrainCanvas, type TerrainLayer } from '../terrainCanvas';

interface Painter {
  relief(raster: ReturnType<typeof planetRaster>): Surface;
  savedRaster(file: Blob, signal: AbortSignal): Promise<ReturnType<typeof planetRaster>>;
}

// Keep only the painted terrain when leaving the map, never the archive or the
// decoded geological history. A newly opened world has its own raster identity.
const detailed = new WeakMap<DecodedRaster, Surface>();

export function useMapSurface(raster: DecodedRaster, source: string, layer: TerrainLayer | 'planet') {
  const [planet, setPlanet] = useState(() => detailed.get(raster));
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>(planet ? 'ready' : 'loading');
  const fallback = useMemo(() => ({
    surface: terrainCanvas(raster, layer === 'planet' ? 'biome' : layer),
  }), [raster, layer]);

  useEffect(() => {
    if (detailed.has(raster)) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const url = new URL(import.meta.env.BASE_URL + 'orogen/historia-relief.js', location.href).href;
      const painter: Painter = await import(/* @vite-ignore */ url);
      if (signal.aborted) return;
      const preview = painter.relief(planetRaster(raster));
      setPlanet(preview);
      const name = companionName(source, location.href);
      if (name) {
        const response = await fetch(planetURL(name), { signal });
        if (!response.ok) throw new Error('Planet unavailable');
        const saved = await painter.savedRaster(await response.blob(), signal);
        if (signal.aborted) return;
        const result = painter.relief(saved);
        detailed.set(raster, result);
        setPlanet(result);
      } else {
        detailed.set(raster, preview);
      }
      setState('ready');
    }
    load().catch(() => { if (!signal.aborted) setState('unavailable'); });
    return () => controller.abort();
  }, [raster, source]);
  return { base: layer === 'planet' && planet ? planet : fallback, state };
}
