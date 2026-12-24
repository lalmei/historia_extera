import { translateIn } from '../i18n/translations.ts';

export function evolutionText(language: string) {
  return (key: string, values?: Record<string, string | number>) =>
    translateIn(language, 'evolution', key, values);
}
