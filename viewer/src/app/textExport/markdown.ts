import type { EntityId } from '../types.ts';

/** One file of the export: a path with `/` between folders, and its text. */
export interface TextFile {
  path: string;
  text: string;
}

/**
 * What a page is made of. A heading with an `id` is where that entity is told, so links lead to it. `holds` names the
 * entities a plain line tells of: links to them lead to the section they are in.
 */
export interface Block {
  text: string;
  /** 1 is the first level under the section's own title. */
  heading?: number;
  id?: EntityId;
  holds?: readonly EntityId[];
}

export interface Section {
  title: string;
  blocks: Block[];
  /** The years it covers, on a page cut by years. */
  years?: readonly [number, number];
}

export interface Page {
  /** The name of the file, without its ending. */
  name: string;
  title: string;
  /** What leads to the top of this page: a realm, or `pageId` of the page itself. */
  ids?: readonly string[];
  intro?: string;
  sections: Section[];
  /** Cut a long page between its sections alone, and name the files by their years. */
  cut?: 'years';
}

export interface Folder {
  path: string;
  pages: Page[];
}

/** Files are cut above this many bytes, counted roughly before the links are written. */
export const MOST_BYTES = 27_000;
/** A folder whose pages are shorter than this all together keeps them on its first page. */
export const FEW_BYTES = 10_000;

// Links are kept as marks until every page is cut, because only then is it known which file an entity is in.
const OPEN = '\uE000', NAME = '\uE001', CLOSE = '\uE002';
const MARK = /\uE000([^\uE001\uE002]*)(?:\uE001([^\uE002]*))?\uE002/g;

/** A name that leads to where it is told, or the plain name when it is told nowhere. */
export const link = (id: EntityId, name: string): string => `${OPEN}${id}${NAME}${name}${CLOSE}`;
/** An id that leads to where it is told, or the plain id. */
export const ref = (id: EntityId): string => `${OPEN}${id}${CLOSE}`;

/** Free text as one line that Markdown shows as it was written. */
export function plain(text: string): string {
  return text.replace(/[\uE000-\uE002]/g, '').replace(/\s—\s/g, ', ').replace(/[\\`*_[\]<>|]/g, '\\$&').replace(/\s*\n\s*/g, ' ').trim().replace(/^([#+-]|\d+[.)])(?=\s)/, '\\$1');
}

/** A piece from inside a sentence: the same, with the spaces at its ends kept. */
export const plainPart = (text: string): string => `${/^\s/.test(text) ? ' ' : ''}${plain(text)}${/\S\s$/.test(text) ? ' ' : ''}`;

export const line = (text: string, ...holds: EntityId[]): Block => ({ text: `- ${text}`, holds });
export const words = (text: string): Block => ({ text });
export const entry = (id: EntityId, name: string): Block => ({ text: name, heading: 1, id });

const encoder = new TextEncoder();
export const bytesOf = (text: string): number => encoder.encode(text).length;

const cost = ({ text, heading }: Block): number =>
  bytesOf(text.replace(MARK, (_, id: string, name?: string) => `[${name ?? id}](${'x'.repeat(30)})`)) + (heading ? 16 : 2);

// ---- Names of files ----

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;

/** A name that every system takes as a file name, or an empty text when nothing of it is left. */
export function slug(name: string): string {
  const short = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replaceAll('œ', 'oe').replaceAll('æ', 'ae').replaceAll('ø', 'o').replaceAll('ł', 'l').replaceAll('ß', 'ss').replaceAll('þ', 'th').replaceAll('ð', 'd')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '');
  return RESERVED.test(short) ? `${short}-1` : short;
}

/** One folder name per entity. Two that would share a name both carry their id, so neither depends on the order. */
export function folderNames(entities: readonly { id: EntityId; name: string }[], taken: readonly string[]): Map<EntityId, string> {
  const slugs = entities.map(({ name }) => slug(name));
  const uses = new Map<string, number>(taken.map((name) => [name, 1]));
  for (const one of slugs) uses.set(one, (uses.get(one) ?? 0) + 1);
  const names = new Map<EntityId, string>();
  const used = new Set(taken);
  entities.forEach(({ id }, index) => {
    const id_ = id.replace(':', '-');
    let name = !slugs[index] ? id_ : uses.get(slugs[index])! > 1 ? `${slugs[index]}-${id_}` : slugs[index];
    while (used.has(name)) name = `${name}-${id_}`;
    used.add(name);
    names.set(id, name);
  });
  return names;
}

/** The address Markdown readers give a heading: lower case, no punctuation, hyphens for spaces. */
export function headingAnchor(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replaceAll(' ', '-');
}

const headingText = ({ text, id }: Block): string => (id ? `${text} (${id})` : text);

// ---- Cutting pages into files ----

interface Draft {
  path: string;
  title: string;
  intro?: string;
  ids?: readonly string[];
  sections: Section[];
  folder: Folder;
  /** All the files of the same page, when it was cut. */
  parts?: Draft[];
}

export interface CutWords {
  part: (title: string, index: number, count: number) => string;
  partYears: (title: string, from: number, to: number) => string;
  other: (links: string) => string;
}

/** A small folder on one page: each page becomes a section, one level down. */
export function gathered(first: Page, rest: readonly Page[]): Page {
  return {
    ...first,
    sections: [
      ...first.sections,
      ...rest.map((page): Section => ({
        title: page.title,
        blocks: [
          ...(page.intro ? [words(page.intro)] : []),
          ...page.sections.flatMap((section) => [
            { text: section.title, heading: 1 },
            ...section.blocks.map((block) => (block.heading ? { ...block, heading: block.heading + 1 } : block)),
          ]),
        ],
      })),
    ],
  };
}

export const pageCost = (page: Page): number =>
  page.sections.reduce((sum, section) => sum + section.title.length + section.blocks.reduce((all, block) => all + cost(block), 0), 0);

function drafts(folder: Folder, page: Page, say: CutWords): Draft[] {
  const parts: Section[][] = [[]];
  let size = 0;
  const next = () => { parts.push([]); size = 0; };

  for (const section of page.sections) {
    const all = section.blocks.reduce((sum, block) => sum + cost(block), 0);
    if (size > 0 && size + all > MOST_BYTES && (page.cut === 'years' || all < MOST_BYTES / 2)) next();
    if (page.cut === 'years' || size + all <= MOST_BYTES) {
      parts.at(-1)!.push(section);
      size += all;
      continue;
    }

    // Too long for one file: cut before an entry, or before any line when it has none.
    const byEntry = section.blocks.some((block) => block.id);
    let open: Section = { ...section, blocks: [] };
    parts.at(-1)!.push(open);
    for (const unit of units(section.blocks, byEntry)) {
      const own = unit.reduce((sum, block) => sum + cost(block), 0);
      if (size > 0 && size + own > MOST_BYTES) {
        if (open.blocks.length === 0) parts.at(-1)!.pop();
        next();
        open = { ...section, blocks: [] };
        parts.at(-1)!.push(open);
      }
      open.blocks.push(...unit);
      size += own;
    }
  }

  const cut = parts.length > 1;
  const made = parts.map((sections, index): Draft => {
    const from = sections[0]?.years?.[0], to = sections.at(-1)?.years?.[1];
    const byYears = page.cut === 'years' && from !== undefined && to !== undefined;
    return {
      folder,
      path: `${folder.path ? `${folder.path}/` : ''}${page.name}${!cut ? '' : byYears ? `-${from}-${to}` : index === 0 ? '' : `-${index + 1}`}.md`,
      title: !cut ? page.title : byYears ? say.partYears(page.title, from, to) : say.part(page.title, index + 1, parts.length),
      intro: page.intro,
      ids: index === 0 ? page.ids : undefined,
      sections,
    };
  });
  if (cut) for (const draft of made) draft.parts = made;
  return made;
}

function units(blocks: readonly Block[], byEntry: boolean): Block[][] {
  const found: Block[][] = [];
  for (const block of blocks) {
    if (found.length === 0 || !byEntry || block.id) found.push([block]);
    else found.at(-1)!.push(block);
  }
  return found;
}

// ---- Writing ----

interface Place { path: string; anchor?: string; own: boolean }
type Places = ReadonlyMap<EntityId, readonly Place[]>;

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

function relative(from: string, to: string): string {
  if (folderOf(from) === folderOf(to)) return to.slice(folderOf(to).length);
  return `${folderOf(from) ? '../' : ''}${to}`;
}

/** Two folders may both tell of a war: a page prefers the one beside it. */
function resolve(text: string, from: string, places: Places): string {
  return text.replace(MARK, (_, id: string, name?: string) => {
    const known = places.get(id);
    const place = known?.find((one) => folderOf(one.path) === folderOf(from)) ?? known?.[0];
    // A list that names somebody is no place to lead to from the page it is on.
    const target = place && (place.own || place.path !== from) && `${place.path === from ? '' : relative(from, place.path)}${place.anchor ? `#${place.anchor}` : ''}`;
    return target ? `[${name ?? id}](${target})` : name ?? id;
  });
}

const isItem = (text: string) => /^ *- /.test(text);

function render(draft: Draft, places: Places, say: CutWords, first: Draft): string {
  const out = [`# ${draft.title}`];
  if (draft.path !== first.path) out.push(`[${first.title}](${relative(draft.path, first.path)})`);
  if (draft.parts) {
    out.push(say.other(draft.parts.map((part) => (part === draft ? part.title : `[${part.title}](${relative(draft.path, part.path)})`)).join(' · ')));
  }
  if (draft.intro) out.push(draft.intro);
  for (const section of draft.sections) {
    out.push(`## ${section.title}`);
    for (const block of section.blocks) {
      if (block.heading) out.push(`${'#'.repeat(2 + block.heading)} ${headingText(block)}`);
      else if (isItem(block.text) && isItem(out.at(-1)!.split('\n').at(-1)!)) out[out.length - 1] += `\n${block.text}`;
      else out.push(block.text);
    }
  }
  return `${resolve(out.join('\n\n'), draft.path, places)}\n`;
}

/** Turns folders of pages into files, one folder at a time so that a page can breathe between two. */
export function* written(folders: readonly Folder[], say: CutWords): Generator<TextFile[]> {
  const all = folders.map((folder) => folder.pages.flatMap((page) => drafts(folder, page, say)));
  const places = new Map<EntityId, Place[]>();
  const put = (id: EntityId, path: string, anchor: string | undefined, own: boolean) => {
    const known = places.get(id);
    // A heading of its own is a better place than a section that only names it.
    if (!known) places.set(id, [{ path, anchor, own }]);
    else if (own) known.unshift({ path, anchor, own });
    else known.push({ path, anchor, own });
  };
  // Files are read backwards because each heading goes before what is known, and the first folder should win.
  for (const draft of all.flat().reverse()) {
    for (const id of draft.ids ?? []) put(id, draft.path, undefined, false);
    for (const section of draft.sections) {
      let under = headingAnchor(section.title);
      for (const block of section.blocks) {
        if (block.id) put(block.id, draft.path, headingAnchor(headingText(block)), true);
        else if (block.heading) under = headingAnchor(block.text);
        for (const id of block.holds ?? []) put(id, draft.path, under, false);
      }
    }
  }
  for (const made of all) {
    yield made.map((draft) => ({ path: draft.path, text: render(draft, places, say, made[0]) }));
  }
}
