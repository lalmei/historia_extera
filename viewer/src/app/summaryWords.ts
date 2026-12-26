import { loreLabel } from './i18n/lore.ts';
import { numberLocale, translateIn, translationsIn, type Language } from './i18n/translations.ts';
import { narrate, type NarrationPart } from './narrate.ts';
import { figureOf, type World } from './store.ts';
import type { EntityId, HistoryEvent } from './types.ts';

/** What a sentence of a summary sheet is about, in the slots an event has. */
export interface Slots {
  subject?: EntityId;
  object?: EntityId;
  location?: EntityId;
  data?: Record<string, string | number | undefined>;
}

/** The words of a summary sheet. Its sentences are templates of the chronicle's own grammar. */
export interface SheetWords {
  language: Language;
  /** One sentence of the `sheetText` catalogue. */
  say: (key: string, slots?: Slots) => NarrationPart[];
  /** A heading, a role or a short word of the `sheet` catalogue. */
  t: (key: string, values?: Record<string, string | number>) => string;
  num: (value: number) => string;
  percent: (share: number) => string;
  /** "1 year", "12 years": `unit` has its two forms in the `sheet` catalogue. */
  counted: (value: number, unit: string) => string;
  /** One of the engine's or the viewer's labels, to stand alone or to continue a sentence. */
  label: (value: string) => string;
  inside: (value: string) => string;
}

export function sheetWords(world: World, language: Language): SheetWords {
  const templates = translationsIn(language, 'sheetText');
  const plural = new Intl.PluralRules(language);
  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'sheet', key, values);
  const num = (value: number) => value.toLocaleString(numberLocale(language) ?? 'en');
  const label = (value: string) => loreLabel(language, value);

  return {
    language,
    t,
    num,
    label,
    inside: (value) => label(value).replace(/^\p{L}/u, (letter) => letter.toLowerCase()),
    percent: (share) => share.toLocaleString(numberLocale(language) ?? 'en', { style: 'percent', maximumFractionDigits: 0 }),
    counted: (value, unit) => t(`count.${unit}.${plural.select(value) === 'one' ? 'one' : 'other'}`, { n: num(value) }),
    say: (key, { data, ...slots } = {}) => {
      if (!templates[key]) throw new Error(`no sentence for ${key} in ${language}`);
      const told = Object.fromEntries(Object.entries(data ?? {})
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => [name, String(value)]));
      const event: HistoryEvent = { id: 0, year: 0, day: 0, kind: key, significance: 'Notable', ...slots, data: told };
      return narrate(event, templates, world.nameOf, undefined, (id) => figureOf(world, id)?.sex);
    },
  };
}

/** Several sentences or names as one run of text. */
export function joinParts(pieces: NarrationPart[][], between = ' '): NarrationPart[] {
  return pieces.filter((parts) => parts.length > 0)
    .flatMap((parts, index) => index === 0 ? parts : [{ type: 'text' as const, text: between }, ...parts]);
}
