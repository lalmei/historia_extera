import { numberLocale, translateIn, translationTree, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId, Sex } from '../types.ts';
import { linkedLine, plainLine, type TaleWorld } from './legends.ts';

/** The fact something grew from. Without an event it is the country itself. */
export interface WaySource {
  fact: string;
  eventId?: number;
  year: number;
  placeId?: EntityId;
  whoId?: EntityId;
  /** The other realm in it, which may be an ally. */
  foeId?: EntityId;
  /** A good, a beast or a trade. */
  what?: string;
}

export type WayState = 'Kept' | 'Bent' | 'Forgotten' | 'Reversed';

/** How a law or a feast stands in the last year, and what changed it. */
export interface WayFate {
  state: WayState;
  why: string;
  year?: number;
  eventId?: number;
  /** The ruler or the faith behind the change. */
  byId?: EntityId;
  placeId?: EntityId;
}

/** The realm something was taken from, and the event that brought the two together. */
export interface WayTaken {
  fromId: EntityId;
  through: string;
  year: number;
  eventId: number;
}

export interface Law {
  kind: string;
  line: string;
  source: WaySource;
  year: number;
  rulerId?: EntityId;
  /** The only town where it holds. Absent for the whole realm. */
  heldIn?: EntityId;
  fate: WayFate;
  taken?: WayTaken;
}

export interface Feast {
  line: string;
  source: WaySource;
  since: number;
  /** Of the year as the chronicle counts it. */
  day: number;
  /** Whether the chronicle gives that day. If not, it gives only the year. */
  dated: boolean;
  food: string;
  wear?: string;
  ban?: string;
  heldIn?: EntityId;
  fate: WayFate;
  taken?: WayTaken;
}

export interface Saying {
  kind: string;
  line: string;
  source: WaySource;
  taken?: WayTaken;
}

export type Season = 'Winter' | 'Spring' | 'Summer' | 'Autumn';

export interface RealmCustoms {
  realmId: EntityId;
  /** What each part of the year is at the seat. Absent where the year has no seasons. */
  seasons?: Season[];
  laws?: Law[];
  feasts?: Feast[];
  sayings?: Saying[];
}

/** What the engine writes of this feature. Mirrors ExportCustoms.cs. */
export interface ExportCustoms {
  daysPerYear: number;
  seasonsPerYear: number;
  /** Absent when no people of the world has any. */
  realms?: RealmCustoms[];
}

export type Custom =
  | { type: 'law'; realm: RealmCustoms; of: Law }
  | { type: 'feast'; realm: RealmCustoms; of: Feast }
  | { type: 'saying'; realm: RealmCustoms; of: Saying };

export const CUSTOM_TYPES = ['law', 'feast', 'saying'] as const;

export function customsOf(realm: RealmCustoms): Custom[] {
  return [
    ...(realm.laws ?? []).map((of) => ({ type: 'law' as const, realm, of })),
    ...(realm.feasts ?? []).map((of) => ({ type: 'feast' as const, realm, of })),
    ...(realm.sayings ?? []).map((of) => ({ type: 'saying' as const, realm, of })),
  ];
}

/** Those a town has to itself, or that speak of it. */
export function customsOfTown(all: ExportCustoms, town: EntityId): Custom[] {
  return (all.realms ?? []).flatMap(customsOf).filter((one) =>
    one.type === 'saying' ? one.of.source.placeId === town : one.of.heldIn === town || (!one.of.taken && one.of.source.placeId === town));
}

export function realmCustoms(all: ExportCustoms | undefined, realm: EntityId): RealmCustoms | undefined {
  return all?.realms?.find((one) => one.realmId === realm);
}

/** Each sentence of a custom, by what it says. */
export type CustomSlot = 'name' | 'text' | 'more' | 'eat' | 'wear' | 'ban' | 'fate' | 'taken' | 'since' | 'held';

const GROUPS = { law: 'laws', feast: 'feasts', saying: 'sayings' } as const;
const FIELDS = { law: { text: 'rule', more: 'broken' }, feast: { text: 'rite', more: '' }, saying: { text: 'text', more: 'meaning' } } as const;

/** One of the ways to say what became of a custom. Those of one realm take turns, so that a page does not repeat itself. */
function inTurn(language: Language, key: string, custom: Custom): string {
  if (custom.type === 'saying') return key;
  const { state, why } = custom.of.fate;
  const alike = ((custom.type === 'law' ? custom.realm.laws : custom.realm.feasts) ?? []) as (Law | Feast)[];
  const [group, , cause] = key.split('.');
  const ways = Object.keys((translationTree(language, 'customs')[group] as Record<string, Record<string, object>>)?.[state]?.[cause] ?? {}).length;
  const turn = alike.filter((one) => one.fate.state === state && one.fate.why === why).indexOf(custom.of);
  return `${key}.${(Number(custom.realm.realmId.split(':')[1]) + turn) % Math.max(1, ways)}`;
}

/** One sentence, cut where it names somebody so that a view can link it. Nothing where the custom has none. */
export function customLine(language: Language, world: TaleWorld, custom: Custom, slot: CustomSlot): LinkedPart[] {
  const { type, of, realm } = custom;
  const { source } = of;
  const fate = type === 'saying' ? undefined : custom.of.fate;
  let key: string | undefined;
  switch (slot) {
    case 'name': key = type === 'saying' ? `sayingKind.${of.kind}` : `${GROUPS[type]}.${of.line}.name`; break;
    case 'text': case 'more':
      key = FIELDS[type][slot] && `${GROUPS[type]}.${of.line}.${FIELDS[type][slot]}`;
      break;
    case 'eat': key = type === 'feast' ? 'page.eat' : undefined; break;
    case 'wear': key = type === 'feast' && of.wear ? `wear.${of.wear}` : undefined; break;
    case 'ban': key = type === 'feast' && of.ban ? `ban.${of.ban}` : undefined; break;
    case 'fate': key = fate && (type === 'law' || fate.state !== 'Kept') ? `${type}State.${fate.state}.${fate.why}` : undefined; break;
    case 'taken': key = of.taken && `taken.${of.taken.through}`; break;
    case 'since':
      key = type === 'law' ? `page.${of.rulerId ? 'since' : 'sincePlain'}` : type === 'feast' ? 'page.kept' : undefined;
      break;
    case 'held': key = type === 'saying' ? undefined : `page.${of.heldIn ? 'only' : 'whole'}`; break;
  }
  if (!key) return [];

  const told = slot === 'fate' ? fate : undefined;
  const what = slot === 'eat' && type === 'feast' ? `food.${of.food}` : source.what && `what.${source.what}`;
  return linkedLine(
    language,
    translateIn(language, 'customs', slot === 'fate' ? inTurn(language, key, custom) : key),
    {
      realm: realm.realmId, foe: source.foeId, from: of.taken?.fromId,
      place: slot === 'held' && type !== 'saying' ? of.heldIn : told ? told.placeId ?? (type !== 'saying' ? of.heldIn : undefined) : source.placeId,
      who: told ? told.byId : source.whoId, what: told?.byId,
      ruler: type === 'law' ? of.rulerId : undefined,
    },
    {
      what: what ? translateIn(language, 'customs', what) : '',
      when: String(slot === 'taken' ? of.taken?.year : told?.year ?? ''),
      year: String(type === 'law' ? of.year : type === 'feast' ? of.since : source.year),
    },
    world.nameOf,
  );
}

/** What a custom is called on its own, without links. A saying is called by its words. */
export function customName(language: Language, world: TaleWorld, custom: Custom): string {
  return plainLine(customLine(language, world, custom, custom.type === 'saying' ? 'text' : 'name'), world);
}

const SLOTS: CustomSlot[] = ['name', 'text', 'more', 'eat', 'wear', 'ban', 'held', 'since', 'taken', 'fate'];

/** All of it as plain text, for the search and for other exports. */
export function customText(language: Language, world: TaleWorld, custom: Custom): string {
  return SLOTS.map((slot) => plainLine(customLine(language, world, custom, slot), world)).filter(Boolean).join(' ');
}

/** The entries of the chronicle a custom rests on: what it grew from, whom it was taken from, what changed it. */
export function customEvents(custom: Custom): number[] {
  const { of } = custom;
  return [of.source.eventId, of.taken?.eventId, custom.type === 'saying' ? undefined : custom.of.fate.eventId]
    .filter((id): id is number => id !== undefined)
    .filter((id, index, all) => all.indexOf(id) === index);
}

export function isGone(custom: Custom): boolean {
  return custom.type !== 'saying' && (custom.of.fate.state === 'Forgotten' || custom.of.fate.state === 'Reversed');
}

// ---- The year ----

export const seasonOf = (all: ExportCustoms, realm: RealmCustoms, day: number): Season | undefined =>
  realm.seasons?.[Math.floor(day / (all.daysPerYear / all.seasonsPerYear))];

/** "mid-spring, day 137 of 360", or the day alone where the year has no seasons. */
export function feastDate(language: Language, all: ExportCustoms, realm: RealmCustoms, day: number): string {
  const season = seasonOf(all, realm, day);
  const length = all.daysPerYear / all.seasonsPerYear;
  return translateIn(language, 'customs', season ? 'page.date' : 'page.dateNoSeason', {
    day, days: all.daysPerYear,
    when: season && translateIn(language, 'customs', `part.${Math.min(2, Math.floor(((day % length) * 3) / length))}.${season}`),
  });
}

/** Feasts of the same realm that are kept on the same day or close to it, with the days between. */
export function feastsNear(all: ExportCustoms, realm: RealmCustoms, feast: Feast): { feast: Feast; days: number }[] {
  return (realm.feasts ?? []).filter((one) => one !== feast && one.day >= 0).map((one) => {
    const apart = Math.abs(one.day - feast.day);
    return { feast: one, days: Math.min(apart, all.daysPerYear - apart) };
  }).filter(({ days }) => days <= 5);
}

/** How the chronicle counts a year, and how long the world's own is. */
export function yearNote(language: Language, all: ExportCustoms, orbitalPeriodDays: number | undefined): string {
  return [
    translateIn(language, 'customs', all.seasonsPerYear > 1 ? 'page.yearSeasons' : 'page.year', { days: all.daysPerYear, seasons: all.seasonsPerYear }),
    orbitalPeriodDays
      ? translateIn(language, 'customs', 'page.sky', { n: Math.round(orbitalPeriodDays).toLocaleString(numberLocale(language)) })
      : '',
  ].filter(Boolean).join(' ');
}

/** The world as these sentences need it, from the names alone. */
export const namesOnly = (nameOf: (id: EntityId) => string): TaleWorld => ({
  nameOf, sexOf: (): Sex | undefined => undefined, isEmpty: () => false,
});
