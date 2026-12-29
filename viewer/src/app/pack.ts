import type { Fault } from './schedule.ts';
import { FAMILIES as TRADE_FAMILIES, TRADE_NAMES } from './trades.ts';
import { CRAFT_LABELS, type Temper } from './types.ts';

/**
 * A pack of written peoples, opened from its folder and edited by a form.
 *
 * The page only reads the folder. What was changed is handed back as files the author puts there. Dates
 * stay as the files hold them, counted back from the end of the run, so a fact nobody touched is saved as it
 * was. The rules are those of `PeoplePack.cs` and `AuthoredHistory.cs`; the engine still has the last word.
 */
export const FACT_KINDS = [
  'Text', 'Faith', 'Law', 'Custom', 'Ruler', 'Figure', 'TownFounded', 'TownLost', 'Famine', 'Plague',
  'Exodus', 'Prosperity', 'War', 'Peace', 'Adoption', 'Never',
] as const;
export type FactKind = (typeof FACT_KINDS)[number];
export const PROHIBITIONS = [
  'War', 'DeclareWar', 'Revolt', 'Secession', 'Adoption', 'Coast', 'Mine', 'Inheritance', 'OtherHouse',
  'MarriedRuler', 'Contact', 'Recovery',
] as const;
/** Where people can live, and so where a people can be asked to begin. */
export const HOME_BIOMES = [
  'Tundra', 'Taiga', 'TemperateForest', 'Grassland', 'Steppe', 'Desert', 'Savanna', 'TropicalForest', 'Wetland',
] as const;
export const FAMILIES = ['celtic', 'finnic', 'hellenic', 'latin', 'norse', 'semitic', 'slavic', 'turkic'] as const;
export const GOVERNMENTS = ['Chiefdom', 'Monarchy', 'Theocracy', 'Oligarchy', 'Republic'] as const;
export const SUCCESSIONS = ['Agnatic', 'MalePreference', 'Absolute', 'Seniority', 'Elective', 'Adoptive'] as const;
export const NAME_USES = ['ListFirst', 'StyleOnly', 'ListOnly'] as const;
export const TITLES = [
  'ruler', 'regent', 'consort', 'marshal', 'highPriest', 'governor', 'guildMaster', 'recruit', 'soldier',
  'fileLeader', 'captain', 'commander', 'copyist', 'secretary', 'libraryKeeper', 'universityMaster', 'rector',
] as const;
export const FAITH_CHOICES = {
  deity: ['Monotheistic', 'Polytheistic', 'Pantheistic', 'Animistic'],
  afterlife: ['None', 'Ancestral', 'Judgement', 'Rebirth', 'Union'],
  soul: ['MortalBreath', 'ImmortalSpark', 'WorldSpirit', 'Transmigrating'],
  authority: ['Hierarchical', 'Decentralized', 'Monastic'],
  clergy: ['Open', 'MaleOnly', 'FemaleOnly', 'Bloodline'],
  wealth: ['Tithes', 'Landed', 'Mendicant'],
  dogma: ['Honour', 'Mercy', 'Purity', 'Knowledge', 'Dominion', 'Hospitality', 'Power', 'Justice', 'Warfare', 'Wealth'],
  prayer: ['Seasonal', 'Weekly', 'Daily'],
  diet: ['None', 'Fasting', 'TabooFlesh', 'TabooIntoxicants'],
  dress: ['None', 'Modest', 'ClericalColour', 'SacredMarks'],
  festival: ['Spring', 'Summer', 'Autumn', 'Winter'],
} as const;
export type FaithChoice = keyof typeof FAITH_CHOICES;
const CAUSES = ['BorderDispute', 'Conquest', 'Revanche', 'DynasticClaim', 'ReligiousWar'] as const;

export const PLACE_KINDS = ['Shrine', 'Temple', 'Church', 'Monastery', 'Sanctuary'] as const;
export const KNOWN_FOR = ['Farming', 'Pastoral', 'Fishing', 'Mining', 'Trade', 'Crafts', 'Shrine', 'Military'] as const;
/** How a people lives. Left out, in towns. */
export const WAYS = ['Settled', 'Herding', 'Caravans', 'Ice'] as const;
export const FATES = ['Died', 'AtSea', 'Unknown', 'Survived'] as const;

export const TIERS = ['Hamlet', 'Village', 'Town', 'City'] as const;
export const TRADE_NEEDS = [
  'Ore', 'Fuel', 'Stone', 'Woods', 'Timber', 'Wool', 'Hides', 'Grain', 'Fields', 'Pasture', 'Clay', 'RunningWater', 'Coast',
  'Seagoing', 'Fishery', 'SaltGround', 'Curing', 'Wealth', 'Connected', 'Junction', 'Market', 'Sand', 'Library', 'Mine', 'Vines',
  'Walls', 'Seat', 'Priests', 'Trading', 'Clothmaking', 'Leatherwork', 'Metalwork', 'Shrine', 'Garrison',
] as const;
/** What a place can be known for. A mainstay asks for one of them. */
const MAINSTAY_NEEDS = ['Mine', 'Fishery', 'Metalwork', 'Leatherwork', 'Clothmaking', 'Trading', 'Shrine', 'Garrison'];
export const CRAFTS = Object.keys(CRAFT_LABELS).filter((craft) => craft !== 'None');
const isCraft = (id: string) => CRAFTS.some((craft) => craft.toLowerCase() === id);

/** A trade of the engine under the author's words. */
export interface PackRename { id: string; en?: string; fr?: string }

/** A trade of the author's own. */
export interface PackTrade extends PackRename {
  family?: string;
  tier?: string;
  weight?: number;
  onTheLand?: boolean;
  /** Only a place known for one of its needs has it, and it is counted among those who live by that. */
  mainstay?: boolean;
  needs?: string[];
  craft?: string;
}

export interface PackTrades { rename: PackRename[]; forbid: string[]; add: PackTrade[] }

/** A holy place. `{town}` in the name stands for the town that has it, when every town has its own. */
export interface PackPlace {
  kind: string;
  name: string;
  at?: string;
  since?: number;
  outside?: boolean;
  text?: string;
}

export interface PackFaith extends Partial<Record<FaithChoice, string>> {
  name?: string;
  celibateClergy?: boolean;
  /** The one faith of this people from first to last, held by nobody else. */
  only?: boolean;
  priests?: boolean;
  rulerLeads?: boolean;
  gods?: { name: string; title?: string; text?: string }[];
  beliefs?: { title: string; text: string }[];
  /** Left out, the engine builds some. An empty list means none. */
  places?: PackPlace[];
  fervour?: number;
  zealotry?: number;
  tolerance?: number;
}

export interface Sheet {
  id: string;
  name: string;
  appears?: number;
  provisional?: boolean;
  language?: { names?: string; use?: string; blend?: string[] };
  government?: string;
  succession?: string;
  termYears?: number;
  titles?: Partial<Record<(typeof TITLES)[number], string>>;
  values?: Partial<Record<Temper, number>>;
  homeland?: { biomes?: string[]; latitude?: [number, number]; coastal?: boolean; river?: boolean; x?: number; z?: number };
  capital?: string;
  capitalKnownFor?: string;
  /** Read only by a world made with `nomads`. */
  way?: string;
  houses?: string[];
  faith?: PackFaith;
  note?: string;
}

export interface PackEra {
  id: string;
  title: string;
  from: number;
  to: number;
  invent?: string;
  note?: string;
}

export interface PackFact {
  id: string;
  kind: FactKind;
  at?: number;
  from?: number;
  to?: number;
  name?: string;
  text?: string;
  with?: string;
  what?: string[];
  loss?: number;
  factor?: number;
  over?: string;
  x?: number;
  z?: number;
  rank?: number;
  sex?: string;
  age?: number;
  dies?: number;
  fate?: string;
  office?: string;
  source?: string;
}

export interface PackHistory {
  people: string;
  renounce?: boolean;
  eras: PackEra[];
  facts: PackFact[];
}

export interface PackPeople {
  sheet: Sheet;
  history: PackHistory;
  /** Both as they were opened, to tell what changed. No sheet for a people added here. */
  before: { sheet?: string; history: string };
  /** The history file held comments, which a saved one does not keep. */
  comments: boolean;
  /** Facts taken over from earlier worlds. They stay in their own files. */
  adopted: PackFact[];
}

export interface Pack {
  name?: string;
  /** What the pack calls the day its world ends, when it has one. */
  ending?: string;
  peoples: PackPeople[];
  /** What the author changes in the trades of towns. Missing from a draft kept before the form had them. */
  trades?: PackTrades;
  /** The same as it was opened, to tell what changed. */
  tradesBefore?: string;
  /** Name lists found in the folder, as a sheet names them. */
  lists: string[];
}

/** A folder that cannot be opened, with words for the reader. */
export class PackError extends Error {
  readonly fault: Fault;

  constructor(fault: Fault) {
    super(fault.text);
    this.fault = fault;
  }
}

/** One file of the folder, its path starting inside or above the pack. */
export interface FolderFile { path: string; text: () => Promise<string> }

export const TRADES_FILE = 'trades.json';
const SHEET_ENDING = '.sheet.json';
export const sheetName = (id: string) => `${id}${SHEET_ENDING}`;

/** Reads a pack from the files of a folder. The folder may hold it at any depth. */
export async function readPack(files: readonly FolderFile[]): Promise<Pack> {
  const main = files.filter(({ path }) => path === 'pack.json' || path.endsWith('/pack.json'))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
  if (!main) throw new PackError({ text: 'There is no pack.json in this folder.' });

  const root = main.path.slice(0, -'pack.json'.length);
  const inside = files.filter(({ path }) => path.startsWith(root))
    .map((file) => ({ ...file, path: file.path.slice(root.length) }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  const read = async (file: FolderFile) => {
    const text = await file.text();
    try {
      return { value: parseLoose(text), comments: withoutComments(text).found };
    } catch {
      throw new PackError({ text: 'The file {file} cannot be read: it is not valid JSON.', values: { file: file.path } });
    }
  };
  const wrong = (file: string) => new PackError({ text: 'The file {file} does not hold what is expected.', values: { file } });

  const { value } = await read({ ...main, path: 'pack.json' });
  if (!isRecord(value) || !Array.isArray(value.peoples)) throw wrong('pack.json');
  const sheets = value.peoples.map((one) => {
    if (!isRecord(one) || typeof one.id !== 'string') throw wrong('pack.json');
    return cleanSheet(one);
  });
  for (const file of inside.filter(({ path }) => !path.includes('/') && path.endsWith(SHEET_ENDING))) {
    const { value: one } = await read(file);
    if (!isRecord(one) || typeof one.id !== 'string' || sheetName(one.id) !== file.path) throw wrong(file.path);
    const place = sheets.findIndex((sheet) => sheet.id === one.id);
    sheets.splice(place < 0 ? sheets.length : place, place < 0 ? 0 : 1, cleanSheet(one));
  }

  const ending = isRecord(value.ending) && typeof value.ending.name === 'string' ? value.ending.name : undefined;
  const tradesFrom = inside.find(({ path }) => path === TRADES_FILE);
  const written = tradesFrom ? (await read(tradesFrom)).value : value.trades ?? {};
  if (!isRecord(written)) throw wrong(tradesFrom ? TRADES_FILE : 'pack.json');
  const trades = cleanTrades(written);

  const adopted: Record<string, PackFact[]> = {};
  for (const file of inside.filter(({ path }) => /^adopted\/[^/]+\.json$/.test(path))) {
    const { value: one } = await read(file);
    const facts = isRecord(one) && isRecord(one.facts) ? one.facts : {};
    for (const [id, taken] of Object.entries(facts)) {
      if (Array.isArray(taken)) (adopted[id] ??= []).push(...taken.filter(isRecord).map(cleanFact));
    }
  }

  const peoples = await Promise.all(sheets.map(async (sheet): Promise<PackPeople> => {
    const file = inside.find(({ path }) => path === `history/${sheet.id}.json`);
    let history: PackHistory = { people: sheet.id, eras: [], facts: [] };
    let comments = false;
    if (file) {
      const found = await read(file);
      if (!isRecord(found.value)) throw wrong(file.path);
      const { eras, facts } = found.value;
      if ((eras !== undefined && !Array.isArray(eras)) || (facts !== undefined && !Array.isArray(facts))) throw wrong(file.path);
      comments = found.comments;
      history = {
        ...found.value,
        people: sheet.id,
        eras: (eras ?? []).filter(isRecord).map((era) => ({ ...era, ...canon(era, 'invent', ['Free', 'Minor']) }) as unknown as PackEra),
        facts: (facts ?? []).filter(isRecord).map(cleanFact),
      };
    }
    return {
      sheet, history, comments, adopted: adopted[sheet.id] ?? [],
      before: { sheet: JSON.stringify(sheet), history: JSON.stringify(history) },
    };
  }));
  return {
    ...(typeof value.name === 'string' ? { name: value.name } : {}),
    ...(ending ? { ending } : {}),
    peoples,
    trades,
    tradesBefore: JSON.stringify(trades),
    lists: inside.filter(({ path }) => path.endsWith('.txt')).map(({ path }) => path),
  };
}

type Loose = Record<string, unknown>;
const isRecord = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The engine reads these words in any case; the form knows them in one. */
function canon(from: Loose, key: string, words: readonly string[]): Loose {
  const given = from[key];
  if (typeof given !== 'string') return {};
  return { [key]: words.find((word) => word.toLowerCase() === given.toLowerCase()) ?? given };
}

const canonAll = (given: unknown, words: readonly string[]) => (Array.isArray(given)
  ? given.map((one) => words.find((word) => word.toLowerCase() === String(one).toLowerCase()) ?? String(one))
  : undefined);

function cleanFact(fact: Loose): PackFact {
  const what = canonAll(fact.what, PROHIBITIONS);
  return {
    ...fact,
    ...canon(fact, 'kind', FACT_KINDS),
    ...canon(fact, 'over', CAUSES),
    ...canon(fact, 'sex', ['Female', 'Male']),
    ...canon(fact, 'office', ['Governor']),
    ...canon(fact, 'fate', FATES),
    ...(what ? { what } : {}),
  } as unknown as PackFact;
}

function cleanSheet(sheet: Loose): Sheet {
  const { language, homeland, faith } = sheet;
  const biomes = isRecord(homeland) ? canonAll(homeland.biomes, HOME_BIOMES) : undefined;
  return {
    ...sheet,
    ...canon(sheet, 'government', GOVERNMENTS),
    ...canon(sheet, 'succession', SUCCESSIONS),
    ...canon(sheet, 'capitalKnownFor', KNOWN_FOR),
    ...canon(sheet, 'way', WAYS),
    ...(isRecord(language) ? { language: { ...language, ...canon(language, 'use', NAME_USES) } } : {}),
    ...(isRecord(homeland) ? { homeland: { ...homeland, ...(biomes ? { biomes } : {}) } } : {}),
    ...(isRecord(faith) ? {
      faith: Object.assign({ ...faith }, ...Object.entries(FAITH_CHOICES).map(([key, words]) => canon(faith, key, words))),
    } : {}),
  } as unknown as Sheet;
}

/** A name written once is the name in both languages. */
function cleanName(name: unknown): { en?: string; fr?: string } {
  if (typeof name === 'string') return { en: name, fr: name };
  if (!isRecord(name)) return {};
  return { ...(typeof name.en === 'string' ? { en: name.en } : {}), ...(typeof name.fr === 'string' ? { fr: name.fr } : {}) };
}

function cleanTrades({ rename, forbid, add }: Loose): PackTrades {
  return {
    rename: isRecord(rename) ? Object.entries(rename).map(([id, name]) => ({ id, ...cleanName(name) })) : [],
    forbid: Array.isArray(forbid) ? forbid.map(String) : [],
    add: (Array.isArray(add) ? add : []).filter(isRecord).map(({ id, name, ...trade }) => {
      const needs = canonAll(trade.needs, TRADE_NEEDS);
      return {
        id: typeof id === 'string' ? id : '',
        ...cleanName(name),
        ...trade,
        ...canon(trade, 'family', TRADE_FAMILIES),
        ...canon(trade, 'tier', TIERS),
        ...canon(trade, 'craft', CRAFTS),
        ...(needs ? { needs } : {}),
      } as PackTrade;
    }),
  };
}

/** JSON as the engine takes it: with comments, and commas before a closing bracket. */
export function parseLoose(text: string): unknown {
  return JSON.parse(withoutComments(text).text);
}

function withoutComments(source: string): { text: string; found: boolean } {
  let text = '', found = false;
  for (let i = source.charCodeAt(0) === 0xfeff ? 1 : 0; i < source.length; i++) {
    const char = source[i]!;
    if (char === '"') {
      const start = i;
      for (i++; i < source.length && source[i] !== '"'; i++) if (source[i] === '\\') i++;
      text += source.slice(start, i + 1);
    } else if (char === '/' && source[i + 1] === '/') {
      found = true;
      while (i + 1 < source.length && source[i + 1] !== '\n') i++;
    } else if (char === '/' && source[i + 1] === '*') {
      found = true;
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 1;
    } else if (char === ']' || char === '}') {
      text = text.replace(/,\s*$/, '') + char;
    } else text += char;
  }
  return { text, found };
}

// ---- What changed, and the files that say so. ----

export const sheetChanged = (people: PackPeople) => JSON.stringify(people.sheet) !== people.before.sheet;
export const historyChanged = (people: PackPeople) => JSON.stringify(people.history) !== people.before.history;

const NO_TRADES: PackTrades = { rename: [], forbid: [], add: [] };
export const tradesOf = (pack: Pack): PackTrades => pack.trades ?? NO_TRADES;
export const tradesChanged = (pack: Pack) => JSON.stringify(tradesOf(pack)) !== (pack.tradesBefore ?? JSON.stringify(NO_TRADES));

export function tradesFile({ rename, forbid, add }: PackTrades): string {
  const nameOf = ({ en, fr }: PackRename) => (en === fr ? en : { en, fr });
  const file = {
    ...(rename.length > 0 ? { rename: Object.fromEntries(rename.map((one) => [one.id, nameOf(one)])) } : {}),
    ...(forbid.length > 0 ? { forbid } : {}),
    ...(add.length > 0 ? { add: add.map(({ id, en, fr, ...trade }) => ({ id, name: nameOf({ id, en, fr }), ...trade })) } : {}),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export const sheetFile = (sheet: Sheet) => `${JSON.stringify(sheet, null, 2)}\n`;

/** One line for each era and fact, so the author can still read down the file. */
export function historyFile({ eras, facts, ...rest }: PackHistory): string {
  const list = (all: readonly object[]) =>
    (all.length === 0 ? '[]' : `[\n${all.map((one) => `    ${JSON.stringify(one)}`).join(',\n')}\n  ]`);
  const head = Object.entries(rest).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
  return `{\n${head.join('\n')}\n  "eras": ${list(eras)},\n  "facts": ${list(facts)}\n}\n`;
}

/** An empty field is a field left out: the engine then rolls it. */
export function pruned<T extends object>(value: T): T | undefined {
  const kept = Object.entries(value).flatMap(([key, one]): [string, unknown][] => {
    // An empty list says nothing, but for holy places, where it says there are none.
    if (one === undefined || one === '' || (Array.isArray(one) && one.length === 0 && key !== 'places')) return [];
    const inner = isRecord(one) ? pruned(one) : one;
    return inner === undefined ? [] : [[key, inner]];
  });
  return kept.length > 0 ? Object.fromEntries(kept) as T : undefined;
}

export function newPeople(name: string, taken: readonly PackPeople[]): PackPeople {
  const id = freshHandle(name, taken.map((one) => one.sheet.id));
  const history: PackHistory = { people: id, eras: [], facts: [] };
  return { sheet: { id, name: name.trim() }, history, comments: false, adopted: [], before: { history: JSON.stringify(history) } };
}

/** A short id made of the words given, for an author who opens the file. */
export function freshHandle(words: string, taken: readonly string[]): string {
  const base = words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'x';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

// ---- What each kind of fact is made of. ----

const person = (kind: FactKind) => kind === 'Ruler' || kind === 'Figure';
export const factHas = {
  person,
  name: (kind: FactKind) => !['Text', 'Faith', 'Law', 'Custom', 'Peace', 'Adoption', 'Never'].includes(kind),
  /** The name is a town the history already put on the map. */
  town: (kind: FactKind) => kind === 'TownLost' || kind === 'Famine' || kind === 'Exodus' || kind === 'Prosperity',
  place: (kind: FactKind) => kind === 'TownFounded',
  loss: (kind: FactKind) => kind === 'Famine' || kind === 'Exodus',
  factor: (kind: FactKind) => kind === 'Prosperity',
  with: (kind: FactKind) => kind === 'War' || kind === 'Peace',
  over: (kind: FactKind) => kind === 'War',
  what: (kind: FactKind) => kind === 'Never',
  told: (kind: FactKind) => ['Text', 'Faith', 'Law', 'Custom', 'Ruler', 'Figure'].includes(kind),
};

export type Dating = 'at' | 'range' | 'always';
export function datingsOf(kind: FactKind): Dating[] {
  if (['TownFounded', 'TownLost', 'Plague', 'War', 'Peace', 'Adoption'].includes(kind)) return ['at'];
  if (kind === 'Prosperity') return ['range'];
  return kind === 'Never' ? ['always', 'range', 'at'] : ['at', 'range'];
}

export const datingOf = (fact: PackFact): Dating => (fact.at !== undefined ? 'at'
  : fact.from !== undefined || fact.to !== undefined ? 'range' : 'always');

export function dated(fact: PackFact, dating: Dating): PackFact {
  const { at, from, to, ...rest } = fact;
  if (dating === 'always') return rest;
  const first = at ?? from ?? -100;
  return dating === 'at' ? { ...rest, at: first } : { ...rest, from: first, to: to ?? Math.min(0, first + 20) };
}

/** The same fact as another kind, without what the new kind does not read. */
export function asKind(fact: PackFact, kind: FactKind): PackFact {
  const keep: Partial<Record<keyof PackFact, boolean>> = {
    name: factHas.name(kind), with: factHas.with(kind), over: factHas.over(kind), what: factHas.what(kind),
    loss: factHas.loss(kind), factor: factHas.factor(kind), x: factHas.place(kind), z: factHas.place(kind),
    sex: person(kind), age: person(kind), dies: person(kind), fate: person(kind), rank: kind === 'Ruler', office: kind === 'Figure',
  };
  const kept = Object.fromEntries(Object.entries(fact).filter(([key]) => keep[key as keyof PackFact] ?? true)) as unknown as PackFact;
  const next: PackFact = { ...kept, kind, ...(kind === 'Prosperity' && kept.factor === undefined ? { factor: 1.3 } : {}) };
  const allowed = datingsOf(kind);
  return allowed.includes(datingOf(next)) ? next : dated(next, allowed[0]!);
}

// ---- What is wrong. ----

export interface PeopleFaults { sheet: Fault[]; eras: Fault[][]; facts: Fault[][] }
export const countFaults = ({ sheet, eras, facts }: PeopleFaults) =>
  sheet.length + [...eras, ...facts].filter((all) => all.length > 0).length;

const whole = (value: unknown): value is number => Number.isInteger(value);
const between = (value: number | undefined, low: number, high: number) =>
  value === undefined || (value >= low && value <= high);
export const firstOf = (fact: PackFact) => fact.at ?? fact.from;
const lastOf = (fact: PackFact) => fact.at ?? fact.to;

/** Everything wrong with one people, given the others. */
export function faultsOfPeople(pack: Pack, people: PackPeople): PeopleFaults {
  const { sheet, history, adopted } = people;
  const facts = [...history.facts, ...adopted];
  return {
    sheet: faultsOfSheet(sheet),
    eras: history.eras.map((era, index) => faultsOfEra(era, history.eras.filter((_, other) => other !== index))),
    facts: history.facts.map((fact) => faultsOfFact(pack, people, fact, facts.filter((one) => one !== fact))),
  };
}

/** Everything wrong with the trades. Each fault names the trade it is about. */
export function faultsOfTrades({ rename, forbid, add }: PackTrades = NO_TRADES): Fault[] {
  const faults: Fault[] = [];
  const say = (text: string, name: string) => {
    if (!faults.some((one) => one.text === text && one.values?.name === name)) faults.push({ text, values: { name } });
  };
  const named = ({ id, en, fr }: PackRename) => {
    if (!en?.trim() && !fr?.trim()) say('Give the trade a name: {name}.', id || '?');
  };
  const known = (id: string) => {
    if (!id) say('Choose a trade.', '');
    else if (!Object.hasOwn(TRADE_NAMES, id)) say('The engine has no such trade: {name}.', id);
  };

  rename.forEach((one, index) => {
    known(one.id);
    if (!one.id) return;
    named(one);
    if (forbid.includes(one.id)) say('This trade is both renamed and removed: {name}.', one.id);
    if (rename.findIndex((other) => other.id === one.id) !== index) say('This trade is there twice: {name}.', one.id);
  });
  for (const id of forbid) {
    known(id);
    if (isCraft(id)) say('People of the chronicle take up this craft, so it can only be renamed: {name}.', id);
  }
  add.forEach((one, index) => {
    if (!one.id.trim()) { say('Give each new trade an id.', ''); return; }
    named(one);
    if (Object.hasOwn(TRADE_NAMES, one.id)) say('The engine has a trade of this id. Rename that one instead: {name}.', one.id);
    if (add.findIndex((other) => other.id === one.id) !== index) say('This trade is there twice: {name}.', one.id);
    if (!TRADE_FAMILIES.some((family) => family === one.family) || !TIERS.some((tier) => tier === one.tier)) {
      say('Choose the kind of work and the smallest place: {name}.', one.id);
    }
    if (!(one.weight !== undefined && one.weight > 0 && one.weight <= 10)) {
      say('How common it is goes from just above 0 to 10: {name}.', one.id);
    }
    if (one.mainstay && !one.needs?.some((need) => MAINSTAY_NEEDS.includes(need))) {
      say('This trade is there only for what a place is known for, so it needs one of those: {name}.', one.id);
    }
  });
  return faults;
}

function faultsOfSheet(sheet: Sheet): Fault[] {
  const faults: Fault[] = [];
  const say = (text: string, wrong: boolean) => { if (wrong) faults.push({ text }); };
  const { language, homeland, values, faith } = sheet;
  say('Give the people a name.', !sheet.name?.trim());
  say('A people appears at least one year before the end.', sheet.appears !== undefined && !(whole(sheet.appears) && sheet.appears >= 1));
  say('A term is a whole number of years, 0 for life.', sheet.termYears !== undefined && !(whole(sheet.termYears) && sheet.termYears >= 0));
  if (language) {
    const blend = language.blend ?? [];
    say('Choose a name list or a family of languages.', !language.names && blend.length === 0);
    say('Choose a name list or families of languages, not both.', Boolean(language.names) && blend.length > 0);
  }
  say('Traits go from 0 to 1.', [...Object.values(values ?? {}), faith?.fervour, faith?.zealotry, faith?.tolerance]
    .some((value) => !between(value, 0, 1)));
  say('Each god needs a name.', (faith?.gods ?? []).some((god) => !god.name?.trim()));
  say('Each belief needs a title and a text.', (faith?.beliefs ?? []).some((one) => !one.title?.trim() || !one.text?.trim()));
  say('Each holy place needs a name.', (faith?.places ?? []).some((place) => !place.name?.trim()));
  say('A holy place needs its town, or {town} in its name when every town has one.', (faith?.places ?? [])
    .some((place) => Boolean(place.name?.trim()) && !place.at && !place.name.includes('{town}')));
  say('Nothing can be dated after the last year.', (faith?.places ?? []).some((place) => (place.since ?? 0) > 0));
  if (homeland) {
    const { x, z, latitude } = homeland;
    say('An exact place needs both numbers, x and z.', (x === undefined) !== (z === undefined)
      || (x !== undefined && !whole(x)) || (z !== undefined && !whole(z)));
    say('The latitude goes from 0 (north) to 1 (south), the first number being the smaller.', latitude !== undefined
      && !(latitude.length === 2 && latitude[0] >= 0 && latitude[1] <= 1 && latitude[0] < latitude[1]));
  }
  return faults;
}

function faultsOfEra(era: PackEra, others: readonly PackEra[]): Fault[] {
  const faults: Fault[] = [];
  if (!era.title?.trim()) faults.push({ text: 'Give the era a title.' });
  if (!whole(era.from) || !whole(era.to)) return [...faults, { text: 'Give a year.' }];
  if (era.to > 0) faults.push({ text: 'Nothing can be dated after the last year.' });
  if (era.from >= era.to) faults.push({ text: 'The last year must come after the first.' });
  if (others.some((other) => other.id === era.id)) faults.push({ text: 'Another one has the same id, “{id}”.', values: { id: era.id } });
  for (const other of others) if (era.from < other.to && other.from < era.to) {
    faults.push({ text: 'It overlaps the era “{title}”.', values: { title: other.title } });
  }
  return faults;
}

export function faultsOfFact(pack: Pack, people: PackPeople, fact: PackFact, others: readonly PackFact[]): Fault[] {
  const faults: Fault[] = [];
  const say = (text: string, values?: Fault['values']) => { faults.push(values ? { text, values } : { text }); };
  const { kind } = fact;
  const { sheet } = people;
  const named = Boolean(fact.name?.trim());
  if (!fact.id?.trim()) say('Give it an id.');
  else if (others.some((one) => one.id === fact.id)) say('Another one has the same id, “{id}”.', { id: fact.id });
  if (!FACT_KINDS.includes(kind)) { say('Choose what kind of fact it is.'); return faults; }

  // Dates first: the other rules compare them.
  const dating = datingOf(fact);
  if (!datingsOf(kind).includes(dating) || (dating === 'range' ? !whole(fact.from) || !whole(fact.to) : dating === 'at' && !whole(fact.at))) {
    say('Give a year.');
    return faults;
  }
  const first = firstOf(fact), last = lastOf(fact);
  if (first !== undefined && last !== undefined) {
    if (last > 0) say('Nothing can be dated after the last year.');
    if (first > last) say('The last year must come after the first.');
    const acts = !['Text', 'Faith', 'Law', 'Custom', 'Figure', 'Never'].includes(kind);
    if (acts && sheet.appears !== undefined && first < -sheet.appears) {
      say('It is older than the people itself. Only what is told can be that old.');
    }
  }

  if ((kind === 'TownFounded' || kind === 'TownLost') && !named) say('Name the town.');
  if (factHas.told(kind) && !fact.text?.trim()) say('Write the text.');
  if (kind === 'Never' && !fact.what?.length) say('Choose what never happens.');
  if (kind === 'Never' && fact.with !== undefined) {
    if (fact.what?.length !== 1 || fact.what[0] !== 'Contact') say('Another people can only be named for “no contact” alone.');
    if (fact.with === sheet.id || !pack.peoples.some((one) => one.sheet.id === fact.with)) say('Choose another people.');
  }
  if (fact.loss !== undefined && !(fact.loss > 0 && fact.loss <= 0.9)) say('The loss goes from 1% to 90%.');
  if (kind === 'Prosperity' && !(fact.factor !== undefined && between(fact.factor, 0.25, 4))) say('The factor goes from 0.25 to 4.');
  if ((fact.x === undefined) !== (fact.z === undefined) || [fact.x, fact.z].some((one) => one !== undefined && !whole(one))) {
    say('An exact place needs both numbers, x and z.');
  }
  if (kind === 'Adoption' && sheet.succession !== 'Adoptive') say('Only a people whose rulers adopt their heir can have this.');

  if (person(kind)) {
    if (fact.rank !== undefined && !(whole(fact.rank) && fact.rank >= 1)) say('Ranks count from 1.');
    if (fact.age !== undefined && !(whole(fact.age) && between(fact.age, 16, 95))) say('The age goes from 16 to 95.');
    if (fact.dies !== undefined && !(whole(fact.dies) && fact.dies >= last! && fact.dies <= 0)) {
      say('They cannot die before the fact, nor after the last year.');
    }
    if (fact.fate && !pack.ending) say('A fate needs a pack whose world ends.');
    if (fact.fate && fact.fate !== 'Died' && fact.dies !== undefined) say('Give a year of death or a fate, not both.');
    if (kind === 'Figure' && !named && [fact.sex, fact.age, fact.dies, fact.fate, fact.office].some((one) => one !== undefined)) {
      say('Name the person before saying more about them.');
    }
  }
  if (kind === 'Ruler') faultsOfReign(fact, others, say);

  if (named && factHas.town(kind)) {
    const same = others.filter((one) => one.name === fact.name);
    const lost = same.find((one) => one.kind === 'TownLost' && one.at! <= last!);
    if (lost) say('“{town}” is lost by then (fact “{id}”).', { town: fact.name!, id: lost.id });
    else if (fact.name !== sheet.capital && !same.some((one) => one.kind === 'TownFounded' && one.at! <= first!)) {
      say('“{town}” is neither the capital nor a town founded by then.', { town: fact.name! });
    }
  }
  if (factHas.with(kind)) faultsOfForeign(pack, people, fact, others, say);
  return faults;
}

function faultsOfReign(fact: PackFact, others: readonly PackFact[], say: (text: string, values?: Fault['values']) => void): void {
  const first = firstOf(fact)!, last = lastOf(fact)!;
  for (const other of others) {
    if (other.kind !== 'Ruler') continue;
    const start = firstOf(other)!, end = lastOf(other)!;
    const meet = first <= end && start <= last;
    if (meet && ((fact.from !== undefined && other.from !== undefined)
      || (fact.name !== undefined && other.name !== undefined && fact.name !== other.name))) {
      say('It overlaps the reign of {name} (fact “{id}”).', { name: other.name ?? '?', id: other.id });
    }
    if (fact.rank !== undefined && other.rank !== undefined
      && ((first < start && fact.rank > other.rank) || (start < first && other.rank > fact.rank)
        || (first === start && fact.rank !== other.rank))) {
      say('Its rank does not follow that of fact “{id}”.', { id: other.id });
    }
  }
}

function faultsOfForeign(
  pack: Pack, people: PackPeople, fact: PackFact, own: readonly PackFact[], say: (text: string, values?: Fault['values']) => void,
): void {
  const enemy = pack.peoples.find((one) => one.sheet.id === fact.with);
  if (!enemy || enemy.sheet.id === people.sheet.id) { say('Choose another people.'); return; }
  const at = fact.at!;
  if (enemy.sheet.appears !== undefined && at < -enemy.sheet.appears) {
    say('{name} has not appeared yet.', { name: enemy.sheet.name });
    return;
  }
  const theirs = [...enemy.history.facts, ...enemy.adopted];
  if (fact.kind === 'Peace') {
    const war = (facts: readonly PackFact[], against: string) =>
      facts.some((one) => one.kind === 'War' && one.with === against && one.at! < at);
    if (!war(own, enemy.sheet.id) && !war(theirs, people.sheet.id)) say('It ends no written war between the two.');
    return;
  }
  for (const [side, facts, attacks, against] of [
    [people, own, true, enemy], [enemy, theirs, false, people],
  ] as const) {
    const rule = facts.find((one) => one.kind === 'Never'
      && (firstOf(one) ?? -Infinity) <= at && at <= (lastOf(one) ?? Infinity)
      && one.what?.some((what) => what === 'War' || (attacks && what === 'DeclareWar')
        || (what === 'Contact' && (one.with === undefined || one.with === against.sheet.id))));
    if (rule) say('The written history of {name} rules it out (fact “{id}”).', { name: side.sheet.name, id: rule.id });
  }
}

/** Towns a fact can name: the capital, then those founded, in order. */
export function townsOf({ sheet, history, adopted }: PackPeople): string[] {
  const all = [sheet.capital, ...[...history.facts, ...adopted].filter((one) => one.kind === 'TownFounded').map((one) => one.name)];
  return [...new Set(all.filter((one): one is string => Boolean(one)))];
}

/** Puts a new fact or era where its date belongs, leaving the order of the others alone. */
export function placed<T>(all: readonly T[], one: T, when: (item: T) => number): T[] {
  const place = all.findIndex((other) => when(other) > when(one));
  return place < 0 ? [...all, one] : [...all.slice(0, place), one, ...all.slice(place)];
}

// ---- The open pack, kept by this browser until the author opens another. ----

const KEY = 'historia-extera.pack';

export function savedPack(): Pack | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (isRecord(saved) && Array.isArray(saved.peoples) && Array.isArray(saved.lists)) return saved as unknown as Pack;
  } catch { /* A browser that keeps nothing still lets one write. */ }
  return undefined;
}

export function keepPack(pack: Pack | undefined): void {
  try {
    if (pack) localStorage.setItem(KEY, JSON.stringify(pack));
    else localStorage.removeItem(KEY);
  } catch { /* As above. */ }
}
