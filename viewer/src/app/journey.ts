import { settlementOf, tradeRouteOf, type World } from './store.ts';
import type { EntityId, Journey, Settlement, TradeRouteMode } from './types.ts';

export interface RecordedItinerary {
  stops: Settlement[];
  modes: (TradeRouteMode | undefined)[];
}

export function hasRecordedStops(journey: Journey): journey is Journey & { settlementIds: EntityId[] } {
  const stops = journey.settlementIds;
  return !!stops && stops.length > 2 &&
    stops[0] === journey.fromSettlementId && stops.at(-1) === journey.toSettlementId;
}

export function recordedItinerary(world: World, journey: Journey): RecordedItinerary | undefined {
  if (!hasRecordedStops(journey)) return undefined;

  const stops: Settlement[] = [];
  for (const id of journey.settlementIds) {
    const place = settlementOf(world, id);
    if (!place || !Number.isFinite(place.x) || !Number.isFinite(place.z)) return undefined;
    stops.push(place);
  }

  const modes = stops.slice(1).map((stop, leg) => {
    const route = tradeRouteOf(world, journey.routeIds?.[leg]);
    const from = stops[leg].id;
    if (!route) return undefined;
    const outward = route.settlementAId === from && route.settlementBId === stop.id;
    const inward = route.settlementBId === from && route.settlementAId === stop.id;
    return outward || inward ? route.mode : undefined;
  });
  return { stops, modes };
}

type Outcome =
  | { kind: 'Returned' | 'Stayed'; year: number; day?: number; place: EntityId }
  | { kind: 'Waylaid' | 'Lost'; year: number };

/** Respect the same historical cutoff as the biography that opened the journey. */
export function journeyOutcomeAt(journey: Journey, throughYear: number): Outcome | undefined {
  const { outcome, year, returnYear, returnDay, returnSettlementId } = journey;
  if (!outcome || year > throughYear) return undefined;
  // The engine records these incidents in the departure year, even for journeys lasting longer.
  if (outcome === 'Waylaid' || outcome === 'Lost') return { kind: outcome, year };
  if (returnYear === undefined || returnYear > throughYear || !returnSettlementId) return undefined;
  return { kind: outcome, year: returnYear, day: returnDay, place: returnSettlementId };
}

/** Unwrap each leg against the previous stop so a route can cross the map seam. */
export function journeyMapPoints(stops: readonly Pick<Settlement, 'x' | 'z'>[], period?: number) {
  let previousX = stops[0].x;
  return stops.map(({ x, z }) => {
    if (period) {
      const delta = x - previousX;
      if (Math.abs(delta) > period / 2) x -= Math.round(delta / period) * period;
    }
    previousX = x;
    return { x, z };
  });
}
