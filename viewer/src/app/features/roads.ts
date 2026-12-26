import { settlementOf, tradeRouteOf, type World } from '../store.ts';
import type { EntityId, Region } from '../types.ts';
import { stoodAtTheEnd } from '../ending.ts';
import { drawnAt } from '../ashore.ts';
import { waysOf } from '../ways.ts';
import { crossroads, type Crossroads, type DrawnRoad } from './crossroads.ts';
import { regionsOf } from './nature.ts';
import { RoadNet, type RoadWorld, type Step } from './travel.ts';

export interface Roads { net: RoadNet; known: RoadWorld }
const found = new WeakMap<World, Roads | null>();

/** The network of a world, built the first time somebody asks. */
export function roadsOf(world: World): Roads | null {
  const ready = found.get(world);
  if (ready !== undefined) return ready;
  const travel = world.export.features?.travel;
  let made: Roads | null = null;
  if (travel) {
    const ends = (id: EntityId) => {
      const route = tradeRouteOf(world, id);
      return route && { a: route.settlementAId, b: route.settlementBId };
    };
    made = {
      net: new RoadNet(travel, ends, world.export.settlements.length, () => drawn(world)),
      known: {
        travel, ends, nameOf: world.nameOf,
        realmOf: (id) => settlementOf(world, id)?.civilizationId ?? (world.byId.get(id) as Region | undefined)?.owner,
        livesOn: (beast, step) => livesOn(world, beast, step),
        leftIn: (id) => settlementOf(world, id)?.abandonedYear,
        wars: world.export.wars.filter((one) => one.endYear === undefined),
      },
    };
  }
  found.set(world, made);
  return made;
}

const wrap = (world: World, dx: number) => (world.export.world.eastWestPeriodic
  ? dx - world.export.world.width * Math.round(dx / world.export.world.width) : dx);

const SIDES = ['East', 'SouthEast', 'South', 'SouthWest', 'West', 'NorthWest', 'North', 'NorthEast'] as const;

/** On which side of a place another lies, as the crow flies. The south of the map has the greater `z`. */
export function sideOf(world: World, from: { x: number; z: number }, to: { x: number; z: number }): typeof SIDES[number] {
  const turn = Math.atan2(to.z - from.z, wrap(world, to.x - from.x)) / (Math.PI / 4);
  return SIDES[(Math.round(turn) + 8) % 8];
}

/** The way a road had in the last year, in cells of the map, where it is a way over land. */
function cellsOf(world: World, id: EntityId): number[] | undefined {
  const { endYear } = world.export.meta;
  const course = waysOf(world).courses.get(id)?.findLast(({ since }, i) => i === 0 || since <= endYear);
  return course?.kind === 'land' && course.cells.length > 1 ? course.cells : undefined;
}

function middleOf(world: World, cell: number): { x: number; z: number } {
  const { minX, minZ, width, height } = world.export.world;
  const size = world.raster.resolution;
  return { x: minX + (((cell % size) + 0.5) / size) * width, z: minZ + ((Math.floor(cell / size) + 0.5) / size) * height };
}

/** A town this many days' walk from a road, or less, is beside it. */
const BESIDE = 2;

/** Where the land roads of the last year meet, on the lines that the maps draw. */
function drawn(world: World): Crossroads {
  const { export: data, raster } = world;
  const { minX, minZ, width, height, eastWestPeriodic: periodic } = data.world;
  const size = raster.resolution;
  const cellAt = ({ x, z }: { x: number; z: number }) => {
    const col = Math.floor(((x - minX) / width) * size);
    const row = Math.min(size - 1, Math.max(0, Math.floor(((z - minZ) / height) * size)));
    return row * size + (periodic ? ((col % size) + size) % size : Math.min(size - 1, Math.max(0, col)));
  };
  const roads = (data.features?.travel?.roads ?? []).flatMap((leg): DrawnRoad[] => {
    const route = leg.by === 'Land' ? tradeRouteOf(world, leg.id) : undefined;
    const cells = route && cellsOf(world, leg.id);
    return cells ? [{ id: leg.id, a: route.settlementAId, b: route.settlementBId, cells }] : [];
  });
  const towns = data.settlements.filter((one) => stoodAtTheEnd(world, one))
    .map((one) => ({ id: one.id, x: one.x, z: one.z, cell: cellAt(drawnAt(world, one)) }));
  return crossroads(roads, towns, {
    size, periodic,
    beside: BESIDE * (data.features?.travel?.unitsPerDay ?? 0),
    middle: (cell) => middleOf(world, cell),
    wet: (cell) => raster.biome[cell] <= 1,
    apart: (a, b) => Math.hypot(wrap(world, a.x - b.x), a.z - b.z),
  });
}

/** Whether a beast lives in one of the regions that a part of a road runs through. The world must have `nature` to know. */
function livesOn(world: World, beast: string, step: Step): boolean {
  const { nature } = world.export.features ?? {};
  const cells = cellsOf(world, step.leg.id);
  const index = nature?.species?.findIndex((one) => one.name === beast) ?? -1;
  if (!nature || !cells || index < 0) return false;
  const [low, high] = [Math.min(step.start, step.end), Math.max(step.start, step.end)].map((one) => Math.round(one * (cells.length - 1)));
  const homes = new Set(regionsOf(nature, index));
  const crossed = new Set(cells.slice(low, high + 1).map((cell) => {
    const { x, z } = middleOf(world, cell);
    return world.export.regions.findIndex((one) => x >= one.minX && x < one.minX + one.width && z >= one.minZ && z < one.minZ + one.height);
  }));
  return [...crossed].some((one) => homes.has(one));
}
