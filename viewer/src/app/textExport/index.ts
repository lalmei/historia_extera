import { peopleOf } from '../origins.ts';
import type { Language } from '../i18n/translations.ts';
import { cultureOf, type World } from '../store.ts';
import type { Civilization, EntityId } from '../types.ts';
import { contextOf, MOST_PER_CENTURY, sortEvents, standsAtTheEnd, TRUTHS, type Context } from './context.ts';
import { FEW_BYTES, folderNames, gathered, line, pageCost, plain, slug, words, written, type Folder, type Page, type TextFile } from './markdown.ts';
import { books, chronology, daily, faith, legends, neighbours, people, places, summary, trade, writtenHistory, type Theme } from './realm.ts';
import { customs, papers, secrets, truths } from './stories.ts';
import { worldPages } from './world.ts';

export type { TextFile } from './markdown.ts';

/**
 * A world as text files, for a writer who opens only what they need: a folder for each realm, one for what belongs to
 * nobody, and a page at the root that explains both. Nothing in it is new: every line is read from the file of the world.
 */
export interface TextExportOptions {
  language: Language;
  /** Only this realm, beside the world's own folder. */
  realm?: EntityId;
}

export interface TextExportStep { done: number; total: number }

/**
 * Writes the export a piece at a time, so that a page can draw and answer between two. The files are what it returns.
 */
export function* textExportSteps(world: World, { language, realm }: TextExportOptions): Generator<TextExportStep, TextFile[]> {
  const ctx = contextOf(world, language);
  const realms = ctx.world.export.civilizations.filter(({ id }) => !realm || id === realm);
  const total = realms.length * 5 + 4;
  let done = 0;
  const step = () => ({ done: done++, total });

  yield step();
  for (const _ of sortEvents(ctx)) yield { done, total };
  yield step();

  const names = folderNames(realms, [ctx.w.t('file.world')]);
  const folders: Folder[] = [];
  for (const one of realms) {
    const pages: { page: Page; key: Theme }[] = [];
    const add = (key: Theme, page: Page | undefined) => { if (page?.sections.length) pages.push({ page: { ...page, ids: [`page:${one.id}/${key}`] }, key }); };
    add('written', writtenHistory(ctx, one));
    add('chronology', chronology(ctx, one));
    yield step();
    add('people', people(ctx, one));
    yield step();
    add('places', places(ctx, one));
    add('faith', faith(ctx, one));
    yield step();
    add('neighbours', neighbours(ctx, one));
    add('trade', trade(ctx, one));
    yield step();
    add('books', books(ctx, one));
    add('legends', legends(ctx, one));
    add('customs', customs(ctx, one));
    add('daily', daily(ctx, one));
    add('papers', papers(ctx, one));
    add('secrets', secrets(ctx, one));
    add('truths', truths(ctx, one));
    yield step();
    folders.push({ path: names.get(one.id)!, pages: bound(ctx, one, pages) });
  }
  folders.push({ path: ctx.w.t('file.world'), pages: worldPages(ctx) });
  yield step();
  folders.unshift({ path: '', pages: [readme(ctx, realms, names, folders.at(-1)!, realm !== undefined)] });

  const files: TextFile[] = [];
  for (const made of written(folders, {
    part: (title, index, count) => ctx.w.t('part', { title, index, count }),
    partYears: (title, from, to) => `${title}, ${ctx.w.t('span', { from, to })}`,
    other: (links) => ctx.w.pair(ctx.w.t('parts'), links),
  })) {
    files.push(...made);
    yield { done, total };
  }
  return files;
}

/** All of it at once, for a command that has nothing else to do. */
export function textExport(world: World, options: TextExportOptions): TextFile[] {
  const steps = textExportSteps(world, options);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

/** A realm nobody has much to say of keeps everything on one page, and its chronology beside it when that is long. */
function bound(ctx: Context, realm: Civilization, pages: readonly { page: Page; key: Theme }[]): Page[] {
  const themes = pages.filter(({ key }) => key !== 'chronology' && key !== 'truths');
  const small = themes.reduce((sum, { page }) => sum + pageCost(page), 0) <= FEW_BYTES || !standsAtTheEnd(ctx, realm) && pageCostOf(themes) <= FEW_BYTES * 2;
  const titled = (page: Page): Page => ({ ...page, title: `${plain(realm.name)}: ${page.title.charAt(0).toLocaleLowerCase(ctx.w.language)}${page.title.slice(1)}`.replace(': ', ctx.w.language === 'fr' ? '\u00a0: ' : ': ') });
  if (!small) return [summary(ctx, realm, pages), ...pages.map(({ page }) => page)].map(titled);
  // The answers stay in a file of their own, or they would stand beside the questions.
  const long = pages.filter(({ page, key }) => key === 'truths' || (key === 'chronology' && pageCost(page) > FEW_BYTES / 2));
  const rest = pages.filter((one) => !long.includes(one)).map(({ page }) => page);
  return [gathered(summary(ctx, realm, long), rest), ...long.map(({ page }) => page)].map(titled);
}

const pageCostOf = (pages: readonly { page: Page }[]) => pages.reduce((sum, { page }) => sum + pageCost(page), 0);

function readme(ctx: Context, realms: readonly Civilization[], names: ReadonlyMap<EntityId, string>, common: Folder, alone: boolean): Page {
  const { world, w } = ctx;
  const { meta, authored, civilizations, events, features } = world.export;
  const routine = events.filter(({ significance }) => significance === 'Routine').length;
  const title = authored?.name ?? world.export.world.name;
  const here = (path: string, name: string) => `[${name}](${path})`;
  return {
    name: 'README',
    title: title ? w.t('readmeTitle', { name: plain(title) }) : w.t('readmeUntitled'),
    sections: [
      { title: w.t('section.example'), blocks: [words(w.t(authored ? 'exampleAuthored' : 'example')), words(w.t('worldIs', {
        realms: w.count(civilizations.length, 'realms'), from: meta.startYear, to: meta.endYear, seed: meta.seed, version: meta.engineVersion,
      }))] },
      { title: w.t('section.folders'), blocks: [
        words(w.t('foldersAbout')),
        ...realms.map((realm) => {
          const culture = cultureOf(world, realm.cultureId), author = peopleOf(world, realm.id);
          return line(`${w.pair(`**${here(`${names.get(realm.id)}/${w.t('file.summary')}.md`, plain(realm.name))}** (${realm.id})`, [
            culture && culture.name !== realm.name && w.t('cultureIs', { name: plain(culture.name) }),
            standsAtTheEnd(ctx, realm) ? w.count(ctx.townsOf(realm.id).length, 'towns') : w.t('fell', { year: realm.endedYear }),
            standsAtTheEnd(ctx, realm) && w.t('peopleCount', { n: w.num(realm.population) }), author && w.t('hasAuthor'),
          ].filter(Boolean).join(', '))}`);
        }),
        ...(alone && civilizations.length > 1 ? [words(w.t('alone', { n: w.num(civilizations.length - 1) }))] : []),
        words(w.t('worldFolder')),
        ...common.pages.map((page) => line(here(`${common.path}/${page.name}.md`, page.title))),
      ] },
      { title: w.t('section.marks'), blocks: [
        words(w.t('marksAbout')),
        ...TRUTHS.map((truth) => line(w.pair(`**${w.t(`truth.${truth}`)}**`, w.t(`truthAbout.${truth}`)))),
        ...(authored ? [] : [words(w.t('noAuthor'))]),
        words(w.t('idsAbout')),
      ] },
      { title: w.t('section.leftOut'), blocks: [
        line(w.t('leftRoutine', { n: w.num(routine), all: w.num(events.length) })),
        line(w.t('leftCap', { n: MOST_PER_CENTURY })),
        line(w.t('leftLives')),
        ...(features?.rumours ? [] : [line(w.t('leftFeatures'))]),
      ] },
    ],
  };
}

/** A realm by its name, that of its culture or of its written people, or any of their ids. Case and accents do not count. */
export function findRealm(world: World, wanted: string): Civilization | undefined {
  const key = slug(wanted);
  const { civilizations } = world.export;
  const by = (test: (realm: Civilization) => boolean) => civilizations.find(test);
  return by(({ id }) => id === wanted)
    ?? by((realm) => peopleOf(world, realm.id)?.id === wanted)
    ?? (key ? by(({ name }) => slug(name) === key) ?? by((realm) => slug(peopleOf(world, realm.id)?.name ?? '') === key) : undefined)
    ?? by(({ cultureId }) => cultureId === wanted)
    ?? (key ? by((realm) => slug(cultureOf(world, realm.cultureId)?.name ?? '') === key) : undefined);
}

/** The name of the ZIP and of a folder that holds the export. */
export function exportName(world: World, { language, realm }: TextExportOptions): string {
  const name = slug(world.export.authored?.name ?? world.export.world.name ?? '') || 'world';
  const one = world.export.civilizations.find(({ id }) => id === realm);
  return [name, `seed-${world.export.meta.seed}`, one && (slug(one.name) || one.id.replace(':', '-')), language].filter(Boolean).join('-');
}
