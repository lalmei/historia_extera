import {
  areaKm2,
  arrive,
  century,
  combine,
  foodPotential,
  foodSupply,
  randomStream,
  type Arrival,
  type Frame,
  type Habitat,
} from './stoneAgeModel.ts';
import { index as skill } from './stoneSkills.ts';

// The age that follows the Stone Age, on the same cells and by the same centuries. What the land could
// grow comes from Orogen. How fast people learn to live from it is this model's own, and only aims to be
// plausible: a few hearths, then thousands of years of spreading.

export const FARMING_CENTURIES = 80;
/** Share of Orogen's pre-industrial yield that early hoes and seed reach (about one person/km²). */
const EARLY_CROPS = 0.03;
const EARLY_HERDS = 0.25;
/** Foragers change their ways only for much more food; the same threshold as Orogen's ways of life. */
const WORTH = 10;
/** A practice this widespread can be learned by the neighbours. */
const SETTLED = 0.3;
export const VILLAGE_SIZE = 150;

export type Life = 'gathering' | 'herding' | 'farming';
export type Practice = 'crops' | 'herds';
/** How far a region's people live by each practice, from 0 to 1. */
export type Husbandry = Record<Practice, number>;
export interface Hearth {
  year: number;
  region: number;
  culture: number;
  practice: Practice;
}
export interface FarmingAge {
  frame: Frame;
  /** When this age began, on the Stone Age's calendar. */
  began: number;
  husbandry: Map<number, Husbandry>;
  /** Where crops or herds were first kept without learning it from anyone. */
  hearths: Hearth[];
  /** First century a region lived mostly by crops or herds. */
  settled: Map<number, number>;
}

const potential = (c: Habitat): Husbandry => ({
  crops: Math.max(c.farming?.rain ?? 0, c.farming?.flood ?? 0),
  herds: c.farming?.herd ?? 0,
});

/** Whether a practice would feed enough more people than gathering for anyone to take it up. */
export function worth(c: Habitat, practice: Practice): boolean {
  const { wild, fish } = foodPotential(c);
  const best = potential(c)[practice];
  return practice === 'crops' ? best >= WORTH * (wild + fish) && best >= 6 : best >= 0.5 && best >= 4 * wild;
}

function fed(c: Habitat, h: Husbandry | undefined): Husbandry {
  const best = potential(c), area = areaKm2(c);
  return {
    crops: area * best.crops * EARLY_CROPS * (h?.crops ?? 0),
    herds: area * best.herds * EARLY_HERDS * (h?.herds ?? 0),
  };
}

/** What most of a region's people live on. */
export function lifeOf(cells: Habitat[], age: FarmingAge, region: number, seed: number): Life {
  const band = age.frame.bands.get(region);
  if (!band) return 'gathering';
  const { crops, herds } = fed(cells[region], age.husbandry.get(region));
  const wild = foodSupply(cells[region], band.skills, age.frame.year, seed, age.frame.stocks.get(region)).total;
  if (crops >= herds && crops > wild) return 'farming';
  return herds > wild ? 'herding' : 'gathering';
}

export function villages(cells: Habitat[], age: FarmingAge, region: number): number {
  const people = age.frame.bands.get(region)?.people ?? 0;
  return Math.round(Math.min(people, fed(cells[region], age.husbandry.get(region)).crops) / VILLAGE_SIZE);
}

/** Starts from the last frame of the Stone Age, which is left as it was. */
export function beginFarming(last: Frame): FarmingAge {
  return {
    frame: {
      ...last,
      bands: new Map(last.bands),
      cultures: last.cultures.slice(),
      lastLoss: new Map(last.lastLoss),
      ledger: { ...last.ledger },
      events: [],
    },
    began: last.year,
    husbandry: new Map(),
    hearths: [],
    settled: new Map(),
  };
}

export function farmingCentury(cells: Habitat[], age: FarmingAge, seed: number) {
  const { frame, husbandry } = age;
  // This model keeps the fields and herds of its age, so the Stone Age's own cultivation stays off.
  century(cells, frame, seed, {
    agriculture: false,
    grown: (region) => {
      const { crops, herds } = fed(cells[region], husbandry.get(region));
      return crops + herds;
    },
  });
  // Another stream than the century's own, so that this age never shifts its draws.
  const random = randomStream(seed + 77_003 + frame.year * 2654435761);
  for (const region of husbandry.keys()) if (!frame.bands.has(region)) husbandry.delete(region);
  spread(cells, age);

  const learned = new Map<number, Husbandry>();
  for (const [region, band] of frame.bands) {
    const cell = cells[region];
    const now = { ...(husbandry.get(region) ?? { crops: 0, herds: 0 }) };
    for (const practice of ['crops', 'herds'] as const) {
      const chance = random();
      if (!worth(cell, practice)) {
        now[practice] = 0;
        continue;
      }
      if (now[practice] > 0) {
        now[practice] = Math.min(1, now[practice] + 0.2 * now[practice] * (1 - now[practice]));
        continue;
      }
      if (cell.neighbors.some((j) => (husbandry.get(j)?.[practice] ?? 0) >= SETTLED)) {
        if (chance < 0.35) now[practice] = 0.08;
        continue;
      }
      // Nobody to learn it from: crowded, skilled gatherers on good ground sometimes begin alone.
      const wild = foodSupply(cell, band.skills, frame.year, seed, frame.stocks.get(region)).total;
      const crowding = band.people / Math.max(1, wild);
      const ground = Math.min(1, potential(cell)[practice] / (practice === 'crops' ? 40 : 2));
      if (chance < 0.0015 * ground * band.skills[skill.foraging] * Math.min(1, crowding)) {
        now[practice] = 0.05;
        age.hearths.push({ year: frame.year, region, culture: band.culture, practice });
      }
    }
    if (now.crops || now.herds) learned.set(region, now);
  }
  age.husbandry = learned;
  for (const region of [...age.settled.keys()]) if (!frame.bands.has(region)) age.settled.delete(region);
  for (const region of learned.keys())
    if (!age.settled.has(region) && lifeOf(cells, age, region, seed) !== 'gathering')
      age.settled.set(region, frame.year);
}

// Crowded farmers send families to neighbours who farm less, and take their lineage along.
function spread(cells: Habitat[], age: FarmingAge) {
  const { frame, husbandry } = age;
  const arrivals = new Map<number, Arrival>(), leaving = new Map<number, number>();
  for (const [region, band] of frame.bands) {
    const mine = husbandry.get(region);
    if (!mine || Math.max(mine.crops, mine.herds) < SETTLED) continue;
    const goals = cells[region].neighbors.filter((j) => {
      const theirs = husbandry.get(j);
      return (
        (mine.crops > (theirs?.crops ?? 0) + 0.1 && worth(cells[j], 'crops')) ||
        (mine.herds > (theirs?.herds ?? 0) + 0.1 && worth(cells[j], 'herds'))
      );
    });
    const each = goals.length ? Math.floor((band.people * 0.08) / goals.length) : 0;
    if (each < 1) continue;
    for (const j of goals) arrive(arrivals, j, band, each);
    leaving.set(region, each * goals.length);
  }
  for (const [region, gone] of leaving) {
    const band = frame.bands.get(region)!;
    frame.bands.set(region, { ...band, people: band.people - gone });
  }
  for (const [region, incoming] of arrivals) {
    const old = frame.bands.get(region);
    if (old) arrive(arrivals, region, old, old.people);
    const joined = combine(incoming, old);
    joined.mastered = old?.mastered ?? 0;
    frame.bands.set(region, joined);
    // They bring what they know, as far as they are part of the people now.
    const share = 1 - (old?.people ?? 0) / joined.people;
    const now = { ...(husbandry.get(region) ?? { crops: 0, herds: 0 }) };
    for (const practice of ['crops', 'herds'] as const)
      if (worth(cells[region], practice)) now[practice] = Math.max(now[practice], Math.min(SETTLED, share));
    if (now.crops || now.herds) husbandry.set(region, now);
  }
}
