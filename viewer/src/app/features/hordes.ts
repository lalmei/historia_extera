import type { EntityId } from '../types.ts';

export type HordeEnd = 'Death' | 'Beaten' | 'Scattered';

/** Communities of herders that one chief leads. */
export interface Horde {
  /** The home ground of its first chief. */
  homeId: EntityId;
  fromYear: number;
  /** Absent, as is `end`, while it still rides. */
  toYear?: number;
  end?: HordeEnd;
  memberIds: EntityId[];
  chiefs: { name: string; fromYear: number; toYear?: number }[];
  strikes?: { year: number; townId: EntityId; won?: boolean; dead?: number }[];
  tributes?: { realmId: EntityId; fromYear: number; toYear: number }[];
}

/** Schema 92. */
export interface ExportHordes {
  all?: Horde[];
}

/** The hordes a town rode with or was struck by, and those its realm fought or paid. */
export function hordesOf(hordes: readonly Horde[], id: EntityId, towns: ReadonlySet<EntityId> = new Set([id])): Horde[] {
  return hordes.filter((one) =>
    one.memberIds.some((town) => towns.has(town)) || one.strikes?.some((strike) => towns.has(strike.townId)) || one.tributes?.some((paid) => paid.realmId === id));
}

/** Who leads it in a year, or led it last. */
export const chiefIn = (horde: Horde, year: number): string =>
  (horde.chiefs.findLast((one) => one.fromYear <= year) ?? horde.chiefs[0]).name;

export const ridesIn = (horde: Horde, year: number): boolean =>
  horde.fromYear <= year && (horde.toYear === undefined || year < horde.toYear);
