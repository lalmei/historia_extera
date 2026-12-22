import { useEffect, useState } from 'react';
import { IconSearch } from '../components/icons';
import { MIN_SCHEMA_VERSION } from '../compat';
import { generateHref, SiteShell } from '../components/SiteChrome';
import { SCHEMA_VERSION } from '../types';
import { WorldList } from './WorldList';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';

/**
 * Catalog of generated exports: pick one to read, rerun, or throw away.
 *
 * Shown as the viewer home under `astro dev` when no `?world=` is selected.
 * A built viewer has no catalog endpoint, so this page does not ship.
 */
export function WorldsLibrary() {
  const [query, setQuery] = useState('');
  const { language, t } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', key, values);

  useEffect(() => {
    const previous = document.title;
    document.title = `${tr('title')} — Historia Extera`;
    return () => {
      document.title = previous;
    };
  }, [language]);

  return (
    <SiteShell active="worlds">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="he-headline">{tr('title')}</h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">{tr('description')}</p>
        </div>
        <a href={generateHref()} className="he-btn-primary px-4 py-2.5 text-sm font-semibold">
          + {tr('generate')}
        </a>
      </div>

      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <label className="relative w-full sm:w-80">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-faint)]" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('nav.search')}
            aria-label={t('nav.search')}
            className="w-full py-2 pr-3 pl-9"
          />
        </label>
        <details className="max-w-lg text-sm text-[var(--ink-soft)]">
          <summary className="cursor-pointer py-1 hover:text-[var(--primary)] sm:py-2 sm:text-right">
            {tr('versions', { min: MIN_SCHEMA_VERSION, max: SCHEMA_VERSION })}
          </summary>
          <p className="py-2">{tr('compatibility', { min: MIN_SCHEMA_VERSION, max: SCHEMA_VERSION })}</p>
        </details>
      </div>

      <WorldList query={query} />
    </SiteShell>
  );
}
