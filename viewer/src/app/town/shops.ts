import type { TradeNow } from '../trades.ts';
import type { Layout } from './layout.ts';
import type { TownState } from './state.ts';
import { engraved, n, reachOf, type Look } from './svg.ts';
import { paintOf } from './painted.ts';
import { distance, middle, type Point } from './watabou/geometry.ts';

type Where = 'water' | 'edge' | 'gate' | 'heart' | 'anywhere';

/** The workshops a visitor would be shown, best known first, and where each kind stood. */
const SHOWN: readonly [string, Where][] = [
  ['smith', 'gate'], ['miller', 'water'], ['tanner', 'water'], ['innkeeper', 'gate'], ['taverner', 'heart'], ['baker', 'heart'],
  ['carpenter', 'anywhere'], ['weaver', 'anywhere'], ['potter', 'edge'], ['dyer', 'water'], ['brewer', 'water'], ['butcher', 'heart'],
  ['apothecary', 'heart'], ['goldsmith', 'heart'], ['glassblower', 'edge'], ['fishcurer', 'water'], ['shipwright', 'water'],
  ['smelter', 'edge'], ['shoemaker', 'anywhere'], ['bathkeeper', 'water'],
];

/** One name on a village plan is worth more than twenty in a crowd. */
const most = (homes: number) => (homes < 60 ? 4 : homes < 250 ? 7 : homes < 900 ? 10 : 14);

export interface Shop { trade: string; house: number; at: Point }

/**
 * A house for each of the best known trades.
 *
 * Chosen once the plan is finished, so a plan is the same with these names as without. A shop is looked for among
 * the houses that stood when the trade came, so it does not move house as the town grows round it.
 */
export function shopsOf(layout: Layout, state: TownState, here: readonly TradeNow[]): Shop[] {
  if (state.ruins || state.homes === 0) return [];
  const { facts, plan, houses, heart } = layout;
  const known = new Map(here.map((one) => [one.trade, one]));
  const gates = plan.roads.flatMap((road) => (road ? [road[0]] : []));
  const banks = [...plan.rivers.flatMap(({ line }) => line), ...plan.sea.flat()];
  const near = (at: Point, those: readonly Point[]) => Math.min(...those.map((one) => distance(at, one)));

  const taken = new Set<number>();
  const shops: Shop[] = [];
  for (const [trade, where] of SHOWN) {
    const now = known.get(trade);
    if (!now) continue;
    if (shops.length === most(state.homes)) break;

    const then = Math.round(facts.population(Math.max(now.since, facts.founded)) / 5);
    const stood = Math.min(state.homes, Math.max(8, then));
    const cost = (at: Point): number => {
      if (where === 'water' && banks.length) return near(at, banks);
      if (where === 'gate' && gates.length) return near(at, gates);
      if (where === 'heart') return distance(at, heart);
      if (where === 'anywhere') return Math.abs(distance(at, heart) - layout.radius * 0.45);
      return -distance(at, heart);
    };

    let best: { house: number; at: Point; cost: number } | null = null;
    for (let house = 0; house < stood; house++) {
      if (taken.has(house)) continue;
      const at = middle(houses[house].shape);
      // Two numbers on top of each other tell nobody anything.
      if (shops.some((other) => distance(other.at, at) < reachOf(layout) * 0.075)) continue;
      const price = cost(at);
      if (!best || price < best.cost) best = { house, at, cost: price };
    }
    if (!best) continue;
    taken.add(best.house);
    shops.push({ trade, house: best.house, at: best.at });
  }
  return shops;
}

/** Numbers on the plan. What they stand for is written beside it. */
export function shopMarks(layout: Layout, shops: readonly Shop[], look: Look, where: 'page' | 'file'): string {
  if (shops.length === 0) return '';
  const { ink, paper } = look === 'painted' ? paintOf(layout) : engraved(where);
  const r = Math.max(1.5, reachOf(layout) * 0.021);
  const marks = shops.map(({ at }, i) =>
    `<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${n(r)}"/><text x="${n(at.x)}" y="${n(at.y + r * 0.42)}" fill="${ink}" stroke="none">${i + 1}</text>`);
  return `<g fill="${paper}" stroke="${ink}" stroke-width="${n(r * 0.14)}" font-size="${n(r * 1.2)}" font-weight="700" font-family="Georgia, serif" text-anchor="middle" pointer-events="none">${marks.join('')}</g>`;
}
