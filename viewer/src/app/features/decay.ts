import type { EntityId, WorldExport } from '../types.ts';
import type { EmptyWay, WildGround, WildLand } from './reclaim.ts';
import type { Remain, RemainKind, RemainState } from './ruins.ts';

/**
 * What is left of abandoned places in a year, from the figures the engine writes. The year may lie after the history,
 * so that a reader can look centuries later without a new run.
 */

type Data = Pick<WorldExport, 'features' | 'settlements' | 'regions' | 'meta'>;

/** The same rule as `Remains.StateAt` in the engine. */
export function stateIn(part: Pick<Remain, 'worn' | 'since' | 'lasts'>, year: number): RemainState {
  const gone = part.worn + Math.max(0, year - part.since) / part.lasts;
  return gone < 0.2 ? 'Whole' : gone < 0.55 ? 'Broken' : gone < 1 ? 'Footings' : 'Mound';
}

export const REMAIN_STATES: readonly RemainState[] = ['Whole', 'Broken', 'Footings', 'Mound'];

const TALL: readonly RemainKind[] = ['Walls', 'Keep', 'Temple', 'Letters'];

/** A place as a whole: its houses, or the one building it is, but no worse than broken while something taller stands. */
export function placeState(remains: readonly Remain[], year: number): RemainState {
  const state = stateIn(remains[0], year);
  const down = state === 'Footings' || state === 'Mound';
  return down && remains.some((part) => TALL.includes(part.kind) && ['Whole', 'Broken'].includes(stateIn(part, year))) ? 'Broken' : state;
}

/** How much of a way can still be seen, from 1 to 0. */
export const wayLeft = (way: EmptyWay, year: number): number => Math.max(0, 1 - Math.max(0, year - way.since) / way.fadesAfter);

export const bridgesStand = (way: EmptyWay, year: number): boolean => way.bridgesFallAfter !== undefined && year - way.since < way.bridgesFallAfter;

/** Open ground so many years after the last harvest: worked, hidden by weeds and scrub, half grown, or like the country around it. */
export type Overgrowth = 0 | 1 | 2 | 3;

export function overgrowth(land: WildLand, years: number): Overgrowth {
  if (years * 2 < land.scrubAfter) return 0;
  if (years < land.scrubAfter) return 1;
  return years * 2 < land.grownAfter ? 1 : years < land.grownAfter ? 2 : 3;
}

/** The animals that have come back, the first ones first. */
export const beastsBack = (land: WildLand, years: number): string[] =>
  land.beasts.filter(({ after }) => years >= after).map(({ beast }) => beast);

/** All that the drawing of an abandoned town needs, and nothing that changes from one year to the next without being seen. */
export interface TownDecay {
  houses: RemainState;
  walls?: RemainState;
  keep?: RemainState;
  /** The best kept of its temples. */
  temples?: RemainState;
  bridges: boolean;
  fields: Overgrowth;
  becomes?: WildGround;
}

export interface Decay {
  /** Whether a reader may look at years after the history. */
  reclaim: boolean;
  mostYears: number;
  remainsOf: (id: EntityId) => readonly Remain[] | undefined;
  /** What a town looks like in a year, or undefined while people live there or where nothing is known. */
  townIn: (id: EntityId, year: number) => TownDecay | undefined;
  landOf: (region: EntityId) => WildLand | undefined;
  /** The year a region was left by everybody, if it was. */
  emptySince: (region: EntityId) => number | undefined;
  way: (route: EntityId) => EmptyWay | undefined;
  /** How much is left of a road these routes ran along, from 1 to 0. */
  waySeen: (routes: readonly EntityId[], year: number) => number;
  /** Whether the wild has an abandoned town to itself: nobody has built over it. */
  left: (town: EntityId) => boolean;
  silted: (town: EntityId, year: number) => boolean;
}

const known = new WeakMap<Data, Decay | null>();

/** The abandoned places of a world, looked up once. Null for a world made without either feature. */
export function decayOf(data: Data): Decay | null {
  const before = known.get(data);
  if (before !== undefined) return before;
  const made = findDecay(data);
  known.set(data, made);
  return made;
}

function findDecay({ features, settlements, regions, meta }: Data): Decay | null {
  const { ruins, reclaim } = features ?? {};
  if (!ruins && !reclaim) return null;
  const parts = new Map<EntityId, readonly Remain[]>();
  for (const { id, remains } of reclaim?.towns ?? []) if (remains) parts.set(id, remains);
  for (const { id, remains } of ruins?.places ?? []) parts.set(id, remains);
  const towns = new Map(settlements.map((town) => [town.id, town]));
  const empty = new Map((reclaim?.towns ?? []).map((town) => [town.id, town]));
  const lands = new Map((reclaim?.lands ?? []).map((land) => [land.biome, land]));
  const ground = new Map(regions.map((region) => [region.id, lands.get(region.biome)]));
  const since = new Map((reclaim?.regions ?? []).map((region) => [region.id, region.since]));
  const ways = new Map((reclaim?.ways ?? []).map((way) => [way.id, way]));

  const best = (all: readonly Remain[], kind: RemainKind, year: number): RemainState | undefined => {
    const states = all.filter((part) => part.kind === kind).map((part) => REMAIN_STATES.indexOf(stateIn(part, year)));
    return states.length ? REMAIN_STATES[Math.min(...states)] : undefined;
  };

  return {
    reclaim: !!reclaim && !!(reclaim.towns?.length || reclaim.ways?.length),
    mostYears: reclaim?.mostYears ?? 0,
    remainsOf: (id) => parts.get(id),
    townIn(id, year) {
      const [all, town, left] = [parts.get(id), towns.get(id), empty.get(id)];
      if (!all || !town || town.abandonedYear === undefined || year < town.abandonedYear) return undefined;
      const land = left && ground.get(town.regionId);
      return {
        houses: best(all, 'Houses', year) ?? 'Mound',
        walls: best(all, 'Walls', year),
        keep: best(all, 'Keep', year),
        temples: best(all, 'Temple', year),
        // A town bridge is of timber, as on the plans.
        bridges: !left || year - left.since < 40,
        // While the history lasts the plan shows the fields as they always were.
        fields: land && year > meta.endYear ? overgrowth(land, year - left.since) : 0,
        becomes: land?.becomes,
      };
    },
    landOf: (region) => ground.get(region),
    emptySince: (region) => since.get(region),
    way: (route) => ways.get(route),
    waySeen: (routes, year) => routes.length ? Math.max(...routes.map((route) => {
      const way = ways.get(route);
      return way ? wayLeft(way, year) : 1;
    })) : 1,
    left: (id) => empty.has(id),
    silted: (id, year) => {
      const town = empty.get(id);
      return town?.siltsAfter !== undefined && year - town.since >= town.siltsAfter;
    },
  };
}
