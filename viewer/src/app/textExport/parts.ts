import type { LinkedPart } from '../i18n/translations.ts';
import type { Context } from './context.ts';
import { plainPart, words, type Block, type Page, type Section } from './markdown.ts';

/** The pieces every page of a realm is put together from. */

export const page = (ctx: Context, key: string, sections: (Section | undefined)[], intro?: string): Page => ({
  name: ctx.w.t(`file.${key}`),
  title: ctx.w.t(`page.${key}`),
  intro,
  sections: sections.filter((section): section is Section => section !== undefined && section.blocks.length > 0),
});

export const section = (ctx: Context, key: string, blocks: readonly (Block | undefined)[], values?: Record<string, string | number>): Section => ({
  title: ctx.w.t(`section.${key}`, values), blocks: blocks.filter((block): block is Block => block !== undefined),
});

/** The first of a list, and a last line that says how many there were when some are left out. */
export function capped<T>(ctx: Context, items: readonly T[], most: number, write: (item: T) => Block | Block[], key = 'more'): Block[] {
  const shown = items.slice(0, most).flatMap(write);
  return items.length > most ? [...shown, words(`*${ctx.w.t(key, { shown: ctx.w.num(most), all: ctx.w.num(items.length) })}*`)] : shown;
}

export const joined = (parts: readonly (string | undefined | false)[], by = '. ') => parts.filter(Boolean).join(by);

/** A sentence whose names lead to where they are told. */
export const linked = (ctx: Context, parts: readonly LinkedPart[]): string =>
  parts.map((part) => (part.type === 'text' ? plainPart(part.text) : ctx.name(part.id))).join('');
