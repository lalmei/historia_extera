import { figureOf, type World } from '../store.ts';
import { narrate } from '../narrate.ts';
import type { Artifact, EntityId, HistoryEvent, Sex, TomeSection } from '../types.ts';
import { capital, elide, frenchDesignation, frenchName, frenchPhrase, withArticle, type ArticleMark } from './french.ts';
import { getNarrationTemplates } from './narration.ts';
import { translationTree, type Language } from './translations.ts';
import { writtenWorld } from './world.ts';

/**
 * French for the passages the engine composes whole: the account of a holy site, the pages of a
 * book.
 *
 * They are read one sentence at a time. A sentence is either an event the chronicle holds, told
 * again from that event, or one of the engine's own sentences, listed under `prose.passage` in
 * `fr.json` with slots for what varies. Each slot is a kind of text (see `slotSource`) or the
 * name of a vocabulary, in `prose` or in `narrationData`. A sentence nobody listed stays in
 * English in its place rather than being dropped.
 */

type Table = Readonly<Record<string, string>>;

interface Sentence {
  source: RegExp;
  slots: string[];
  target: string;
}

interface Vocabulary {
  exact: Table;
  patterns: Sentence[];
}

interface Reading {
  sex?: Sex;
  world?: World;
  /** Whose chronicle the entries were copied from. */
  subject?: EntityId;
  /** Entries were written by this year, and a careless copy moves one by up to three. */
  until?: number;
}

const vocabularies = new Map<string, Vocabulary>();

function table(root: string, name: string): Table {
  const found = translationTree('fr', root)[name];
  return typeof found === 'object' && found !== null ? found as Table : {};
}

const has = (entries: Table, key: string) => Object.prototype.hasOwnProperty.call(entries, key);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `name2` and `name` are the same kind of slot, told apart. */
const kindOfSlot = (slot: string) => slot.replace(/\d+$/, '');

function slotSource(slot: string): string {
  const kind = kindOfSlot(slot);
  if (kind === 'year') return '-?\\d+';
  if (kind === 'n') return '[\\d,]+';
  if (kind === 'about') return '(?:[Aa]bout )?[\\d,]+';
  if (kind === 'dates') return '-?\\d+(?:(?:, and |, | and )-?\\d+)*';
  if (kind === 'name') return '(?:[^.:;,()]|\\([^()]*\\))+?';
  if (kind === 'he') return '[Hh]e|[Ss]he|[Hh]is|[Hh]er|[Hh]im';
  if (kind === 'designation') return '.+?';
  if (kind === 'dedication') return 'Built for .+?\\.';
  if (kind === 'posts' || kind === 'works') return '[^.:]+?';
  if (kind === 'spans') return '[^()]+';
  if (kind === 'names' || kind === 'offices' || kind === 'legs') return '[^.:;]+?';

  // Words from `narrationData` may also come from its patterns or its shared `text`.
  const own = table('prose', kind);
  const entries = { ...table('narrationData', kind), ...own };
  const keys = Object.keys(entries).filter((key) => !key.includes('{'));
  // The author of a people may call its rulers anything.
  const open = kind === 'office' || Object.keys(own).length < Object.keys(entries).length || keys.length < Object.keys(own).length;
  const words = keys.sort((a, b) => b.length - a.length).map(escape);
  return [...words, ...(open ? ['[^.;]+?'] : [])].join('|');
}

function compile(entries: Table, end: string): Sentence[] {
  return Object.entries(entries)
    .filter(([source]) => source.includes('{'))
    .map(([source, target]) => {
      const slots: string[] = [];
      const expression = source.split(/(\{\w+\})/).map((piece) => {
        const slot = /^\{(\w+)\}$/.exec(piece)?.[1];
        if (!slot) return escape(piece);
        slots.push(slot);
        return `(${slotSource(slot)})`;
      }).join('');
      return { source: new RegExp(`^${expression}${end}`), slots, target };
    });
}

function vocabulary(name: string): Vocabulary {
  let found = vocabularies.get(name);
  if (!found) {
    const exact = table('prose', name);
    found = { exact, patterns: compile(exact, name === 'passage' ? '(?= |$)' : '$') };
    vocabularies.set(name, found);
  }
  return found;
}

/** "A, B, and C" as the engine joins it. No name it writes contains "and". */
function items(text: string): string[] {
  return text.split(/, and |, | and /);
}

function joined(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} et ${words.at(-1)}`;
}

/** One slot in French: several words for a list, undefined for text no vocabulary knows. */
function slotWords(slot: string, text: string, reading: Reading): string[] | undefined {
  const kind = kindOfSlot(slot);
  if (kind === 'year' || kind === 'he') return [text];
  if (kind === 'n') return [text.replaceAll(',', '\u202f')];
  if (kind === 'about') return [text.replace(/^about /i, 'environ ').replaceAll(',', '\u202f')];
  if (kind === 'name') return [frenchName(text)];
  if (kind === 'dates') return items(text);
  if (kind === 'names') return items(text).map(frenchName);
  if (kind === 'designation') return [frenchDesignation(text)];
  if (kind === 'dedication') return [read(text, reading)];
  if (kind === 'works') return items(text).map((item) => withArticle('le', frenchName(item.replace(/^the /, ''))));
  if (kind === 'offices' || kind === 'legs' || kind === 'posts' || kind === 'spans') {
    const all = kind === 'spans' ? text.split('; ') : items(text);
    const words = all.map((item) => word(kind === 'spans' ? 'span' : kind, item, reading));
    return words.every((item) => item !== undefined) ? words : undefined;
  }
  const found = word(kind, text, reading) ?? (kind === 'office' ? text : undefined);
  return found === undefined ? undefined : [found];
}

function word(name: string, text: string, reading: Reading): string | undefined {
  const { exact, patterns } = vocabulary(name);
  if (has(exact, text)) return exact[text];
  for (const pattern of patterns) {
    const match = pattern.source.exec(text);
    const told = match && fill(pattern, match, reading);
    if (told) return told;
  }
  return frenchPhrase(name, text, reading.sex)?.replace(/\s*\{(?:le|de|au)\}$/, '').trimEnd();
}

/** `du`, `to` and `the` give a common noun its article first: "l’archonte", "du consul". */
function marked(mark: string, text: string): string {
  const preposition = { the: undefined, du: 'de', to: 'au' }[mark];
  if (!(mark === 'the' || preposition)) return withArticle(mark as ArticleMark, text);
  const noun = `${withArticle('de', text).startsWith('d’') ? 'l’' : 'le '}${text}`;
  return preposition ? withArticle(preposition as ArticleMark, noun) : noun;
}

/** A dedication carried on from "C’est une église": "élevée pour un dieu et dédiée à Otavi". */
function raised(site: string, dedication: string): string {
  if (!dedication.startsWith('Élevé ')) return `. ${dedication}`;
  const e = site.startsWith('une ') ? 'e' : '';
  return dedication
    .replace(/^Élevé /, `, élevé${e} `)
    .replace(/\. Dédié /, ` et dédié${e} `)
    .replace(/\. Élevé en l’honneur /, ', en l’honneur ');
}

function slotText(token: string, values: Readonly<Record<string, string[]>>, sex: Sex | undefined): string {
  const forms = token.split('|');
  if (forms.length === 2) return forms[sex === 'Female' ? 1 : 0];
  const [slot, mark] = token.split(':').reverse();
  if (mark === 'raised') return raised(joined(values.siteKind), joined(values[slot]));
  return joined(mark ? values[slot].map((item) => marked(mark, item)) : values[slot]);
}

function fill({ slots, target }: Sentence, match: RegExpExecArray, reading: Reading): string | undefined {
  const values: Record<string, string[]> = {};
  let { sex } = reading;
  for (const [index, slot] of slots.entries()) {
    const text = match[index + 1];
    if (kindOfSlot(slot) === 'he') sex = /^(?:she|her)$/i.test(text) ? 'Female' : 'Male';
    const words = slotWords(slot, text, { ...reading, sex });
    if (!words) return undefined;
    values[slot] = words;
  }
  return target.replace(/(\p{L}+ )?\{([^}]+)\}/gu, (_, before: string | undefined, token: string) => {
    const said = slotText(token, values, sex);
    return elide(before ?? '', said) + said;
  });
}

/** Passages with nothing to fill, by their first two words: there are hundreds. */
let fixed: Map<string, string[]> | undefined;
const opening = (text: string) => text.split(' ', 2).join(' ');

function fixedPassage(text: string): string | undefined {
  if (!fixed) {
    fixed = new Map();
    for (const key of Object.keys(vocabulary('passage').exact)) {
      if (key.includes('{')) continue;
      const known = fixed.get(opening(key));
      if (known) known.push(key);
      else fixed.set(opening(key), [key]);
    }
  }
  let longest: string | undefined;
  for (const key of fixed.get(opening(text)) ?? []) {
    const ends = text.length === key.length || text[key.length] === ' ';
    if (ends && text.startsWith(key) && key.length > (longest?.length ?? 0)) longest = key;
  }
  return longest;
}

const told = new WeakMap<World, Map<number, string[]>>();

/**
 * The sentences the engine may have written into a book for an event, always from the world's
 * point of view. All wordings of the kind count: a book can hold another than the chronicle does.
 */
function writtenEvent(world: World, event: HistoryEvent): string[] {
  const written = writtenWorld(world);
  let known = told.get(written);
  if (!known) told.set(written, known = new Map());
  let wordings = known.get(event.id);
  if (!wordings) {
    const { narration } = written.export;
    wordings = Object.keys(narration)
      .filter((key) => key.split('.', 1)[0] === event.kind && !key.endsWith('.self'))
      .map((key) => tellEvent(written, event, { [event.kind]: narration[key] }));
    known.set(event.id, wordings);
  }
  return wordings;
}

function tellEvent(world: World, event: HistoryEvent, templates: Record<string, string>): string {
  return narrate(event, templates, world.nameOf, undefined, (id) => figureOf(world, id)?.sex)
    .map((part) => (part.type === 'text' ? part.text : world.nameOf(part.id)))
    .join('');
}

function read(text: string, reading: Reading): string {
  const { world, subject, until = Infinity } = reading;
  const events = world && subject
    ? world.eventsFor(subject).filter((event) => event.year <= until)
    : [];
  const out: string[] = [];
  let rest = text;
  let year: number | undefined;

  while (rest) {
    const dated = /^(-?\d+): /.exec(rest);
    if (dated) {
      year = Number(dated[1]);
      out.push(`${year} :`);
      rest = rest.slice(dated[0].length);
    }

    let used = 0;
    let french: string | undefined;
    if (world && year !== undefined) {
      for (const event of events) {
        if (Math.abs(event.year - year) > 3) continue;
        for (const sentence of writtenEvent(world, event)) {
          const ends = rest.length === sentence.length || rest[sentence.length] === ' ';
          if (sentence.length <= used || !ends || !rest.startsWith(sentence)) continue;
          used = sentence.length;
          french = tellEvent(world, event, getNarrationTemplates(world.export.narration, 'fr'));
        }
      }
    }

    const { exact, patterns } = vocabulary('passage');
    const passage = french === undefined ? fixedPassage(rest) : undefined;
    if (passage) {
      used = passage.length;
      french = exact[passage];
    }
    if (french === undefined) {
      for (const pattern of patterns) {
        const match = pattern.source.exec(rest);
        french = match ? fill(pattern, match, reading) : undefined;
        if (match && french !== undefined) {
          used = match[0].length;
          break;
        }
      }
    }
    if (french === undefined) {
      const stop = /[.!?](?= )/.exec(rest);
      used = stop ? stop.index + 1 : rest.length;
      french = rest.slice(0, used);
    }

    out.push(capital(french));
    rest = rest.slice(used).trimStart();
  }

  return out.join(' ');
}

const cache = new WeakMap<World, Map<string, string>>();

/**
 * A passage from a holy site or a book, in the reader's language.
 *
 * `subject` is what the book is about, `figure` the person the wording agrees with when that is
 * somebody else, and `until` the last year the passage could have known.
 */
export function proseText(
  world: World,
  language: Language,
  text: string,
  about: { subject?: EntityId; figure?: EntityId; until?: number } = {},
): string {
  if (language !== 'fr') return text;
  let known = cache.get(world);
  if (!known) cache.set(world, known = new Map());
  const { subject, until } = about;
  const person = about.figure ?? subject;
  const key = `${subject ?? ''}|${person ?? ''}|${until ?? ''}|${text}`;
  let french = known.get(key);
  if (french === undefined) {
    const sex = person?.startsWith('fig:') ? figureOf(world, person)?.sex : undefined;
    known.set(key, french = read(text, { world, sex, subject, until }));
  }
  return french;
}

/** The heading over a section of a book: a fixed word, the name of a rite, a dated continuation. */
export function proseHeading(language: Language, heading: string): string {
  if (language !== 'fr') return heading;
  return word('heading', heading, {}) ?? word('rite', heading, {}) ?? heading;
}

/** One passage of a book, told as of the year it was entered. */
export function tomePassage(
  world: World,
  language: Language,
  artifact: Artifact,
  section: TomeSection,
): string {
  return proseText(world, language, section.text, {
    subject: artifact.tomeContents?.subjectId,
    figure: artifact.tomeContents?.kind === 'Dedication' ? artifact.tomeContents.contextId : undefined,
    until: section.year ?? artifact.createdYear,
  });
}
