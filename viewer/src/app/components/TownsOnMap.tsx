import { memo, useEffect, useMemo, useState } from 'react';
import type { Point } from '../mapView.ts';
import { whenCalm } from '../calm.ts';
import { decayOf, type Decay } from '../features/decay.ts';
import type { World } from '../store';
import { knownLayout, planTown, type Layout } from '../town/layout.ts';
import { chooseTowns, turnFor, type Detail } from '../town/onMap.ts';
import { stateAt } from '../town/state.ts';
import { paintedShapes, paintOf, townSilhouette } from '../town/painted.ts';
import { reachOf } from '../town/svg.ts';
import type { Settlement } from '../types';
import type { ReliefView } from './TownsInRelief';

/** Where a point of the map goes in the drawing, and how many pixels one unit of the map is there. */
export interface TownView {
  /** `wide` is how much longer a step east is there than on the square map. */
  lay: (point: Point, width: number) => { matrix: number[]; pixels: number; wide?: number } | null;
  /** On a globe: where a point of the map is seen, if it is, and how wide a line of one unit is drawn. */
  /** In the relief, towns stand on the ground itself. */
  relief?: ReliefView;
  globe?: { project: (point: Point) => Point | null; lines: number };
}

export interface MapTown extends Point {
  settlement: Settlement;
  width: number;
  /** The colour of its realm. A ruin has none. */
  colour?: string;
  faded: boolean;
}

/** How far each drawn town reaches from its centre, in units of the overlay. */
export type Shown = ReadonlyMap<string, number>;

const maskId = 'historia-town-edge';

/** Towns with their streets and houses, for as long as they are wide enough on the screen to be seen. */
export default function TownsOnMap({ world, towns, year, view, onShown }: {
  world: World;
  towns: readonly MapTown[];
  /** It may lie after the history, for what is abandoned. */
  year: number;
  view: TownView;
  onShown: (shown: Shown) => void;
}) {
  const near = towns.flatMap((town) => {
    const laid = view.lay(town, town.width);
    return laid ? [{ ...town, matrix: laid.matrix, wide: laid.wide ?? 1, pixels: laid.pixels * town.width }] : [];
  });
  const chosen = chooseTowns(near);
  const failed = useIdleLayouts(world, chosen.map(({ town }) => town.settlement));

  const drawn = chosen.flatMap(({ town, detail }) => {
    const layout = failed.has(town.settlement.id) ? undefined : knownLayout(world, town.settlement.id);
    return layout ? [{ town, detail, layout }] : [];
  });

  // The dots, their names and their icons make room. Small changes are not worth a new map.
  const shown = new Map(drawn.map(({ town }) => {
    const [a, b, c, d] = town.matrix;
    return [town.settlement.id, (town.width / 2) * Math.sqrt(Math.abs(a * d - b * c)) * 0.82] as const;
  }));
  const key = [...shown].map(([id, reach]) => `${id}:${Math.round(Math.log(reach) * 12)}`).sort().join();
  useEffect(() => { onShown(shown); }, [key]);
  useEffect(() => () => onShown(new Map()), [onShown]);

  if (!drawn.length) return null;
  return (
    <g className="pointer-events-none">
      <defs>
        <radialGradient id={`${maskId}-fade`}>
          <stop offset="0.74" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="-1" y="-1" width="2" height="2">
          <circle r="1" fill={`url(#${maskId}-fade)`} />
        </mask>
      </defs>
      {drawn.map(({ town, detail, layout }) => (
        <g
          key={town.settlement.id}
          data-town={town.settlement.id}
          transform={`matrix(${town.matrix.join(' ')}) rotate(${turnFor(layout.facts.water.sea, town.wide)}) scale(${town.width / 2})`}
          opacity={town.faded ? 0.35 : town.colour ? 1 : 0.6}
        >
          <Drawing layout={layout} detail={detail} year={year} decay={decayOf(world.export)} />
          {town.colour && (
            <circle r="0.82" fill="none" stroke={town.colour} strokeWidth="2" strokeOpacity="0.85" vectorEffect="non-scaling-stroke" />
          )}
        </g>
      ))}
    </g>
  );
}

const Drawing = memo(function Drawing({ layout, detail, year, decay }: { layout: Layout; detail: Detail; year: number; decay: Decay | null }) {
  const html = useMemo(() => {
    const state = stateAt(layout, year, decay);
    return detail === 'plan'
      ? paintedShapes(layout, state, false)
      : townSilhouette(layout, state);
  }, [layout, detail, year, decay]);
  return (
    <g mask={`url(#${maskId})`}>
      <circle r="1" fill={paintOf(layout).ground} />
      {/* Built from numbers and fixed colours, without any word. */}
      <g transform={`scale(${1 / reachOf(layout)})`} dangerouslySetInnerHTML={{ __html: html }} />
    </g>
  );
});

/** Computes the plans that are missing, one at a time, while the page has nothing better to do. */
function useIdleLayouts(world: World, wanted: Settlement[]): ReadonlySet<string> {
  const [, setDone] = useState(0);
  const [failed] = useState(() => new Set<string>());
  const next = wanted.find(({ id }) => !failed.has(id) && !knownLayout(world, id));
  useEffect(() => {
    if (!next) return;
    const work = async () => {
      try {
        await planTown(world, next);
      } catch {
        // Its dot stays.
        failed.add(next.id);
      }
      setDone((count) => count + 1);
    };
    return whenCalm(work, 60);
  }, [world, next, failed]);
  return failed;
}
