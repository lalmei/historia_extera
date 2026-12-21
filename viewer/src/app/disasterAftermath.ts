import type { DisasterLives } from './disasterLives.ts';
import { figureOf, settlementOf, type World } from './store.ts';
import type { Claim, ClaimTransition, HistoryEvent } from './types.ts';

const YEARS_BEFORE = 4;
const YEARS_AFTER = 20;

export interface PopulationSample {
  year: number;
  count: number;
}

/** A bounded reading of one disaster. Dated observations come from the saved chronicle. */
export function readDisasterAftermath(world: World, record: DisasterLives) {
  const event = record.event;
  const settlement = settlementOf(world, event.subject);
  if (!settlement) return undefined;

  const first = Math.max(world.export.meta.startYear, event.year - YEARS_BEFORE);
  const last = Math.min(world.export.meta.endYear, event.year + YEARS_AFTER);
  const series = world.seriesFor(settlement.id).find((entry) => entry.metric === 'population');
  const samples: PopulationSample[] = [];
  if (series) {
    const from = Math.max(first, series.fromYear);
    const to = Math.min(last, series.fromYear + series.values.length - 1);
    for (let year = from; year <= to; year++) {
      const count = series.values[year - series.fromYear];
      if (Number.isFinite(count) && count >= 0) samples.push({ year, count });
    }
  }
  const before = samples.find((sample) => sample.year === event.year - 1);
  const during = samples.find((sample) => sample.year === event.year);
  const regained = before && during && during.count < before.count
    ? samples.find((sample) => sample.year > event.year && sample.count > before.count)
    : undefined;

  const townEvents = world.eventsFor(settlement.id);
  const promotion = townEvents.findLast((entry) =>
    entry.kind === 'SettlementPromoted' && entry.subject === settlement.id
      && entry.year >= first && entry.year < event.year);
  const decline = townEvents.findLast((entry) =>
    entry.kind === 'SettlementDeclined' && entry.subject === settlement.id
      && entry.year === event.year && entry.id > event.id);
  const craft = townEvents.find((entry) =>
    entry.kind === 'CraftAdvanced' && entry.location === settlement.id
      && entry.year > event.year && entry.year <= last
      && entry.subject !== undefined && record.remembered.includes(entry.subject));

  const loss = recordedReadingLoss(world, record, settlement.id);
  return { settlement, event, samples, before, during, regained, promotion, decline, craft, loss };
}

function recordedReadingLoss(
  world: World, record: DisasterLives, settlementId: string,
): { claim: Claim; transition: ClaimTransition; event?: HistoryEvent } | undefined {
  if (!record.namedDead.length) return undefined;
  for (const transition of world.export.claimTransitions ?? []) {
    if (transition.kind !== 'Lost' || transition.carrier !== 'Claimant'
      || transition.year !== record.event.year || transition.settlementId !== settlementId
      || transition.realmId !== record.event.object || transition.cause !== 'its author died'
      || !record.namedDead.includes(transition.claimantId)) continue;
    const claim = figureOf(world, transition.claimantId)?.claims?.find((one) => one.id === transition.claimId);
    if (!claim) continue;
    const event = world.eventsFor(transition.claimantId).find((entry) =>
      entry.kind === 'ClaimLost' && entry.year === transition.year
        && entry.subject === transition.claimantId && entry.object === transition.realmId
        && entry.location === settlementId && entry.data?.cause === transition.cause
        && entry.data?.reading === claim.reading);
    return { claim, transition, event };
  }
  return undefined;
}
