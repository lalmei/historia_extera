import type { Good, RealmMarket, TownMarket } from './features/markets.ts';
import type { World } from './store.ts';
import type { EntityId } from './types.ts';

export const GOOD_LABELS: Record<Good, string> = {
  Grain: 'Grain',
  Metal: 'Iron',
  Cloth: 'Cloth',
  Salt: 'Salt',
  Timber: 'Timber',
};

/** The prices of one good at one place, year by year. */
export interface PriceLine {
  years: number[];
  values: number[];
}

/** What a chart of one good is drawn from. */
export interface PriceStory {
  good: Good;
  lines: PriceLine[];
  /** Years it was hard to find. */
  scarce: { from: number; to: number }[];
}

export function realmMarketOf(world: World, realm: EntityId): RealmMarket | undefined {
  return world.export.features?.markets?.realms?.find((one) => one.realmId === realm);
}

export function townMarketOf(world: World, town: EntityId): TownMarket | undefined {
  return world.export.features?.markets?.towns?.find((one) => one.townId === town);
}

export function realmPrices(world: World, market: RealmMarket): PriceStory[] {
  const end = world.export.meta.endYear;
  return world.export.features!.markets!.goods.map((good, index) => ({
    good,
    lines: [{
      years: (market.prices[index] ?? []).map((_, year) => market.fromYear + year),
      values: market.prices[index] ?? [],
    }],
    scarce: (market.shortages ?? [])
      .filter((one) => one.good === good)
      .map((one) => ({ from: one.from, to: one.to ?? end })),
  }));
}

/** The prices of one town, or of the towns at both ends of a route, on the same charts. */
export function townPrices(world: World, markets: TownMarket[], from = -Infinity, to = Infinity): PriceStory[] {
  return world.export.features!.markets!.goods.map((good, index) => ({
    good,
    lines: markets.map((market) => {
      const kept = market.years.flatMap((year, at) => year >= from && year <= to ? [at] : []);
      return { years: kept.map((at) => market.years[at]), values: kept.map((at) => market.prices[index][at]) };
    }),
    scarce: [],
  }));
}

/** The good whose prices lay furthest apart at the two ends of a route, over the years both are known. */
export function widestGap(stories: PriceStory[]): { good: Good; dearer: 0 | 1; percent: number } | undefined {
  let widest: { good: Good; dearer: 0 | 1; percent: number } | undefined;
  for (const { good, lines: [a, b] } of stories) {
    if (!a || !b) continue;
    let sum = 0, usual = 0, years = 0;
    a.years.forEach((year, at) => {
      const other = b.years.indexOf(year);
      if (other < 0) return;
      sum += b.values[other] - a.values[at];
      usual += Math.min(b.values[other], a.values[at]);
      years++;
    });
    if (years === 0 || usual === 0) continue;
    const percent = Math.round(Math.abs(sum) / usual * 100);
    if (percent >= 10 && (!widest || percent > widest.percent)) widest = { good, dearer: sum > 0 ? 1 : 0, percent };
  }
  return widest;
}
