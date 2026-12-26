import { settlementOf, tradeRouteOf, type World } from '../store.ts';
import type { EntityId, Region } from '../types.ts';
import { RoadNet, type RoadWorld } from './travel.ts';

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
      net: new RoadNet(travel, ends, world.export.settlements.length),
      known: {
        travel, ends, nameOf: world.nameOf,
        realmOf: (id) => settlementOf(world, id)?.civilizationId ?? (world.byId.get(id) as Region | undefined)?.owner,
        leftIn: (id) => settlementOf(world, id)?.abandonedYear,
        wars: world.export.wars.filter((one) => one.endYear === undefined),
      },
    };
  }
  found.set(world, made);
  return made;
}
