import { useMemo, useState, type ReactNode } from 'react';
import { EntityLink, PageTitle, Panel } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import { TruthBadge } from '../components/TruthBadge';
import {
  bendLine, goodRows, isPaperAbout, keptLine, PAPER_KINDS, paperPlainText, paperText, paperTitle, stateLine,
  type Paper, type PaperKind, type PaperLine, type PaperText, type PaperWorld,
} from '../features/papers.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn, type LinkedPart } from '../i18n/translations.ts';
import { href } from '../router';
import { figureOf, type World } from '../store';
import type { EntityId } from '../types';
import { copyText } from './SummarySheet';

const PAGE = 40;
const LINK = 'text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';
const FIELD = 'rounded border border-[var(--rule)] bg-transparent px-2 py-1 text-sm';

function useWords() {
  const { language } = useLanguage();
  return { language, t: (key: string, values?: Record<string, string | number>) => translateIn(language, 'papers', key, values) };
}

const readers = (world: World): PaperWorld => ({ nameOf: world.nameOf, sexOf: (id) => figureOf(world, id)?.sex });

function Line({ world, parts }: { world: World; parts: LinkedPart[] }) {
  return parts.map((part, index) => (part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />));
}

/** One paper in a list: what it is, and the way to it. */
function Row({ world, paper, index }: { world: World; paper: Paper; index: number }) {
  const { language, t } = useWords();
  return (
    <li className="flex gap-3 py-1.5 text-sm">
      <span className="he-data w-12 shrink-0 text-[var(--ink-soft)]">{paper.year}</span>
      <span className="min-w-0 flex-1">
        <a href={href(`/papers/${index}`)} className={LINK}>{paperTitle(language, readers(world), paper)}</a>
      </span>
      <span className="shrink-0 text-[var(--ink-faint)]">{t(`one.${paper.kind}`)}</span>
    </li>
  );
}

/** Every paper of the world. */
export function PapersPage({ world }: { world: World }) {
  const { language, t } = useWords();
  const all = world.export.features?.papers?.all;
  const { startYear, endYear } = world.export.meta;
  const [kind, setKind] = useState<PaperKind | null>(null);
  const [realm, setRealm] = useState('');
  const [century, setCentury] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const texts = useMemo(() => {
    const known = readers(world);
    return (all ?? []).map((paper, index) => ({ paper, index, text: paperPlainText(language, known, paper).toLocaleLowerCase() }));
  }, [world, all, language]);

  const realms = [...new Set(texts.flatMap(({ paper }) => paper.realmId ?? []))].sort((a, b) => world.nameOf(a).localeCompare(world.nameOf(b)));
  const centuryOf = (paper: Paper) => String(Math.floor((paper.year - startYear) / 100));
  const centuries = [...new Set(texts.map(({ paper }) => centuryOf(paper)))];
  const wanted = search.trim().toLocaleLowerCase();
  const within = texts.filter(({ paper, text }) => (!realm || isPaperAbout(paper, realm as EntityId))
    && (!century || centuryOf(paper) === century) && text.includes(wanted));
  const found = within.filter(({ paper }) => !kind || paper.kind === kind);
  const count = (one: PaperKind | null) => within.filter(({ paper }) => !one || paper.kind === one).length;

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={t('ui.aboutTitle')} title={t('ui.title')}
        meta={<><TruthBadge truth="generated" /><span className="text-[var(--ink-soft)]">{t(texts.length > 0 ? 'ui.intro' : 'ui.none')}</span></>} />
      {texts.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[null, ...PAPER_KINDS].filter((one) => one === kind || count(one) > 0).map((one) => (
              <button key={one ?? 'all'} type="button" aria-pressed={kind === one} onClick={() => setKind(one)}
                className={`rounded border px-2 py-1 text-sm ${kind === one
                  ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                  : 'border-[var(--rule)] text-[var(--ink-soft)]'}`}>
                {t(one ? `kind.${one}` : 'ui.all')} ({count(one)})
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={realm} onChange={(event) => setRealm(event.target.value)} aria-label={t('ui.realm')} className={FIELD}>
              <option value="">{t('ui.allRealms')}</option>
              {realms.map((id) => <option key={id} value={id}>{world.nameOf(id)}</option>)}
            </select>
            <select value={century} onChange={(event) => setCentury(event.target.value)} aria-label={t('ui.time')} className={FIELD}>
              <option value="">{t('ui.allTimes')}</option>
              {centuries.map((one) => (
                <option key={one} value={one}>
                  {t('ui.years', { from: startYear + (Number(one) * 100), to: Math.min(endYear, startYear + (Number(one) * 100) + 99) })}
                </option>
              ))}
            </select>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('ui.search')}
              aria-label={t('ui.search')} className={`min-w-48 ${FIELD}`} />
            <span className="text-xs text-[var(--ink-faint)]" aria-live="polite">{t('ui.count', { shown: found.length, all: texts.length })}</span>
          </div>
          {found.length === 0
            ? <p className="text-sm text-[var(--ink-soft)]">{t('ui.empty')}</p>
            : (
              <ul className="divide-y divide-[var(--rule)]">
                {found.slice(0, shown).map(({ paper, index }) => <Row key={index} world={world} paper={paper} index={index} />)}
              </ul>
            )}
          {found.length > shown && (
            <button type="button" className="he-btn-secondary" onClick={() => setShown(texts.length)}>{t('ui.more', { n: found.length })}</button>
          )}
        </>
      )}
    </div>
  );
}

/** The papers by, to or about something, on its own page. `until` hides those of later years. */
export function PapersAbout({ world, ids, until }: { world: World; ids: readonly EntityId[]; until?: number }) {
  const { t } = useWords();
  const [all, setAll] = useState(false);
  const found = (world.export.features?.papers?.all ?? []).flatMap((paper, index) =>
    (ids.some((id) => isPaperAbout(paper, id)) && (until === undefined || paper.year <= until) ? [{ paper, index }] : []));
  if (found.length === 0) return null;
  return (
    <Panel title={`${t('ui.aboutTitle')} (${found.length})`}
      actions={<a href={href('/papers')} className="text-xs text-[var(--primary)] hover:underline">{t('ui.title')}</a>}>
      <ul>
        {found.slice(0, all ? found.length : 6).map(({ paper, index }) => <Row key={index} world={world} paper={paper} index={index} />)}
      </ul>
      {!all && found.length > 6 && (
        <button type="button" className="he-btn-secondary mt-2" onClick={() => setAll(true)}>{t('ui.more', { n: found.length })}</button>
      )}
    </Panel>
  );
}

/** One paper at its own address, to read, print or take away. */
export function PaperPage({ world, index }: { world: World; index: number }) {
  const { language, t } = useWords();
  const paper = world.export.features!.papers!.all[index];
  const { text, plain } = useMemo(() => {
    const known = readers(world);
    return { text: paperText(language, known, paper), plain: paperPlainText(language, known, paper) };
  }, [world, paper, language]);
  const [copied, setCopied] = useState(false);
  const known = readers(world);
  const { events } = world.export;
  const facts = paper.eventIds.flatMap((id) => events[id] ?? []);
  const cause = paper.damageEventId === undefined ? undefined : events[paper.damageEventId];
  const other = paper.answersTo === undefined ? undefined : world.export.features!.papers!.all[paper.answersTo];

  const copy = () => {
    copyText(plain).then((done) => {
      setCopied(done);
      if (done) setTimeout(() => setCopied(false), 2500);
    });
  };

  return (
    <article className="he-sheet mx-auto max-w-3xl">
      <PageTitle eyebrow={`${t(`one.${paper.kind}`)} · ${t('ui.year', { year: paper.year })}`} title={text.title}
        meta={
          <>
            <TruthBadge truth="generated" />
            <span className="he-sheet-tools flex flex-1 flex-wrap items-center gap-2">
              <a href={href('/papers')} className={LINK}>{t('ui.back')}</a>
              <button type="button" onClick={() => window.print()} className="he-btn-secondary ml-auto px-3 py-1.5 text-sm">{t('ui.print')}</button>
              <button type="button" onClick={copy} className="he-btn-secondary px-3 py-1.5 text-sm">
                <span aria-live="polite">{t(copied ? 'ui.copied' : 'ui.copy')}</span>
              </button>
            </span>
          </>
        } />
      <Body world={world} paper={paper} text={text} />
      <div className="mt-6 space-y-3 border-l-2 border-[var(--rule)] pl-3 text-sm text-[var(--ink-soft)]">
        <Beside label={t('ui.chronicle')}>
          {facts.map((event) => (
            <p key={event.id}><span className="tabular-nums">{event.year}</span> · <NarratedEvent world={world} event={event} /></p>
          ))}
        </Beside>
        <Beside label={t('ui.bend')}><p><Line world={world} parts={bendLine(language, known, paper)} /></p></Beside>
        <Beside label={t('ui.kept')}>
          <p>
            <Line world={world} parts={keptLine(language, known, paper)} />{' '}
            <Line world={world} parts={stateLine(language, known, paper)} />
          </p>
          {cause && <p><span className="tabular-nums">{cause.year}</span> · <NarratedEvent world={world} event={cause} /></p>}
        </Beside>
        {other && (
          <Beside label={t(paper.kind === other.kind || paper.kind === 'Petition' || other.kind === 'Petition' ? 'ui.answer' : 'ui.pair')}>
            <p><a href={href(`/papers/${paper.answersTo}`)} className={LINK}>{paperTitle(language, known, other)}</a></p>
          </Beside>
        )}
      </div>
    </article>
  );
}

function Beside({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-[var(--ink-faint)]">{label}</div>
      {children}
    </div>
  );
}

/** The paper itself, set out as its kind would be: clauses, a ledger, a sheet on a gate. */
function Body({ world, paper, text }: { world: World; paper: Paper; text: PaperText }) {
  const { language, t } = useWords();
  const say = (line: PaperLine) => <Line world={world} parts={line.parts} />;
  const { lines } = text;
  let body: ReactNode;
  switch (paper.kind) {
    case 'Treaty': {
      const clauses = lines.filter((line, index) => index > 0 && line.slot !== 'close');
      const last = lines.at(-1)!;
      body = (
        <>
          <p>{say(lines[0])}</p>
          <ol className="list-decimal space-y-2 pl-6">{clauses.map((line) => <li key={line.key}>{say(line)}</li>)}</ol>
          {last.slot === 'close' && <p>{say(last)}</p>}
        </>
      );
      break;
    }
    case 'Account':
      body = (
        <>
          <p>{say(lines[0])}</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--rule)] text-left text-xs text-[var(--ink-faint)]">
                <th className="py-1 font-normal">{t('ui.goods')}</th>
                {['quantity', 'got', 'paid'].map((name) => <th key={name} className="py-1 text-right font-normal">{t(`ui.${name}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {goodRows(language, paper).map((row) => (
                <tr key={row.name} className="border-b border-[var(--rule)]">
                  <td className="py-1">{row.name}</td>
                  {[row.count, row.got, row.paid].map((value, index) => <td key={index} className="he-data py-1 text-right">{value}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {lines.slice(1).map((line) => (
            <p key={line.key} className={line.slot === 'margin' ? 'ml-auto max-w-sm border-l border-[var(--rule)] pl-3 text-sm italic' : ''}>{say(line)}</p>
          ))}
        </>
      );
      break;
    default:
      body = lines.map((line) => <p key={line.key}>{say(line)}</p>);
  }

  const notice = paper.kind === 'Notice';
  return (
    <div className={`space-y-3 border border-[var(--rule)] bg-[var(--page)] px-6 py-5 leading-relaxed ${notice ? 'border-4 border-double text-center' : ''}`}>
      <p className={`text-sm text-[var(--ink-soft)] ${notice ? '' : 'text-right'}`}><Line world={world} parts={text.dated} /></p>
      {body}
      {text.signed.length > 0 && (
        <div className={`flex flex-wrap gap-6 pt-2 ${notice ? 'justify-center' : paper.kind === 'Treaty' ? 'justify-between' : 'justify-end'}`}>
          {text.signed.map((parts, index) => <span key={index}><Line world={world} parts={parts} /></span>)}
        </div>
      )}
      {text.note && <p className="border-t border-[var(--rule)] pt-2 text-left text-sm italic text-[var(--ink-soft)]">{t('ui.note')}{language === 'fr' ? ' ' : ''}: {text.note}</p>}
    </div>
  );
}
