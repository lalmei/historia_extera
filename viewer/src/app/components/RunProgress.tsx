import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Run, RunHeadline } from '../generate';
import { getNarrationTemplates } from '../i18n/narration.ts';
import { translateIn, translationsIn } from '../i18n/translations.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { LiveWorld } from './LiveWorld';
import type { PlanetTerrain } from '../evolution/terrain';
import { errorMessage } from '../i18n/french.ts';
import { narrateText } from '../narrate';
import { contradictions } from '../newWorld/ownData.ts';
import {
  RUN_STAGES,
  historyFraction,
  populationCurve,
  stageOf,
  startedOver,
  timeLeft,
} from '../runProgress';

type Values = Readonly<Record<string, string | number | undefined>>;

function useProgressText() {
  const { language } = useLanguage();
  return {
    language,
    tr: (key: string, values?: Values) => translateIn(language, 'runProgress', key, values),
    count: (value: number) => value.toLocaleString(language === 'fr' ? 'fr-FR' : 'en'),
  };
}

/**
 * A history being made: how far along it is, and what is happening in it.
 *
 * The generator, the library and the Orogen screen all show this one, because three progress
 * screens that drifted apart would be three answers to "is it still going?".
 */
export function RunProgress({
  run,
  opening = false,
  terrain,
}: {
  run: Run;
  opening?: boolean;
  /** The planet, where the page already holds a finer one than the engine reports. */
  terrain?: PlanetTerrain;
}) {
  const { tr, count } = useProgressText();
  const stage = stageOf(run, opening);
  const reached = RUN_STAGES.indexOf(stage);
  const simulating = stage === 'history';
  const fraction = stage === 'prepare' ? 0 : simulating ? historyFraction(run) : 1;
  const end = run.endYear ?? run.params.years;
  // Until the engine says where it is, where it was asked to begin.
  const from = (run.census ? run.fromYear : run.continues?.years) ?? 0;
  const left = simulating ? timeLeft(run.remainingMs) : null;
  const headlines = run.headlines ?? [];

  const doing =
    stage === 'open'
      ? tr('now.open')
      : stage === 'save'
        ? (run.savingBytes ?? 0) >= 1e6
          ? tr('now.saveBytes', { megabytes: count(Math.round(run.savingBytes! / 1e6)) })
          : tr('now.save')
        : simulating
          ? run.stopping
            ? tr('now.stopping')
            : tr('now.history')
          : run.phase === 'restoring'
            ? tr('now.restoring')
            : run.phase === 'terrain'
              ? tr('now.terrain')
              : tr('now.starting');

  return (
    <div className="grid w-full gap-6 text-left lg:grid-cols-2">
      <LiveWorld run={run} terrain={terrain} />
      <div className="min-w-0">
      <ol className="grid grid-cols-4 gap-2">
        {RUN_STAGES.map((name, index) => (
          <li key={name} aria-current={index === reached ? 'step' : undefined}>
            <div
              className={`h-1 rounded-full ${index <= reached ? 'bg-[var(--primary)]' : 'bg-[var(--surface-container-highest)]'}`}
            />
            <div
              className={`mt-2 text-xs ${index === reached ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink-faint)]'}`}
            >
              {tr(`stage.${name === 'prepare' && run.continues ? 'restore' : name}`)}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-4 rounded-lg border border-[var(--rule)] bg-[var(--panel)] p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div>
            <div className="he-label">{tr('year')}</div>
            <div className="mt-1 text-3xl font-medium tabular-nums">
              {run.year ? count(run.year) : '—'}
              <span className="text-base text-[var(--ink-faint)]"> / {count(end)}</span>
            </div>
          </div>
          <div className="text-right text-sm text-[var(--ink-soft)] tabular-nums">
            {left && (
              <div>{left.unit === 'moments' ? tr('left.moments') : tr(`left.${left.unit}`, { count: left.count })}</div>
            )}
            <div className="text-[var(--ink-faint)]">{tr('elapsed', { time: clock(run.elapsedMs) })}</div>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label={tr('bar')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={simulating ? Math.round(fraction * 100) : undefined}
          aria-valuetext={simulating ? tr('barValue', { year: run.year ?? 0, end }) : doing}
          className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--input)]"
        >
          <div
            className={`h-full rounded-full bg-[var(--primary)] ${
              simulating ? 'transition-[width] duration-500 ease-linear' : 'motion-safe:animate-pulse'
            }`}
            style={{ width: `${stage === 'prepare' ? 100 : fraction * 100}%`, opacity: stage === 'prepare' ? 0.35 : 1 }}
          />
        </div>
        <p role="status" className="mt-2 text-sm text-[var(--ink-soft)]">{doing}</p>
        {run.attempt && (
          <p className="mt-1 text-sm text-[var(--tertiary)]">
            {tr('attempt', { seed: run.params.seed + run.attempt.at - 1, n: run.attempt.at, total: run.attempt.of })}
          </p>
        )}
        {startedOver(run) && <p className="mt-1 text-sm text-[var(--tertiary)]">{tr('startedOver')}</p>}

        <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-5">
          {(['population', 'realms', 'settlements', 'wars', 'events'] as const).map((key) => {
            const value = run.census?.[key];
            return (
              <div key={key}>
                <dt className="text-xs text-[var(--ink-faint)]">{tr(`census.${key}`)}</dt>
                <dd className="mt-0.5 text-lg tabular-nums">{value == null ? '—' : count(value)}</dd>
              </div>
            );
          })}
        </dl>

        <PopulationChart samples={run.samples ?? []} from={from} to={end} />
      </div>

      <section className="mt-4">
        <h3 className="he-label">{tr('headlines')}</h3>
        {/* A fixed height: news arriving must not move the buttons under the pointer. */}
        <ol className="mt-2 h-26 space-y-1.5 overflow-hidden text-sm [mask-image:linear-gradient(black_75%,transparent)]">
          {headlines.length === 0 && <li className="text-[var(--ink-faint)]">{tr('noHeadlines')}</li>}
          {[...headlines].reverse().map((headline, index) => (
            <li key={headline.event.id} className={`flex gap-3 ${index === 0 ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]'}`}>
              <span className="he-data w-12 shrink-0 text-right text-[var(--ink-faint)]">{headline.event.year}</span>
              <span className="min-w-0"><Headline headline={headline} /></span>
            </li>
          ))}
        </ol>
      </section>

      <EngineLog lines={run.log} open={run.status === 'failed'} />
      </div>
    </div>
  );
}

function Headline({ headline }: { headline: RunHeadline }) {
  const { language } = useProgressText();
  return useMemo(() => {
    if (language === 'en') return headline.text;
    try {
      const templates = getNarrationTemplates(translationsIn('en', 'narration'), language);
      return narrateText(headline.event, templates, (id) => headline.names[id] ?? id);
    } catch {
      // Better the engine's own sentence than none.
      return headline.text;
    }
  }, [headline, language]);
}

const WIDTH = 560;
const HEIGHT = 72;

function PopulationChart({ samples, from, to }: { samples: [number, number][]; from: number; to: number }) {
  const { tr, count } = useProgressText();
  const [at, setAt] = useState<number | null>(null);
  const curve = useMemo(() => populationCurve(samples, from, to, WIDTH, HEIGHT), [samples, from, to]);
  const last = curve?.points.at(-1);
  const shown =
    curve && at !== null
      ? curve.points.reduce((best, point) => (Math.abs(point.x - at) < Math.abs(best.x - at) ? point : best))
      : last;

  return (
    <figure className="mt-4">
      <figcaption className="flex justify-between text-xs text-[var(--ink-faint)] tabular-nums">
        <span>{tr('chart.title')}</span>
        {curve && shown && (
          <span>
            {at === null
              ? tr('chart.peak', { count: count(curve.peak) })
              : tr('chart.point', { year: count(shown.year), count: count(shown.population) })}
          </span>
        )}
      </figcaption>
      <div
        className="relative mt-1 border-b border-[var(--outline-variant)]"
        style={{ height: HEIGHT }}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setAt(((event.clientX - box.left) / box.width) * WIDTH);
        }}
        onPointerLeave={() => setAt(null)}
      >
        {curve && shown && last && (
          <>
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              preserveAspectRatio="none"
              className="h-full w-full"
              role="img"
              aria-label={tr('chart.summary', {
                year: count(last.year),
                count: count(last.population),
                peak: count(curve.peak),
              })}
            >
              <path d={curve.area} fill="var(--primary)" opacity={0.16} />
              <path d={curve.line} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {at !== null && (
                <line x1={shown.x} x2={shown.x} y1={0} y2={HEIGHT} stroke="var(--outline)" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {/* Outside the stretched SVG, where a circle stays a circle. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--primary)] ring-2 ring-[var(--panel)]"
              style={{ left: `${(shown.x / WIDTH) * 100}%`, top: shown.y }}
            />
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between text-xs text-[var(--ink-faint)] tabular-nums">
        <span>{count(Math.max(from, 1))}</span>
        <span>{count(to)}</span>
      </div>
    </figure>
  );
}

function EngineLog({ lines, open }: { lines: string[]; open: boolean }) {
  const { tr } = useProgressText();
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines.length]);
  if (lines.length === 0) return null;
  return (
    <details open={open || undefined} className="mt-3 text-sm">
      <summary className="cursor-pointer text-[var(--ink-faint)] hover:text-[var(--ink)]">{tr('log')}</summary>
      <pre ref={box} className="he-data mt-2 max-h-40 overflow-auto rounded border border-[var(--rule)] bg-[var(--input)] p-3 text-xs! whitespace-pre-wrap text-[var(--ink-soft)]">
        {lines.join('\n')}
      </pre>
    </details>
  );
}

/** Ending a run: with what it has so far, or with nothing. */
export function RunActions({
  run,
  onFinish,
  onDiscard,
}: {
  run: Run;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  const { tr, count } = useProgressText();
  if (run.status !== 'running') return null;
  const stoppable = run.phase === 'history' && !run.stopping;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {/* A written history counts back from its last year: cut short, it would contradict itself. */}
      {!run.params.ownData?.peoples && (
        <button
          type="button"
          onClick={onFinish}
          disabled={!stoppable}
          className="he-btn-secondary px-4 py-2 text-sm font-medium disabled:opacity-40"
        >
          {stoppable ? tr('finishAt', { year: count(run.year ?? 0) }) : tr('finish')}
        </button>
      )}
      <button
        type="button"
        onClick={onDiscard}
        className="rounded border border-transparent px-4 py-2 text-sm font-medium text-[var(--error)] hover:border-[var(--error)]"
      >
        {tr('discard')}
      </button>
    </div>
  );
}

/** A run over the page that started it. */
export function RunDialog({
  run,
  opening,
  onFinish,
  onDiscard,
  onDismiss,
}: {
  run: Run;
  opening: boolean;
  onFinish: () => void;
  onDiscard: () => void;
  onDismiss: () => void;
}) {
  const { tr, count, language } = useProgressText();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const failed = run.status === 'failed';

  useEffect(() => {
    const modal = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    return () => {
      modal.close();
      document.body.style.overflow = previous;
    };
  }, []);

  function discard() {
    // Minutes of simulating should not go because a key was pressed.
    if (!run.year || window.confirm(tr('discardConfirm', { year: count(run.year) }))) onDiscard();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (failed) onDismiss();
        else if (run.status === 'running') discard();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(100%-1.5rem,72rem)] max-w-none flex-col overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--background)] text-[var(--ink)] backdrop:bg-black/75 open:flex"
    >
      <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
        <h2 id={heading} className="he-headline-md">
          {failed
            ? tr('title.failed')
            : run.status === 'done' || opening
              ? tr('title.done')
              : run.continues
                ? tr('title.continuing', { year: count(run.continues.years) })
                : tr('title.running')}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">{tr('seed', { seed: run.params.seed })}</p>

        {failed && (
          <p role="alert" className="mt-4 rounded border border-[var(--error)] px-3 py-2 text-sm wrap-anywhere text-[var(--error)]">
            {run.error ? errorMessage(language, run.error) : tr('error')}
          </p>
        )}
        {failed && <Contradictions log={run.log} />}

        <div className="mt-5">
          {failed ? <EngineLog lines={run.log} open /> : <RunProgress run={run} opening={opening} />}
        </div>
      </div>

      {/* Outside the part that scrolls: a way out should never have to be looked for. */}
      <div className="shrink-0 border-t border-[var(--rule)] px-5 py-3 empty:hidden">
        {failed ? (
          <div className="text-center">
            <button type="button" onClick={onDismiss} className="he-btn-secondary px-4 py-2 text-sm font-medium">
              {tr('back')}
            </button>
          </div>
        ) : (
          <RunActions run={run} onFinish={onFinish} onDiscard={discard} />
        )}
      </div>
    </dialog>
  );
}

/** What a world made from written peoples got wrong, when that is why it was refused. */
function Contradictions({ log }: { log: string[] }) {
  const { language } = useProgressText();
  const facts = contradictions(log);
  if (facts.length === 0) return null;
  const say = (key: string) => translateIn(language, 'creation', `contradictions.${key}`);
  const told = (why: string) => (say(why) === `contradictions.${why}` || say(why) === why ? why : say(why));
  return (
    <div className="mt-4 text-sm">
      <p className="font-medium">{say('title')}</p>
      <ul className="mt-2 space-y-1">
        {facts.map(({ people, fact, why }) => (
          <li key={`${people} ${fact}`}><span className="font-medium">{people}</span>, <span className="he-data">{fact}</span> : {told(why)}</li>
        ))}
      </ul>
      <p className="mt-2 text-[var(--ink-soft)]">{say('advice')}</p>
    </div>
  );
}

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const parts = [Math.floor((total % 3600) / 60), total % 60].map((part) => String(part).padStart(2, '0'));
  const hours = Math.floor(total / 3600);
  return (hours ? [String(hours), ...parts] : parts).join(':');
}
