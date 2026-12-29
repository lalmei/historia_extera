import type { EntityId } from '../types.ts';
import type { Beast } from './herds.ts';

/** Where a community was in each quarter of the calendar. Holds until the next entry. */
export interface HerdingYear {
  fromYear: number;
  quarters: EntityId[];
}

export type SettledFor = 'Conquest' | 'GoodLand' | 'NoPasture' | 'LostHerds' | 'Climate';

/** What a community lives from. Schema 92: before, all of them lived on the steppe. */
export type CampKind = 'Steppe' | 'Desert' | 'Reindeer' | 'Coast';

/** Goods carried between two towns every year. Without `toYear` it still goes. */
export interface Caravan {
  fromId: EntityId;
  toId: EntityId;
  fromYear: number;
  toYear?: number;
}

/** A community that moves with the seasons. Its town is where it spends the winter. */
export interface HerdingCamp {
  townId: EntityId;
  winterId: EntityId;
  kind?: CampKind;
  /** Absent on the coast, where it keeps no herd. */
  beast?: Beast;
  fromYear: number;
  years?: HerdingYear[];
  /** The herd in the last year against what its pastures carry. Absent once they settled down. */
  herd?: number;
  marketId?: EntityId;
  marketSince?: number;
  settledYear?: number;
  reason?: SettledFor;
  caravans?: Caravan[];
}

/** Schema 88. */
export interface ExportNomads {
  camps?: HerdingCamp[];
}

/** The part of the people that goes with the herds. The engine has the same number in `NomadState`. */
export const LEAVING = 0.85;

/** Where a community is in each quarter of a year, or undefined when it does not move that year. */
export function quartersIn(camp: HerdingCamp, year: number): EntityId[] | undefined {
  if (year < camp.fromYear || (camp.settledYear !== undefined && year >= camp.settledYear)) return undefined;
  const entry = camp.years?.findLast((one) => one.fromYear <= year) ?? camp.years?.[0];
  return entry?.quarters;
}

/** The road a community carries goods on in a year. */
export const roadIn = (camp: HerdingCamp, year: number): Caravan | undefined =>
  camp.caravans?.find((one) => one.fromYear <= year && (one.toYear === undefined || year < one.toYear));

/** The places of one year in the order they are reached, each once in a row. */
export function roundOf(quarters: readonly EntityId[]): EntityId[] {
  const round = quarters.filter((id, i) => i === 0 || id !== quarters[i - 1]);
  return round.length > 1 && round[0] !== round[round.length - 1] ? [...round, round[0]] : round;
}
