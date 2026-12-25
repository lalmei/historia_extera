import { useMemo, useState } from 'react';
import { Badge, EntityLink, PageTitle, Panel } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import {
  isAbout, isForgotten, LEGEND_KINDS, plainLine, presentTelling, taleLine,
  type Legend, type LegendKind, type TaleSlot, type TaleWorld, type Telling,
} from '../features/legends.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import type { Language, LinkedPart } from '../i18n/translations.ts';
import { translateIn } from '../i18n/translations.ts';
import { href } from '../router';
import { figureOf, type World } from '../store';
import type { EntityId, Settlement } from '../types';

const BODY: TaleSlot[] = ['opening', 'core', 'reason', 'said', 'marvel', 'custom'];
const PAGE = 24;

function useWords() {
  const { language } = useLanguage();
  return { language, t: (key: string, values?: Record<string, string | number>) => translateIn(language, 'folklore', `page.${key}`, values) };
}

const tellers = (world: World): TaleWorld => ({
  nameOf: world.nameOf,
  sexOf: (id) => figureOf(world, id)?.sex,
  isEmpty: (town) => (world.byId.get(town) as Settlement | undefined)?.abandonedYear !== undefined,
});

function Line({ world, parts }: { world: World; parts: LinkedPart[] }) {
  return parts.map((part, index) => (part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />));
}

function Lines({ world, legend, telling, slots }: { world: World; legend: Legend; telling: Telling; slots: TaleSlot[] }) {
  const { language } = useLanguage();
  const known = tellers(world);
  return slots.map((slot) => {
    const parts = taleLine(language, known, legend, telling, slot);
    return parts.length > 0 && <span key={slot}><Line world={world} parts={parts} />{' '}</span>;
  });
}

/** What another town changed, and only that. */
function changed(telling: Telling, from: Telling | undefined): TaleSlot[] {
  if (!from) return ['reason', 'said', 'marvel', 'custom'];
  return (['reason', 'said', 'marvel', 'custom'] as const).filter((slot) =>
    telling[slot] !== from[slot] || (slot === 'reason' && telling.foeId !== from.foeId));
}

/** One legend as it is told now, the fact under it, and how the tale went from town to town. */
function Tale({ world, legend }: { world: World; legend: Legend }) {
  const { language, t } = useWords();
  const known = tellers(world);
  const now = presentTelling(legend, known);
  const { events } = world.export;
  const facts = (legend.eventIds ?? []).flatMap((id) => events[id] ?? []);

  return (
    <article className="space-y-2">
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-lg font-medium">{plainLine(taleLine(language, known, legend, now, 'title'), known)}</h3>
        <Badge tone="accent">{t('badge')}</Badge>
        {isForgotten(legend, known) && <Badge tone="muted">{t('forgotten')}</Badge>}
        <span className="text-xs text-[var(--ink-faint)]">{t('told', { year: legend.tellings[0].year })}</span>
      </header>
      <p className="max-w-prose leading-relaxed"><Lines world={world} legend={legend} telling={now} slots={BODY} /></p>
      <div className="border-l-2 border-[var(--rule)] pl-3 text-sm text-[var(--ink-soft)]">
        <span className="text-xs text-[var(--ink-faint)]">{t('fact')}</span>
        {facts.length === 0 && <p>{t('noFact')}</p>}
        {facts.map((event) => (
          <p key={event.id}><span className="tabular-nums">{event.year}</span> · <NarratedEvent world={world} event={event} /></p>
        ))}
      </div>
      {legend.tellings.length > 1 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-[var(--ink-soft)]">{t('others', { n: legend.tellings.length })}</summary>
          <ul className="mt-2 space-y-2">
            {legend.tellings.map((one, index) => (
              <li key={one.tellerId}>
                <span className="font-medium"><EntityLink world={world} id={one.tellerId} />, {one.year}</span>{' '}
                <Lines world={world} legend={legend} telling={one} slots={changed(one, legend.tellings[index - 1])} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function Tales({ world, legends, first }: { world: World; legends: Legend[]; first: number }) {
  const { t } = useWords();
  const [shown, setShown] = useState(first);
  const left = legends.length - shown;
  return (
    <>
      <div className="space-y-6">
        {legends.slice(0, shown).map((legend) => (
          <Tale key={`${legend.kind}/${legend.fact}/${legend.subjectId}/${legend.aboutYear}`} world={world} legend={legend} />
        ))}
      </div>
      {left > 0 && (
        <button type="button" className="he-btn-secondary mt-4" onClick={() => setShown(shown + PAGE)}>
          {t('more', { n: Math.min(left, PAGE) })}
        </button>
      )}
    </>
  );
}

/** A legend's whole text, for the search. */
function textOf(legend: Legend, language: Language, known: TaleWorld): string {
  return legend.tellings
    .flatMap((one) => (['title', ...BODY] as TaleSlot[]).map((slot) => plainLine(taleLine(language, known, legend, one, slot), known)))
    .join(' ').toLocaleLowerCase();
}

/** Every legend of the world. */
export function LegendsPage({ world }: { world: World }) {
  const { language, t } = useWords();
  const made = world.export.features?.legends;
  const [kind, setKind] = useState<LegendKind | null>(null);
  const [search, setSearch] = useState('');
  const texts = useMemo(() => {
    const known = tellers(world);
    return (made?.all ?? []).map((legend) => ({ legend, text: textOf(legend, language, known) }));
  }, [world, made, language]);
  const wanted = search.trim().toLocaleLowerCase();
  const found = texts.filter(({ legend, text }) => (!kind || legend.kind === kind) && text.includes(wanted)).map(({ legend }) => legend);
  const count = (one: LegendKind | null) => (one ? texts.filter(({ legend }) => legend.kind === one).length : texts.length);

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={t('badge')} title={t('title')}
        meta={<span className="text-[var(--ink-soft)]">{t(made ? 'intro' : 'without', { year: world.export.meta.endYear })}</span>} />
      {made && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[null, ...LEGEND_KINDS].filter((one) => count(one) > 0).map((one) => (
              <button key={one ?? 'all'} type="button" aria-pressed={kind === one} onClick={() => setKind(one)}
                className={`rounded border px-2 py-1 text-sm ${kind === one
                  ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                  : 'border-[var(--rule)] text-[var(--ink-soft)]'}`}>
                {one ? translateIn(language, 'folklore', `kind.${one}`) : t('all')} ({count(one)})
              </button>
            ))}
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')}
              aria-label={t('search')} className="min-w-48 rounded border border-[var(--rule)] bg-transparent px-2 py-1 text-sm" />
          </div>
          {found.length > 0
            ? <Tales key={`${kind}/${wanted}`} world={world} legends={found} first={PAGE} />
            : <p className="text-sm text-[var(--ink-soft)]">{t('none')}</p>}
        </>
      )}
    </div>
  );
}

function LegendPanel({ world, title, legends }: { world: World; title: string; legends: Legend[] }) {
  const { t } = useWords();
  if (legends.length === 0) return null;
  return (
    <Panel title={`${title} (${legends.length})`}
      actions={<a href={href('/legends')} className="text-xs text-[var(--primary)] hover:underline">{t('title')}</a>}>
      <Tales world={world} legends={legends} first={2} />
    </Panel>
  );
}

/** The legends that speak of somebody or something, on its own page. */
export function LegendsAbout({ world, id }: { world: World; id: EntityId }) {
  const { t } = useWords();
  const legends = (world.export.features?.legends?.all ?? []).filter((one) => isAbout(one, id));
  return <LegendPanel key={id} world={world} title={t('about')} legends={legends} />;
}

/** The legends of other places that a town tells. */
export function LegendsToldHere({ world, id }: { world: World; id: EntityId }) {
  const { t } = useWords();
  const legends = (world.export.features?.legends?.all ?? [])
    .filter((one) => !isAbout(one, id) && one.tellings.some((telling) => telling.tellerId === id));
  return <LegendPanel key={id} world={world} title={t('here')} legends={legends} />;
}

/** On the page of a book of legend: what became of the tale it holds. */
export function LegendOfBook({ world, id }: { world: World; id: EntityId }) {
  const { t } = useWords();
  const legends = (world.export.features?.legends?.all ?? []).filter((one) => one.tellings.some((telling) => telling.bookId === id));
  return <LegendPanel key={id} world={world} title={t('bookOf')} legends={legends} />;
}
