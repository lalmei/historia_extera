import type React from 'react';
import { useEffect, useState, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { errorMessage, faultMessage } from '../i18n/french.ts';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import { Evolution } from '../evolution/Evolution';
import { evolutionText } from '../evolution/labels';
import { ContinueForm, type ContinueChoice } from '../components/ContinueForm';
import { IconClock, IconKey, IconPeople, IconSettings, IconShuffle } from '../components/icons';
import { ModePicker, OptionList, useCategoryCount } from '../components/newWorld/OptionChoice';
import { OwnDataForm } from '../components/newWorld/OwnDataForm';
import { PresetBar } from '../components/newWorld/PresetBar';
import { Summary } from '../components/newWorld/Summary';
import { useCreationText } from '../components/newWorld/text';
import { useOwnData } from '../components/newWorld/useOwnData';
import { RunDialog } from '../components/RunProgress';
import { rememberPace } from '../newWorld/estimate.ts';
import { CATEGORIES, type Chosen } from '../newWorld/options.ts';
import { growthOf, harshOf, USUAL_GROWTH, USUAL_HARSHNESS } from '../rerun.mjs';
import { NO_DATA, requestOf, skySeed, type OwnChoice } from '../newWorld/ownData.ts';
import { readHabits, writeHabits, type Habits, type Preset } from '../newWorld/presets.ts';
import {
  BOUNDS,
  DEFAULT_PARAMS,
  POLL_MS,
  SIZE_STEP,
  SIZE_TIERS,
  alignSize,
  cancelRun,
  continueRun,
  finishRun,
  minimumSizeFor,
  paramsFromSearch,
  randomSeed,
  readRun,
  sizeTierOf,
  startRun,
  sameWorldFile,
  worldFileName,
  type Run,
  type RunParams,
  type SizeTier,
} from '../generate';

const STEPS = ['start', 'world', 'data', ...CATEGORIES.map(([name]) => name), 'review'] as const;
type Step = (typeof STEPS)[number];

/**
 * The app and dev server provide /new. New Orogen runs open an interactive planet, while quick
 * generation, existing recipes and the reader's own terrain go straight to the reader.
 *
 * One form with two layouts: everything on a page beside its summary, or one part at a time.
 */
export function NewWorld() {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'generator', key, values);
  const { tr: say, count } = useCreationText();
  const optionCount = useCategoryCount();
  const [form, setForm] = useState(() => toForm({ ...DEFAULT_PARAMS, civs: 5, eastWestPeriodic: true }));
  const [baseline, setBaseline] = useState(DEFAULT_PARAMS);
  const [source, setSource] = useState<string>();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [evolve, setEvolve] = useState(true);
  const [planet, setPlanet] = useState<RunParams>();
  const [layout, setLayout] = useState<Habits['layout']>('page');
  const [step, setStep] = useState<Step>('start');
  const [data, setData] = useState<OwnChoice>(NO_DATA);
  // Nothing is remembered before what was remembered has been read.
  const [ready, setReady] = useState(false);
  const own = useOwnData(data, setData);
  const label = evolutionText(language);

  const synthesizing = run !== null && run.status !== 'cancelled';
  const busy = run?.status === 'running' || opening || !!planet;
  const typed = fromForm(form);
  // A pack says how many peoples there are, and a terrain how wide the world is.
  const params: RunParams = {
    ...typed,
    ...(own.pack?.realms ? { civs: own.pack.realms } : {}),
    ...(own.terrain?.size ? { size: own.terrain.size, eastWestPeriodic: own.terrain.eastWestPeriodic ?? typed.eastWestPeriodic } : {}),
  };
  const request = requestOf(data);
  const seedValid = Number.isSafeInteger(params.seed) && params.seed >= BOUNDS.seed.min;
  const skyValid = data.astraSeed.trim() === '' || skySeed(data) !== undefined;
  // A planet is grown with its own terrain and first peoples, so there is no place in it for others.
  const inherited = !source && evolve && !request;
  const tooSmall = !inherited && !own.terrain && params.size < minimumSizeFor(params.civs);
  const selectedTier = sizeTierOf(params.size);
  const chosen: Chosen = { features: form.features, realWays: form.realWays, harshness: form.harshness, growth: form.growth };
  const choose = (next: Chosen) => setForm({ ...form, ...next });

  // `/new?seed=` is how the world list hands a previous export to this form. Read it
  // after mount: the island is prerendered, and `window` is not there yet.
  useEffect(() => {
    const search = paramsFromSearch(window.location.search);
    const from = new URLSearchParams(window.location.search).get('from') ?? undefined;
    const first = search ?? freshGenerateParams();
    setBaseline(first);
    setForm(toForm(first));
    if (from) setSource(from);

    const habits = readHabits();
    setLayout(habits.layout);
    // The settings of an earlier world are its own, whatever was used since.
    if (!search && habits.data.folder) void take(habits.data);
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !source) writeHabits({ layout, data });
  }, [ready, source, layout, data]);

  /** Goes back to a folder known from before. It is read again, so corrections made since count. */
  function take(known: OwnChoice) {
    setData(known);
    if (known.folder) return own.look(known.folder, true);
    own.forget();
  }

  function load(preset: Preset) {
    setForm(toForm(preset.params));
    setEvolve(preset.evolve);
    void take(preset.data);
  }

  // Poll while the CLI is working. Keyed on id and status rather than the run object, so
  // an answer that only moved the clock forward does not tear the timer down and rebuild it.
  useEffect(() => {
    if (run?.status !== 'running') return;

    const id = run.id;
    let stopped = false;

    const timer = setInterval(async () => {
      try {
        const next = await readRun(id);
        if (!stopped) setRun(next);
      } catch (cause) {
        if (stopped) return;
        setError(messageOf(cause));
        setRun(null);
      }
    }, POLL_MS);

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [run?.id, run?.status]);

  // Then leave for the viewer, pointed at what was just written. `?world=` before the
  // hash is the form that survives navigation, so the world stays selected from here on.
  // Regenerating the file already on screen has to reload even when the URL is unchanged,
  // or the viewer keeps the chronicle it loaded at first paint.
  useEffect(() => {
    if (run?.status !== 'done' || !run.world) return;

    setOpening(true);
    rememberPace(run);
    const next = viewerUrl(run.world);
    const here = `${window.location.pathname}${window.location.search}`;
    const sameWorld = here === next || window.location.search === `?world=${run.world}`;

    if (sameWorld) window.location.reload();
    else window.location.assign(next);
  }, [run?.status, run?.world]);

  async function generate(event: React.SyntheticEvent) {
    event.preventDefault();
    // Enter in the middle of the assistant goes on to the next part.
    if (layout === 'steps' && step !== 'review') return setStep(STEPS[STEPS.indexOf(step) + 1]);
    setError(null);
    setNotice(null);

    const next: RunParams = { ...params };
    if (Number.isFinite(next.size) && !own.terrain) next.size = alignSize(next.size);

    if (!Number.isSafeInteger(next.seed) || next.seed < BOUNDS.seed.min) {
      setError(tr('error.seed'));
      return;
    }

    if (tooSmall) {
      setError(
        tr('error.size', { size: next.size, civs: next.civs }),
      );
      return;
    }

    if (!skyValid) return setError(say('data.skyWrong'));

    if (inherited) {
      setPlanet(next);
      return;
    }
    const output = worldFileName(next);
    if (source && sameWorldFile(source, output)) {
      const confirmed = window.confirm(
        tr('confirm.replace', { output }),
      );
      if (!confirmed) return;
    }

    try {
      setRun(await startRun(next, request));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function carryOn(choice: ContinueChoice) {
    if (!source) return;
    setError(null);
    setNotice(null);
    try {
      const started = await continueRun(source, choice, (cost) =>
        window.confirm(tr(cost === 'forms' ? 'continue.forms' : 'continue.replace', { name: source, years: choice.years })),
      );
      if (started) setRun(started);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function finish() {
    if (!run) return;
    try {
      setRun(await finishRun(run.id));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function abandon() {
    if (!run) return;

    try {
      await cancelRun(run.id);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setRun(null);
      setOpening(false);
      setNotice(tr('status.aborted'));
    }
  }

  function dismissFailed() {
    setError(run?.error ?? translateIn(language, 'runProgress', 'error'));
    setRun(null);
    setOpening(false);
  }

  const unchanged = !request &&
    params.seed === baseline.seed &&
    params.years === baseline.years &&
    params.civs === baseline.civs &&
    params.size === baseline.size &&
    params.eastWestPeriodic === baseline.eastWestPeriodic &&
    Boolean(params.realWays) === Boolean(baseline.realWays) &&
    String(params.features ?? '') === String(baseline.features ?? '') &&
    params.harshness === baseline.harshness &&
    params.growth === baseline.growth;
  const submitLabel = inherited ? label('begin')
    : source && unchanged ? tr('submit.rerun') : tr('submit.generate');
  const canContinue = Boolean(source) && baseline.years < BOUNDS.years.max;
  const usable = seedValid && !tooSmall && Number.isFinite(params.years) && Number.isFinite(params.civs) && Number.isFinite(params.size);

  const world = (
    <div className="space-y-5">
      {!source && !request && (
        <Field label={label('source')}>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((mode) => (
          <button key={String(mode)} type="button" disabled={busy} aria-pressed={evolve === mode}
            className={`${evolve === mode ? 'he-btn-primary' : 'he-btn-secondary'} px-2 py-2 text-sm`}
            onClick={() => setEvolve(mode)}>
            {label(mode ? 'deep' : 'fast')}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-[var(--ink-soft)]">
        {label(evolve ? 'deepInfo' : 'fastInfo')}
      </p>
    </Field>
      )}
      <Field label={tr('field.seed')}>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ink-faint)]">
            <IconKey className="h-4 w-4" />
          </span>
          <input
            type="text"
            spellCheck={false}
            required
            aria-label={tr('field.seed')}
            value={form.seed}
            disabled={busy}
            onChange={(event) => setForm({ ...form, seed: event.target.value })}
            onBlur={() => {
              if (seedValid) setForm({ ...form, seed: formatSeed(params.seed) });
            }}
            className="he-data w-full rounded-md border border-[var(--rule)] bg-[var(--input)] py-2.5 pr-11 pl-10 text-sm outline-none focus:border-[var(--primary)] disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setForm({ ...form, seed: formatSeed(randomSeed()) })}
            disabled={busy}
            title={tr('seed.random')}
            aria-label={tr('seed.random')}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1.5 text-[var(--ink-faint)] transition-colors hover:text-[var(--primary)] disabled:opacity-40"
          >
            <IconShuffle className="h-4 w-4" />
          </button>
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr('field.years')}>
          <IconNumber
            icon={<IconClock className="h-4 w-4" />}
            value={form.years}
            bounds={BOUNDS.years}
            disabled={busy}
            ariaLabel={tr('field.years')}
            onChange={(years) => setForm({ ...form, years })}
          />
        </Field>
        {!inherited && <Field label={tr('field.civilizations')}>
          {own.pack ? <p className="py-2.5 text-sm">{say('data.peoplesFrom', { n: count(params.civs) })}</p> : (
          <IconNumber
            icon={<IconPeople className="h-4 w-4" />}
            value={form.civs}
            bounds={BOUNDS.civs}
            disabled={busy}
            ariaLabel={tr('field.civilizations')}
            onChange={(civs) => setForm({ ...form, civs })}
          />)}
        </Field>}
      </div>
      {own.terrain ? (
        <Field label={tr('field.size')}><p className="text-sm">{say('data.sizeFrom', { n: count(params.size) })}</p></Field>
      ) : (
        <>
      <Field label={tr('field.size')}>
        <div className="grid grid-cols-3 gap-1 rounded-md border border-[var(--rule)] bg-[var(--input)] p-1">
          {(Object.keys(SIZE_TIERS) as SizeTier[]).map((tier) => {
            const selected = selectedTier === tier;
            return (
              <button
                key={tier}
                type="button"
                disabled={busy}
                onClick={() => setForm({ ...form, size: String(SIZE_TIERS[tier]) })}
                className={`rounded px-2 py-2 text-xs font-semibold tracking-wide uppercase transition-colors disabled:opacity-40 ${
                  selected
                    ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'
                }`}
                aria-pressed={selected}
              >
                {tr(`size.${tier}`)}
              </button>
            );
          })}
        </div>
        <div className="relative mt-3">
          <input
            type="number"
            required
            min={BOUNDS.size.min}
            max={BOUNDS.size.max}
            step={SIZE_STEP}
            value={form.size}
            disabled={busy}
            aria-label={tr('field.sizeUnits')}
            onChange={(event) => setForm({ ...form, size: event.target.value })}
            onBlur={() => {
              if (Number.isFinite(params.size)) {
                setForm({ ...form, size: String(alignSize(params.size)) });
              }
            }}
            className="he-data w-full rounded-md border border-[var(--rule)] bg-[var(--input)] py-2.5 pr-16 pl-3 text-sm tabular-nums outline-none focus:border-[var(--primary)] disabled:opacity-50"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-[var(--ink-faint)]">
            {tr('field.units')}
          </span>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-faint)]">
          {tr('size.range', {
            step: SIZE_STEP,
            min: BOUNDS.size.min.toLocaleString(numberLocale(language)),
            max: BOUNDS.size.max.toLocaleString(numberLocale(language)),
          })}
        </p>
      </Field>
      <SwitchRow
        label={tr('field.wrapping')}
        description={tr('wrapping.description')}
        checked={form.eastWestPeriodic}
        disabled={busy}
        onChange={(eastWestPeriodic) => setForm({ ...form, eastWestPeriodic })}
      />
        </>
      )}
    </div>
  );

  const contents: Record<Step, ReactNode> = {
    start: <ModePicker chosen={chosen} disabled={busy} onChange={choose} />,
    world,
    data: <OwnDataForm choice={data} state={own} years={params.years} onYears={(years) => setForm({ ...form, years: String(years) })} disabled={busy} onChange={setData} />,
    ...(Object.fromEntries(CATEGORIES.map(([name]) => [name, (
      <OptionList
        key={name}
        category={name}
        chosen={chosen}
        own={{ peoples: Boolean(own.pack), ending: Boolean(own.pack?.ending) }}
        disabled={busy}
        onChange={choose}
      />
    )])) as Record<(typeof CATEGORIES)[number][0], ReactNode>),
    review: null,
  };
  const titleOf = (one: Step) =>
    CATEGORIES.some(([name]) => name === one) ? tr(`features.group.${one}`) : say(`step.${one}`);
  const asideOf = (one: Step) =>
    one === 'data' ? say(own.looking ? 'data.looking' : request ? 'data.used' : 'data.none')
      : one === 'world' ? say('worldInfo')
      : optionCount(one as (typeof CATEGORIES)[number][0], chosen);

  const summary = <Summary params={params} chosen={chosen} data={data} evolve={inherited} />;
  const presets = (
    <PresetBar settings={usable ? { params: typed, evolve, data } : undefined} disabled={busy} onLoad={load} />
  );
  const messages = (
    <div className="mt-3 space-y-3 empty:hidden">
      {tooSmall && (
        <p className="text-xs text-[var(--accent)]">
          {tr('error.size', { size: params.size, civs: params.civs })}{' '}
          {tr('error.sizeAdvice', { min: minimumSizeFor(params.civs) })}
        </p>
      )}
      {source && (
        <p className="text-xs text-[var(--ink-soft)]">
          {tr('source.settings')}{' '}
          <code className="rounded bg-[var(--input)] px-1 py-0.5 wrap-anywhere">{source}</code>.{' '}
          {tr('source.description', { years: count(baseline.years) })}
        </p>
      )}
      {notice && !error && <p aria-live="polite" className="text-sm text-[var(--ink-soft)]">{notice}</p>}
      {error && (
        <p role="alert" className="rounded border border-[var(--error)] px-3 py-2 text-sm wrap-anywhere text-[var(--error)]">
          {told(language, error)}
        </p>
      )}
    </div>
  );
  const submit = (
    <button
      type="submit"
      disabled={busy || !usable || !skyValid || own.looking}
      className="he-btn-primary mt-4 flex w-full items-center justify-center gap-2 px-4 py-3 text-sm font-semibold tracking-wide uppercase disabled:opacity-40"
    >
      <IconSettings className="h-4 w-4" />
      {submitLabel}
    </button>
  );
  const panel = 'rounded-lg border border-[var(--rule)] bg-[var(--panel)]';
  const at = STEPS.indexOf(step);

  return (
    <div>
      <div className="flex items-center gap-2 text-sm" role="group" aria-label={say('layout.label')}>
        {(['page', 'steps'] as const).map((one) => (
          <button
            key={one} type="button" aria-pressed={layout === one} onClick={() => setLayout(one)}
            className={`${layout === one ? 'he-btn-primary' : 'he-btn-secondary'} px-3 py-1.5`}
          >
            {say(`layout.${one}`)}
          </button>
        ))}
      </div>

      <form id="simulate" className="mt-5" noValidate onSubmit={generate}>
        {layout === 'page' ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="space-y-4">
              <div className={`${panel} p-5`}>{contents.start}</div>
              {STEPS.filter((one) => one !== 'start' && one !== 'review').map((one) => (
                <details key={one} open={one === 'world' || undefined} className={panel}>
                  <summary className="cursor-pointer px-5 py-4">
                    <span className="text-base font-medium">{titleOf(one)}</span>
                    <span className="ml-3 text-sm text-[var(--ink-faint)]">{asideOf(one)}</span>
                  </summary>
                  <div className="border-t border-[var(--rule)] p-5">{contents[one]}</div>
                </details>
              ))}
            </div>
            <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
              <div className={`${panel} p-5`}>
                {summary}
                {messages}
                {submit}
              </div>
              <div className={`${panel} p-5`}>{presets}</div>
            </aside>
          </div>
        ) : (
          <div className="max-w-3xl">
            <ol className="flex flex-wrap gap-x-1 gap-y-2 text-sm">
              {STEPS.map((one, index) => (
                <li key={one}>
                  <button
                    type="button" aria-current={one === step ? 'step' : undefined} onClick={() => setStep(one)}
                    className={`border-b-2 px-2 py-1 ${
                      one === step ? 'border-[var(--primary)] font-semibold'
                        : index < at ? 'border-[var(--hairline)] text-[var(--ink-soft)] hover:text-[var(--ink)]'
                        : 'border-transparent text-[var(--ink-faint)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {titleOf(one)}
                  </button>
                </li>
              ))}
            </ol>
            <div className={`${panel} mt-4 p-5`}>
              <h2 className="he-headline-md">{titleOf(step)}</h2>
              <p className="mt-1 text-xs text-[var(--ink-faint)]">{say('step.of', { n: at + 1, total: STEPS.length })}</p>
              <div className="mt-5">{step === 'review' ? summary : contents[step]}</div>
              {step === 'start' && <div className="mt-6 border-t border-[var(--rule)] pt-5">{presets}</div>}
              {step === 'review' && submit}
              {(step === 'review' || step === 'world' || error) && messages}
            </div>
            <div className="mt-4 flex justify-between gap-3 text-sm">
              <button type="button" className="he-btn-secondary px-4 py-2 disabled:invisible" disabled={at === 0} onClick={() => setStep(STEPS[at - 1])}>
                {say('step.back')}
              </button>
              {step !== 'review' && (
                <button type="button" className="he-btn-primary px-4 py-2" onClick={() => setStep(STEPS[at + 1])}>{say('step.next')}</button>
              )}
            </div>
          </div>
        )}
      </form>

      {canContinue && (
        <div className={`${panel} mt-4 max-w-xl p-5`}>
          <ContinueForm years={baseline.years} disabled={busy} onContinue={carryOn} />
        </div>
      )}

      {planet && <Evolution params={planet} onClose={() => setPlanet(undefined)} />}
      {synthesizing && run && (
        <RunDialog
          run={run}
          opening={opening}
          onFinish={finish}
          onDiscard={abandon}
          onDismiss={dismissFailed}
        />
      )}
    </div>
  );
}

/** A refusal in the reader's words: about the run, or about one of their own files. */
function told(language: string | undefined, message: string): string {
  const run = errorMessage(language, message);
  return run === message ? faultMessage(language, message) : run;
}

function SwitchRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-[var(--rule)] pt-5">
      <div>
        <div className="text-sm font-medium">{label}</div>
        <p className="mt-0.5 text-xs text-[var(--ink-faint)]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
          checked ? 'bg-[var(--primary)]' : 'bg-[var(--surface-container-highest)]'
        }`}
        aria-label={label}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full transition-transform ${
            checked ? 'translate-x-5 bg-[var(--on-primary)]' : 'bg-[var(--on-surface)]'
          }`}
        />
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="he-label">{label}</div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function IconNumber({
  icon,
  value,
  bounds,
  disabled,
  ariaLabel,
  onChange,
}: {
  icon: React.ReactNode;
  value: string;
  bounds: { min: number; max: number };
  disabled: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ink-faint)]">
        {icon}
      </span>
      <input
        type="number"
        required
        min={bounds.min}
        max={bounds.max}
        step={1}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        className="he-data w-full rounded-md border border-[var(--rule)] bg-[var(--input)] py-2.5 pr-3 pl-10 text-sm tabular-nums outline-none focus:border-[var(--primary)] disabled:opacity-50"
      />
    </div>
  );
}

/** Defaults for a new generate, not a rerun from an existing export. */
function freshGenerateParams(): RunParams {
  return {
    ...DEFAULT_PARAMS,
    seed: randomSeed(),
    civs: 5,
    eastWestPeriodic: true,
  };
}

function toForm(params: RunParams) {
  return {
    seed: formatSeed(params.seed),
    years: String(params.years),
    civs: String(params.civs),
    size: String(params.size),
    eastWestPeriodic: params.eastWestPeriodic,
    realWays: Boolean(params.realWays),
    features: params.features ?? [],
    harshness: params.harshness ?? USUAL_HARSHNESS,
    growth: params.growth ?? USUAL_GROWTH,
  };
}

function fromForm(form: ReturnType<typeof toForm>): RunParams {
  return {
    seed: parseSeed(form.seed),
    years: Number(form.years),
    civs: Number(form.civs),
    size: Number(form.size),
    eastWestPeriodic: form.eastWestPeriodic,
    ...(form.realWays ? { realWays: true } : {}),
    ...(form.features.length ? { features: form.features } : {}),
    ...harshOf(form.harshness, form.features),
    ...growthOf(form.growth, form.features),
  };
}

function formatSeed(value: number): string {
  const hex = value.toString(16).toUpperCase();
  return value <= 0xffffffff ? `0x${hex.padStart(8, '0')}` : `0x${hex}`;
}

function parseSeed(value: string): number {
  const trimmed = value.trim();
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    const parsed = Number.parseInt(trimmed.slice(2), 16);
    return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

/** The viewer, showing one particular export. `BASE_URL` always ends in a slash. */
function viewerUrl(world: string): string {
  return `${import.meta.env.BASE_URL}?world=${world}`;
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
