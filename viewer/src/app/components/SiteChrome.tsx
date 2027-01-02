import { availableLanguages, translateIn } from '../i18n/translations.ts';
import type React from 'react';
import { IconHelp } from './icons';
import { useLanguage } from '../i18n/LanguageProvider';
import { LanguageSelector } from '../i18n/LanguageSelector';

/** Matches `WorldExporter.EngineVersion` — the number the footer is for. */
export const ENGINE_VERSION = '0.14.0';

const SOURCE = import.meta.env.HISTORIA_SITE_SOURCE || 'https://github.com/lalmei/historia_extera';
const DOCS = `${SOURCE}/blob/main/docs/guide/viewer.md`;
const CLI = `${SOURCE}/blob/main/docs/guide/cli.md`;
const SUPPORT = 'https://github.com/lalmei/historia_extera/issues';

export function worldsHref(): string {
  return import.meta.env.BASE_URL;
}

export function generateHref(): string {
  return `${import.meta.env.BASE_URL}new/`;
}

export function SiteShell({
  active,
  children,
}: {
  active: 'worlds' | 'reading';
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteNav active={active} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-10 md:py-10">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function SiteNav({ active }: { active: 'worlds' | 'reading' }) {
  const { language, failed, t } = useLanguage();
  return (
    <header className="shrink-0 border-b border-[var(--rule)]">
      <div className="flex min-h-12 w-full flex-wrap items-center gap-x-3 px-3 sm:min-h-14 sm:gap-x-8 md:px-6">
        <a href={worldsHref()} className="shrink-0 text-[15px] font-medium tracking-tight">
          Historia Extera
        </a>

        <nav
          className="flex items-stretch gap-6 self-stretch text-sm"
          aria-label={translateIn(language, 'inline', 'Main navigation')}
        >
          <NavLink href={worldsHref()} active={active === 'worlds'}>
            {t('nav.worlds')}
          </NavLink>
          {active === 'reading' && (
            <span aria-current="page" className="hidden items-center border-b-2 border-[var(--primary)] font-medium sm:inline-flex">
              {t('nav.reading')}
            </span>
          )}
        </nav>

        <div className="ml-auto flex items-center sm:gap-2">
          <LanguageSelector />
          <a
            href={DOCS}
            title={t('common.documentation')}
            aria-label={t('common.documentation')}
            className="hidden h-9 w-9 items-center justify-center rounded text-[var(--ink-soft)] hover:text-[var(--primary)] min-[370px]:inline-flex"
          >
            <IconHelp className="h-4 w-4" />
          </a>
        </div>
      </div>
      {failed && (
        <p role="alert" className="border-t border-[var(--rule)] px-3 py-2 text-sm text-[var(--error)] md:px-6">
          {t('language.failed', { language: availableLanguages().find(({ code }) => code === failed)?.nativeName })}
        </p>
      )}
    </header>
  );
}

function NavLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex items-center border-b-2 px-0.5 transition-colors ${
        active
          ? 'border-[var(--primary)] font-medium text-[var(--ink)]'
          : 'border-transparent text-[var(--ink-soft)] hover:text-[var(--primary)]'
      }`}
    >
      {children}
    </a>
  );
}

export function SiteFooter({ fluid = false }: { fluid?: boolean }) {
  const { language, t } = useLanguage();
  return (
    <footer className="mt-auto shrink-0 border-t border-[var(--rule)] bg-[var(--surface-container-low)]">
      <div
        className={`mx-auto flex flex-wrap items-center justify-between gap-1 px-3 py-2 text-xs sm:gap-3 sm:py-3 sm:text-sm text-[var(--ink-soft)] ${
          fluid ? 'max-w-none md:px-6' : 'max-w-6xl md:px-10'
        }`}
      >
        <span className={fluid ? 'hidden md:inline' : undefined}>{t('footer.engine')} v{ENGINE_VERSION}</span>
        <nav
          className="flex flex-wrap gap-x-3 gap-y-1 sm:gap-x-5"
          aria-label={translateIn(language, 'inline', "Useful links")}
        >
          <a href={DOCS} className="transition-colors hover:text-[var(--primary)]">
            {t('common.documentation')}
          </a>
          <a href={CLI} className="transition-colors hover:text-[var(--primary)]">
            {t('footer.api')}
          </a>
          <a href={SUPPORT} className="transition-colors hover:text-[var(--primary)]">
            {t('footer.support')}
          </a>
          <a href={SOURCE} className="transition-colors hover:text-[var(--primary)]">
            {t('footer.source')}
          </a>
        </nav>
      </div>
    </footer>
  );
}
