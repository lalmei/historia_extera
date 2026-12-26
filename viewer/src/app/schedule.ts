import { dateOf } from './adoption.ts';
import type { World } from './store.ts';
import type { Authored, AuthoredPeople, CasusBelli, Instruction, Temper } from './types.ts';

/**
 * The schedule of a pack, as a form edits it.
 *
 * The form works in years of the world on screen. The file counts back from the end, as a pack does.
 * The rules here are those the engine applies when it reads the pack (`AuthoredSchedule.cs`), so that a
 * mistake is seen before the file is saved. The engine still has the last word.
 */
export const KINDS = [
  'Contact', 'Tension', 'War', 'Truce', 'Alliance', 'Opinion', 'Values', 'RulerDies',
] as const;
export type Kind = (typeof KINDS)[number];

/** What a pack can say a war is over. A relic is not among them: nothing would say which. */
export const CAUSES = ['BorderDispute', 'Conquest', 'Revanche', 'DynasticClaim', 'ReligiousWar'] as const;
export const TEMPERS: readonly Temper[] = [
  'aggression', 'expansionism', 'piety', 'tradition', 'mercantile', 'learning',
];

export interface Entry {
  id: string;
  do: Kind;
  people: string;
  with?: string;
  fromYear: number;
  /** The same as `fromYear` for what happens in one year. */
  toYear: number;
  level?: number;
  over?: CasusBelli;
  values?: Partial<Record<Temper, number>>;
  text?: string;
  note?: string;
}

export interface FileEntry {
  id: string;
  do: Kind;
  people: string;
  with?: string;
  at?: number;
  from?: number;
  to?: number;
  level?: number;
  over?: CasusBelli;
  values?: Partial<Record<Temper, number>>;
  text?: string;
  note?: string;
}

/** What a kind is made of. */
export const has = {
  other: (kind: Kind) => kind !== 'Values' && kind !== 'RulerDies',
  /** Runs from one year to another. A war may also be given a single year. */
  lasting: (kind: Kind) => kind === 'Tension' || kind === 'Truce' || kind === 'Alliance',
  window: (kind: Kind) => kind === 'War' || has.lasting(kind),
  level: (kind: Kind) => kind === 'Tension' || kind === 'Opinion',
  cause: (kind: Kind) => kind === 'Tension' || kind === 'War',
  /** The two sides do not play the same part. */
  direction: (kind: Kind) => kind === 'War' || kind === 'Opinion',
};

/** The schedule a world was made with, less what was adopted: that is kept in files of its own. */
export function entriesOf(authored: Authored): Entry[] {
  return sorted(authored.schedule
    .filter((one): one is Instruction & { do: Kind } => !one.adopted && (KINDS as readonly string[]).includes(one.do))
    .map(({ id, do: kind, people, with: other, fromYear, toYear, level, over, values, text, note }) =>
      ({ id, do: kind, people, with: other, fromYear, toYear, level, over, values, text, note })));
}

export const sorted = (entries: readonly Entry[]): Entry[] =>
  [...entries].sort((a, b) => a.fromYear - b.fromYear || a.toYear - b.toYear || (a.id < b.id ? -1 : 1));

/** Leaves only what the kind reads, so changing one's mind about it leaves nothing behind. */
export function tidy(entry: Entry): Entry {
  const { id, do: kind, people, fromYear } = entry;
  const kept: Entry = { id, do: kind, people, fromYear, toYear: has.window(kind) ? entry.toYear : fromYear };
  if (has.other(kind) && entry.with) kept.with = entry.with;
  if (has.level(kind) && entry.level !== undefined) kept.level = entry.level;
  if (has.cause(kind) && entry.over) kept.over = entry.over;
  if (kind === 'Values' && entry.values) kept.values = entry.values;
  if (entry.text?.trim()) kept.text = entry.text.trim();
  if (entry.note?.trim()) kept.note = entry.note.trim();
  return kept;
}

/** An id of its own that says what it is, for an author who opens the file. */
export function freshId(entry: Entry, taken: readonly Entry[]): string {
  const base = [entry.do.toLowerCase(), entry.people, has.other(entry.do) ? entry.with : undefined]
    .filter(Boolean).join('-');
  let id = base;
  for (let n = 2; taken.some((one) => one.id === id); n++) id = `${base}-${n}`;
  return id;
}

export function scheduleFile(entries: readonly Entry[], endYear: number): FileEntry[] {
  return sorted(entries).map((entry) => {
    const { id, do: kind, people, with: other, fromYear, toYear, ...rest } = tidy(entry);
    const when = fromYear === toYear
      ? { at: dateOf(endYear, fromYear) }
      : { from: dateOf(endYear, fromYear), to: dateOf(endYear, toYear) };
    return { id, do: kind, people, ...(other ? { with: other } : {}), ...when, ...rest };
  });
}

/** What is wrong with an entry. `values` fill the sentence. */
export interface Fault {
  text: string;
  values?: Record<string, string | number>;
}

/** Everything wrong with one entry, given the others. Empty when the engine should take it. */
export function faultsOf(world: World, entry: Entry, all: readonly Entry[]): Fault[] {
  const { authored, meta } = world.export;
  const find = (id: string | undefined) => authored?.peoples.find((people) => people.id === id);
  const people = find(entry.people), other = has.other(entry.do) ? find(entry.with) : undefined;
  const faults: Fault[] = [];
  if (!people) faults.push({ text: 'Choose a people.' });
  if (has.other(entry.do) && (!other || other === people)) faults.push({ text: 'Choose another people.' });

  const { fromYear: from, toYear: to } = entry;
  if (!Number.isInteger(from) || !Number.isInteger(to)) return [...faults, { text: 'Give a year.' }];
  if (from < meta.startYear || to > meta.endYear) {
    faults.push({ text: 'The years go from {from} to {to}.', values: { from: meta.startYear, to: meta.endYear } });
  }
  if (from > to || (has.lasting(entry.do) && from === to)) faults.push({ text: 'The last year must come after the first.' });
  for (const side of [people, other]) {
    const founded = side && foundedIn(world, side);
    if (founded !== undefined && from < founded) {
      faults.push({ text: '{name} appears in {year}.', values: { name: side!.name, year: founded } });
    }
  }

  const { level } = entry;
  if (entry.do === 'Tension' && !(level !== undefined && level > 0 && level <= 1)) {
    faults.push({ text: 'Give a level above 0 and up to 1.' });
  }
  if (entry.do === 'Opinion' && !(level !== undefined && level >= -1 && level <= 1)) {
    faults.push({ text: 'Give an opinion from -1 to 1.' });
  }
  if (entry.do === 'Values') {
    const given = Object.values(entry.values ?? {});
    if (given.length === 0) faults.push({ text: 'Change at least one trait.' });
    else if (given.some((value) => !(value >= 0 && value <= 1))) faults.push({ text: 'Traits go from 0 to 1.' });
  }
  if (faults.length > 0 || !people || !other) return faults;

  const barred = barredBy(entry, people, other);
  if (barred) faults.push(barred);
  for (const one of all) if (one.id !== entry.id && clash(entry, one)) {
    faults.push({ text: 'It contradicts another entry: {name}, {from} to {to}.', values: { name: `do:${one.do}`, from: one.fromYear, to: one.toYear } });
  }
  return faults;
}

function foundedIn(world: World, people: AuthoredPeople): number | undefined {
  const realm = world.export.civilizations.find((one) => one.id === people.civilizationId);
  return realm?.foundedYear;
}

/** A fact of the written history that rules the entry out. */
function barredBy(entry: Entry, people: AuthoredPeople, other: AuthoredPeople): Fault | undefined {
  const rule = (side: AuthoredPeople, year: number, rules: (what: string, against?: string) => boolean) =>
    side.facts.find((fact) => fact.kind === 'Never'
      && (fact.fromYear === undefined || fact.fromYear <= year) && (fact.toYear === undefined || year <= fact.toYear)
      && fact.what.some((what) => rules(what, fact.with)));
  const says = (side: AuthoredPeople, id: string): Fault =>
    ({ text: 'The written history of {name} rules it out (fact “{id}”).', values: { name: side.name, id } });

  let free = false;
  let war: Fault | undefined;
  for (let year = entry.fromYear; year <= entry.toYear; year++) {
    for (const [side, against] of [[people, other], [other, people]] as const) {
      const apart = rule(side, year, (what, towards) => what === 'Contact' && (!towards || towards === against.id));
      if (apart) return says(side, apart.id);
    }
    const attack = rule(people, year, (what) => what === 'War' || what === 'DeclareWar');
    const defence = rule(other, year, (what) => what === 'War');
    if (attack) war = says(people, attack.id);
    else if (defence) war = says(other, defence.id);
    else free = true;
  }
  // A war needs one year in its window that nothing forbids.
  if (entry.do === 'War' && !free) return war;

  if (entry.do !== 'Truce' && entry.do !== 'Alliance') return undefined;
  for (const [side, enemy] of [[people, other], [other, people]] as const) {
    const written = side.facts.find((fact) => fact.kind === 'War' && fact.with === enemy.id
      && fact.fromYear !== undefined && fact.fromYear >= entry.fromYear && fact.fromYear <= entry.toYear);
    if (written) return says(side, written.id);
  }
  return undefined;
}

/** Peace and hostility asked of the same two peoples for the same years. */
function clash(one: Entry, two: Entry): boolean {
  if (!one.with || !two.with || !has.other(one.do) || !has.other(two.do)) return false;
  const same = (one.people === two.people && one.with === two.with) || (one.people === two.with && one.with === two.people);
  if (!same || one.fromYear > two.toYear || two.fromYear > one.toYear) return false;

  const peace = (entry: Entry) => entry.do === 'Truce' || entry.do === 'Alliance';
  if (peace(one) === peace(two)) return false;
  const [kept, hostile] = peace(one) ? [one, two] : [two, one];
  return (hostile.do === 'War' && hostile.fromYear >= kept.fromYear && hostile.toYear <= kept.toYear)
    || (hostile.do === 'Tension' && kept.do === 'Alliance');
}

// ---- The draft, kept by this browser for each world. ----

const keyOf = (world: World) => `historia-extera.schedule.${world.export.meta.seed}.${world.export.meta.configHash}`;

export function savedDraft(world: World): Entry[] | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyOf(world)) ?? 'null');
    if (Array.isArray(saved) && saved.every((one) => typeof one?.id === 'string' && KINDS.includes(one.do))) return saved;
  } catch { /* A browser that keeps nothing still lets one write. */ }
  return undefined;
}

export function keepDraft(world: World, entries: readonly Entry[] | undefined): void {
  try {
    if (entries) localStorage.setItem(keyOf(world), JSON.stringify(entries));
    else localStorage.removeItem(keyOf(world));
  } catch { /* As above. */ }
}
