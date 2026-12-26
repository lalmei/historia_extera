import type { EntityId } from '../types.ts';

export type ClimateKind = 'Cold' | 'Warm' | 'Dry' | 'Wet';

export interface ClimatePeriod {
  name: string;
  kind: ClimateKind;
  startYear: number;
  /** Absent while it lasts. */
  endYear?: number;
}

/** What the engine writes of this feature. Mirrors ExportClimate.cs. Empty lists are left out. */
export interface ExportClimate {
  /** The year of the first entry of the two lists. */
  from: number;
  /** Degrees warmer than when the record opened, one entry a year. */
  warmth: number[];
  /** Rain beyond that of the opening year, in hundredths of it. */
  rain: number[];
  periods?: ClimatePeriod[];
  /** Eruptions whose ash spoiled the summers after them. */
  ash?: { settlementId: EntityId; year: number }[];
}

/** The named period a year falls in. */
export function periodAt(climate: ExportClimate, year: number): ClimatePeriod | undefined {
  return climate.periods?.find((one) => one.startYear <= year && (one.endYear === undefined || year < one.endYear));
}

/** What a year was like, in the words the catalogue has for it: `cold`, `dry`, both or neither. */
export function climateWords(climate: ExportClimate, year: number): string[] {
  const warmth = climate.warmth[year - climate.from] ?? 0;
  const rain = climate.rain[year - climate.from] ?? 0;
  return [
    ...(warmth <= -0.5 ? ['colder'] : warmth >= 0.5 ? ['warmer'] : []),
    ...(rain <= -6 ? ['drier'] : rain >= 6 ? ['wetter'] : []),
  ];
}

/** How many of these years fall in each run of `step` years from `from`. */
export function perRun(years: number[], from: number, to: number, step: number): number[] {
  const counts = new Array<number>(Math.floor((to - from) / step) + 1).fill(0);
  for (const year of years) {
    const at = Math.floor((year - from) / step);
    if (at >= 0 && at < counts.length) counts[at]++;
  }
  return counts;
}
