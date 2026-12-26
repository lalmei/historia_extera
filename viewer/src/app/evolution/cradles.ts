import { areaKm2, distanceKm, emergence, type Habitat } from './stoneAgeModel.ts';
import type { PlanetTerrain } from './terrain.ts';
import type { WorldExport } from '../types.ts';

/** Where a finished world says its first people lived: regions of the planet, or points in fractions of its map. */
export type Homes = { regions: number[] } | { places: { x: number; y: number }[] };

/** Lands nearer than this, from the centre of a region to the next, would meet by boat before long. */
export const FAR_KM = 600;
/** A land needs this share of the ground people can live on to raise a people of its own. */
const SHARE = 0.04;

/** The regions of each land, largest first. A narrow strait does not part two lands, a desert does not either. */
export function lands(cells: Habitat[], terrain: PlanetTerrain, eastWestPeriodic: boolean): number[][] {
  const { width, height, ocean } = terrain;
  const mass = new Int32Array(width * height).fill(-1);
  const at = (cell: Habitat) => Math.floor(cell.y * height) * width + Math.floor(cell.x * width);
  let count = 0;
  for (const cell of cells) {
    if (mass[at(cell)] >= 0) continue;
    const queue = [at(cell)];
    mass[queue[0]] = count;
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % width;
      const near = [i - width, i + width];
      if (x > 0) near.push(i - 1);
      else if (eastWestPeriodic) near.push(i + width - 1);
      if (x < width - 1) near.push(i + 1);
      else if (eastWestPeriodic) near.push(i - width + 1);
      for (const j of near) {
        if (j < 0 || j >= mass.length || ocean[j] || mass[j] >= 0) continue;
        mass[j] = count;
        queue.push(j);
      }
    }
    count++;
  }
  const joined = Array.from({ length: count }, (_, i) => i);
  const root = (i: number) => {
    while (joined[i] !== i) i = joined[i];
    return i;
  };
  for (const cell of cells)
    for (const other of [...cell.neighbors, ...cell.straits])
      joined[root(mass[at(cell)])] = root(mass[at(cells[other])]);

  const found = new Map<number, number[]>();
  cells.forEach((cell, i) => {
    const land = root(mass[at(cell)]);
    if (!found.has(land)) found.set(land, []);
    found.get(land)!.push(i);
  });
  const area = (land: number[]) => land.reduce((sum, i) => sum + areaKm2(cells[i]), 0);
  return [...found.values()]
    .map((land) => ({ land, size: area(land) }))
    .sort((a, b) => b.size - a.size)
    .map(({ land }) => land);
}

/** Lands within reach of one another count as one, as the islands of an archipelago do. */
function distantLands(cells: Habitat[], terrain: PlanetTerrain, eastWestPeriodic: boolean): number[][] {
  let apart: number[][] = [];
  for (const land of lands(cells, terrain, eastWestPeriodic)) {
    const near = (other: number[]) => land.some((i) => other.some((j) => distanceKm(cells[i], cells[j]) < FAR_KM));
    const reached = apart.filter(near);
    apart = [...apart.filter((other) => !reached.includes(other)), [...reached.flat(), ...land]];
  }
  return apart;
}

/** One homeland on every large land far from the others. A land that already has one keeps it. */
export function distantHomes(
  cells: Habitat[],
  terrain: PlanetTerrain,
  eastWestPeriodic: boolean,
  seed: number,
  known: number[] = [],
): number[] {
  const area = (land: number[]) => land.reduce((sum, i) => sum + areaKm2(cells[i]), 0);
  const enough = SHARE * area(cells.map((_, i) => i));
  const homes = [...known];
  const far = distantLands(cells, terrain, eastWestPeriodic)
    .map((land) => ({ land, size: area(land) }))
    .sort((a, b) => b.size - a.size);
  for (const { land, size } of far) {
    if (size < enough || land.some((i) => known.includes(i))) continue;
    const here = new Set(land.map((i) => cells[i]));
    const { origin } = emergence(cells, seed, (cell) => here.has(cell));
    if (origin >= 0) homes.push(origin);
  }
  return homes;
}

/** The first homes a world has on record, so that its prehistory opens where its history says it did. */
export function homesOf(data: Pick<WorldExport, 'world' | 'settlements' | 'prehistory' | 'authored'>): Homes | undefined {
  const { world, prehistory, authored } = data;
  if (prehistory) {
    return { regions: prehistory.census.cultures.filter((one) => one.parent === null).map((one) => one.region) };
  }
  if (!authored) return;
  const roots = authored.origins?.cultures.filter((one) => one.parent == null) ?? [];
  if (roots.length) return { places: roots.map(({ x, z }) => ({ x, y: z })) };
  const written = new Set(authored.peoples.map((people) => people.civilizationId));
  const towns = data.settlements.filter((town) => written.has(town.civilizationId));
  if (!towns.length) return;
  const first = towns.reduce((a, b) => (b.foundedYear < a.foundedYear ? b : a));
  return { places: [{ x: (first.x - world.minX) / world.width, y: (first.z - world.minZ) / world.height }] };
}

/** The regions nearest to the homes on record. */
export function regionsOf(cells: Habitat[], homes: Homes | undefined): number[] {
  if (!homes || !cells.length) return [];
  if ('regions' in homes) return homes.regions.filter((region) => region < cells.length);
  const nearest = homes.places.map((place) => {
    let best = 0;
    for (let i = 1; i < cells.length; i++)
      if (distanceKm(cells[i], place) < distanceKm(cells[best], place)) best = i;
    return best;
  });
  return [...new Set(nearest)];
}
