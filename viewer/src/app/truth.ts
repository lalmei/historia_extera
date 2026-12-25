import { ORIGIN_HINTS, ORIGIN_LABELS, originOfEntity, originOfEvent, type Origin } from './origins.ts';
import type { World } from './store.ts';
import { kindOf, type Artifact, type EntityId, type HistoryEvent, type HolySite } from './types.ts';

/**
 * How far a reader may rely on something.
 *
 * `written`, `scheduled` and `generated` say who a fact comes from, as `origins.ts` reads it from the
 * file. `rumour` and `legend` say that it is no fact at all, but something people tell. What the file
 * does not settle is `generated`: that is the engine's own word, and it must never pass for the author's.
 */
export type Truth = 'written' | 'scheduled' | 'generated' | 'rumour' | 'legend';

export const TRUTHS: readonly Truth[] = ['written', 'scheduled', 'generated', 'rumour', 'legend'];

/** Keys of the `common` catalogue. The first three are the labels every chronicle already uses. */
export const TRUTH_LABELS: Readonly<Record<Truth, string>> = {
  written: ORIGIN_LABELS.canon,
  scheduled: ORIGIN_LABELS.scheduled,
  generated: ORIGIN_LABELS.generated,
  rumour: 'Rumour',
  legend: 'Legend',
};

export const TRUTH_HINTS: Readonly<Record<Truth, string>> = {
  written: ORIGIN_HINTS.canon,
  scheduled: ORIGIN_HINTS.scheduled,
  generated: ORIGIN_HINTS.generated,
  rumour: 'Told in a realm about what happened elsewhere. It may be wrong',
  legend: 'A tale written down long after. It may be wrong',
};

export const truthOfOrigin = (origin: Origin | undefined): Truth =>
  origin === 'canon' ? 'written' : origin ?? 'generated';

export const hasAuthor = (world: World): boolean => world.export.authored !== undefined;

const isLegendBook = (book: Artifact | undefined): boolean => book?.tomeContents?.kind === 'Legend';

/** For an entity the author named, `written` covers its name and existence, not all that befell it. */
export function truthOfEntity(world: World, id: EntityId): Truth {
  if (kindOf(id) === 'art' && isLegendBook(world.byId.get(id) as Artifact | undefined)) return 'legend';
  return truthOfOrigin(originOfEntity(world, id));
}

export function truthOfEvent(world: World, event: HistoryEvent): Truth {
  // A telling is given the shape of an event so that it can be narrated. See `features/rumours.ts`.
  if (event.kind.startsWith('Rumour')) return 'rumour';
  return truthOfOrigin(originOfEvent(world, event));
}

/** A piece of text: a page of a book, or the account of a holy place. */
export type Passage = { book: Artifact } | { site: HolySite };

export function truthOfPassage(world: World, passage: Passage): Truth {
  if ('site' in passage) return passage.site.description?.byAuthor ? 'written' : truthOfEntity(world, passage.site.id);
  return isLegendBook(passage.book) ? 'legend' : 'generated';
}

/** The badge above an existing page. Nothing where there is no author and nothing to warn of. */
export function headerTruth(world: World, id: EntityId): Truth | undefined {
  const truth = truthOfEntity(world, id);
  return hasAuthor(world) || truth === 'legend' ? truth : undefined;
}
