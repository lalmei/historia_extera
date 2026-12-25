import type { EntityId } from '../types.ts';

/** What the engine writes of this feature. Mirrors ExportHeresies.cs. Empty lists are left out of the file. */
export interface ExportHeresies { all?: Heresy[] }

export interface Heresy {
  faithId: EntityId;
  originId: EntityId;
  leaderId?: EntityId;
  year: number;
  /** What it says, to be read after "that". */
  claim: string;
  endedYear?: number;
  end?: 'DiedOut' | 'PutDown' | 'Accepted' | 'BecameFaith';
  becameId?: EntityId;
  peakTowns: number;
  reached?: EntityId[];
  condemnedBy?: EntityId[];
  trials: number;
  dead: number;
  following?: { settlementId: EntityId; share: number }[];
}
