import type { Origin } from './origins.ts';
import type { HistoryEvent } from './types.ts';

export interface EventFilters {
  kind: string;
  origin: Origin | 'all';
  showRegister: boolean;
  showRecord: boolean;
  limit: number;
}

export function initialFilters(limit: number): EventFilters {
  return { kind: 'all', origin: 'all', showRegister: false, showRecord: false, limit };
}

/**
 * Count types after applying the register switch so the menu matches the reading pane.
 *
 * `originOf` says where an event comes from in a world with authored peoples. What the author wrote
 * or asked for is never put away with the ordinary births and deaths.
 */
export function eventChoices(
  events: HistoryEvent[],
  separateRegister: boolean,
  showRegister: boolean,
  originOf?: (event: HistoryEvent) => Origin,
  origin: Origin | 'all' = 'all',
) {
  const counts = new Map<string, number>();
  const origins = new Map<Origin, number>();
  const spine: HistoryEvent[] = [];
  let routine = 0, unhidden = 0;
  for (const event of events) {
    const from = originOf?.(event);
    if (separateRegister && event.significance === 'Routine' && (from ?? 'generated') === 'generated') {
      routine++;
      if (!showRegister) continue;
    }
    unhidden++;
    if (from) origins.set(from, (origins.get(from) ?? 0) + 1);
    if (origin !== 'all' && from !== origin) continue;
    counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
    spine.push(event);
  }
  // The same list when nothing was put away, so what is built from it is not built again.
  return { counts, routine, origins, unhidden, spine: spine.length === events.length ? events : spine };
}

/** Clearing either bound opens that end of the range. Keep invalid drafts editable. */
export function eventRange(first: string, last: string, bounds: { startYear: number; endYear: number }) {
  const from = first === '' ? bounds.startYear : Number(first);
  const to = last === '' ? bounds.endYear : Number(last);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < bounds.startYear || to > bounds.endYear || from > to) {
    return undefined;
  }
  return { from, to };
}
