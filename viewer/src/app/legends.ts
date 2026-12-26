import { townsHolding } from './readers.ts';
import type { World } from './store.ts';
import type { Artifact, EntityId } from './types.ts';

/** Books that say what became of a person after they were dead and gone (#239). */
export interface Accounts {
  /** Every life and every tale of them, oldest first. */
  books: Artifact[];
  /** No account by somebody who knew them, or who read one who did, is still in any town. */
  onlyRetellings: boolean;
}

export const isLegend = (book: Artifact): boolean => book.tomeContents?.kind === 'Legend';

/**
 * What had been written of a person by one year, or undefined while nobody had made a tale of them.
 *
 * Compares the accounts and never says which of them is right.
 */
export function accountsOf(world: Pick<World, 'export' | 'byId'>, figureId: EntityId, year: number): Accounts | undefined {
  const books = world.export.artifacts.filter((book) =>
    book.createdYear <= year && book.tomeContents?.subjectId === figureId &&
    (book.tomeContents.kind === 'Biography' || isLegend(book)));
  if (!books.some(isLegend)) return undefined;

  // Back through the books each tale was made from, to the ones that are not tales themselves.
  const origins = new Set<Artifact>();
  const waiting = [...books];
  const seen = new Set(waiting);
  for (let book = waiting.pop(); book; book = waiting.pop()) {
    if (!isLegend(book)) origins.add(book);
    for (const id of book.tomeContents?.sources ?? []) {
      const source = world.byId.get(id) as Artifact | undefined;
      if (!source || seen.has(source)) continue;
      seen.add(source);
      waiting.push(source);
    }
  }

  return {
    books: books.sort((a, b) => a.createdYear - b.createdYear || a.id.localeCompare(b.id)),
    onlyRetellings: ![...origins].some((book) =>
      book.tomeContents?.basis !== 'Hearsay' && townsHolding(book, year).length > 0),
  };
}
