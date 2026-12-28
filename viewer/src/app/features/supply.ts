import type { EntityId } from '../types.ts';

export type Good = 'Grain' | 'Metal' | 'Cloth' | 'Salt' | 'Timber';

/** In the order of the lists of the export. */
export const GOODS: readonly Good[] = ['Grain', 'Metal', 'Cloth', 'Salt', 'Timber'];

export interface TownSupply {
  townId: EntityId;
  /** By good, in people: what that many use in a year. Absent once it is abandoned. */
  made?: number[];
  need?: number[];
  /** What it tills beyond the ordinary, as a share. */
  effort?: number;
  fedByRoads?: number;
}

/** Moved in the last year. What did not arrive was lost on the way. */
export interface Shipment {
  fromId: EntityId;
  toId: EntityId;
  good: Good;
  sent: number;
  arrived: number;
  levied?: boolean;
}

/** Schema 90. */
export interface ExportSupply {
  towns?: TownSupply[];
  moved?: Shipment[];
  years?: { year: number; made: number; sent: number; arrived: number; levied: number }[];
  stores?: { times: number; sent: number; arrived: number };
}

/** What came to a town and left it, the largest loads first. */
export function loadsOf(supply: ExportSupply, town: EntityId, good: Good): { from: Shipment[]; to: Shipment[] } {
  const moved = (supply.moved ?? []).filter((one) => one.good === good);
  return {
    from: moved.filter((one) => one.toId === town).sort((a, b) => b.arrived - a.arrived),
    to: moved.filter((one) => one.fromId === town).sort((a, b) => b.sent - a.sent),
  };
}
