import type { World } from './store.ts';
import type { Artifact, EntityId } from './types.ts';

/** A town that held a book in one year, and how many of its people could have read it. */
export interface Readership {
  settlementId: EntityId;
  readers: number;
  share: number;
}

/** The towns that kept a book, as the original or a copy, at the end of one year. */
export function townsHolding(artifact: Artifact, year: number): EntityId[] {
  const towns = new Set<EntityId>();
  // The last holding of the year is where the book was when it ended.
  const held = (artifact.provenance ?? []).filter((one) => one.year <= year).at(-1);
  if (held?.settlementId && !(artifact.lostYear !== undefined && artifact.lostYear <= year)) towns.add(held.settlementId);
  for (const copy of artifact.tomeContents?.copies ?? []) {
    if (copy.year <= year && !(copy.lostYear !== undefined && copy.lostYear <= year)) towns.add(copy.settlementId);
  }
  return [...towns];
}

/**
 * Who could read a book in a given year: the towns that held it, most readers first.
 *
 * Worked out from the yearly curves, so nothing is stored for each book. Empty when the export has no
 * literacy curve, which every world made before the measure existed lacks.
 */
export function readersOf(world: Pick<World, 'seriesFor'>, artifact: Artifact, year: number): Readership[] {
  return townsHolding(artifact, year).flatMap((settlementId) => {
    const at = (metric: string) => {
      const curve = world.seriesFor(settlementId).find((one) => one.metric === metric);
      return curve?.values[year - curve.fromYear];
    };
    const share = at('literacy'), people = at('population');
    if (share === undefined || people === undefined) return [];
    return [{ settlementId, share, readers: Math.floor(people * share) }];
  }).sort((a, b) => b.readers - a.readers || (a.settlementId < b.settlementId ? -1 : 1));
}
