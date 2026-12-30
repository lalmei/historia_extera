/**
 * One year of the chronicle, season by season (#440).
 *
 * The quarters are those of the calendar, the same everywhere. The season is that of the place: one quarter is winter
 * for a town in the north and summer for one in the south.
 */
import { figureOf, type World } from './store.ts';
import type { Civilization, EntityId, HistoryEvent, LocalSeason, Settlement, TownSeasons } from './types.ts';

export const LIKELY_DAY_SINCE = 87;

const DAYS = 360, QUARTERS = 4;

/** Kinds that go by the quarters of the year, for which day 0 is a date. The engine has the same list in `LikelyDays`. */
const TIMED = new Set([
  'WorldCreated', 'CivilizationFounded', 'SettlementFounded', 'RegionClaimed', 'BattleFought', 'SiegeBegan', 'SiegeLifted',
  'SettlementSacked', 'SettlementOccupied', 'PlagueBegan', 'PlagueSpread', 'HerdersAway', 'HarvestLeftStanding', 'WorldEnded',
]);

export interface PlacedEvent {
  event: HistoryEvent;
  day: number;
  /** The day is an estimate. */
  likely: boolean;
  /** The season where it happened. Absent when the place is unknown or its year is the same all through. */
  season?: LocalSeason;
}

export interface QuarterOfYear {
  /** What this quarter is called on the ground of this world: one name, or two when it has both halves. */
  names: LocalSeason[];
  /** The first and last day, counted from 1. */
  from: number;
  to: number;
  events: PlacedEvent[];
}

export interface YearBySeason {
  quarters: QuarterOfYear[];
  /** What is known by its year alone. */
  undated: HistoryEvent[];
}

/** The day of an event and whether it is an estimate, or null when only the year is known. */
export function dayOf(event: HistoryEvent): { day: number; likely: boolean } | null {
  if (event.day > 0 || event.data?.season !== undefined || TIMED.has(event.kind)) return { day: event.day, likely: false };
  return event.likelyDay === undefined ? null : { day: event.likelyDay, likely: true };
}

/** The season of a place on a day. Undefined where the year has only one. */
export function seasonOn(year: TownSeasons | undefined, day: number): LocalSeason | undefined {
  const parts = year?.parts;
  if (!parts || parts.length < 2) return undefined;
  return (parts.findLast((part) => part.from <= day) ?? parts[parts.length - 1]).season;
}

/** The town whose seasons an event has: its own, or that of its region, its people or its realm. */
export function townOf(world: World, event: HistoryEvent): Settlement | undefined {
  const find = (id: EntityId | undefined): Settlement | undefined => {
    if (!id) return undefined;
    if (id.startsWith('set:')) return world.byId.get(id) as Settlement | undefined;
    if (id.startsWith('reg:')) return world.export.settlements.find((town) => town.regionId === id);
    if (id.startsWith('fig:')) {
      return find(figureOf(world, id)?.residences.findLast((home) => home.fromYear <= event.year)?.settlementId);
    }
    if (id.startsWith('civ:')) return find((world.byId.get(id) as Civilization | undefined)?.capitalId);
    return undefined;
  };
  return find(event.location) ?? find(event.subject) ?? find(event.object);
}

export function yearBySeason(world: World, events: readonly HistoryEvent[]): YearBySeason {
  const length = DAYS / QUARTERS;
  const quarters = Array.from({ length: QUARTERS }, (_, index): QuarterOfYear => ({
    names: [...new Set(world.export.settlements.flatMap((town) => town.year?.seasons?.[index] as LocalSeason | undefined ?? []))].sort(),
    from: index * length + 1,
    to: (index + 1) * length,
    events: [],
  }));
  const undated: HistoryEvent[] = [];
  for (const event of events) {
    const on = dayOf(event);
    if (!on) {
      undated.push(event);
      continue;
    }
    quarters[Math.min(QUARTERS - 1, Math.floor(on.day / length))].events.push({ event, ...on, season: seasonOn(townOf(world, event)?.year, on.day) });
  }
  // The sort is stable, so events of one day stay in the order of the log.
  for (const quarter of quarters) quarter.events.sort((a, b) => a.day - b.day);
  return { quarters, undated };
}
