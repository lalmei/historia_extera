import type { RouteWay, TradeRoute } from './types.ts';

const WAY_LABELS: Record<RouteWay['kind'], string> = {
  Land: 'By land, {length} units, from year {since}',
  River: 'Along the river, {length} units, from year {since}',
  Coast: 'Along the coast, {length} units, from year {since}',
  HighSea: 'Across the high sea, {length} units, from year {since}',
};

const ROAD_LABEL = 'By road, {length} units, from year {since}';

/** Said of a route with no road, in a world that did not record the ways its traffic took. */
export const NO_PATH = 'No road was built, and this world does not record which way the traffic went';

export interface PathLeg {
  text: string;
  length: number;
  since: number;
}

/** The ways a route's traffic took, oldest first, and the road that replaced them if one was built. */
export function pathLegs({ ways = [], road }: Pick<TradeRoute, 'ways' | 'road'>): PathLeg[] {
  const legs = ways.map(({ kind, length, since }) => ({ text: WAY_LABELS[kind], length, since }));
  return road ? [...legs, { text: ROAD_LABEL, length: road.length, since: road.builtYear }] : legs;
}
