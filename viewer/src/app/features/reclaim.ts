import type { Biome, EntityId } from '../types.ts';
import type { Remain } from './ruins.ts';

export type WildGround = 'Wood' | 'Grass' | 'Dune' | 'Ice' | 'Marsh' | 'Heath';

/** How the land of one biome closes over what people leave, in years after they have gone. */
export interface WildLand { biome: Biome; becomes: WildGround; scrubAfter: number; grownAfter: number; beasts: { beast: string; after: number }[] }

export interface EmptyTown {
  id: EntityId;
  since: number;
  siltsAfter?: number;
  /** Absent when the world has `ruins`, which say the same and more. */
  remains?: Remain[];
}

export interface EmptyWay {
  /** The trade route it belonged to. */
  id: EntityId;
  since: number;
  surface: 'Path' | 'Track' | 'Paved';
  fadesAfter: number;
  bridgesFallAfter?: number;
}

/** What the engine writes of this feature. Mirrors ExportReclaim.cs. */
export interface ExportReclaim {
  mostYears: number;
  lands: WildLand[];
  regions?: { id: EntityId; since: number }[];
  towns?: EmptyTown[];
  ways?: EmptyWay[];
}
