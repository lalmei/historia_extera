import { capital, phrase, withArticle } from '../i18n/french.ts';
import { loreLabel } from '../i18n/lore.ts';
import { numberLocale, translateIn, type Language } from '../i18n/translations.ts';

type Values = Readonly<Record<string, string | number | undefined>>;

/**
 * The words of a text export in one language. The page has the same helpers in `i18n/pageText.tsx`, which Node cannot
 * read, so the few this needs are here.
 */
export interface Words {
  language: Language;
  /** A text of this export. */
  t: (key: string, values?: Values) => string;
  /** A label the pages share, by its English wording. */
  label: (english: string) => string;
  /** A text another part of the viewer already has. */
  from: (namespace: string, key: string, values?: Values) => string;
  /** `key.one` or `key.other`, with `{n}` written as a number. */
  count: (n: number, key: string, values?: Values) => string;
  num: (value: number) => string;
  percent: (share: number) => string;
  /** One of the engine's phrases, in the reader's language. */
  phrase: (field: string, value: string, sex?: string) => string;
  /** The same, standing on its own. */
  title: (field: string, value: string, sex?: string) => string;
  /** "of Kelm": French joins the two words when it must. */
  of: (name: string) => string;
  /** "A, B and C". */
  list: (items: readonly string[]) => string;
  years: (from: number, to: number | undefined) => string;
  /** A label and what it stands for, with the space French puts before a colon. */
  pair: (label: string, value: string) => string;
}

export function wordsIn(language: Language): Words {
  const french = language === 'fr';
  const locale = numberLocale(language) ?? 'en';
  const plural = new Intl.PluralRules(french ? 'fr' : 'en');
  const joined = new Intl.ListFormat(french ? 'fr' : 'en', { type: 'conjunction' });
  const t = (key: string, values?: Values) => translateIn(language, 'textExport', key, values);
  const num = (value: number) => Math.round(value).toLocaleString(locale);
  const say = (field: string, value: string, sex?: string) => phrase(language, field, value, sex);

  return {
    language,
    t,
    label: (english) => {
      const shared = translateIn(language, 'common', english);
      return (shared === english ? loreLabel(language, english) : shared).replace(/\s—\s/g, ', ');
    },
    from: (namespace, key, values) => translateIn(language, namespace, key, values),
    count: (n, key, values) => t(`${key}.${plural.select(n) === 'one' ? 'one' : 'other'}`, { ...values, n: num(n) }),
    num,
    percent: (share) => `${Math.round(share * 100)}${french ? '\u00a0' : ''}%`,
    phrase: say,
    title: (field, value, sex) => capital(say(field, value, sex)),
    of: (name) => (french ? withArticle('de', name) : `of ${name}`),
    list: (items) => joined.format(items),
    years: (from, to) => (to === undefined ? t('since', { year: from }) : from === to ? String(from) : t('span', { from, to })),
    pair: (label, value) => `${label}${french ? '\u00a0' : ''}: ${value}`,
  };
}
