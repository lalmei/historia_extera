import { capital, elide, frenchArticle, frenchName, isFeminineName, phrase, type ArticleMark } from '../i18n/french.ts';
import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId, Sex } from '../types.ts';

export type PaperKind = 'Letter' | 'Treaty' | 'Trial' | 'Notice' | 'Travel' | 'Will' | 'Report' | 'Petition' | 'Account';
export const PAPER_KINDS: PaperKind[] = ['Letter', 'Treaty', 'Trial', 'Notice', 'Travel', 'Will', 'Report', 'Petition', 'Account'];

/** One paper. The words of its passages are in the `papers` part of the language files, by these names. */
export interface Paper {
  kind: PaperKind;
  /** The situation it was written in: `Report.Lost`. */
  case: string;
  year: number;
  /** Of that season, or of the year where the place has none. From 1. */
  day: number;
  season?: string;
  /** How its author counts the years, and which one it is. */
  dating: string;
  datingCount: number;
  authorId: EntityId;
  toId?: EntityId;
  placeId: EntityId;
  realmId?: EntityId;
  lines: string[];
  names: Record<string, EntityId>;
  numbers?: Record<string, number>;
  words?: Record<string, string>;
  eventIds: number[];
  /** What its author leaves out, bends or could not know. */
  bend: string;
  /** The place in the list of the paper on the other side of the same matter. */
  answersTo?: number;
  keeper: 'House' | 'Family' | 'Town' | 'Ruin';
  keptAt: EntityId;
  keptBy?: EntityId;
  damage?: string;
  damageEventId?: number;
  goods?: { good: string; count: number; price: number }[];
}

/** What the engine writes of this feature. Mirrors ExportPapers.cs. */
export interface ExportPapers {
  /** Absent where there is none. */
  all?: Paper[];
}

/** What the sentences need to know of a world. */
export interface PaperWorld {
  nameOf(id: EntityId): string;
  sexOf(id: EntityId): Sex | undefined;
}

/** One passage of the finished text. `slot` is the part it plays: `open`, `cause`, `close`. */
export interface PaperLine {
  key: string;
  slot: string;
  parts: LinkedPart[];
}

export interface PaperText {
  title: string;
  /** Place, day and year, as the author writes them, with the plain year beside. */
  dated: LinkedPart[];
  lines: PaperLine[];
  /** Who signed or sealed it. Empty where that part is lost, or where nobody would. */
  signed: LinkedPart[][];
  /** What the one who copied it wrote underneath. */
  note?: string;
}

/** The vocabulary of `narrationData` each word of the engine is looked up in. */
const VOCABULARY: Readonly<Record<string, string>> = {
  claim: 'heresy', water: 'fire', part: 'fire', metal: 'mines', worth: 'coinWorth', reading: 'reading',
  cause: 'cause', death: 'cause', way: 'cause', office: 'title', next: 'title',
};

const TOKEN = /\{(cap:)?(?:(le|de|a):)?(\w+)(?::(\w+))?\}|\{(\w+)\|([^|}]*)\|([^}]*)\}/g;

/** Names of a paper that are only there for the date or the small talk, not what it is about. */
const PASSING = new Set(['by', 'child', 'mourned', 'rival']);

const words = (language: Language, key: string, values?: Record<string, string | number>) =>
  translateIn(language, 'papers', key, values);

function ordinal(language: Language, n: number, feminine: boolean): string {
  if (language === 'fr') return n === 1 ? (feminine ? '1re' : '1er') : `${n}e`;
  const last = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10;
  return `${n}${['th', 'st', 'nd', 'rd'][last] ?? 'th'}`;
}

const plain = (language: Language, n: number) => n.toLocaleString(language === 'fr' ? 'fr-FR' : 'en');

/** "Master of the Masons" by its first word, so that a woman is "maîtresse des maçons" in French. */
function titleOf(language: Language, title: string, sex: Sex | undefined): string {
  const said = phrase(language, 'title', title, sex);
  if (language !== 'fr' || sex !== 'Female') return said;
  const head = /^high priest$/i.test(title) ? title : title.split(' ', 1)[0];
  const entry = words('fr', `office.${head}`);
  const [masculine, feminine] = entry.split('|');
  return feminine && said.startsWith(masculine) ? feminine + said.slice(masculine.length) : said;
}

class Sentence {
  readonly parts: LinkedPart[] = [];
  private capitalNext = false;
  private readonly language: Language;
  private readonly world: PaperWorld;

  constructor(language: Language, world: PaperWorld) {
    this.language = language;
    this.world = world;
  }

  raise(): void {
    this.capitalNext = true;
  }

  text(text: string): void {
    if (!text) return;
    const said = this.capitalNext ? capital(text) : text;
    this.capitalNext = false;
    const last = this.parts.at(-1);
    if (last?.type === 'text') last.text += said;
    else this.parts.push({ type: 'text', text: said });
  }

  private cutShort(said: string): void {
    const last = this.parts.at(-1);
    if (this.language === 'fr' && last?.type === 'text') last.text = elide(last.text, said);
  }

  /** A phrase with the French article joined to it, or "the" before an English one that takes it. */
  phrase(text: string, mark: string | undefined): void {
    if (!mark) {
      this.cutShort(text);
      this.text(text);
    }
    else if (this.language === 'fr') {
      const { prefix, drop } = frenchArticle(mark === 'a' ? 'au' : mark as ArticleMark, text);
      this.text(prefix + text.slice(drop));
    } else this.text(mark === 'le' && !/^the /i.test(text) ? `the ${text}` : text);
  }

  entity(id: EntityId, mark: string | undefined): void {
    const name = this.world.nameOf(id);
    if (mark && this.language === 'fr') {
      const { prefix, drop } = frenchArticle(mark === 'a' ? 'au' : mark as ArticleMark, name);
      this.text(prefix);
      // "Le premier gardien" loses its article to the "du" before it, and a link always shows the whole name.
      if (drop) return this.text(name.slice(drop));
    } else if (this.language === 'fr') this.cutShort(name);
    else if (mark === 'le' && !/^the /i.test(name)) this.text('the ');
    this.capitalNext = false;
    this.parts.push({ type: 'entity', id });
  }

  /** Somebody with the title they bore, or the council that answers for a town. `call` is how one speaks to them. */
  full(id: EntityId, title: string | undefined, mark: string | undefined, call: boolean): void {
    if (id.startsWith('set:')) {
      const [before, after] = words(this.language, 'number.council', { name: '\n' }).split('\n');
      this.phrase(before, mark);
      this.entity(id, undefined);
      return this.text(after);
    }
    const sex = this.world.sexOf(id);
    const said = title && titleOf(this.language, title, sex);
    if (!said) return this.entity(id, mark);
    if (/ of |'s |Prince/.test(title)) {
      this.entity(id, mark);
      return this.text(`, ${said}`);
    }
    if (this.language !== 'fr') this.text(`${title} `);
    else if (call) this.text(`${said} `);
    else {
      const vowel = /^[aeéèêiou]/i.test(said);
      const the = vowel ? 'l’' : sex === 'Female' ? 'la ' : 'le ';
      const joined = the === 'le ' && mark === 'de' ? 'du ' : the === 'le ' && mark === 'a' ? 'au '
        : mark === 'de' ? `de ${the}` : mark === 'a' ? `à ${the}` : the;
      this.text(`${joined}${said} `);
    }
    this.entity(id, undefined);
  }
}

/** What a sentence may name besides what the paper itself holds. */
interface More {
  names?: Record<string, EntityId | undefined>;
  numbers?: Record<string, number>;
  texts?: Record<string, string>;
}

/**
 * One sentence with its names, numbers and French articles filled in.
 *
 * `{who}` is a link and `{de:who}` joins the article to it. `{whoFull}` adds the title, `{toCall}` is how one speaks to
 * them, `{who|venu|venue}` agrees with them, and `{n:years}`, `{n:after}`, `{n:ord}` and `{n:people}` count.
 */
function sentence(language: Language, world: PaperWorld, paper: Paper, template: string, more: More = {}): LinkedPart[] {
  const names: Record<string, EntityId | undefined> = { place: paper.placeId, ...paper.names, ...more.names };
  const numbers: Record<string, number | undefined> = { ...paper.numbers, ...more.numbers };
  const said: Record<string, string | undefined> = paper.words ?? {};
  const out = new Sentence(language, world);
  const feminine = (id: EntityId) => (/^(fig|set):/.test(id) ? id.startsWith('set:') || world.sexOf(id) === 'Female' : isFeminineName(world.nameOf(id)));

  let end = 0;
  for (const token of template.matchAll(TOKEN)) {
    out.text(template.slice(end, token.index));
    end = token.index + token[0].length;
    const [whole, cap, mark, slot, as, who, his, hers] = token;
    if (who) {
      const id = names[who];
      out.text(id && feminine(id) ? hers : his);
      continue;
    }
    if (cap) out.raise();
    const titled = /^(\w+)(Full|Call)$/.exec(slot);
    const titledId = titled && names[titled[1]];
    if (titledId) {
      out.full(titledId, said[`${titled[1]}Title`], mark, titled[2] === 'Call');
      continue;
    }
    const id = names[slot];
    if (id) {
      out.entity(id, mark);
      continue;
    }
    const n = numbers[slot];
    if (n !== undefined) {
      if (as === 'ord' || as === 'ordf') out.text(ordinal(language, n, as === 'ordf'));
      else if (as) out.text(words(language, `number.${as}${n === 0 && as !== 'people' ? '0' : n === 1 ? '1' : 'N'}`, { n: plain(language, n) }));
      // Years stand as they are, and everything else is grouped: 1,204 dead.
      else out.text(slot === 'copied' || slot === 'until' || slot === 'year' ? String(n) : plain(language, n));
      continue;
    }
    if (more.texts?.[slot] !== undefined) out.text(more.texts[slot]);
    else if (slot === 'casus') out.text(words(language, `casus.${said.casus}`));
    else if (slot === 'plague' && said.plague) out.phrase(language === 'fr' ? frenchName(said.plague) : said.plague, mark);
    else if (said[slot] !== undefined) {
      const sex = VOCABULARY[slot] === 'title' ? world.sexOf(paper.authorId) : undefined;
      out.phrase(VOCABULARY[slot] === 'title' ? titleOf(language, said[slot], sex) : phrase(language, VOCABULARY[slot], said[slot]), mark);
    } else out.text(whole);
  }
  out.text(template.slice(end));
  return out.parts;
}

export function plainParts(parts: LinkedPart[], world: PaperWorld): string {
  return parts.map((part) => (part.type === 'text' ? part.text : world.nameOf(part.id))).join('');
}

export function paperTitle(language: Language, world: PaperWorld, paper: Paper): string {
  return plainParts(sentence(language, world, paper, `{cap:x}${words(language, `title.${paper.case}`)}`, { texts: { x: '' } }), world);
}

/** The part of a passage in its text: the third word of `Letter.Grief.fact.Young`, the first of `open.report.Rider`. */
const slotOf = (key: string) => {
  const steps = key.split('.');
  return steps.length > 3 ? steps[2] : steps[0];
};

/** Takes out the words between two points of a passage, given from 0 to 1, and writes `mark` there. */
function cut(parts: LinkedPart[], from: number, to: number, mark: string): LinkedPart[] {
  const pieces = parts.flatMap((part): LinkedPart[] => (part.type === 'text'
    ? (part.text.match(/\s*\S+\s*/g) ?? []).map((text) => ({ type: 'text', text })) : [part]));
  const first = Math.max(1, Math.floor(pieces.length * from)), last = Math.max(first + 1, Math.floor(pieces.length * to));
  const kept: LinkedPart[] = [
    ...pieces.slice(0, first), { type: 'text', text: ` ${mark}${last < pieces.length ? ' ' : ''}` }, ...pieces.slice(last),
  ];
  return kept.reduce<LinkedPart[]>((all, part) => {
    const before = all.at(-1);
    if (part.type === 'text' && before?.type === 'text') before.text = (before.text + part.text).replace(/ {2,}/g, ' ');
    else all.push(part.type === 'text' ? { ...part } : part);
    return all;
  }, []);
}

/** How it ends, by what sort of paper it is and who had it written. */
function signature(paper: Paper): string[] {
  const { authorId, case: name, kind, lines, words: said } = paper;
  if (kind === 'Travel' || kind === 'Account') return [];
  if (kind === 'Trial') return ['Clerk'];
  if (kind === 'Petition') return ['Town'];
  if (kind === 'Notice') return [authorId.startsWith('set:') ? 'TownSeal' : said?.authorTitle ? 'Seal' : 'Hand'];
  if (name === 'Letter.Plot') return ['None'];
  if (kind === 'Treaty' || ['Letter.Defiance', 'Letter.Defied', 'Letter.Break', 'Letter.Answer'].includes(name)) return ['Seal'];
  return [lines.includes('close.close.Hand') ? 'Mark' : 'Hand'];
}

/** A paper as it can be read today, with what fire, water and hands have done to it. */
export function paperText(language: Language, world: PaperWorld, paper: Paper): PaperText {
  const say = (key: string, more?: More) => sentence(language, world, paper, words(language, key), more);
  let lines = paper.lines.map((key): PaperLine => ({ key, slot: slotOf(key), parts: say(`lines.${key}`) }));
  const { toId } = paper;
  let signed = signature(paper).map((how) => say(`sign.${how}`, { numbers: { count: 7 + ((paper.year * 13) % 29) } }));
  if (paper.kind === 'Treaty' && toId) {
    // The second seal is that of the other side, under its own title.
    const other: Paper = { ...paper, words: { ...paper.words, authorTitle: paper.words?.toTitle ?? '' } };
    signed.push(sentence(language, world, other, words(language, 'sign.Seal'), { names: { author: toId } }));
  }

  const at = Math.min(paper.numbers?.cut ?? 1, lines.length - 1);
  const spoil = (index: number, from: number, to: number, mark: string) => {
    lines = lines.map((line, i) => (i === index ? { ...line, parts: cut(line.parts, from, to, mark) } : line));
  };
  if (paper.damage === 'Burnt') {
    lines = lines.slice(0, -1);
    spoil(lines.length - 1, 0.55, 1, words(language, 'lost.Burnt'));
    signed = [];
  } else if (paper.damage === 'Torn') spoil(at, 0.5, 0.75, '[…]');
  else if (paper.damage === 'Damp') spoil(at, 0.3, 0.55, words(language, 'lost.Damp'));

  return {
    title: paperTitle(language, world, paper),
    dated: dated(language, world, paper),
    lines,
    signed,
    note: paper.damage?.startsWith('Copied') ? words(language, `note.${paper.damage.slice(6)}`) : undefined,
  };
}

function dated(language: Language, world: PaperWorld, paper: Paper): LinkedPart[] {
  const when = plainParts(sentence(language, world, paper, words(language, paper.season ? 'ui.seasonDay' : 'ui.yearDay'), {
    numbers: { day: paper.day }, texts: { season: paper.season ? words(language, `season.${paper.season}`) : '' },
  }), world);
  const dating = words(language, `dating.${paper.dating}`);
  return sentence(language, world, paper, `{place}, ${words(language, 'ui.dated').replace('{dating}', dating)}`, {
    numbers: { count: paper.datingCount, year: paper.year }, texts: { when },
  });
}

/** What its author leaves out, bends, or could not know. */
export function bendLine(language: Language, world: PaperWorld, paper: Paper): LinkedPart[] {
  return sentence(language, world, paper, words(language, `bend.${paper.bend}`));
}

/** Where it is in the last year. */
export function keptLine(language: Language, world: PaperWorld, paper: Paper): LinkedPart[] {
  return sentence(language, world, paper, words(language, `keeper.${paper.keeper}`), { names: { at: paper.keptAt, by: paper.keptBy } });
}

/** What state it is in. */
export function stateLine(language: Language, world: PaperWorld, paper: Paper): LinkedPart[] {
  const name = paper.damage?.replace(/\d$/, '') ?? 'Whole';
  return sentence(language, world, paper, words(language, `state.${name}`));
}

export function goodRows(language: Language, paper: Paper): { name: string; count: string; got: string; paid: string }[] {
  return (paper.goods ?? []).map(({ good, count, price }) => ({
    name: words(language, `good.${good}`),
    count: count ? plain(language, count) : '',
    got: price > 0 ? plain(language, price) : '',
    paid: price < 0 ? plain(language, -price) : '',
  }));
}

/** The whole paper as plain text, with the chronicle's word on it below. For the clipboard and for a text export. */
export function paperPlainText(language: Language, world: PaperWorld, paper: Paper): string {
  const text = paperText(language, world, paper);
  const say = (parts: LinkedPart[]) => plainParts(parts, world);
  const numbered = paper.kind === 'Treaty';
  const body = text.lines.flatMap((line, i) => {
    const said = numbered && i > 0 && line.slot !== 'close' ? `${i}. ${say(line.parts)}` : say(line.parts);
    if (paper.kind !== 'Account' || i !== 0) return [said];
    return [said, goodRows(language, paper).map((row) => `- ${row.name}${row.count && ` × ${row.count}`} : ${row.got ? `+${row.got}` : `-${row.paid}`}`
      .replace(' :', language === 'fr' ? ' :' : ':')).join('\n')];
  });
  return [
    text.title, say(text.dated), ...body, text.signed.map(say).join('\n'), text.note ? `(${text.note})` : '',
    `${words(language, 'ui.kept')}${language === 'fr' ? ' ' : ''}: ${say(keptLine(language, world, paper))} ${say(stateLine(language, world, paper))}`,
    `${words(language, 'ui.bend')}${language === 'fr' ? ' ' : ''}: ${say(bendLine(language, world, paper))}`,
  ].filter(Boolean).join('\n\n');
}

/** Whether a paper is by, to or about somebody or something. */
export function isPaperAbout(paper: Paper, id: EntityId): boolean {
  return paper.placeId === id || paper.keptAt === id || paper.realmId === id
    || Object.entries(paper.names).some(([slot, name]) => name === id && !PASSING.has(slot));
}

/** The papers of a world about one thing, with the address of each. */
export function papersAbout(papers: ExportPapers | undefined, id: EntityId): { paper: Paper; index: number }[] {
  return (papers?.all ?? []).flatMap((paper, index) => (isPaperAbout(paper, id) ? [{ paper, index }] : []));
}
