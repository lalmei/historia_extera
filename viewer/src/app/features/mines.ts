import type { EntityId } from '../types.ts';

export type Metal = 'Iron' | 'Copper' | 'Tin' | 'Lead' | 'Silver' | 'Gold';
export type SeamGrade = 'Poor' | 'Fair' | 'Rich';

/** What the engine writes of this feature. Mirrors ExportMines.cs. */
export interface ExportMines {
  /** Every region somebody has mined or found ore in. */
  deposits: ExportDeposit[];
}

export interface ExportDeposit {
  regionId: EntityId;
  /** The last town that worked it. Absent while it only has been found. */
  townId?: EntityId;
  /** The year the last known seam gave out. Absent while one is left. */
  workedOutYear?: number;
  /** In the order they were found. */
  seams: ExportSeam[];
}

export interface ExportSeam {
  metal: Metal;
  grade: SeamGrade;
  /** Below the first shafts. */
  deep?: boolean;
  /** Share of it still in the ground in the last year. */
  left: number;
  foundYear: number;
  foundBy: EntityId;
  workedFrom?: number;
  gaveOutYear?: number;
  /** The years three quarters, half and a quarter of it were left, as far as it got. */
  quarterYears?: number[];
}

/** The year half of a seam was gone, if it came to that. */
export const halfGone = (seam: ExportSeam): number | undefined => seam.quarterYears?.[1];
