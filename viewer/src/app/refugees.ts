import type { Exodus, FlightReason, WildGroup } from './features/refugees.ts';
import type { World } from './store.ts';
import type { EntityId } from './types.ts';

export const FLIGHT_LABELS: Record<FlightReason, string> = {
  Decline: 'Years of decline',
  Hunger: 'Hunger',
  Sack: 'The sack of the town',
  Revolt: 'A revolt against their realm',
  Faith: 'A faith their realm did not share',
  Plague: 'Plague',
  Disaster: 'A disaster',
};

const towns = (world: World): Exodus[] => world.export.features?.refugees?.towns ?? [];
const groups = (world: World): WildGroup[] => world.export.features?.refugees?.groups ?? [];

/** Where the people of a town went when it was given up. */
export const exodusOf = (world: World, town: EntityId): Exodus | undefined =>
  towns(world).find((one) => one.townId === town);

/** The group in the wild that came from a town. */
export const campFrom = (world: World, town: EntityId): WildGroup | undefined =>
  groups(world).find((one) => one.townId === town);

/** Everybody who took to the wild in a region, oldest first. */
export const campsIn = (world: World, region: EntityId): WildGroup[] =>
  groups(world).filter((one) => one.regionId === region);

/** The dead towns whose people a town took in, and how many. */
export const takenInBy = (world: World, town: EntityId): { from: Exodus; people: number }[] =>
  towns(world).flatMap((from) => {
    const people = from.arrivals?.find((one) => one.townId === town)?.people;
    return people ? [{ from, people }] : [];
  });
