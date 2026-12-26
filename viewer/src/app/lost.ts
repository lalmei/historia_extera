import { settlementOf, type World } from './store.ts';
import type { Artifact, EntityId, LossFate, TomeCopy } from './types.ts';

/** A loss from an export before schema 71, which says that a thing was lost and not how. */
type Fate = LossFate | 'Unknown';

/** Keys of the `inline` catalogue: the badge at the head of an artifact's page. */
export const LOSS_LABELS: Record<Fate, string> = {
  Destroyed: 'Destroyed in {year}',
  LeftBehind: 'Left behind in {year} at',
  Taken: 'Taken in {year}',
  Unknown: 'Lost in {year}',
};

/** The same for one copy of a book, inside a sentence about it. */
export const COPY_LOSS_LABELS: Record<Fate, string> = {
  Destroyed: 'destroyed in {year}',
  LeftBehind: 'left behind in {year}',
  Taken: 'lost in {year}',
  Unknown: 'lost in {year}',
};

/** One word for a table cell or a line of provenance. */
export const FATE_WORDS: Record<Fate, string> = {
  Destroyed: 'destroyed',
  LeftBehind: 'left behind',
  Taken: 'taken',
  Unknown: 'lost',
};

export const FATE_FACETS: Record<LossFate, string> = {
  Destroyed: 'Destroyed',
  LeftBehind: 'Left behind',
  Taken: 'Taken',
};

/** How a thing was lost and where it was last kept, or undefined while somebody still has it. */
export function lossOf(artifact: Artifact): { fate?: LossFate; placeId?: EntityId } | undefined {
  if (artifact.lostYear === undefined) return undefined;
  return {
    fate: artifact.provenance.at(-1)?.fate,
    placeId: artifact.provenance.at(-2)?.settlementId,
  };
}

/** Whether a copy turned up on the spot where it had been lost, in the same town or a later one. */
export function foundInPlace(world: World, copy: TomeCopy): boolean {
  if (!copy.recovered) return false;
  const from = settlementOf(world, copy.sourceSettlementId);
  const to = settlementOf(world, copy.settlementId);
  return !!from && !!to && from.x === to.x && from.z === to.z;
}
