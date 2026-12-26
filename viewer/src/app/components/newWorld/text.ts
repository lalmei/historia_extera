import { useLanguage } from '../../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../../i18n/translations.ts';

type Values = Readonly<Record<string, string | number | undefined>>;

/** The words of the screen that makes a world. */
export function useCreationText() {
  const { language } = useLanguage();
  return {
    language,
    tr: (key: string, values?: Values) => translateIn(language, 'creation', key, values),
    feature: (name: string, part: 'label' | 'description' | 'example' | 'where') =>
      translateIn(language, 'generator', `features.${name}.${part}`),
    count: (value: number, digits = 0) => value.toLocaleString(numberLocale(language), { maximumFractionDigits: digits }),
  };
}
