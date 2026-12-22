import type { HistoryEvent } from './types.ts';

export interface EventFilters {
  kind: string;
  showRegister: boolean;
  showRecord: boolean;
  limit: number;
}

export function initialFilters(limit: number): EventFilters {
  return { kind: 'all', showRegister: false, showRecord: false, limit };
}

/** Count types after applying the register switch so the menu matches the reading pane. */
export function eventChoices(events: HistoryEvent[], separateRegister: boolean, showRegister: boolean) {
  const counts = new Map<string, number>();
  let routine = 0;
  for (const event of events) {
    if (separateRegister && event.significance === 'Routine') {
      routine++;
      if (!showRegister) continue;
    }
    counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
  }
  const spine = routine && !showRegister ? events.filter(e => e.significance !== 'Routine') : events;
  return { counts, routine, spine };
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
