import type { Decay, TownDecay } from '../features/decay.ts';
import { hasWalls, type WallSpan } from '../walls.ts';
import { wayState, type TownFacts, type WayState } from './facts.ts';
import { homesFor } from './houses.ts';
import type { Layout } from './layout.ts';
import type { WardKind } from './watabou/plan.ts';

export interface TownState {
  year: number;
  population: number;
  /** Houses with people in them: the first ones of `layout.houses`. */
  homes: number;
  /** The most houses there had ever been. Those beyond `homes` stand empty or are gone. */
  most: number;
  walls: 'none' | 'stand' | 'fallen';
  citadel: boolean;
  market: boolean;
  temples: number;
  ways: WayState[];
  ruins: boolean;
  /** How far a ruin has worn away, in a world that says so. */
  decay?: TownDecay;
}

/** How many houses have their roofs on: those with people in them, and all of them just after everybody left. */
export const roofed = (state: TownState): number => (state.decay?.houses === 'Whole' ? state.most : state.homes);

/** How many of five houses have left something to see. */
export const outOfFive = ({ ruins, decay }: TownState): number =>
  !ruins ? 5 : decay?.houses === 'Footings' ? 2 : decay?.houses === 'Mound' ? 0 : 3;

export const templesStand = ({ ruins, decay }: TownState): boolean => !ruins || decay?.temples === 'Whole';
export const keepStands = ({ ruins, decay }: TownState): boolean => !ruins || decay?.keep === 'Whole';

/** `decay` tells what a ruin has come to by then. With it the year may lie after the history. */
export function stateAt(layout: Layout, asked: number, wearing?: Decay | null): TownState {
  const { facts, houses } = layout;
  const ruins = facts.ended !== undefined && asked >= facts.ended;
  // Of a town that lives on nobody knows more than the history tells.
  const year = Math.min(asked, facts.lastYear);
  const decay = ruins ? wearing?.townIn(facts.id, asked) : undefined;
  const lastAlive = ruins ? facts.ended! - 1 : year;

  let most = 0;
  for (let at = facts.founded; at <= lastAlive; at++) most = Math.max(most, homesFor(facts.population(at)));
  const homes = ruins ? 0 : Math.min(houses.length, homesFor(facts.population(year)));

  const raised = facts.walls.length > 0 && facts.walls[0].from <= year;
  return {
    year,
    population: ruins ? 0 : facts.population(year),
    homes,
    most: Math.min(houses.length, Math.max(most, homes)),
    walls: !raised || decay?.walls === 'Mound' ? 'none' : ruins ? decay?.walls === 'Whole' ? 'stand' : 'fallen'
      : hasWalls(facts.walls, year) ? 'stand' : 'fallen',
    citadel: decay?.keep !== 'Mound' && facts.citadelYear !== undefined && facts.citadelYear <= year,
    market: facts.marketYear !== undefined && facts.marketYear <= year,
    temples: (decay?.temples ?? decay?.houses) === 'Mound' ? 0 : facts.temples.filter((built) => built <= year).length,
    ways: facts.ways.map((way) => (wearing?.waySeen(way.routes.map(({ id }) => id), asked) === 0 ? 'none' : wayState(way, year))),
    ruins,
    ...(decay && { decay }),
  };
}

/** What a ward was in a year. A town had plain houses there before it took to its trade. */
export function kindAt(layout: Layout, ward: { kind: WardKind; forTrade: boolean }, year: number): WardKind {
  return ward.forTrade && year < layout.facts.tradeYear ? 'Houses' : ward.kind;
}

export type Change =
  | 'Founded' | 'WallsRaised' | 'WallsRebuilt' | 'Sacked' | 'Earthquake' | 'Eruption' | 'WallsLost' | 'Capital' | 'Ended';

/** What a reader would see change in a year. */
export function changesIn(facts: TownFacts, year: number): Change[] {
  const lost: Record<NonNullable<WallSpan['lost']>, Change> = {
    Sacked: 'Sacked', Earthquake: 'Earthquake', Eruption: 'Eruption', Unknown: 'WallsLost',
  };
  const changes: Change[] = [];
  if (facts.founded === year) changes.push('Founded');
  if (facts.capitalYear === year) changes.push('Capital');
  facts.walls.forEach((span, i) => {
    if (span.until === year && span.lost) changes.push(lost[span.lost]);
    if (span.from === year) changes.push(i === 0 ? 'WallsRaised' : 'WallsRebuilt');
  });
  if (facts.ended === year) changes.push('Ended');
  return changes;
}
