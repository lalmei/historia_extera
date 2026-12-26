import type { EntityId, HistoryEvent, Settlement } from './types.ts';

export type WallsLost = 'Sacked' | 'Earthquake' | 'Eruption' | 'Unknown';

/** Walls from the year they went up to the year they fell, which is not one of theirs. */
export interface WallSpan { from: number; until?: number; lost?: WallsLost }

type WallEvent = Pick<HistoryEvent, 'kind' | 'year' | 'subject' | 'data'>;

const LEVELLING: Record<string, WallsLost> = { 'an earthquake': 'Earthquake', 'an eruption': 'Eruption' };

/**
 * The years each town had walls.
 *
 * A sack always pulls them down. An earthquake or an eruption does one time in two, and the chronicle does not say
 * so: it is only taken as the cause when the walls are raised again, or missing at the end, and nothing else explains
 * it. The last year always agrees with `isFortified`.
 */
export function wallsByTown(events: readonly WallEvent[], settlements: readonly Settlement[]): Map<EntityId, WallSpan[]> {
  const told = new Map<EntityId, WallEvent[]>();
  for (const event of events) {
    if (!event.subject) continue;
    if (event.kind !== 'SettlementFortified' && event.kind !== 'SettlementSacked' && event.kind !== 'DisasterStruck') continue;
    const own = told.get(event.subject);
    if (own) own.push(event);
    else told.set(event.subject, [event]);
  }

  const result = new Map<EntityId, WallSpan[]>();
  for (const settlement of settlements) {
    const spans = wallSpans(told.get(settlement.id) ?? [], settlement);
    if (spans.length) result.set(settlement.id, spans);
  }
  return result;
}

export function wallSpans(events: readonly WallEvent[], settlement: Settlement): WallSpan[] {
  const spans: WallSpan[] = [];
  let up: WallSpan | null = null;
  let shaken: { year: number; lost: WallsLost } | null = null;

  const fell = (span: WallSpan, year: number, lost: WallsLost) => {
    span.until = year;
    span.lost = lost;
  };

  for (const event of events) {
    if (event.kind === 'SettlementFortified') {
      if (up) fell(up, shaken?.year ?? event.year, shaken?.lost ?? 'Unknown');
      up = { from: event.year };
      shaken = null;
      spans.push(up);
    } else if (event.kind === 'SettlementSacked') {
      if (up) fell(up, event.year, 'Sacked');
      up = null;
    } else if (event.kind === 'DisasterStruck') {
      const lost = LEVELLING[event.data?.kind ?? ''];
      if (up && lost) shaken = { year: event.year, lost };
    }
  }

  if (up && !settlement.isFortified && shaken) fell(up, shaken.year, shaken.lost);
  // Older files, or walls the chronicle never announced.
  if (!up && settlement.isFortified) {
    const last = spans.at(-1);
    if (last) {
      delete last.until;
      delete last.lost;
    } else {
      spans.push({ from: settlement.foundedYear });
    }
  }
  return spans;
}

export function hasWalls(spans: readonly WallSpan[] | undefined, year: number): boolean {
  return spans?.some((span) => span.from <= year && (span.until === undefined || year < span.until)) ?? false;
}
