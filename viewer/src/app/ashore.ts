import type { World } from './store.ts';
import type { Settlement } from './types.ts';

/** The furthest a port is moved, in cells of the map: the engine finds the sea on a coarser grid than this. */
const FAR = 5;

type Place = { x: number; z: number };
const known = new WeakMap<World, Map<string, Place>>();

/**
 * Where a place is drawn: a port stands on the shore of the map, and everything else where the world file says.
 *
 * The engine calls a town coastal when there is sea in a neighbouring cell of its own grid, and the map is finer.
 * A port could so be drawn well inland. Only the drawing moves: nothing else should read this.
 */
export function drawnAt(world: World, place: Place): Place {
  let ports = known.get(world);
  if (!ports) {
    ports = new Map(world.export.settlements
      .filter(isPort)
      .map((town) => [`${town.x},${town.z}`, ashore(world, town)]));
    known.set(world, ports);
  }
  return ports.get(`${place.x},${place.z}`) ?? place;
}

export const isPort = ({ site }: Settlement) => site === 'Coastal' || site === 'Harbour' || site === 'Estuary';

function ashore({ export: { world }, raster }: World, town: Place): Place {
  const { resolution } = raster;
  const [wide, high] = [world.width / resolution, world.height / resolution];
  const [col, row] = [(town.x - world.minX) / wide, (town.z - world.minZ) / high];
  const sea = (c: number, r: number) => {
    if (r < 0 || r >= resolution || (!world.eastWestPeriodic && (c < 0 || c >= resolution))) return false;
    return raster.biomeAt(r * resolution + ((c + resolution) % resolution)) === 'Ocean';
  };

  let best: { x: number; y: number; away: number } | null = null;
  for (let r = Math.floor(row - FAR); r <= row + FAR; r++) {
    for (let c = Math.floor(col - FAR); c <= col + FAR; c++) {
      if (!sea(c, r)) continue;
      const [x, y] = [c + 0.5 - col, r + 0.5 - row];
      const away = Math.hypot(x, y);
      if (away <= FAR && (!best || away < best.away)) best = { x, y, away };
    }
  }
  if (!best) return town;

  // Up to the last dry step before the water.
  for (let step = best.away; step > 0; step -= 0.1) {
    const [x, y] = [(best.x * step) / best.away, (best.y * step) / best.away];
    if (sea(Math.floor(col + x), Math.floor(row + y))) continue;
    const at = town.x + x * wide;
    return {
      x: world.eastWestPeriodic ? world.minX + ((((at - world.minX) % world.width) + world.width) % world.width) : at,
      z: town.z + y * high,
    };
  }
  return town;
}
