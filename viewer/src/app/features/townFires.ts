import type { EntityId } from '../types.ts';

/** What the engine writes of this feature. Mirrors ExportTownFires.cs. Empty lists are left out of the file. */
export interface ExportTownFires {
  towns?: TownFabric[];
  calamities?: TownCalamity[];
}

export interface TownFabric {
  settlementId: EntityId;
  /** Share of its houses that are of stone, brick or earth, in the last year. */
  stone: number;
  cleanWaterSince?: number;
}

export interface TownCalamity {
  settlementId: EntityId;
  year: number;
  kind: 'Fire' | 'FoulWater';
  /** Of its houses burnt, or of its people the water killed. */
  share: number;
  lost: number;
  /** When it was built again, or clean water came. */
  answeredYear?: number;
  inStone?: boolean;
}

/** What fire and water did to one town, and what it is built of. Undefined when it never was a town. */
export function townFabricOf(fires: ExportTownFires | undefined, town: EntityId) {
  const fabric = fires?.towns?.find((one) => one.settlementId === town);
  if (!fabric) return undefined;
  const calamities = fires?.calamities?.filter((one) => one.settlementId === town) ?? [];
  return {
    fabric,
    fires: calamities.filter((one) => one.kind === 'Fire'),
    sicknesses: calamities.filter((one) => one.kind === 'FoulWater'),
  };
}
