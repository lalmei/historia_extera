import type { EntityId } from '../types.ts';

/** What the engine writes of this feature. Mirrors ExportLearning.cs. Empty lists are left out of the file. */
export interface ExportLearning { techniques?: TechniqueStory[] }

export interface TechniqueStory {
  technique: string;
  turns?: { kind: 'Found' | 'Lost' | 'Restored' | 'FoundAgain'; year: number; settlementId: EntityId; figureId?: EntityId }[];
  realms?: { civilizationId: EntityId; year: number }[];
  heldBy?: EntityId[];
  writtenAt?: EntityId[];
}
