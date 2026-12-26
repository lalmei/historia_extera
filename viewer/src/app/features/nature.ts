import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId } from '../types.ts';
import { fill, hasWords, variant, type Values } from './placeText.ts';

export type WildKind = 'Beast' | 'Bird' | 'Fish' | 'Small' | 'Tree' | 'Plant';
export const WILD_KINDS: readonly WildKind[] = ['Beast', 'Bird', 'Fish', 'Small', 'Tree', 'Plant'];

export interface Species {
  /** The key of its name, in the `nature.noun` part of the language files. */
  name: string;
  kind: WildKind;
  use?: string;
  danger?: string;
  season: string;
}

export interface WildCountry {
  kind: 'Land' | 'River' | 'Coast' | 'Heights';
  /** Places in the list of species. Absent where nothing lives, such as on the ice. */
  species?: number[];
  /** Places in the world's list of regions. */
  regions: number[];
}

export interface Remedy {
  ail: string;
  way: string;
  of?: string;
  effect: 'Helps' | 'Nothing' | 'Harms';
  keeper: string;
  keeperId?: EntityId;
}

export interface RemedySet { realmId: EntityId; regions: EntityId[]; cures: Remedy[] }

export interface TownLack { what: string; price?: number; left?: number; since?: number; eventId?: number }

/** How one town lives. The made-up part is absent for a people an author wrote. */
export interface TownLife {
  id: EntityId;
  crop: string;
  herd: string;
  wealth: 'Poor' | 'Middling' | 'Rich';
  why: string;
  whyEvent?: number;
  lacks?: TownLack[];
  drink?: string;
  fabric?: string;
  poor?: string;
  rich?: string;
  dress?: string;
  finery?: string;
  house?: string;
  stoneSince?: number;
  day?: string;
  fish?: string;
  game?: string;
  greens?: string;
  fruit?: string;
  fur?: string;
  dye?: string;
  spice?: string;
}

/** What the engine writes of this feature. Mirrors ExportNature.cs. */
export interface ExportNature {
  species?: Species[];
  countries?: WildCountry[];
  remedies?: RemedySet[];
  towns?: TownLife[];
}

type NameOf = (id: EntityId) => string;

const word = (language: Language, key: string) => translateIn(language, 'nature', key);

/** A species under its own name: "wolves", "les loups". */
export const speciesName = (language: Language, name: string): string => word(language, `noun.${name}`);

/** The same as it is eaten, where that is another word. */
const eaten = (language: Language, name: string): string =>
  word(language, hasWords(language, 'nature', `food.${name}`) ? `food.${name}` : `noun.${name}`);

/** The word for its skin or fat: "badger" where the list says "badgers". */
const skinOf = (language: Language, name: string): string =>
  word(language, hasWords(language, 'nature', `pelt.${name}`) ? `pelt.${name}` : `noun.${name}`);

export interface Living { ground: WildCountry['kind']; species: Species[] }

/** What lives in a region, one list for each kind of ground it has. */
export function livingIn(nature: ExportNature, region: number): Living[] {
  return (nature.countries ?? []).filter((one) => one.species && one.regions.includes(region))
    .map((one) => ({ ground: one.kind, species: one.species!.map((of) => nature.species![of]) }));
}

/** Every region where a species lives, by place in the world's list. */
export function regionsOf(nature: ExportNature, species: number): number[] {
  const found = new Set((nature.countries ?? []).filter((one) => one.species?.includes(species)).flatMap((one) => one.regions));
  return [...found].sort((a, b) => a - b);
}

/** Ways that use something one can sell, fetch or carry. The others are only done. */
const GOODS = new Set([
  'BarkTea', 'LeafTea', 'Sour', 'Pillow', 'Smoke', 'Press', 'Moss', 'Resin', 'Honey', 'Ash', 'Grease', 'Syrup', 'Steam', 'MossTea',
  'ChestFat', 'Pipe', 'Tea', 'Bitter', 'Dried', 'Clay', 'Belt', 'Tar', 'Collar', 'Drench',
]);
/** Ways made from the fat or the skin of a beast, which is spoken of as one. */
const OF_BEAST = new Set(['Grease', 'ChestFat', 'Belt']);

/** What to take for something, who knows of it, and whether it does any good. */
export function remedyLines(language: Language, set: RemedySet, one: Remedy, nameOf: NameOf): LinkedPart[][] {
  const of = `${set.realmId}/${set.regions[0]}/${one.ail}`;
  const values: Values = {
    plant: one.of ? { noun: OF_BEAST.has(one.way) ? skinOf(language, one.of) : speciesName(language, one.of) } : undefined,
    food: one.of ? { noun: eaten(language, one.of) } : undefined,
    keeper: one.keeperId ? { id: one.keeperId } : undefined,
  };
  return [
    word(language, `remedy.${one.ail}.${one.way}`),
    variant(language, 'nature', `keeper.${one.keeper}`, of, (key) => GOODS.has(one.way) || !key.startsWith('g')),
    variant(language, 'nature', `does.${one.effect}`, `${of}/does`),
  ].map((line) => fill(language, line, values, nameOf));
}

export type LifeSlot = 'poor' | 'rich' | 'drink' | 'dress' | 'finery' | 'house' | 'since' | 'day' | 'wealth';

/** One sentence on how a town lives, or nothing where it has none. */
export function lifeLine(language: Language, town: TownLife, slot: LifeSlot, nameOf: NameOf): LinkedPart[] {
  let line: string;
  if (slot === 'wealth') line = variant(language, 'nature', `wealth.${town.wealth}.${town.why}`, `${town.id}/why`);
  else if (slot === 'since') {
    if (town.stoneSince === undefined) return [];
    line = word(language, 'house.since');
  } else if (!town[slot]) return [];
  else if (slot === 'drink') line = variant(language, 'nature', `drink.${town.drink}`, town.id);
  else line = word(language, `${slot}.${town[slot]}`);

  const food = (name: string | undefined) => (name ? { noun: eaten(language, name) } : undefined);
  return fill(language, line, {
    crop: { noun: word(language, `crop.${town.crop}`) },
    herd: { noun: word(language, `herd.${town.herd}`) },
    meat: { noun: word(language, `meat.${town.herd}`) },
    fabric: town.fabric ? { noun: word(language, `fabric.${town.fabric}`) } : undefined,
    fish: food(town.fish),
    game: food(town.game),
    greens: food(town.greens),
    fruit: food(town.fruit),
    fur: town.fur ? { noun: word(language, `pelt.${town.fur}`) } : undefined,
    dye: town.dye ? { noun: speciesName(language, town.dye) } : undefined,
    spice: town.spice ? { noun: speciesName(language, town.spice) } : undefined,
    year: town.stoneSince === undefined ? undefined : { name: String(town.stoneSince) },
  }, nameOf);
}

/** "Grain: it sells at 156% of the usual price". */
export function lackText(language: Language, lack: TownLack): string {
  const say = (key: string, values: Record<string, number>) => translateIn(language, 'nature', `lack.${key}`, values);
  const facts = [
    (lack.price ?? 0) <= 100 ? '' : say('price', { price: lack.price! }),
    lack.left === undefined ? '' : say(lack.what === 'Fish' ? 'fish' : 'herd', { left: lack.left }),
    lack.since === undefined ? '' : say('felled', { since: lack.since }),
  ].filter(Boolean);
  const what = say(lack.what, {});
  if (facts.length === 0) return what;
  return `${what}${language === 'fr' ? ' : ' : ': '}${facts.join(', ')}`;
}

export interface Shared { name: string; towns: number }

/** What most towns of a realm have in common, the commonest first. */
export function realmLife(towns: TownLife[]): Record<'crop' | 'herd' | 'wealth' | 'lack', Shared[]> {
  const count = (names: string[]) => {
    const by = new Map<string, number>();
    for (const name of names) by.set(name, (by.get(name) ?? 0) + 1);
    return [...by].map(([name, n]) => ({ name, towns: n })).sort((a, b) => b.towns - a.towns || (a.name < b.name ? -1 : 1));
  };
  return {
    crop: count(towns.map((one) => one.crop)),
    herd: count(towns.map((one) => one.herd)),
    wealth: count(towns.map((one) => one.wealth)),
    lack: count(towns.flatMap((one) => (one.lacks ?? []).map((lack) => lack.what))),
  };
}
