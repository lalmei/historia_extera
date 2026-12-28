import { randomStream } from '../components/dustScene.ts';
import { translateIn } from '../i18n/translations.ts';

/**
 * The story of life while the plates move. Its dates and causes come from the planet's own log of plate events.
 * The living things are invented from the seed, and nothing in the simulation reads them.
 */

/** An event of the plates, as `EventKind` in `public/orogen/v2/js/tectonics/model/world.js` describes it. */
export interface PlateEvent {
  time: number;
  kind: string;
  data?: { lengthKm?: number; frontKm?: number; areaMkm2?: number; onLand?: boolean; share?: number };
}

/** A planet's finished plate history. */
export interface PlateHistory {
  events: ArrayLike<PlateEvent>;
  endMyr: number;
}

export interface LifeEntry {
  /** On the clock of the plates. */
  atMyr: number;
  /** Where its words are, under `life.entry`. */
  key: string;
  /** Whether the plates caused it, so that its date is theirs. */
  plates: boolean;
  /** The size of the event, in the unit its words use. */
  size?: number;
}

const U64 = (1n << 64n) - 1n;
function splitMix(x: bigint) {
  x = (x + 0x9e3779b97f4a7c15n) & U64;
  x = ((x ^ (x >> 30n)) * 0xbf58476d1ce4e5b9n) & U64;
  x = ((x ^ (x >> 27n)) * 0x94d049bb133111ebn) & U64;
  return x ^ (x >> 31n);
}
function hashOf(text: string) {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h = ((h ^ BigInt(c & 0xff)) * 0x100000001b3n) & U64;
    h = ((h ^ BigInt(c >> 8)) * 0x100000001b3n) & U64;
  }
  return h;
}
/** The first `NextDouble` of the engine's `Pcg32`. */
function firstRoll(seed: bigint) {
  const increment = ((splitMix(seed ^ 0x5851f42d4c957f2dn) << 1n) | 1n) & U64;
  const step = (state: bigint) => (state * 6364136223846793005n + increment) & U64;
  let state = step((step(0n) + splitMix(seed)) & U64);
  const next = () => {
    const old = state;
    state = step(old);
    const word = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn), turn = Number(old >> 59n);
    return ((word >>> turn) | (word << (-turn & 31))) >>> 0;
  };
  const high = next() >>> 5, low = next() >>> 6;
  return (high * 2 ** 26 + low) / 2 ** 53;
}

/**
 * How long this world's people took to arise from its first complex life, in millions of years. The same roll as
 * `WorldFormation.ComplexLifeMyr` in the engine, for the worlds whose export was written before it.
 */
export function complexLifeMyr(seed: number) {
  const roll = firstRoll(splitMix(BigInt.asUintN(64, BigInt(seed)) ^ splitMix(hashOf('world.complex-life'))));
  const [shortest, likeliest, longest] = [300, 400, 800], span = longest - shortest, rise = likeliest - shortest;
  return roll < rise / span
    ? shortest + Math.sqrt(roll * span * rise)
    : longest - Math.sqrt((1 - roll) * span * (span - rise));
}

/** The steps from the first animals to the first people, as shares of the time between them. */
const STEPS: [key: string, share: number][] = [
  ['animals', 0], ['hunters', 0.09], ['plants', 0.22], ['walkers', 0.34], ['forests', 0.45], ['grazers', 0.66],
  ['ancestors', 0.92], ['people', 1],
];
/** How far a step may stray either way. Less than half the shortest gap, so they keep their order. */
const STRAY = 0.035;
/** Kinds of living thing a step can be about. The first and the last are the same everywhere. */
const FORMS = 3;

const PLATE_ENTRIES = 5;
const MOST_OF_A_KIND = 2;

/** An event large enough to be told, and how much it matters beside the others. */
function told({ kind, data = {} }: PlateEvent): { key: string; weight: number; size: number } | undefined {
  const { lengthKm = 0, frontKm = 0, areaMkm2 = 0, share = 0 } = data;
  if (kind === 'supercontinent') return { key: 'gathered', weight: 10, size: share * 100 };
  if (kind === 'dispersed') return { key: 'scattered', weight: 9, size: share * 100 };
  if (kind === 'lip' && data.onLand && areaMkm2 >= 1) return { key: 'lava', weight: 1 + areaMkm2, size: areaMkm2 };
  if (kind === 'rift' && lengthKm >= 3000) return { key: 'parted', weight: lengthKm / 2500, size: lengthKm };
  if (kind === 'suture' && frontKm >= 2000) return { key: 'joined', weight: frontKm / 2000, size: frontKm };
}

/** Life on this planet from its first animals to its first people. Empty when its plates moved for less time than that. */
export function lifeStory(seed: number, { events, endMyr }: PlateHistory): LifeEntry[] {
  const span = complexLifeMyr(seed), start = endMyr - span;
  if (start < 0) return [];
  const random = randomStream(seed ^ 0x11fe);
  const story: LifeEntry[] = STEPS.map(([key, share]) => {
    const fixed = share === 0 || share === 1;
    const stray = (random() * 2 - 1) * STRAY, form = Math.floor(random() * FORMS);
    return {
      atMyr: start + span * (fixed ? share : share + stray),
      key: fixed ? key : `${key}.${form}`,
      plates: false,
    };
  });
  const ashore = story[STEPS.findIndex(([key]) => key === 'walkers')].atMyr;

  // The weightiest first, then whatever leaves room between them.
  const candidates = Array.from(events)
    .filter(({ time }) => time > start && time < endMyr)
    .flatMap((event) => {
      const found = told(event);
      return found ? [{ ...found, atMyr: event.time }] : [];
    })
    .sort((a, b) => b.weight - a.weight || a.atMyr - b.atMyr);
  const kept: typeof candidates = [];
  for (const event of candidates) {
    if (kept.length === PLATE_ENTRIES) break;
    if (kept.filter(({ key }) => key === event.key).length >= MOST_OF_A_KIND) continue;
    if (kept.some(({ atMyr }) => Math.abs(atMyr - event.atMyr) < span * 0.06)) continue;
    kept.push(event);
  }
  kept.sort((a, b) => a.atMyr - b.atMyr).forEach(({ key, atMyr, size }, i) => {
    const again = kept.findIndex((earlier) => earlier.key === key) < i;
    story.push({ atMyr, key: `${key}.${again ? 'again' : atMyr < ashore ? 'sea' : 'land'}`, plates: true, size });
  });
  return story.sort((a, b) => a.atMyr - b.atMyr);
}

export interface ToldEntry {
  title: string;
  text: string;
  /** The date on the time bar. */
  at: string;
  ago: string;
}

export function tellLife({ key, atMyr, size = 0 }: LifeEntry, endMyr: number, language: string): ToldEntry {
  const tr = (name: string, values?: Record<string, string | number>) => translateIn(language, 'life', name, values);
  const before = Math.round((endMyr - atMyr) / 10) * 10;
  // Areas are a few million square kilometres, lengths some thousands, and shares whole percents.
  const digits = size < 10 ? Number(size.toFixed(1)) : size < 1000 ? Math.round(size) : Math.round(size / 100) * 100;
  return {
    title: tr(`entry.${key}.title`),
    text: tr(`entry.${key}.text`, {
      size: digits.toLocaleString(language),
      area: tr(`area.${digits < 2 ? 'one' : 'other'}`, { n: digits.toLocaleString(language) }),
    }),
    at: tr('at', { n: Math.round(atMyr).toLocaleString(language) }),
    ago: before ? tr('ago', { n: before.toLocaleString(language) }) : tr('now'),
  };
}
