/** The readings of comets a book gives, beside what became of them (#214). */
import { figureOf, type World } from './store.ts';
import type { Artifact, Claim, EntityId, TomeSection } from './types.ts';

export interface ToldReading {
  section: TomeSection;
  claimantId: EntityId;
  claim: Claim;
  /** The years after the reading in which anybody wrote the same comet down again. */
  again: number[];
}

const sightings = new WeakMap<World, Map<number, number[]>>();

/** Every year each comet was written down in, by anybody. */
function seen(world: World): Map<number, number[]> {
  let found = sightings.get(world);
  if (!found) {
    const years = new Map<number, Set<number>>();
    for (const { kind, year, data } of world.export.events) {
      if (kind !== 'ApparitionRecorded' || data?.comet === undefined) continue;
      const comet = Number(data.comet);
      if (!years.has(comet)) years.set(comet, new Set());
      years.get(comet)!.add(year);
    }
    found = new Map([...years].map(([comet, all]) => [comet, [...all].sort((a, b) => a - b)]));
    sightings.set(world, found);
  }
  return found;
}

/** Empty for a book that gives none, and for one of a world made before schema 95. */
export function toldReadings(world: World, artifact: Artifact): ToldReading[] {
  return (artifact.tomeContents?.sections ?? []).flatMap((section) => {
    const { claim: ref } = section;
    const claim = ref && figureOf(world, ref.claimantId)?.claims?.find((one) => one.id === ref.claimId);
    if (!claim) return [];
    return [{
      section, claimantId: ref.claimantId, claim,
      again: (seen(world).get(claim.cometIndex) ?? []).filter((year) => year > claim.year),
    }];
  });
}
