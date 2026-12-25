import type { EntityId } from '../types.ts';

export type RemainKind = 'Houses' | 'Walls' | 'Keep' | 'Temple' | 'Letters' | 'Quay' | 'Mine' | 'Well' | 'Cellars' | 'Graves';
export type RemainState = 'Whole' | 'Broken' | 'Footings' | 'Mound';

/** One part of a place and how it wears away. `decay.ts` says what is left of it in a year. */
export interface Remain {
  kind: RemainKind;
  material: 'Timber' | 'Earth' | 'Stone';
  /** The holy site or the house of letters it is, where the history names one. */
  of?: EntityId;
  /** The event that says the place had it. */
  eventId?: number;
  since: number;
  /** How much was gone in that year already, from 0 to 1. */
  worn: number;
  /** Years from whole to a mound. */
  lasts: number;
  /** What is left in the last year of the history. */
  state: RemainState;
}

export type RuinCause = 'Decline' | 'Famine' | 'Plague' | 'Sack' | 'Disaster' | 'Ending' | 'FaithFaded' | 'Fire' | 'WornFields' | 'EmptyMine';
export type TraceKind = 'LeftInADay' | 'WallPulledDown' | 'Sacked' | 'PlagueDead' | 'Hunger' | 'Disaster' | 'Shelves'
  | 'MasonsWall' | 'EmptyQuarters' | 'PackedUp' | 'Workshop' | 'QuietRoad' | 'Burned' | 'ThinSoil' | 'DeadShafts';
/** Something a visitor would notice, and the event it rests on. `until` is the last year of a run of them. */
export interface Trace { kind: TraceKind; eventId: number; until?: number }

export interface Ruin {
  /** The town, the holy site or the house of letters. */
  id: EntityId;
  cause: RuinCause;
  year: number;
  causeEventIds: number[];
  heightYear?: number;
  heightPeople?: number;
  endPeople?: number;
  lastToLeave?: EntityId[];
  refugeId?: EntityId;
  /** The town that lives on the same spot now. */
  builtOverBy?: EntityId;
  state: RemainState;
  remains: Remain[];
  leftBehind?: { workId: EntityId; copy: boolean; year: number }[];
  traces?: Trace[];
}

/** What the engine writes of this feature. Mirrors ExportRuins.cs. */
export interface ExportRuins {
  /** Absent while nothing has been abandoned. */
  places?: Ruin[];
}
