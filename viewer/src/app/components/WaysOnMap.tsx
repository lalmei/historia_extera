import { useMemo } from 'react';
import type { Point as MapPoint } from '../mapView';
import { decayOf } from '../features/decay.ts';
import type { World } from '../store';
import { pathOf, seenPath } from '../wayPaths.ts';
import { stretchAt, type Stretch, type WayState } from '../ways.ts';
import type { EntityId } from '../types';

const WATER = { river: 'rgb(150 196 226)', sea: 'rgb(150 214 214)' };
const LAND: Record<WayState, string> = {
  disused: 'rgb(140 118 92)', path: 'rgb(176 140 96)', track: 'rgb(158 116 70)', paved: 'rgb(232 214 180)',
};

const rank: Record<WayState, number> = { disused: 0, path: 1, track: 2, paved: 3 };

/**
 * The ways in use in a year, each stretch once. Width is the traffic of all the routes that share it.
 * A made road stays when its trade has gone, and is drawn faint.
 */
export function WaysOnMap({ world, ways, year, traffic, land, water, lines, project, after = 0 }: {
  world: World;
  ways: readonly Stretch[];
  year: number;
  traffic: ReadonlyMap<EntityId, number>;
  land: boolean;
  water: boolean;
  /** How wide one unit of line is drawn at this zoom. */
  lines: number;
  /** Where the globe shows a point of the map, or null on its far side. */
  project?: (point: MapPoint) => MapPoint | null;
  /** How many years after the history its abandoned roads are looked at. */
  after?: number;
}) {
  const decay = decayOf(world.export);
  const { minX, minZ, width, height, eastWestPeriodic } = world.export.world;
  // Turning a globe draws these again and again, and only their place on the screen changes.
  const used = useMemo(() => ways.flatMap((stretch, i) => {
    if (stretch.kind === 'land' ? !land : !water) return [];
    const now = stretchAt(stretch, year, (route) => traffic.get(route.id));
    if (!now) return [];
    const left = now.state === 'disused' && decay ? decay.waySeen(now.routes.map(({ id }) => id), year + after) : 1;
    if (left === 0) return [];
    const points = stretch.line.map(({ x, z }) => ({ x: ((x - minX) / width) * 100, y: ((z - minZ) / height) * 100 }));
    return [{ i, stretch, now, points, left }];
  // The best ways last, over the paths that leave them.
  }).sort((a, b) => rank[a.now.state] - rank[b.now.state] || a.i - b.i), [ways, year, after, decay, traffic, land, water, minX, minZ, width, height]);
  const drawn = used.map((one) => ({ ...one, d: project ? seenPath(one.points, project) : pathOf(one.points, eastWestPeriodic) }))
    .filter(({ d }) => d);

  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none">
      {drawn.map(({ i, stretch: { kind }, now: { state, traffic: carried }, d, left }) => {
        const wide = kind === 'land'
          ? (state === 'paved' ? 0.34 : state === 'track' ? 0.26 : 0.16) + carried * 0.3
          : 0.14 + carried * 0.24;
        const made = kind === 'land' && (state === 'paved' || state === 'track');
        return (
          <g key={i} data-way={kind === 'land' ? state : kind} strokeOpacity={state === 'disused' ? 0.1 + 0.3 * left : 0.92}>
            {made && <path d={d} stroke="rgb(66 44 26)" strokeWidth={(wide + 0.16) * lines} strokeOpacity={0.55} />}
            <path
              d={d}
              stroke={kind === 'land' ? LAND[state] : WATER[kind]}
              strokeWidth={wide * lines}
              strokeDasharray={kind === 'sea' ? `${1.1 * lines} ${0.8 * lines}` : kind === 'land' && !made ? `${0.55 * lines} ${0.5 * lines}` : undefined}
            />
          </g>
        );
      })}
    </g>
  );
}
