import { useMemo, useState } from 'react';
import { EntityLink, PageTitle } from '../components/common';
import { TruthBadge } from '../components/TruthBadge';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { NarrationPart } from '../narrate';
import { href } from '../router';
import type { World } from '../store';
import { hasSummary, shownTruth, summaryMarkdown, summarySheet, type SummarySheet, type SummarySection } from '../summarySheet';
import type { EntityId } from '../types';

const LINK = 'text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';

/** The way to a sheet from the page of a realm, a town or a person. Nothing on the others. */
export function SummaryLink({ id }: { id: EntityId | undefined }) {
  const { language } = useLanguage();
  if (!id || !hasSummary(id)) return null;
  return <a href={href(`/summary/${id}`)} className={LINK}>{translateIn(language, 'sheet', 'link')}</a>;
}

/** The essentials on one page, to read, print or take away as text. */
export function SummaryPage({ world, id }: { world: World; id: EntityId }) {
  const { language } = useLanguage();
  const sheet = useMemo(() => summarySheet(world, id, language), [world, id, language]);
  return sheet ? <Page world={world} sheet={sheet} /> : null;
}

function Page({ world, sheet }: { world: World; sheet: SummarySheet }) {
  const { language } = useLanguage();
  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'sheet', key, values);
  const text = useMemo(() => summaryMarkdown(world, sheet, language), [world, sheet, language]);
  const [copied, setCopied] = useState<'copied' | 'failed'>();
  const truth = shownTruth(world, sheet);
  const { endYear } = world.export.meta;

  const copy = () => {
    copyText(text).then((done) => {
      setCopied(done ? 'copied' : 'failed');
      setTimeout(() => setCopied(undefined), 2500);
    });
  };

  return (
    <article className="he-sheet mx-auto max-w-3xl">
      <PageTitle
        eyebrow={t('from', { kind: sheet.kind, world: world.export.world.name, year: endYear })}
        title={sheet.title}
        meta={
          <>
            {truth && <TruthBadge truth={truth} />}
            <span className="he-sheet-tools flex flex-1 flex-wrap items-center gap-2">
              <a href={href(`/${sheet.id}`)} className={LINK}>{t('back')}</a>
              <button type="button" onClick={() => window.print()} className="he-btn-secondary ml-auto px-3 py-1.5 text-sm">
                {t('print')}
              </button>
              <button type="button" onClick={copy} className="he-btn-secondary px-3 py-1.5 text-sm">
                <span aria-live="polite">{t(copied ?? 'copy')}</span>
              </button>
            </span>
          </>
        }
      />
      <p className="mb-6 leading-relaxed"><Told world={world} parts={sheet.lead} /></p>
      {sheet.sections.map((section) => (
        <section key={section.key} className="mb-6">
          <h2 className="he-label mb-2 border-b border-[var(--rule)] pb-1">{section.title}</h2>
          {section.key === 'hooks' && <p className="mb-2 text-xs text-[var(--ink-faint)]">{t('hooksNote', { year: endYear })}</p>}
          <Lines world={world} section={section} />
        </section>
      ))}
    </article>
  );
}

function Lines({ world, section }: { world: World; section: SummarySection }) {
  return (
    <ul className="space-y-1.5 text-sm leading-relaxed">
      {section.lines.map(({ year, role, parts, truth }, index) => (
        <li key={index} className="flex gap-3">
          {year !== undefined && <span className="he-data w-12 shrink-0 text-[var(--ink-soft)]">{year}</span>}
          {role && <span className="w-40 shrink-0 text-[var(--ink-faint)]">{role}</span>}
          <span className="min-w-0 flex-1"><Told world={world} parts={parts} /></span>
          {truth && <span className="shrink-0"><TruthBadge truth={truth} /></span>}
        </li>
      ))}
    </ul>
  );
}

function Told({ world, parts }: { world: World; parts: NarrationPart[] }) {
  return parts.map((part, index) => part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />);
}

/** The clipboard is only open to pages served securely, and the viewer may be read off a disk. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}
