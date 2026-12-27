import type { EntityId } from '../types.ts';

export type FlightReason = 'Decline' | 'Hunger' | 'Sack' | 'Revolt' | 'Faith' | 'Plague' | 'Disaster';

/** What the engine writes of this feature. Mirrors ExportRefugees.cs. An empty list is left out of the file. */
export interface ExportRefugees {
  towns?: Exodus[];
  groups?: WildGroup[];
}

/** One town given up. `people` is the sum of the four ways out. */
export interface Exodus {
  townId: EntityId;
  /** The realm the town belonged to. */
  realmId: EntityId;
  year: number;
  reason: FlightReason;
  people: number;
  /** To a town of their own realm. */
  stayed: number;
  /** To a town of another realm. */
  crossed: number;
  wild: number;
  /** On the road. */
  died: number;
  /** Whether a town of their own realm was within reach. */
  hadHome: boolean;
  arrivals?: Arrival[];
  /** The realms that turned them away. */
  refusals?: EntityId[];
}

export interface Arrival {
  townId: EntityId;
  realmId: EntityId;
  people: number;
}

/** People who left a dead town for a country no realm held. */
export interface WildGroup {
  number: number;
  townId: EntityId;
  year: number;
  regionId: EntityId;
  x: number;
  z: number;
  people: number;
}
