import { Fragment, useMemo, type ReactNode } from 'react';
import { capital, phrase } from './french.ts';
import { useLanguage } from './LanguageProvider';
import { translateIn, type Language } from './translations.ts';

type Values = Readonly<Record<string, string | number | undefined>>;

/**
 * The words of a page in one language.
 *
 * Text is looked up in `common` by its English wording, so a page reads normally in the source.
 * Wording that needs two translations carries a note in brackets, and an English entry drops it.
 */
export interface PageText {
  (key: string, values?: Values): string;
  language: Language;
  /** A sentence with links inside it: each `{slot}` takes the node of that name. */
  rich: (key: string, nodes: Readonly<Record<string, ReactNode>>) => ReactNode;
  /** `{n}` counted: `one` or `other` is chosen by the language's own plural rule. */
  count: (n: number, one: string, other: string, values?: Values) => string;
  num: (value: number) => string;
  decimal: (value: number, digits?: number) => string;
  /** A share in [0, 1], as a whole percentage. */
  percent: (share: number) => string;
  /** An engine phrase standing on its own, so capitalized in French. See `french.ts`. */
  label: (field: string, value: string, sex?: string) => string;
  /** An engine phrase that continues a sentence. */
  phrase: (field: string, value: string, sex?: string) => string;
}

export function pageText(language: Language): PageText {
  const french = language === 'fr';
  const locale = french ? 'fr-FR' : undefined;
  const plural = new Intl.PluralRules(french ? 'fr' : 'en');
  const text = (key: string, values?: Values) => translateIn(language, 'common', key, values);
  const num = (value: number) => value.toLocaleString(locale);

  return Object.assign(text, {
    language,
    rich: (key: string, nodes: Readonly<Record<string, ReactNode>>) =>
      text(key).split(/\{(\w+)\}/).map((piece, index) => (
        <Fragment key={index}>{index % 2 === 0 ? piece : nodes[piece]}</Fragment>
      )),
    count: (n: number, one: string, other: string, values?: Values) =>
      text(plural.select(n) === 'one' ? one : other, { ...values, n: num(n) }),
    num,
    decimal: (value: number, digits = 2) => french
      ? value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
      : value.toFixed(digits),
    percent: (share: number) => `${Math.round(share * 100)}${french ? '\u00a0' : ''}%`,
    label: (field: string, value: string, sex?: string) => {
      const found = phrase(language, field, value, sex);
      return found === value ? value : capital(found);
    },
    phrase: (field: string, value: string, sex?: string) => phrase(language, field, value, sex),
  });
}

export function usePageText(): PageText {
  const { language } = useLanguage();
  return useMemo(() => pageText(language), [language]);
}
