import { settlementOf, tradeRouteOf, type World } from './store.ts';
import { waysOf, type Point } from './ways.ts';
import type { EntityId, Journey, Settlement, TradeRouteMode } from './types.ts';

export interface RecordedItinerary {
  stops: Settlement[];
  modes: (TradeRouteMode | undefined)[];
}

/** A place to draw on a way: a town, or where two roads meet. */
export type Stop = Pick<Settlement, 'id' | 'name' | 'x' | 'z'>;

/** What the map needs of a journey. `roads` says which trade route each leg follows, where that is known. */
export interface DrawnItinerary {
  stops: Stop[];
  modes: (TradeRouteMode | undefined)[];
  roads?: EntityId[];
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

/** The way each leg took over the ground. A leg no trade route joins is straight. */
export function journeyLegs(world: World, stops: readonly Stop[], points: readonly Point[], year: number, roads?: readonly EntityId[]): Point[][] {
  const { width } = world.export.world;
  return stops.slice(1).map((stop, leg) => {
    const [from, to] = [points[leg], points[leg + 1]];
    if (roads) {
      const line = waysOf(world).lineOf(roads[leg], year);
      return line && line.length > 1 ? partOfLine(line, from, to, world.export.world.eastWestPeriodic ? width : 0) : [from, to];
    }
    // A pair of towns can have had several routes, one after the other.
    const route = world.export.tradeRoutes.filter((one) => one.foundedYear <= year
      && [one.settlementAId, one.settlementBId].includes(stops[leg].id) && [one.settlementAId, one.settlementBId].includes(stop.id)).at(-1);
    const line = route && waysOf(world).lineOf(route.id, year);
    if (!line || line.length < 2) return [from, to];
    const outward = route.settlementAId === stop.id ? [...line].reverse() : line;
    const shift = width * Math.round((from.x - outward[0].x) / width);
    return outward.map(({ x, z }) => ({ x: x + shift, z }));
  });
}

/** The part of a line between the places on it nearest to two points, from the first to the second and joined to both. */
export function partOfLine(line: readonly Point[], from: Point, to: Point, period: number): Point[] {
  const nearest = (point: Point) => {
    let best = { away: Infinity, at: 0, x: 0, z: 0, turn: 0 };
    for (const turn of period ? [Math.round((line[0].x - point.x) / period) - 1, Math.round((line[0].x - point.x) / period), Math.round((line[0].x - point.x) / period) + 1] : [0]) {
      const x = point.x + turn * period;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const long = dx * dx + dz * dz;
        const part = long > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (point.z - a.z) * dz) / long)) : 0;
        const at = { x: a.x + dx * part, z: a.z + dz * part };
        const away = Math.hypot(at.x - x, at.z - point.z);
        if (away < best.away) best = { away, at: i - 1 + part, ...at, turn };
      }
    }
    return best;
  };
  const [start, end] = [nearest(from), nearest(to)];
  const [low, high] = start.at <= end.at ? [start, end] : [end, start];
  const middle = line.filter((_, i) => i > low.at && i < high.at);
  if (low !== start) middle.reverse();
  const shift = start.turn * period;
  return [from, ...[start, ...middle, end].map(({ x, z }) => ({ x: x - shift, z })), to];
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
