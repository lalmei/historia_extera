import { useEffect, useMemo, useState } from 'react';
import { whenCalm } from '../calm.ts';
import { decayOf, type Decay } from '../features/decay.ts';
import type { Land } from '../planetMap';
import type { World } from '../store';
import type { Stretch } from '../ways.ts';
import { arrivalsOf, statesOf, waysBeside } from '../town/arrivals.ts';
import { groundAt } from '../town/groundAt.ts';
import { knownLayout, planTown, type Layout } from '../town/layout.ts';
import { chooseInRelief, turnFor, type ReliefDetail } from '../town/onMap.ts';
import { townGround } from '../town/painted.ts';
import { solidTown, type Solid } from '../town/solid.ts';
import { stateAt, type TownState } from '../town/state.ts';
import { reachOf } from '../town/svg.ts';
import type { Settlement } from '../types';
import type { StandingCamp } from './CampsInRelief';
import type { MapTown, Shown } from './TownsOnMap';

/** A town as it was built for some year, and the picture of the ground it stands on. */
interface Made {
  solid: Solid;
  ground: HTMLCanvasElement;
  /** How many of its houses have people in them who light lamps, from 0 to 1. */
  lit: number;
  /** Which way the sea lies on the ground, if it was found there. */
  shore?: number;
}

/** A place whose ground is level, with its reach in kilometres. */
export interface LevelPlace { x: number; y: number; reach: number; level: () => Promise<number> }

export interface StandingTown {
  id: string;
  x: number;
  y: number;
  /** In degrees, clockwise. */
  turn: number;
  /** In kilometres. */
  width: number;
  /** From its centre to its edge, in units of its plan. */
  reach: number;
  faded: boolean;
  made: Made;
}

/** What the relief does with towns. */
export interface ReliefView {
  /** How wide something so many kilometres wide is seen at a place, in units of the overlay and in pixels, or null. */
  across: (point: { x: number; y: number }, km: number) => { units: number; pixels: number } | null;
  level: (places: LevelPlace[]) => void;
  show: (towns: StandingTown[]) => void;
  camp: (camps: StandingCamp[]) => void;
  land?: Land;
  /** Whether the computer is a small one, for which less is to be built. */
  few?: boolean;
}

interface Wanted { town: MapTown & { width: number }; detail: ReliefDetail; layout?: Layout; state?: TownState; key?: string;
  beside?: ReturnType<typeof waysBeside>; roads?: ReturnType<typeof statesOf> }
interface Kept extends Made { key: string }
const built = new WeakMap<Layout, Map<ReliefDetail, Kept>>();
const states = new WeakMap<Layout, { asked: number; state: TownState; key: string }>();
const broken = new WeakSet<Layout>();
const failed = new WeakSet<Settlement>();

/** What stands in a year, and a name for it that changes only with what is to be seen. */
function standing(layout: Layout, year: number, decay: Decay | null) {
  let known = states.get(layout);
  if (known?.asked !== year) {
    const state = stateAt(layout, year, decay);
    const { year: _, population: __, ...seen } = state;
    states.set(layout, known = { asked: year, state, key: JSON.stringify(seen) });
  }
  return known;
}

/** How far a plan is turned, in degrees, so that its shore lies along the one on the ground. */
function turnOf({ facts: { water: { sea } } }: Layout, shore: number | undefined, y: number): number {
  if (sea !== undefined && shore !== undefined) return ((shore - sea) * 180) / Math.PI;
  return turnFor(sea, 2 * Math.max(0.05, Math.cos((0.5 - y / 100) * Math.PI)));
}

/** Towns in three dimensions, on level ground of their own, for as long as they are wide enough to be seen. */
export default function TownsInRelief({ world, towns, ways, widths, year, after = 0, view, onShown }: {
  world: World;
  towns: readonly MapTown[];
  ways: readonly Stretch[];
  /** Of every town there ever was, in kilometres, so that the ground stays as it is while the years go by. */
  widths: ReadonlyMap<string, number>;
  year: number;
  /** How many years after the history its abandoned places are looked at. */
  after?: number;
  view: ReliefView;
  onShown: (shown: Shown) => void;
}) {
  const { land } = view;
  const decay = decayOf(world.export);
  const places = useMemo(() => (land ? world.export.settlements.flatMap((town) => {
    const width = widths.get(town.id);
    return width ? [{ ...groundAt.place(world, town), reach: width / 2, level: () => groundAt(world, land, town, width).then(({ level }) => level) }] : [];
  }) : []), [world, land, widths]);
  useEffect(() => { view.level(places); }, [places]);

  const near = towns.flatMap((town) => {
    const width = widths.get(town.settlement.id) ?? 0;
    const seen = view.across(town, width);
    return seen ? [{ ...town, width, ...seen }] : [];
  });
  const chosen = chooseInRelief(near, view.few);

  const [, setDone] = useState(0);
  const wanted = chosen.flatMap(({ town, detail }): Wanted[] => {
    const layout = knownLayout(world, town.settlement.id);
    if (!layout) return failed.has(town.settlement) ? [] : [{ town, detail }];
    const { state, key: seen } = standing(layout, year + after, decay);
    const beside = waysBeside(world, ways, town, town.width * 0.75);
    const roads = statesOf(beside, year, decay, year + after);
    const now = { state, beside, roads, key: [seen, town.x, town.y, roads].join() };
    return broken.has(layout) || built.get(layout)?.get(detail)?.key === now.key ? [] : [{ town, detail, layout, ...now }];
  });
  const next = land && wanted[0];
  const task = next && [next.town.settlement.id, next.detail, next.key].join();
  // One town at a time, while the page has nothing better to do.
  useEffect(() => {
    if (!next || !land) return;
    let stopped = false;
    const work = async () => {
      const { town, detail, layout, state, key, beside, roads } = next;
      try {
        if (!layout) await planTown(world, town.settlement);
        else {
          const { hue, sea, shore } = await groundAt(world, land, town.settlement, town.width);
          const solid = solidTown(layout, state!, detail);
          const reach = reachOf(layout);
          const arrivals = arrivalsOf(beside!, roads!, reach, (2 * reach) / town.width, turnOf(layout, shore, town.y));
          const ground = await pictureOf(townGround(layout, state!, hue, sea, detail === 'whole' ? 1024 : 512, arrivals));
          (built.get(layout) ?? built.set(layout, new Map()).get(layout)!).set(detail, { key: key!, solid, ground, shore, lit: state!.homes / Math.max(1, state!.most) });
        }
      } catch (cause) {
        console.error(cause);
        if (layout) broken.add(layout);
        else failed.add(town.settlement);
      }
      if (!stopped) setDone((count) => count + 1);
    };
    const callOff = whenCalm(work);
    return () => { stopped = true; callOff(); };
  }, [world, land, task]);

  const list = chosen.flatMap(({ town, detail }) => {
    const layout = knownLayout(world, town.settlement.id);
    const kinds = layout && built.get(layout);
    // Until the right one is there, the last one that was built for the town.
    const made = kinds?.get(detail) ?? kinds?.values().next().value;
    if (!layout || !made) return [];
    const turn = turnOf(layout, made.shore, town.y);
    return [{ units: town.units, id: town.settlement.id, x: town.x, y: town.y, turn,
      width: town.width, reach: reachOf(layout), faded: town.faded, made }];
  });
  const key = list.map(({ id, faded, made }) => [id, faded, numberOf(made)].join()).join(';');
  useEffect(() => { view.show(list); }, [key]);
  const shown = new Map(list.map(({ id, units }) => [id, units * 0.36] as const));
  const sizes = [...shown].map(([id, reach]) => `${id}:${Math.round(Math.log(reach) * 12)}`).sort().join();
  useEffect(() => { onShown(shown); }, [sizes]);
  useEffect(() => () => { onShown(new Map()); view.show([]); }, [onShown]);
  return null;
}

const numbers = new WeakMap<object, number>();
let last = 0;
const numberOf = (made: object) => numbers.get(made) ?? numbers.set(made, ++last).get(made)!;

function pictureOf(svg: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const sheet = document.createElement('canvas');
      sheet.width = image.naturalWidth;
      sheet.height = image.naturalHeight;
      sheet.getContext('2d')!.drawImage(image, 0, 0);
      resolve(sheet);
    };
    image.onerror = () => reject(new Error('The ground of a town cannot be drawn'));
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
