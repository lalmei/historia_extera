import type { EntityId } from '../types.ts';

/** What prices are kept of, in the order of every `prices` list. */
export type Good = 'Grain' | 'Metal' | 'Cloth' | 'Salt' | 'Timber';

/** What the engine writes of this feature. Mirrors ExportMarkets.cs. An empty list is left out of the file. */
export interface ExportMarkets {
  goods: Good[];
  realms?: RealmMarket[];
  towns?: TownMarket[];
}

export interface RealmMarket {
  realmId: EntityId;
  fromYear: number;
  /** For each good, one price a year in the realm's own coin. 100 is the usual price. */
  prices: number[][];
  shortages?: { good: Good; from: number; to?: number }[];
  coin?: Coin;
}

export interface Coin {
  since: number;
  /** The share of the first silver still in it. */
  silver: number;
  /** How far prices stand above what good coin would pay. */
  level: number;
  trust: number;
  changes?: CoinChange[];
}

export interface CoinChange {
  year: number;
  silver: number;
  reform: boolean;
  rulerId?: EntityId;
}

export interface TownMarket {
  townId: EntityId;
  /** The years its prices were written down in, every five. */
  years: number[];
  /** For each good, one price per year of `years`, in good silver. */
  prices: number[][];
  ruined?: number[];
}
