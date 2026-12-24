import { useEffect, useMemo, useState } from 'react';
import { companionName, planetRaster, terrainRaster, type PlanetRaster, type Surface } from '../planetMap';
import { planetURL } from '../evolution/planet';
import type { PlanetTerrain } from '../evolution/terrain';
import type { DecodedRaster } from '../store';
import { terrainCanvas, type TerrainLayer } from '../terrainCanvas';

interface Painter {
  relief(raster: PlanetRaster): Surface;
  savedRaster(file: Blob, signal: AbortSignal): Promise<PlanetRaster>;
}

const painter = (): Promise<Painter> => import(
  /* @vite-ignore */ new URL(import.meta.env.BASE_URL + 'orogen/historia-relief.js', location.href).href
);

// Keep only the painted terrain when leaving the map, never the archive or the
// decoded geological history. A newly opened world has its own raster identity.
const detailed = new WeakMap<DecodedRaster, Surface>();
const planets = new WeakMap<PlanetTerrain, Surface>();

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
      const { relief, savedRaster } = await painter();
      if (signal.aborted) return;
      const preview = relief(planetRaster(raster));
      setPlanet(preview);
      // A chronicle with the planet's own relief needs nothing more. Older ones have only coarse
      // samples, so the relief is read from the planet's archive, over a hundred megabytes.
      const name = raster.relief ? undefined : companionName(source, location.href);
      if (name) {
        const response = await fetch(planetURL(name), { signal });
        if (!response.ok) throw new Error('Planet unavailable');
        const saved = await savedRaster(await response.blob(), signal);
        if (signal.aborted) return;
        const result = relief(saved);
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

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  return surface;
}

/** Everything but the sea and lakes, and the planet dimmed for a layer to be read over it. */
function underlay({ surface }: Surface, terrain: PlanetTerrain) {
  const { w, h, ocean, water } = terrainRaster(terrain);
  const mask = canvas(w, h), pixels = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) pixels.data[4 * i + 3] = ocean[i] || water[i] ? 0 : 255;
  mask.getContext('2d')!.putImageData(pixels, 0, 0);

  const { width, height } = surface;
  const land = canvas(width, height), ctx = land.getContext('2d')!;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, width, height);

  const dimmed = canvas(width, height), under = dimmed.getContext('2d')!;
  under.drawImage(surface, 0, 0);
  under.fillStyle = 'rgba(0, 0, 0, 0.16)';
  under.fillRect(0, 0, width, height);
  under.drawImage(land, 0, 0);
  return { mask, dimmed };
}

/** The planet's surface as every era paints it, with an optional layer over its land. */
export function usePlanetSurface(terrain: PlanetTerrain, overlay?: ImageData): Surface {
  const [plain, setPlain] = useState(() => planets.get(terrain));
  useEffect(() => {
    let live = true;
    const known = planets.get(terrain);
    if (known) setPlain(known);
    else {
      // Without it the places are still marked, on a bare globe.
      painter().then(({ relief }) => {
        const painted = relief(terrainRaster(terrain));
        planets.set(terrain, painted);
        if (live) setPlain(painted);
      }).catch(cause => console.error(cause));
    }
    return () => { live = false; };
  }, [terrain]);

  const bare = useMemo(() => {
    const surface = canvas(2, 1), ctx = surface.getContext('2d')!;
    ctx.fillStyle = '#12233f';
    ctx.fillRect(0, 0, 2, 1);
    return { surface };
  }, []);
  const wanted = Boolean(overlay);
  const under = useMemo(() => plain && wanted ? underlay(plain, terrain) : undefined, [plain, terrain, wanted]);

  return useMemo(() => {
    if (!plain) return bare;
    if (!overlay || !under) return plain;
    const cells = canvas(overlay.width, overlay.height);
    cells.getContext('2d')!.putImageData(overlay, 0, 0);
    const { width, height } = plain.surface;
    const tint = canvas(width, height), over = tint.getContext('2d')!;
    over.drawImage(cells, 0, 0, width, height);
    // The layer is coarse. The shoreline it is cut to is not.
    over.globalCompositeOperation = 'destination-in';
    over.drawImage(under.mask, 0, 0, width, height);
    const surface = canvas(width, height), ctx = surface.getContext('2d')!;
    ctx.drawImage(under.dimmed, 0, 0);
    ctx.drawImage(tint, 0, 0);
    return { surface, sea: plain.sea };
  }, [plain, under, overlay, bare]);
}
