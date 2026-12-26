import { phrase } from '../i18n/french.ts';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { readDisasterAftermath } from '../disasterAftermath';
import type { DisasterLives } from '../disasterLives';
import { useLanguage } from '../i18n/LanguageProvider';
import { loreLabel } from '../i18n/lore';
import { translateIn } from '../i18n/translations';
import { claimKey } from '../knowledge';
import { href, yearHref } from '../router';
import type { World } from '../store';
import type { HistoryEvent } from '../types';
import { AftermathChart } from './AftermathChart';
import { NarratedEvent } from './EventList';
import { Panel } from './common';

const linkClass = 'text-sm text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';

interface Evidence {
  label: string;
  href: string;
  events?: HistoryEvent[];
  detail?: ReactNode;
}

interface DatedChange {
  kind: 'promotion' | 'disaster' | 'craft' | 'population';
  year: number;
  title: ReactNode;
  description?: ReactNode;
  sources: Evidence[];
}

type AftermathData = NonNullable<ReturnType<typeof readDisasterAftermath>>;

function SourceDialog({ source, world, onClose }: { source: Evidence; world: World; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const { language } = useLanguage();
  const tr = (key: string, values?: Record<string, string | number>) => translateIn(language, 'aftermath', key, values);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} aria-labelledby={title} onClose={onClose}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl rounded-lg border border-[var(--rule)] bg-[var(--page)] text-[var(--ink)] backdrop:bg-black/70">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rule)] p-4">
        <div>
          <p className="he-label">{tr('supportingRecord')}</p>
          <h3 id={title} className="mt-1 text-lg font-semibold">{source.label}</h3>
        </div>
        <form method="dialog"><button className="he-btn-secondary" type="submit" autoFocus>{tr('close')}</button></form>
      </header>
      <div className="space-y-4 p-4 text-sm">
        {source.detail}
        {!!source.events?.length && (
          <ul className="space-y-3">
            {source.events.map((event) => (
              <li key={event.id}>
                <p className="he-label mb-1">{tr('entryNumber', { year: event.year, id: event.id })}</p>
                <p><NarratedEvent world={world} event={event} /></p>
              </li>
            ))}
          </ul>
        )}
        <a className={linkClass} href={source.href} onClick={() => dialog.current?.close()}>{tr('openRecord')}</a>
      </div>
    </dialog>
  );
}

export function DisasterAftermathPanel({ world, record }: { world: World; record: DisasterLives }) {
  const data = useMemo(() => readDisasterAftermath(world, record), [world, record]);
  return data && <Aftermath world={world} record={record} data={data} />;
}

function Aftermath({ world, record, data }: { world: World; record: DisasterLives; data: AftermathData }) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Record<string, string | number>) => translateIn(language, 'aftermath', key, values);
  const locale = language === 'fr' ? 'fr-FR' : 'en-US';
  const number = new Intl.NumberFormat(locale);
  const { settlement, event, samples, before, during, regained, promotion, decline, craft, loss } = data;
  const first = samples[0]?.year;
  const last = samples.at(-1)?.year;
  const [year, selectYear] = useState(first !== undefined && last !== undefined
    ? Math.min(last, Math.max(first, event.year)) : event.year);
  const [source, setSource] = useState<Evidence>();
  const scrubber = useId();
  const changesTitle = useId();
  const name = world.nameOf(settlement.id);
  const wildfire = event.data?.kind === 'wildfire';
  const yearLabel = (at: number) => tr('year', { year: at });
  const populationAt = (sample: { year: number; count: number }) =>
    tr('populationAt', { year: sample.year, count: number.format(sample.count) });
  const chronicle = (at: number, events: HistoryEvent[], episodeId?: number): Evidence => ({
    label: tr('chronicle', { year: at }),
    href: yearHref('timeline', at, episodeId),
    events,
  });
  const figureRecord = (id: string, detail: string): Evidence => ({
    label: tr('figureRecord', { name: world.nameOf(id) }),
    href: href(`/${id}/disaster/${event.id}`),
    detail: <p>{detail}</p>,
  });
  const populationRecord: Evidence = {
    label: tr('populationRecord'),
    href: href(`/${settlement.id}`),
    detail: samples.length ? (
      <ul className="space-y-1.5">
        {samples.filter((sample) => [promotion?.year, before?.year, event.year, year, regained?.year].includes(sample.year))
          .map((sample) => <li key={sample.year}>{populationAt(sample)}</li>)}
      </ul>
    ) : <p>{tr('noSeries')}</p>,
  };
  const sourceLink = (item: Evidence) => (
    <a key={item.href} className={linkClass} href={item.href} aria-haspopup="dialog" onClick={(click) => {
      if (click.ctrlKey || click.metaKey || click.shiftKey || click.altKey) return;
      click.preventDefault();
      setSource(item);
    }}>{item.label}</a>
  );

  const countAtYear = samples.find((sample) => sample.year === year);
  const readout = countAtYear ? populationAt(countAtYear) : tr('noCount', { year });
  const stats = [
    before && { sample: before, label: tr('yearBefore', { year: before.year }) },
    during && { sample: during, label: tr(wildfire ? 'wildfireYear' : 'disasterYear', { year: during.year }) },
    regained && before && { sample: regained, label: tr('backAbove', { count: number.format(before.count), year: regained.year }) },
  ].filter((stat) => Boolean(stat));

  const changes: DatedChange[] = [];
  const promotedCount = Number(promotion?.data?.population);
  if (promotion) {
    const next = samples.find((sample) => sample.year === promotion.year + 1);
    changes.push({
      kind: 'promotion',
      year: promotion.year,
      title: promotion.data?.tier ? tr('promoted', { name, tier: loreLabel(language, promotion.data.tier) })
        : <NarratedEvent event={promotion} world={world} />,
      description: Number.isFinite(promotedCount) && <>
        {tr('promotedCount', { count: number.format(promotedCount) })}
        {next && next.count < promotedCount && <> {tr('countFellNextYear', { count: number.format(next.count) })}</>}
      </>,
      sources: [chronicle(promotion.year, [promotion])],
    });
  }

  const killed = Number(event.data?.lost);
  const casualty = loss?.transition.claimantId ?? record.namedDead[0];
  const casualtyText = casualty && tr('casualty', { name: world.nameOf(casualty) });
  const readingText = loss && tr(loss.claim.subject === 'CometPeriod' ? 'authorCometReadingLost' : 'authorReadingLost', {
    name: world.nameOf(loss.transition.claimantId),
  });
  const fireSources = [chronicle(event.year, [event, decline, loss?.event].filter((item) => item !== undefined), event.id)];
  if (casualty && casualtyText) fireSources.push(figureRecord(casualty, casualtyText));
  if (loss) fireSources.push({
    label: tr('lostReading'),
    href: href(`/knowledge/${claimKey(loss.transition.claimantId, loss.transition.claimId)}`),
    detail: <blockquote className="border-s-2 border-[var(--rule)] ps-3 italic">{phrase(language, 'reading', loss.claim.reading)}</blockquote>,
    events: loss.event ? [loss.event] : undefined,
  });
  changes.push({
    kind: 'disaster',
    year: event.year,
    title: decline?.data?.tier
      ? tr(wildfire ? 'wildfireDecline' : 'disasterDecline', { name, tier: loreLabel(language, decline.data.tier) })
      : tr(wildfire ? 'wildfireStruck' : 'disasterStruck', { name }),
    description: [
      Number.isFinite(killed) && tr(wildfire ? 'wildfireKilled' : 'disasterKilled', { count: number.format(killed) }),
      during && tr('disasterCount', { count: number.format(during.count) }),
      readingText || casualtyText,
    ].filter(Boolean).join(' '),
    sources: fireSources,
  });

  if (craft?.subject) {
    const witnessText = tr(wildfire ? 'witnessWildfire' : 'witnessDisaster', { name: world.nameOf(craft.subject) });
    changes.push({
      kind: 'craft',
      year: craft.year,
      title: <NarratedEvent event={craft} world={world} />,
      description: witnessText,
      sources: [chronicle(craft.year, [craft]), figureRecord(craft.subject, witnessText)],
    });
  }

  if (before && regained) changes.push({
    kind: 'population',
    year: regained.year,
    title: tr('passedPreviousCount', { year: before.year }),
    description: <>
      {tr(wildfire ? 'regainedAfterWildfire' : 'regainedAfterDisaster', {
        name, count: number.format(regained.count), years: regained.year - event.year,
      })}
      {promotion && promotedCount > regained.count
        && <> {tr('belowPromotion', { count: number.format(promotedCount), year: promotion.year })}</>}
    </>,
    sources: [populationRecord],
  });
  changes.sort((a, b) => a.year - b.year);

  return (
    <Panel title={tr('title')} actions={sourceLink({ ...populationRecord, label: tr('settlementRecord', { name }) })}>
      <section>
        <h3 className="text-base font-semibold">{tr('populationHeading')}</h3>
        {first !== undefined && last !== undefined ? <>
          {stats.length > 0 && <dl className="my-3 grid auto-cols-fr grid-flow-col divide-x divide-[var(--rule)] border-y border-[var(--rule)]">
            {stats.map((stat, index) => stat ? (
              <div key={stat.label} className={`min-w-0 py-3 ${index > 0 ? 'ps-3' : ''}`}>
                <dt className="min-h-8 pe-2 text-xs text-[var(--ink-faint)] sm:min-h-0">{stat.label}</dt>
                <dd className="he-data text-xl sm:text-2xl">{number.format(stat.sample.count)}</dd>
              </div>
            ) : null)}
          </dl>}
          <figure>
            <AftermathChart samples={samples} eventYear={event.year} before={before} regained={regained}
              year={year} locale={locale} label={[
                tr('chartLabel', { name, first, last }),
                ...stats.flatMap((stat) => stat ? [populationAt(stat.sample)] : []),
              ].join(' ')} />
            <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-faint)]">
              {event.year >= first && event.year <= last && <span className="inline-flex items-center gap-1.5">
                <i aria-hidden="true" className="w-4 border-t border-[var(--tone-war)]" />
                {tr(wildfire ? 'wildfireLegend' : 'disasterLegend', { year: event.year })}
              </span>}
              {before && <span className="inline-flex items-center gap-1.5">
                <i aria-hidden="true" className="w-4 border-t border-dashed border-[var(--ink-faint)]" />
                {tr('countLegend', { year: before.year })}
              </span>}
            </figcaption>
          </figure>
          <div className="mt-3 grid items-center gap-x-4 gap-y-2 border-t border-[var(--rule)] pt-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <label htmlFor={scrubber} className="text-sm">{tr('inspectYear')}</label>
            <input id={scrubber} type="range" min={first} max={last} step={1} value={year}
              disabled={first === last} aria-valuetext={readout} className="w-full accent-[var(--primary)]"
              onChange={(change) => selectYear(change.currentTarget.valueAsNumber)} />
            <output htmlFor={scrubber} aria-live="polite" className="he-data text-sm">{readout}</output>
          </div>
        </> : <p className="mt-2 text-sm text-[var(--ink-faint)]">{tr('noSeries')}</p>}
      </section>
      <section aria-labelledby={changesTitle} className="mt-5">
        <h3 id={changesTitle} className="mb-2 text-base font-semibold">{tr('datedChanges')}</h3>
        <ol className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
          {changes.map((change) => (
            <li key={change.kind} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <span className={`he-data text-sm ${change.year === event.year ? 'text-[var(--tone-war)]' : 'text-[var(--ink-faint)]'}`}>
                {yearLabel(change.year)}
              </span>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold">{change.title}</h4>
                {change.description && <p className="text-sm text-[var(--ink-muted)]">{change.description}</p>}
                <div className="flex flex-wrap gap-x-4 gap-y-1">{change.sources.map(sourceLink)}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>
      {source && <SourceDialog source={source} world={world} onClose={() => setSource(undefined)} />}
    </Panel>
  );
}
