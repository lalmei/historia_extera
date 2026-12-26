import { useEffect, useMemo, useState } from 'react';
import { countryPalette } from '../countries.ts';
import type { Borders, Squares } from '../borders.ts';
import { biomeOf, landCover, riverStretches, type Cover } from '../mapDetail.ts';
import { companionName, planetRaster, reliefOf, terrainRaster, type Land, type PlanetRaster, type Surface } from '../planetMap';
import { planetFile } from '../evolution/planet';
import type { PlanetTerrain } from '../evolution/terrain';
import type { DecodedRaster, World } from '../store';
import { alongGround, linesOf, waysOf, type Stretch } from '../ways.ts';
import { BIOME_ORDER } from '../types';
import { moor, moorTowns } from '../mooring.ts';
import { terrainCanvas, type GroundLayer } from '../terrainCanvas';

interface Painter {
  relief(raster: PlanetRaster): Surface;
  savedRaster(file: Blob, signal: AbortSignal): Promise<PlanetRaster>;
}

const orogen = (file: string) => import(
  /* @vite-ignore */ new URL(import.meta.env.BASE_URL + 'orogen/' + file, location.href).href
);
const painter = (): Promise<Painter> => orogen('historia-relief.js');

/** The ways the ground is drawn: by what grows there, by its height, and as seen from space. */
type Look = 'country' | 'relief' | 'satellite';
const LOOKS: Partial<Record<GroundLayer, Look>> = { biome: 'country', planet: 'relief', satellite: 'satellite' };
interface Ground {
  show(look: Look, signal: AbortSignal): Promise<Surface>;
  borders(squares: Squares): Promise<Borders>;
  ways(lines: object[], towns: Float32Array): Promise<Float32Array[]>;
  land(look?: Look): Land;
}

/** The planet larger, smoother, and drawn finer still where the reader looks closely. */
async function refine({ w, h, heightM, ocean, water }: PlanetRaster, cover: Cover, rivers?: Float32Array): Promise<Ground> {
  const { detailed }: { detailed(relief: object, palette: number[][]): Ground } = await orogen('historia-detail.js');
  return detailed({ w, h, heightM, ocean, water, cover, rivers }, countryPalette);
}

// Keep only the painted terrain when leaving the map, never the archive or the
// decoded geological history. A newly opened world has its own raster identity.
const grounds = new WeakMap<DecodedRaster, Ground>();
const shapes = new WeakMap<DecodedRaster, Borders>();
const trodden = new WeakMap<DecodedRaster, Stretch[]>();
const planets = new WeakMap<PlanetTerrain, Surface>();

export function useMapSurface(world: World, source: string, layer: GroundLayer, squares: Squares,
  /** Whether the ground is drawn in tiles alone, as in 3D, so that the whole planet need not be painted. */
  tiled = false) {
  const { raster, export: data } = world;
  const [ground, setGround] = useState(() => grounds.get(raster));
  const [preview, setPreview] = useState<Surface>();
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>(ground ? 'ready' : 'loading');
  // Undefined while they are drawn, and null when they cannot be.
  const [borders, setBorders] = useState<Borders | null | undefined>(() => shapes.get(raster));
  // The straight ways of the chronicle until they are found on the ground, and after if they cannot be.
  const [ways, setWays] = useState<readonly Stretch[]>(() => trodden.get(raster) ?? waysOf(world).stretches);
  const [fine, setFine] = useState<{ look: Look; surface: Surface }>();
  const fallback = useMemo(() => ({
    surface: terrainCanvas(raster, layer === 'planet' || layer === 'satellite' ? 'biome' : layer),
  }), [raster, layer]);

  useEffect(() => {
    if (grounds.has(raster)) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const { relief, savedRaster } = await painter();
      if (signal.aborted) return;
      let native = reliefOf(raster);
      setPreview(relief(planetRaster(raster)));
      // A chronicle with the planet's own relief needs nothing more. Older ones have only coarse
      // samples, so the relief is read from the planet's archive, over a hundred megabytes.
      const name = raster.relief ? undefined : companionName(source, location.href);
      if (name) {
        native = await savedRaster((await planetFile(name, signal)).file, signal);
        if (signal.aborted) return;
        setPreview(relief(native));
      }
      setState('ready');
      const { resolution: n, biome } = raster;
      const refined = await refine(native, landCover(n, n, i => biome[i]),
        riverStretches(data.world.rivers, data.world));
      if (signal.aborted) return;
      grounds.set(raster, refined);
      setGround(refined);
    }
    // The planet as first painted stays when only its refinement fails.
    load().catch(cause => {
      if (signal.aborted) return;
      console.error(cause);
      setState(current => current === 'ready' ? current : 'unavailable');
      setBorders(null);
    });
    return () => controller.abort();
  }, [data, raster, source]);

  const look = LOOKS[layer];
  useEffect(() => {
    if (!ground || !look || tiled) return;
    const controller = new AbortController();
    ground.show(look, controller.signal).then(
      surface => { if (!controller.signal.aborted) setFine({ look, surface }); },
      cause => { if (!controller.signal.aborted) console.error(cause); },
    );
    return () => controller.abort();
  }, [ground, look, tiled]);

  // After the ground itself, which the reader waits for and the borders need.
  const drawn = !look || tiled || fine !== undefined;
  useEffect(() => {
    if (!ground || !drawn || shapes.has(raster)) return;
    let wanted = true;
    ground.borders(squares).then(found => {
      shapes.set(raster, found);
      if (wanted) setBorders(found);
    }).catch(cause => {
      console.error(cause);
      if (wanted) setBorders(null);
    });
    return () => { wanted = false; };
  }, [ground, drawn, raster, squares]);

  // Last, as the map can be read without them.
  const bordered = borders !== undefined;
  useEffect(() => {
    if (!ground || !bordered || trodden.has(raster)) return;
    let wanted = true;
    const find = async () => {
      const moved = await moorTowns(world, ground.land());
      const found = waysOf(world), { order, lines, towns } = linesOf(world, found, moved);
      const along = alongGround(world, found, order, await ground.ways(lines, towns));
      // Towns and ways change places together.
      moor(world, moved);
      trodden.set(raster, along);
      if (wanted) setWays(along);
    };
    find().catch(console.error);
    return () => { wanted = false; };
  }, [ground, bordered, raster, world]);
  const land = useMemo(() => ground?.land(look), [ground, look]);
  const painted = look && fine?.look === look ? fine.surface : layer === 'planet' && preview ? preview : fallback;
  const base = useMemo<Surface>(() => ({ ...painted, land }), [painted, land]);
  return { base, state, borders, ways };
}

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  return surface;
}

/** A layer is coarse and changes as time plays, so it is laid over a smaller planet. */
const width = 2048, height = 1024;

/** Everything but the sea and lakes, and the planet dimmed for a layer to be read over it. */
function underlay({ surface }: Surface, terrain: PlanetTerrain) {
  const { w, h, ocean, water } = terrainRaster(terrain);
  const mask = canvas(w, h), pixels = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) pixels.data[4 * i + 3] = ocean[i] || water[i] ? 0 : 255;
  mask.getContext('2d')!.putImageData(pixels, 0, 0);

  const land = canvas(width, height), ctx = land.getContext('2d')!;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, width, height);

  const dimmed = canvas(width, height), under = dimmed.getContext('2d')!;
  under.drawImage(surface, 0, 0, width, height);
  under.fillStyle = 'rgba(0, 0, 0, 0.16)';
  under.fillRect(0, 0, width, height);
  under.drawImage(land, 0, 0);
  return { mask, dimmed };
}

/** The planet's rivers, which come as lines of x, z and relative width from 0 to 65535. */
function planetStretches({ rivers = [] }: PlanetTerrain) {
  const out: number[] = [];
  for (const line of rivers) for (let i = 3; i < line.length; i += 3) {
    out.push(line[i - 3] / 65535, line[i - 2] / 65535, line[i] / 65535, line[i + 1] / 65535, (line[i + 2] / 65535) ** 2);
  }
  return Float32Array.from(out);
}

/** The planet's surface as every era paints it, with an optional layer over its land. */
export function usePlanetSurface(terrain: PlanetTerrain, overlay?: ImageData): Surface {
  const [plain, setPlain] = useState(() => planets.get(terrain));
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const known = planets.get(terrain);
    if (known) setPlain(known);
    else {
      // Without it the places are still marked, on a bare globe.
      painter().then(async ({ relief }) => {
        if (signal.aborted) return;
        const ground = terrainRaster(terrain);
        setPlain(relief(ground));
        const { width: w, height: h, heightM, temperatureC, rainfallMm, ocean, lake } = terrain;
        const cover = landCover(w, h, i => BIOME_ORDER.indexOf(
          ocean[i] ? 'Ocean' : lake[i] ? 'Lake' : biomeOf(heightM[i], temperatureC[i], rainfallMm[i])));
        const fine = await (await refine(ground, cover, planetStretches(terrain))).show('country', signal);
        planets.set(terrain, fine);
        setPlain(fine);
      }).catch(cause => { if (!signal.aborted) console.error(cause); });
    }
    return () => controller.abort();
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
