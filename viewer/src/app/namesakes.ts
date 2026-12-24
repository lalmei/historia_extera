import { translateIn } from './i18n/translations.ts';
import type { EntityId, Figure } from './types.ts';

/**
 * What tells one person apart from a contemporary of the same name.
 *
 * A people names its children from a stock it already has, so two of them sharing a name in
 * one generation is ordinary, and the record has always told them apart the same way: by the
 * name posterity gave one of them, by a parent, by a home town, by a trade, and, failing all
 * four, by when they were born. The engine gives every figure an id and nothing more, which is enough for a
 * link and not for a reader looking at two Jaroslavs in one list.
 */
export type Byname =
  | { kind: 'epithet'; epithet: string }
  | { kind: 'child'; parentId: EntityId }
  | { kind: 'birthplace'; settlementId: EntityId }
  | { kind: 'trade'; trade: string }
  | { kind: 'born'; year: number };

/**
 * The person a trade makes of someone, keyed by occupation, or by craft for a guild member:
 * "the smith", where the label lists say "Smith" for the craft and "Soldiery" for the life.
 *
 * <p>A trade comes after the home town because most people in a realm are born in its capital,
 * and before the birth year because a byname a neighbour would actually use is worth more than
 * a date. It tells a quarter of the namesakes in a 400-year world apart that nothing else did.</p>
 */
export const TRADE_NOUNS: Readonly<Record<string, string>> = {
  Soldiery: 'soldier',
  Clergy: 'priest',
  Merchant: 'merchant',
  Court: 'courtier',
  Official: 'official',
  Scribe: 'scribe',
  Smith: 'smith',
  Armourer: 'armourer',
  Goldsmith: 'goldsmith',
  Mason: 'mason',
  Carpenter: 'carpenter',
  Shipwright: 'shipwright',
  Sailor: 'sailor',
  Weaver: 'weaver',
  Dyer: 'dyer',
  Tanner: 'tanner',
  Potter: 'potter',
  CharcoalBurner: 'charcoal burner',
  Glassblower: 'glassblower',
  Cooper: 'cooper',
  Wheelwright: 'wheelwright',
  Miller: 'miller',
  Baker: 'baker',
  Brewer: 'brewer',
  Salter: 'salter',
  Bookbinder: 'bookbinder',
  Apothecary: 'apothecary',
};

/**
 * A byname for every figure who shares their name with someone of their own culture alive at
 * the same time, and for nobody else.
 *
 * <p>Only contemporaries count. A name that recurs across centuries is a name the culture keeps,
 * and needs no explaining; two bearers alive together is where a reader confuses them. Culture
 * rather than realm, because the stock a name comes from is the culture's, and two realms of one
 * people are where a reader meets the same name twice.</p>
 *
 * <p>Each figure takes the first byname in the order above that none of their namesakes shares,
 * so two brothers named for the same grandfather fall through the parent to their birth years,
 * and a figure with an epithet keeps it even when a namesake has none. Compared by the words a
 * reader would see rather than by id, since two fathers who are both called Miroslav tell
 * nobody apart.</p>
 *
 * @param endYear the last year of the record, standing in for the death year of the living.
 */
export function buildBynames(
  figures: readonly Figure[],
  nameOf: (id: EntityId) => string,
  endYear: number,
): Map<EntityId, Byname> {
  const groups = new Map<string, Figure[]>();
  for (const figure of figures) {
    const key = `${figure.cultureId}\u0000${figure.name}`;
    const group = groups.get(key);
    if (group) group.push(figure);
    else groups.set(key, [figure]);
  }

  const bynames = new Map<EntityId, Byname>();
  const lastYear = (figure: Figure) => figure.deathYear ?? endYear;

  for (const group of groups.values()) {
    if (group.length < 2) continue;

    for (const figure of group) {
      const rivals = group.filter(
        (other) =>
          other !== figure && other.birthYear <= lastYear(figure) && figure.birthYear <= lastYear(other),
      );
      if (rivals.length === 0) continue;

      bynames.set(figure.id, choose(figure, rivals, nameOf));
    }
  }

  return bynames;
}

function choose(figure: Figure, rivals: readonly Figure[], nameOf: (id: EntityId) => string): Byname {
  const unshared = <T>(mine: T | undefined, theirs: (rival: Figure) => T | undefined): mine is T =>
    mine !== undefined && rivals.every((rival) => theirs(rival) !== mine);

  if (unshared(figure.epithet, (rival) => rival.epithet)) {
    return { kind: 'epithet', epithet: figure.epithet };
  }

  const parentOf = (person: Figure) => person.fatherId ?? person.motherId;
  const parentName = (person: Figure) => {
    const parent = parentOf(person);
    return parent ? nameOf(parent) : undefined;
  };
  const parent = parentOf(figure);
  if (parent && unshared(parentName(figure), parentName)) {
    return { kind: 'child', parentId: parent };
  }

  const placeName = (person: Figure) =>
    person.birthSettlementId ? nameOf(person.birthSettlementId) : undefined;
  if (figure.birthSettlementId && unshared(placeName(figure), placeName)) {
    return { kind: 'birthplace', settlementId: figure.birthSettlementId };
  }

  if (unshared(tradeOf(figure), tradeOf)) {
    return { kind: 'trade', trade: tradeOf(figure)! };
  }

  return { kind: 'born', year: figure.birthYear };
}

/** The key of `TRADE_NOUNS` a figure's life answers to, if it has one. */
export function tradeOf(figure: Figure): string | undefined {
  const key = figure.occupation === 'Guild' ? figure.craft : figure.occupation;
  return key && key in TRADE_NOUNS ? key : undefined;
}

/**
 * A figure's trade as a predicate: "a soldier", "an apothecary", "forgeronne". Undefined for
 * someone whose life has no trade a noun names.
 *
 * <p>Built from the byname keys rather than a list of its own: English adds the article the
 * byname's "the" stands in for, and French takes the byname's own gendered noun and drops its
 * article, which a predicate after "fut" does without.</p>
 */
export function tradeNounPhrase(figure: Figure, language: string | undefined): string | undefined {
  const trade = tradeOf(figure);
  if (!trade) return undefined;
  const noun = TRADE_NOUNS[trade];
  if (language === 'fr') {
    const key = `the ${noun}`;
    const phrase = translateIn('fr', 'inline', figure.sex === 'Female' ? `${key} [f]` : key);
    return phrase.replace(/^(le |la |l’)/, '');
  }
  return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
}
