import type { EntityId } from '../types.ts';

/** What the engine writes of this feature. Mirrors ExportLand.cs. */
export interface ExportLand {
  /** Every region that has held people since the first year. */
  countries: ExportCountry[];
}

/** The fields and woods one region's people have lived from. */
export interface ExportCountry {
  regionId: EntityId;
  sinceYear: number;
  /** Absent while somebody lives there. */
  leftYear?: number;
  /** Fertility left in the worked soil in the last year, one being what it had. */
  soil: number;
  /** Share of its woods still standing in the last year. Absent where none ever grew. */
  woods?: number;
  /** The years one of the two had moved. Each value holds until the next. */
  years: number[];
  /** Of a hundred. */
  soils: number[];
  woodlands?: number[];
  wornYears?: number[];
  felledYears?: number[];
}

/** Shares of a hundred, and nothing before anybody lived there. */
export interface LandInYear {
  soil: number;
  woods?: number;
}

export function landAt(country: ExportCountry, year: number): LandInYear | undefined {
  if (year < country.sinceYear) return undefined;
  let from = 0, to = country.years.length;
  while (to - from > 1) {
    const middle = (from + to) >> 1;
    if (country.years[middle] <= year) from = middle;
    else to = middle;
  }
  return { soil: country.soils[from], woods: country.woodlands?.[from] };
}

/** Words for a share, the lowest first. The keys are in the `land` texts. */
export const soilWord = (soil: number) => (soil < 45 ? 'wornOut' : soil < 70 ? 'tired' : soil < 90 ? 'worked' : 'good');
export const woodsWord = (woods: number) => (woods < 10 ? 'gone' : woods < 45 ? 'thin' : woods < 80 ? 'cut' : 'standing');

/** What a map says of a country in a bad state: its fields, its woods, or both. */
export type LandMark = 'tired' | 'wornOut' | 'bare' | 'both';
export const LAND_MARKS: readonly LandMark[] = ['tired', 'wornOut', 'bare', 'both'];

/** Every region with something wrong in a year. Country in good condition is left out. */
export function landMarks(land: ExportLand, year: number): Map<EntityId, LandMark> {
  const marks = new Map<EntityId, LandMark>();
  for (const country of land.countries) {
    const now = landAt(country, year);
    if (!now) continue;
    const bare = now.woods !== undefined && now.woods < 45;
    if (now.soil < 70) marks.set(country.regionId, bare ? 'both' : now.soil < 45 ? 'wornOut' : 'tired');
    else if (bare) marks.set(country.regionId, 'bare');
  }
  return marks;
}
