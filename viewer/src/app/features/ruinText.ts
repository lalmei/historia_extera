import { translateIn, type Language } from '../i18n/translations.ts';
import { dataText } from '../narrate.ts';
import type { EntityId, HistoryEvent } from '../types.ts';
import { stateIn } from './decay.ts';
import type { WildLand } from './reclaim.ts';
import type { Remain, RemainKind, RemainState, Ruin, Trace } from './ruins.ts';

/** The words for ruins, shared by the pages and the game export. */

const say = (language: Language, key: string, values?: Record<string, string | number>) => translateIn(language, 'ruins', key, values);

export const causeName = (ruin: Pick<Ruin, 'cause'>, language: Language): string => say(language, `cause${ruin.cause}`);
export const stateName = (state: RemainState, language: Language): string => say(language, `state${state}`);
export const partName = (kind: RemainKind, language: Language): string => say(language, `part${kind}`);

/** What a visitor would notice, in one sentence that says no more than the event it rests on. */
export function traceLine(trace: Trace, events: readonly HistoryEvent[], language: Language): string {
  const event = events[trace.eventId];
  const year = event?.year ?? 0;
  const until = trace.until ?? year;
  return say(language, `trace${trace.kind}${trace.kind === 'Hunger' && until > year ? 'Years' : ''}`, { year, until, what: dataText(language, 'kind', event?.data?.kind ?? '') });
}

/** Every kind of thing of a place with its best kept part, in the order the engine names them. */
export function partsIn(remains: readonly Remain[], year: number): { kind: RemainKind; state: RemainState; of?: EntityId }[] {
  const order: RemainState[] = ['Whole', 'Broken', 'Footings', 'Mound'];
  const best = new Map<RemainKind, { kind: RemainKind; state: RemainState; of?: EntityId }>();
  for (const part of remains) {
    const state = stateIn(part, year);
    const before = best.get(part.kind);
    if (!before || order.indexOf(state) < order.indexOf(before.state)) best.set(part.kind, { kind: part.kind, state, of: part.of });
  }
  return [...best.values()];
}

/** The parts one could still find above the grass. */
export const stillThere = (remains: readonly Remain[], year: number, language: Language): string =>
  partsIn(remains, year).filter(({ state }) => state !== 'Mound').map(({ kind }) => partName(kind, language)).join(', ');

/** The country so many years after the people, in a few words, with the animals that are back. */
export function landLine(land: WildLand, years: number, language: Language): string {
  const word = (key: string) => translateIn(language, 'reclaim', key);
  const stage = years * 2 < land.scrubAfter ? 'weeds' : years < land.grownAfter ? `young${land.becomes}` : `grown${land.becomes}`;
  const beasts = land.beasts.filter(({ after }) => years >= after).map(({ beast }) => word(`beast.${beast}`));
  return [word(stage), beasts.length ? translateIn(language, 'reclaim', 'back', { beasts: beasts.join(', ') }) : ''].filter(Boolean).join(' · ');
}
