import { useMemo } from 'react';
import { useTell } from '../components/Adoption';
import { NarratedEvent } from '../components/EventList';
import { OriginBadge } from '../components/OriginBadge';
import { EntityLink, PageTitle, Panel } from '../components/common';
import { between } from '../between';
import { usePageText } from '../i18n/pageText';
import { href } from '../router';
import { saveText } from '../saveText';
import type { World } from '../store';
import { sheetMarkdown, sheetSections, type SheetLine } from '../tensionSheet';
import type { AuthoredPeople, Civilization } from '../types';
import { writtenRealms } from '../adoption';

/** What passed between two peoples, for whoever runs the play. */
export function TensionSheet({
  world, one, other,
}: { world: World; one: Civilization; other: Civilization }) {
  const t = usePageText();
  const tell = useTell(world);
  const sheet = useMemo(() => between(world, one, other), [world, one, other]);
  const sections = useMemo(() => sheetSections(world, sheet, t), [world, sheet, t]);
  const save = () => saveText(
    `${one.name} - ${other.name}.md`.replace(/[\\/:*?"<>|]/g, '_'),
    sheetMarkdown(world, sheet, t, tell),
    'text/markdown',
  );

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t('Tension sheet')}
        title={`${one.name} – ${other.name}`}
        meta={
          <>
            <EntityLink world={world} id={one.id} />
            <EntityLink world={world} id={other.id} />
            <a href={href('/authored')} className="text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]">
              {t('All written peoples')}
            </a>
            <button type="button" onClick={save} className="he-btn-secondary ml-auto px-3 py-1.5 text-sm">
              {t('Save as Markdown')}
            </button>
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
        {sections.map((section) => (
          <Panel key={section.title}>
            {section.folded && section.lines.length > 0 ? (
              <details>
                <summary className="he-label cursor-pointer">{section.title} ({t.num(section.lines.length)})</summary>
                <Lines world={world} lines={section.lines} />
              </details>
            ) : (
              <>
                <h2 className="he-label">{section.title}</h2>
                {section.lines.length > 0
                  ? <Lines world={world} lines={section.lines} />
                  : <p className="mt-3 text-sm text-[var(--ink-faint)]">{section.empty}</p>}
              </>
            )}
          </Panel>
        ))}
      </div>
    </div>
  );
}

function Lines({ world, lines }: { world: World; lines: SheetLine[] }) {
  return (
    <ul className="mt-3 space-y-2 text-sm leading-relaxed">
      {lines.map(({ event, id, text, origin }, index) => (
        <li key={event?.id ?? `${id}/${index}`} className={event ? 'flex gap-3' : undefined}>
          {event && <span className="he-data w-10 shrink-0 text-right text-[var(--ink-faint)]">{event.year}</span>}
          <span className="min-w-0">
            {event && <NarratedEvent world={world} event={event} />}
            {id && <EntityLink world={world} id={id} />}
            {id && text && ' · '}
            {text}
            {origin && <> <OriginBadge origin={origin} /></>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Links to the sheets of every pair, or of the pairs one people is in. */
export function SheetLinks({ world, only }: { world: World; only?: AuthoredPeople }) {
  const t = usePageText();
  const all = writtenRealms(world);
  const pairs = all.flatMap((a, index) => all.slice(index + 1).map((b) => [a, b] as const))
    .filter(([a, b]) => !only || a.people.id === only.id || b.people.id === only.id);
  if (pairs.length === 0) return null;

  return (
    <Panel title="Tension sheets">
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {pairs.map(([a, b]) => (
          <li key={`${a.people.id}/${b.people.id}`}>
            <a
              href={href(`/authored/${encodeURIComponent(a.people.id)}/${encodeURIComponent(b.people.id)}`)}
              className="text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]"
            >
              {a.people.name} – {b.people.name}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-[var(--ink-faint)]">
        {t('Wars, grievances and open quarrels of each pair, for whoever runs the play.')}
      </p>
    </Panel>
  );
}
