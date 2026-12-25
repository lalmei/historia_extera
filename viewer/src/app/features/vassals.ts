import type { EntityId } from '../types.ts';

export type HomageCause = 'Beaten' | 'Afraid' | 'Sheltered';
export type HomageEnd = 'Freed' | 'Defied' | 'Annexed' | 'Wrested' | 'OverlordGone' | 'VassalGone';

/** What the engine writes of this feature. Mirrors ExportVassals.cs. An empty list is left out of the file. */
export interface ExportVassals {
  homages?: Homage[];
  calls?: BannerCall[];
  companies?: FreeCompany[];
}

export interface Homage {
  vassalId: EntityId;
  overlordId: EntityId;
  since: number;
  until?: number;
  cause: HomageCause;
  end?: HomageEnd;
  /** The war it was sworn after. */
  warId?: EntityId;
  /** The war fought over its refusal. */
  defianceWarId?: EntityId;
}

/** A realm that came to a war for another: as its vassal, or as its overlord. */
export interface BannerCall {
  warId: EntityId;
  realmId: EntityId;
  forId: EntityId;
  asVassal: boolean;
}

export interface FreeCompany {
  name: string;
  originId: EntityId;
  raisedAtId: EntityId;
  baseId: EntityId;
  raisedYear: number;
  endedYear?: number;
  ending?: string;
  peakMen: number;
  men: number;
  standing: 'Idle' | 'Hired' | 'Robbing' | 'Gone';
  captains?: { figureId: EntityId; from: number }[];
  contracts?: { employerId: EntityId; warId: EntityId; from: number; to?: number; unpaid: boolean }[];
}
