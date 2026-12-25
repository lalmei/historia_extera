import type { EntityId } from '../types.ts';

export type Beast = 'Cattle' | 'Sheep' | 'Goats' | 'Swine' | 'Horses' | 'Camels' | 'Reindeer' | 'Buffalo';

export interface TownHerd {
  settlementId: EntityId;
  beast: Beast;
  from: number;
  /** The herd every `sampleYears`, in hundredths of what its pastures carry in an ordinary year. */
  levels?: number[];
  /** The id of the water it fishes. */
  ground?: number;
}

export interface FishingGround {
  id: number;
  lake?: boolean;
  from: number;
  /** The fish left every `sampleYears`, in hundredths of what untouched water holds. */
  stocks?: number[];
}

export interface MurrainVisit {
  settlementId: EntityId;
  year: number;
  fromId?: EntityId;
  /** The part of the herd that died, in hundredths. */
  lost: number;
}

export interface Murrain {
  name: string;
  beast: Beast;
  originId: EntityId;
  startYear: number;
  /** Absent while it lasts. */
  endYear?: number;
  towns: MurrainVisit[];
}

/** What the engine writes of this feature. Mirrors ExportHerds.cs. Empty lists are left out. */
export interface ExportHerds {
  sampleYears: number;
  towns?: TownHerd[];
  grounds?: FishingGround[];
  murrains?: Murrain[];
}

export interface TownLiving {
  herd: TownHerd;
  water?: FishingGround;
  /** The other towns on the same water. */
  sharedWith: EntityId[];
  sickness: { murrain: Murrain; visit: MurrainVisit }[];
}

/** What one town kept and caught, and what befell its beasts. */
export function livingOf(herds: ExportHerds, town: EntityId): TownLiving | undefined {
  const herd = herds.towns?.find((one) => one.settlementId === town);
  if (!herd) return undefined;
  return {
    herd,
    water: herds.grounds?.find((one) => one.id === herd.ground),
    sharedWith: (herds.towns ?? [])
      .filter((one) => herd.ground !== undefined && one.ground === herd.ground && one.settlementId !== town)
      .map((one) => one.settlementId),
    sickness: (herds.murrains ?? []).flatMap((murrain) =>
      murrain.towns.filter((visit) => visit.settlementId === town).map((visit) => ({ murrain, visit }))),
  };
}

/** One word for how much fish is left. */
export function waterWord(stock: number): string {
  return stock < 15 ? 'empty' : stock < 40 ? 'poor' : stock < 70 ? 'fair' : 'full';
}
