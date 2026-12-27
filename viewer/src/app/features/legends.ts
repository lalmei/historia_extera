import { emptied } from '../ending.ts';
import { capital, elide, frenchArticle, withArticle, type ArticleMark } from '../i18n/french.ts';
import { translateIn, translationTree, type Language, type LinkedPart } from '../i18n/translations.ts';
import { figureOf, settlementOf, type World } from '../store.ts';
import type { EntityId, Sex } from '../types.ts';

export type LegendKind = 'Person' | 'Ruin' | 'Disaster' | 'Beast' | 'LostThing' | 'Origin';
export const LEGEND_KINDS: LegendKind[] = ['Person', 'Ruin', 'Disaster', 'Beast', 'LostThing', 'Origin'];

/** The legend as one town tells it. The words are in the `folklore` part of the language files, by these names. */
export interface Telling {
  tellerId: EntityId;
  year: number;
  reason: string;
  marvel: string;
  custom: string;
  /** The realm that is blamed. */
  foeId?: EntityId;
  /** How many died, as they tell it. */
  said?: number;
  bookId?: EntityId;
}

export interface Legend {
  kind: LegendKind;
  fact: string;
  subjectId: EntityId;
  placeId: EntityId;
  /** Somebody named in it, or the town that stands on a ruin. */
  whoId?: EntityId;
  aboutYear: number;
  beast?: string;
  eventIds?: number[];
  tellings: Telling[];
}

/** What the engine writes of this feature. Mirrors ExportLegends.cs. */
export interface ExportLegends {
  /** Absent in a world too young to have any. */
  all?: Legend[];
}

/** What the sentences need to know of a world. */
export interface TaleWorld {
  nameOf(id: EntityId): string;
  sexOf(id: EntityId): Sex | undefined;
  /** Whether nobody lives in the town any more. */
  isEmpty(town: EntityId): boolean;
}

export const taleWorld = (world: World): TaleWorld => ({
  nameOf: world.nameOf,
  sexOf: (id) => figureOf(world, id)?.sex,
  isEmpty: (town) => emptied(world, settlementOf(world, town)),
});

export const PRONOUNS: Record<Language, Record<'Male' | 'Female', Record<string, string>>> = {
  en: {
    Male: { he: 'he', He: 'He', his: 'his', His: 'His', him: 'him', himself: 'himself' },
    Female: { he: 'she', He: 'She', his: 'her', His: 'Her', him: 'her', himself: 'herself' },
  },
  fr: {
    Male: { il: 'il', Il: 'Il', le: 'le', lui: 'lui', e: '' },
    Female: { il: 'elle', Il: 'Elle', le: 'la', lui: 'elle', e: 'e' },
  },
};

export type TaleSlot = 'title' | 'opening' | 'core' | 'reason' | 'said' | 'marvel' | 'custom';

/** One of the ways to say a line that has several, always the same one for the same `of`. */
function variant(language: Language, key: string, of: string): string {
  let at: unknown = translationTree(language, 'folklore');
  for (const step of key.split('.')) at = (at as Record<string, unknown> | undefined)?.[step];
  if (typeof at !== 'object' || at === null) return key;
  let sum = 0;
  for (const letter of of) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return `${key}.${sum % Object.keys(at).length}`;
}

/** The key in `folklore` of one sentence, or null where this telling has none. */
export function lineKey(legend: Legend, telling: Telling, slot: TaleSlot, world: TaleWorld): string | null {
  const { kind } = legend;
  switch (slot) {
    case 'title': return `title.${kind}.${telling.marvel}`;
    case 'opening': {
      if (telling.bookId) return 'opening.book';
      const place = legend.tellings.indexOf(telling);
      const from = world.isEmpty(telling.tellerId) ? 'gone' : place === 0 ? 'near' : place === 1 ? 'far' : 'old';
      return `opening.${from}`;
    }
    case 'core': return `core.${kind}.${legend.fact}`;
    case 'reason': return `reason.${kind === 'Ruin' || kind === 'Disaster' ? 'Town' : kind}.${telling.reason}`;
    case 'said': return telling.said ? 'said' : null;
    default: return `${slot}.${kind}.${telling[slot]}`;
  }
}

/**
 * One sentence of a telling, cut where it names somebody so that a view can link it.
 *
 * The lines hold `{who}`, or `{de:who}` where French joins the article to the name, `{cap:de:who}` at the start of a
 * sentence, and pronouns such as `{il}` and `{he}` for the person.
 */
export function taleLine(language: Language, world: TaleWorld, legend: Legend, telling: Telling, slot: TaleSlot): LinkedPart[] {
  const key = lineKey(legend, telling, slot, world);
  if (!key) return [];

  const who = legend.kind === 'Person' ? legend.subjectId : legend.whoId;
  const ids: Record<string, EntityId | undefined> = {
    who, place: legend.placeId, teller: telling.tellerId, foe: telling.foeId, realm: legend.subjectId, thing: legend.subjectId,
  };
  const texts: Record<string, string> = {
    ...PRONOUNS[language][who && world.sexOf(who) === 'Female' ? 'Female' : 'Male'],
    beast: legend.beast ? translateIn(language, 'folklore', `beast.${legend.beast}`) : '',
    said: telling.said?.toLocaleString(language === 'fr' ? 'fr-FR' : 'en') ?? '',
  };

  const of = `${legend.subjectId}/${legend.aboutYear}${slot === 'opening' ? telling.tellerId : ''}`;
  return fillLine(language, translateIn(language, 'folklore', variant(language, key, of)), world.nameOf, ids, texts);
}

/**
 * Fills the slots of one sentence. `ids` become links and `texts` are said as they are.
 *
 * An article before a slot joins what follows in French, and is "the" in English: `{de:who}`, `{the:thing}`.
 * A plain "que" before a slot is cut short where a vowel follows.
 */
export function fillLine(
  language: Language, template: string, nameOf: (id: EntityId) => string,
  ids: Readonly<Record<string, EntityId | undefined>>, texts: Readonly<Record<string, string | undefined>>,
): LinkedPart[] {
  const parts: LinkedPart[] = [];
  const say = (text: string) => {
    const last = parts.at(-1);
    if (last?.type === 'text') last.text += text;
    else if (text) parts.push({ type: 'text', text });
  };
  const cutShort = (said: string) => {
    const last = parts.at(-1);
    if (language === 'fr' && last?.type === 'text') last.text = elide(last.text, said);
  };
  let end = 0;
  for (const token of template.matchAll(/\{(cap:)?(?:(le|de|a|the):)?(\w+)\}/g)) {
    say(template.slice(end, token.index));
    end = token.index + token[0].length;
    const [whole, cap, article, name] = token;
    const id = ids[name];
    if (!id) {
      const said = texts[name] ?? whole;
      const text = article && article !== 'the' && language === 'fr' ? withArticle(article === 'a' ? 'au' : article as ArticleMark, said) : said;
      if (!article) cutShort(text);
      say(cap ? capital(text) : text);
      continue;
    }

    let prefix = '';
    if (article && language === 'fr') {
      const joined = frenchArticle(article === 'a' ? 'au' : article as ArticleMark, nameOf(id));
      prefix = joined.prefix;
      if (joined.drop) {
        // "Le premier gardien" loses its article to the "du" before it, and a link always shows the whole name.
        say((cap ? capital(prefix) : prefix) + nameOf(id).slice(joined.drop));
        continue;
      }
    } else if (article && !/^the /i.test(nameOf(id))) prefix = 'the ';
    if (!prefix) cutShort(nameOf(id));
    say(cap ? capital(prefix) : prefix);
    parts.push({ type: 'entity', id });
  }

  say(template.slice(end));
  return parts;
}

export function plainLine(parts: LinkedPart[], world: TaleWorld): string {
  return parts.map((part) => (part.type === 'text' ? part.text : world.nameOf(part.id))).join('');
}

/** The telling to read first: the last one that a living town still tells, or the last of all. */
export function presentTelling(legend: Legend, world: TaleWorld): Telling {
  return legend.tellings.findLast((one) => !world.isEmpty(one.tellerId)) ?? legend.tellings.at(-1)!;
}

export function isForgotten(legend: Legend, world: TaleWorld): boolean {
  return legend.tellings.every((one) => world.isEmpty(one.tellerId));
}

/** Everything a legend speaks of: its subject, its place, those named in it and the realms it blames. */
export function isAbout(legend: Legend, id: EntityId): boolean {
  return legend.subjectId === id || legend.placeId === id || legend.whoId === id
    || legend.tellings.some((one) => one.foeId === id);
}
