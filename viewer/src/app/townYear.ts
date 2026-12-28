/**
 * The year of a town: what its people do in each season (#440).
 *
 * Read from three things the export has: how warm each season is on the town's ground (schema 79), what the
 * seasons are called there, and the trades of the town in the year shown. Nothing here is an event, and nobody
 * changes trade with the season. The page says so.
 */

import type { LocalSeason, Settlement, TownSeasons } from './types.ts';

/** The schema that first carried the warmth of the seasons. */
export const TOWN_YEAR_SINCE = 79;

export type SeasonName = LocalSeason;
/** The four quarters of the calendar. */
export const SEASONS: readonly SeasonName[] = ['Winter', 'Spring', 'Summer', 'Autumn'];
export const LOCAL_SEASONS: readonly SeasonName[] = [...SEASONS, 'Thaw', 'Rains', 'Dry'];

/**
 * Six kinds of year. `Ice` has no summer, only a thaw at best. `Cold` freezes in winter, `Cool` has a winter that stops the
 * fields, `Mild` has one that does not. `Rainy` goes by the rains, and `Even` has no seasons worth a name.
 */
export type YearKind = 'Ice' | 'Cold' | 'Cool' | 'Mild' | 'Rainy' | 'Even';
export const YEAR_KINDS: readonly YearKind[] = ['Ice', 'Cold', 'Cool', 'Mild', 'Rainy', 'Even'];

/** Below this the ground is frozen, in degrees. */
export const FROST = 0;
/** From this on, grass and winter crops keep growing through the winter. */
export const GROWING = 10;

export interface Work {
  /** Its words are `townYear.work.<id>`. */
  id: string;
  /** The trades that do it. One of them is enough. */
  of: readonly string[];
  /**
   * The seasons it is done in, for each kind of year. A kind left out never sees it, but for two: a `Rainy` year has the work of an
   * `Even` one in both its seasons unless it says otherwise, and `Ice` has that of a `Cold` one.
   */
  when: { readonly [kind in Exclude<YearKind, 'Even' | 'Ice'>]?: readonly SeasonName[] } & { readonly Even?: true };
}

const W = 'Winter', P = 'Spring', S = 'Summer', A = 'Autumn', R = 'Rains', D = 'Dry';

/** The order settles ties and nothing else. */
export const WORKS: readonly Work[] = [
  { id: 'sowSpring', of: ['ploughman'], when: { Cold: [P], Cool: [P] } },
  { id: 'sowWinter', of: ['ploughman'], when: { Cool: [A], Mild: [A] } },
  { id: 'weed', of: ['ploughman'], when: { Mild: [P] } },
  { id: 'harvest', of: ['ploughman'], when: { Cold: [S], Cool: [S], Mild: [S] } },
  { id: 'thresh', of: ['ploughman'], when: { Cold: [W], Cool: [W], Mild: [S] } },
  { id: 'indoors', of: ['ploughman', 'shepherd', 'cowherd', 'goatherd', 'gardener'], when: { Cold: [W], Cool: [W] } },
  { id: 'sowRains', of: ['ploughman'], when: { Rainy: [R] } },
  { id: 'harvestDry', of: ['ploughman'], when: { Rainy: [D] } },
  { id: 'fieldsAlways', of: ['ploughman'], when: { Even: true, Rainy: [] } },
  { id: 'gardenDig', of: ['gardener'], when: { Cold: [P], Cool: [P], Mild: [P] } },
  { id: 'gardenStore', of: ['gardener'], when: { Cold: [A], Cool: [A] } },
  { id: 'gardenGreens', of: ['gardener'], when: { Mild: [W] } },
  { id: 'gardenAlways', of: ['gardener'], when: { Even: true } },
  { id: 'hay', of: ['haymaker'], when: { Cold: [S], Cool: [S], Mild: [P] } },
  { id: 'orchardPrune', of: ['orchardist'], when: { Cold: [P], Cool: [W], Mild: [W] } },
  { id: 'orchardPick', of: ['orchardist'], when: { Cold: [A], Cool: [A], Mild: [A] } },
  { id: 'orchardAlways', of: ['orchardist'], when: { Even: true } },
  { id: 'flaxPull', of: ['flaxgrower'], when: { Cold: [S], Cool: [S], Mild: [S] } },
  { id: 'vinePrune', of: ['vinedresser'], when: { Cold: [P], Cool: [W], Mild: [W] } },
  { id: 'vinePick', of: ['vinedresser'], when: { Cold: [A], Cool: [A], Mild: [A] } },
  { id: 'vineAlways', of: ['vinedresser'], when: { Even: true } },
  { id: 'honey', of: ['beekeeper'], when: { Cold: [S], Cool: [S], Mild: [S] } },

  { id: 'lambs', of: ['shepherd'], when: { Cold: [P], Cool: [P], Mild: [W] } },
  { id: 'shear', of: ['shepherd'], when: { Cold: [S], Cool: [S], Mild: [P] } },
  { id: 'byre', of: ['cowherd', 'shepherd', 'goatherd'], when: { Cold: [W], Cool: [W] } },
  { id: 'toGrass', of: ['cowherd', 'goatherd'], when: { Cold: [P], Cool: [P] } },
  { id: 'cheese', of: ['cheesemaker', 'goatherd'], when: { Cold: [S], Cool: [S], Mild: [P] } },
  { id: 'acorns', of: ['swineherd'], when: { Cool: [A], Mild: [A] } },
  { id: 'slaughter', of: ['swineherd', 'cowherd', 'shepherd', 'butcher'], when: { Cold: [A], Cool: [A], Mild: [W] } },
  { id: 'toWater', of: ['shepherd', 'cowherd', 'goatherd'], when: { Rainy: [D] } },
  { id: 'newGrass', of: ['shepherd', 'cowherd', 'goatherd'], when: { Rainy: [R] } },
  { id: 'herdsAlways', of: ['shepherd', 'cowherd', 'goatherd'], when: { Even: true, Rainy: [] } },
  { id: 'furs', of: ['hunter'], when: { Cold: [W] } },
  { id: 'hunt', of: ['hunter'], when: { Cold: [A], Cool: [A, W], Mild: [A, W], Even: true } },

  { id: 'fell', of: ['woodcutter'], when: { Cold: [W], Cool: [W], Mild: [W], Even: true, Rainy: [D] } },
  { id: 'charcoal', of: ['charcoalburner'], when: { Cold: [S], Cool: [S, A], Mild: [S, A], Even: true, Rainy: [D] } },
  { id: 'build', of: ['mason', 'thatcher', 'carpenter'], when: { Cold: [S], Cool: [P, S], Mild: [P, S, A], Even: true, Rainy: [D] } },
  { id: 'brick', of: ['brickmaker', 'tilemaker'], when: { Cold: [S], Cool: [S], Mild: [P, S], Rainy: [D] } },
  { id: 'quarry', of: ['quarryman'], when: { Cold: [P, S, A], Cool: [P, S, A], Mild: [W, P, S, A], Even: true, Rainy: [D] } },
  { id: 'mine', of: ['miner'], when: { Cold: [W, P, S, A], Cool: [W, P, S, A], Mild: [W, P, S, A], Even: true } },
  { id: 'wash', of: ['orewasher'], when: { Cold: [P, S, A], Cool: [W, P, S, A], Mild: [W, P, S, A], Even: true } },

  { id: 'nets', of: ['fisher', 'netmaker'], when: { Cold: [W], Cool: [W] } },
  { id: 'fish', of: ['fisher'], when: { Cold: [P, S, A], Cool: [P, S, A], Mild: [W, P, S, A], Even: true } },
  { id: 'cure', of: ['fishcurer'], when: { Cold: [S, A], Cool: [S, A], Mild: [S, A], Even: true } },
  { id: 'ice', of: ['riverfisher'], when: { Cold: [W] } },
  { id: 'river', of: ['riverfisher'], when: { Cold: [P, S], Cool: [P, S], Mild: [P, A], Even: true } },
  { id: 'caulk', of: ['sailor', 'shipwright'], when: { Cold: [W], Cool: [W] } },
  { id: 'sail', of: ['sailor'], when: { Cold: [S], Cool: [P, S, A], Mild: [P, S, A], Even: true } },

  { id: 'fewCarts', of: ['carter', 'muleteer', 'pedlar'], when: { Cold: [W], Cool: [W], Rainy: [R] } },
  { id: 'carts', of: ['carter', 'muleteer', 'pedlar'], when: { Cold: [S], Cool: [P, S], Mild: [W, P, S], Even: true, Rainy: [D] } },
  { id: 'cartGrain', of: ['carter', 'merchant'], when: { Cold: [A], Cool: [A], Mild: [A] } },
  { id: 'grind', of: ['miller'], when: { Cold: [A, W], Cool: [A, W], Mild: [S, A], Even: true } },
  { id: 'brew', of: ['brewer'], when: { Cold: [A], Cool: [A, W], Mild: [W] } },
  { id: 'baskets', of: ['basketmaker'], when: { Cold: [W], Cool: [W], Mild: [W], Even: true, Rainy: [R] } },
];

/** Works under a roof all year, so they are named once and not in every season. */
export const UNDER_A_ROOF: readonly string[] = [
  'smith', 'weaver', 'spinner', 'potter', 'tanner', 'shoemaker', 'tailor', 'joiner', 'cooper', 'baker', 'armourer', 'goldsmith',
  'glassblower', 'smelter', 'taverner', 'dyer',
];

/** How many works a season lists before the page would stop being a glance. */
export const MOST_WORKS = 6;
const MOST_CRAFTS = 4;

export interface WorkNow {
  id: string;
  /** Who does it here, the most numerous first. */
  trades: string[];
}

export interface SeasonNow {
  /** Absent where the year has no seasons. */
  name?: SeasonName;
  /** How many days it lasts. Absent in an export that does not say. */
  days?: number;
  warmth: number;
  works: WorkNow[];
}

export interface TownYear {
  kind: YearKind;
  /** In the order of the calendar, or a single entry for a year that is the same all through. */
  seasons: SeasonNow[];
  /** The crafts that never stop, the most numerous first. */
  crafts: string[];
}

export function yearKind({ warmth, seasons, parts }: TownSeasons): YearKind {
  if (parts) {
    const has = (season: SeasonName) => parts.some((part) => part.season === season);
    if (has('Rains') || has('Dry')) return parts.length > 1 ? 'Rainy' : 'Even';
    if (!has('Summer')) return 'Ice';
  } else if (!seasons) return 'Even';
  const coldest = Math.min(...warmth);
  return coldest <= FROST ? 'Cold' : coldest < GROWING ? 'Cool' : 'Mild';
}

/** Whether a work is done in a season. A thaw has to hold the work of a spring and a summer. */
export function doneIn({ when }: Work, kind: YearKind, season: SeasonName | undefined): boolean {
  if (kind === 'Even') return when.Even === true;
  if (season === undefined) return false;
  if (kind === 'Ice') return season === 'Thaw' ? !!when.Cold?.some((one) => one !== 'Winter') : !!when.Cold?.includes('Winter');
  return when[kind]?.includes(season) ?? (kind === 'Rainy' && when.Even === true);
}

const DAYS = 360;

/** The mean warmth of some days, from the four the export gives: the first day of each quarter, and straight lines between. */
function warmthOver(warmth: readonly number[], from: number, days: number): number {
  const quarter = DAYS / warmth.length;
  let sum = 0;
  for (let day = from; day < from + days; day++) {
    const at = (day % DAYS) / quarter, before = Math.floor(at);
    sum += warmth[before] + (at - before) * (warmth[(before + 1) % warmth.length] - warmth[before]);
  }
  return sum / days;
}

/**
 * The year of a town that lives by these trades, or null where nothing can be said: an older export, a
 * calendar that has not four seasons, or a town with nobody in it.
 */
export function townYear(town: Pick<Settlement, 'year'>, here: readonly { trade: string; count: number }[]): TownYear | null {
  const year = town.year;
  if (!year || year.warmth.length !== SEASONS.length || here.length === 0) return null;

  const count = new Map(here.map((one) => [one.trade, one.count]));
  const kind = yearKind(year);
  const present = (trades: readonly string[]) =>
    trades.filter((trade) => count.has(trade)).sort((a, b) => count.get(b)! - count.get(a)!);

  const worksOf = (season?: SeasonName): WorkNow[] =>
    WORKS.filter((work) => doneIn(work, kind, season))
      .map(({ id, of }) => ({ id, trades: present(of) }))
      .filter(({ trades }) => trades.length > 0)
      .sort((a, b) => count.get(b.trades[0])! - count.get(a.trades[0])!)
      .slice(0, MOST_WORKS);

  const parts = year.parts ?? year.seasons?.map((season, index) => ({ from: index * (DAYS / SEASONS.length), season: season as SeasonName })) ?? [];
  const seasons: SeasonNow[] = kind === 'Even'
    ? [{ warmth: year.warmth.reduce((sum, one) => sum + one, 0) / year.warmth.length, works: worksOf() }]
    : parts.map(({ from, season }, index) => {
      const days = parts.length === 1 ? DAYS : (parts[(index + 1) % parts.length].from - from + DAYS) % DAYS;
      return year.parts
        ? { name: season, days, warmth: warmthOver(year.warmth, from, days), works: worksOf(season) }
        : { name: season, warmth: year.warmth[index], works: worksOf(season) };
    });

  return { kind, seasons, crafts: present(UNDER_A_ROOF).slice(0, MOST_CRAFTS) };
}
