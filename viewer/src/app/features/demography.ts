import type { EntityId } from '../types.ts';

/** In the order of the shares of the export. */
export const AGES = ['infants', 'children', 'grown', 'old'] as const;

/** First year, births, deaths, arrivals, departures, and what everything else gained or lost. One for every ten years. */
export type PeopleRow = [year: number, births: number, deaths: number, arrivals: number, departures: number, other: number];

export interface TownPeople {
  townId: EntityId;
  /** By {@link AGES}. Absent once it is abandoned. */
  ages?: number[];
  came: number;
  born: number;
  rows: PeopleRow[];
}

/** Schema 91. */
export interface ExportDemography {
  towns?: TownPeople[];
}

/** The rows added up by century, the last one first. */
export function centuriesOf(town: TownPeople): PeopleRow[] {
  const all = new Map<number, PeopleRow>();
  for (const [year, ...counts] of town.rows) {
    const from = Math.floor(year / 100) * 100;
    const row = all.get(from) ?? [from, 0, 0, 0, 0, 0];
    counts.forEach((count, i) => { row[i + 1] += count; });
    all.set(from, row);
  }
  return [...all.values()].sort((a, b) => b[0] - a[0]);
}

/** What a row added to the town. */
export const changeOf = ([, births, deaths, arrivals, departures, other]: PeopleRow): number => births - deaths + arrivals - departures + other;
