import type { EntityId } from '../types.ts';

export type Spoiler = 'Frost' | 'Rain' | 'Drought';

export interface TownStores {
  townId: EntityId;
  /** Quarters of the calendar, from 0. */
  harvest: number;
  hungry: number;
  /** Absent where no winter kills. */
  winter?: number;
  /** Food put by at the end, in shares of a year's need, and the most it could keep. Absent once it is abandoned. */
  stores?: number;
  room?: number;
  hungerDead?: number;
  winterDead?: number;
  /** People failed harvests would have cost without the stores. */
  saved?: number;
}

export interface RealmStores {
  realmId: EntityId;
  /** From 0 to 1. */
  readiness: number;
  hardYears: number;
  /** The years it came to keep larger stores, then to be ready for hard winters. */
  reached?: number[];
}

export interface BadSeason {
  year: number;
  realmId: EntityId;
  /** Absent for a hard winter. */
  cause?: Spoiler;
  towns: number;
  dead: number;
}

/** Schema 89. */
export interface ExportHardSeasons {
  towns?: TownStores[];
  realms?: RealmStores[];
  bad?: BadSeason[];
}

/** The bad seasons of a realm that killed the most, the worst first. */
export const worstOf = (seasons: ExportHardSeasons, realm: EntityId, most = 6): BadSeason[] =>
  (seasons.bad ?? []).filter((one) => one.realmId === realm).sort((a, b) => b.dead - a.dead || a.year - b.year).slice(0, most);
