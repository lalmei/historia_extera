import type React from 'react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { errorMessage } from '../i18n/french.ts';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import { Evolution } from '../evolution/Evolution';
import { evolutionText } from '../evolution/labels';
import { ContinueForm, type ContinueChoice } from '../components/ContinueForm';
import { IconClock, IconKey, IconPeople, IconSettings, IconShuffle } from '../components/icons';
import { ABOUT_YOURS, FEATURES, PART_OF, readFeatures } from '../rerun.mjs';
import { RunDialog } from '../components/RunProgress';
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
  worldFileName,
  type Run,
  type RunParams,
  type SizeTier,
} from '../generate';

/** The app and dev server provide /new. New Orogen runs open an interactive
 * planet, while quick generation and existing recipes go straight to the reader. */
export function NewWorld({
  initial,
  sourceLabel,
  title,
  showContinue = false,
}: {
  initial?: RunParams;
  sourceLabel?: string;
  title?: string;
  showContinue?: boolean;
} = {}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'generator', key, values);
  const [form, setForm] = useState(() =>
    toForm(initial ?? { ...DEFAULT_PARAMS, civs: 5, eastWestPeriodic: true }),
  );
  const [baseline, setBaseline] = useState(initial ?? DEFAULT_PARAMS);
  const [source, setSource] = useState(sourceLabel);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [evolve, setEvolve] = useState(true);
  const [planet, setPlanet] = useState<RunParams>();
  const label = evolutionText(language);

  const synthesizing = run !== null && run.status !== 'cancelled';
  const busy = run?.status === 'running' || opening || !!planet;
  const params = fromForm(form);
  const seedValid = Number.isSafeInteger(params.seed) && params.seed >= BOUNDS.seed.min;
  const continuing = showContinue || Boolean(source);
  const inherited = !continuing && evolve;
  const tooSmall = !inherited && params.size < minimumSizeFor(params.civs);
  const selectedTier = sizeTierOf(params.size);

  // `/new?seed=` is how the world list hands a previous export to this form. Read it
  // after mount: the island is prerendered, and `window` is not there yet.
  useEffect(() => {
    if (initial) {
      setBaseline(initial);
      setForm(toForm(initial));
      setSource(sourceLabel);
      return;
    }

    const search = paramsFromSearch(window.location.search);
    const from = new URLSearchParams(window.location.search).get('from') ?? undefined;
    if (search) {
      setBaseline(search);
      setForm(toForm(search));
    } else {
      const fresh = freshGenerateParams();
      setBaseline(fresh);
      setForm(toForm(fresh));
    }
    if (from) setSource(from);
  }, [initial, sourceLabel]);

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
    const next = viewerUrl(run.world);
    const here = `${window.location.pathname}${window.location.search}`;
    const sameWorld = here === next || window.location.search === `?world=${run.world}`;

    if (sameWorld) window.location.reload();
    else window.location.assign(next);
  }, [run?.status, run?.world]);

  async function generate(event?: React.SyntheticEvent) {
    event?.preventDefault();
    setError(null);
    setNotice(null);

    const next: RunParams = { ...params };
    if (Number.isFinite(next.size)) next.size = alignSize(next.size);

    if (!Number.isSafeInteger(next.seed) || next.seed < BOUNDS.seed.min) {
      setError(tr('error.seed'));
      return;
    }

    if (!inherited && next.size < minimumSizeFor(next.civs)) {
      setError(
        tr('error.size', { size: next.size, civs: next.civs }),
      );
      return;
    }

    if (inherited) {
      setPlanet(next);
      return;
    }
    const output = worldFileName(next);
    if (source === output) {
      const confirmed = window.confirm(
        tr('confirm.replace', { output }),
      );
      if (!confirmed) return;
    }

    try {
      setRun(await startRun(next));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function carryOn(choice: ContinueChoice) {
    if (!source) return;
    setError(null);
    setNotice(null);
    try {
      const started = await continueRun(source, choice, () =>
        window.confirm(tr('continue.replace', { years: choice.years })),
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

  const unchanged =
    params.seed === baseline.seed &&
    params.years === baseline.years &&
    params.civs === baseline.civs &&
    params.size === baseline.size &&
    params.eastWestPeriodic === baseline.eastWestPeriodic &&
    Boolean(params.realWays) === Boolean(baseline.realWays) &&
    String(params.features ?? '') === String(baseline.features ?? '');
  const submitLabel = inherited ? label('begin')
    : source && unchanged ? tr('submit.rerun') : tr('submit.generate');
  const canContinue = Boolean(source) && baseline.years < BOUNDS.years.max;

  return (
    <div>
      {title && <h2 className="he-label mb-3">{title}</h2>}

      <form id="simulate" onSubmit={(event) => generate(event)}>
        <div className="space-y-5 rounded-lg border border-[var(--rule)] bg-[var(--panel)] p-5 md:p-6">
          {!continuing && (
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
              <IconNumber
                icon={<IconPeople className="h-4 w-4" />}
                value={form.civs}
                bounds={BOUNDS.civs}
                disabled={busy}
                ariaLabel={tr('field.civilizations')}
                onChange={(civs) => setForm({ ...form, civs })}
              />
            </Field>}
          </div>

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
                    {tier}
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
                min: BOUNDS.size.min.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
                max: BOUNDS.size.max.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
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
          <SwitchRow
            label={tr('field.realWays')}
            description={tr('realWays.description')}
            checked={form.realWays}
            disabled={busy}
            onChange={(realWays) => setForm({ ...form, realWays })}
          />
          <FeatureChoice
            tr={tr}
            chosen={form.features}
            disabled={busy}
            onChange={(features) => setForm({ ...form, features })}
          />
        </div>

        {tooSmall && (
          <p className="mt-3 text-xs text-[var(--accent)]">
            {tr('error.size', {
              size: form.size,
              civs: form.civs,
            })}{' '}
            {tr('error.sizeAdvice', { min: minimumSizeFor(Number(form.civs)) })}
          </p>
        )}

        {source && (
          <p className="mt-3 text-xs text-[var(--ink-soft)]">
            {tr('source.settings')}{' '}
            <code className="rounded bg-[var(--input)] px-1 py-0.5">{source}</code>.{' '}
            {tr('source.description', {
              years: baseline.years.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
            })}
          </p>
        )}

        {notice && !error && (
          <p aria-live="polite" className="mt-3 text-sm text-[var(--ink-soft)]">
            {notice}
          </p>
        )}

        {error && (
          <p className="mt-3 rounded border border-[var(--error)] px-3 py-2 text-sm text-[var(--error)]">
            {errorMessage(language, error)}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || tooSmall || !seedValid}
          className="he-btn-primary mt-4 flex w-full items-center justify-center gap-2 px-4 py-3 text-sm font-semibold tracking-wide uppercase disabled:opacity-40"
        >
          <IconSettings className="h-4 w-4" />
          {submitLabel}
        </button>
      </form>

      {canContinue && (
        <div className="mt-4 rounded-lg border border-[var(--rule)] bg-[var(--panel)] p-5">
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

const GROUPS = [
  ['nature', ['land', 'mines', 'climate', 'herds']],
  ['people', ['markets', 'vassals', 'learning', 'heresies', 'fires']],
  ['after', ['omens', 'old-omens', 'ruins', 'reclaim', 'rumours', 'legends', 'free-legends']],
  ['stories', ['secrets', 'plots', 'customs', 'nature', 'travel', 'papers', 'free-peoples']],
] as const;

/** What a world may have beyond the usual history. Closed at first: most worlds are made without. */
function FeatureChoice({
  tr,
  chosen,
  disabled,
  onChange,
}: {
  tr: (key: string, values?: Record<string, string | number>) => string;
  chosen: string[];
  disabled: boolean;
  onChange: (features: string[]) => void;
}) {
  return (
    <details className="border-t border-[var(--rule)] pt-5">
      <summary className="cursor-pointer text-sm font-medium">
        {tr('features.label')} · {chosen.length ? tr('features.chosen', { n: chosen.length }) : tr('features.none')}
      </summary>
      <p className="mt-2 text-xs text-[var(--ink-faint)]">{tr('features.description')}</p>
      <div className="mt-3 flex gap-3 text-xs">
        <button type="button" className="he-btn-secondary" disabled={disabled} onClick={() => onChange(FEATURES.filter((name) => !ABOUT_YOURS.includes(name)))}>
          {tr('features.all')}
        </button>
        <button type="button" className="he-btn-secondary" disabled={disabled} onClick={() => onChange([])}>
          {tr('features.clear')}
        </button>
      </div>
      {GROUPS.map(([group, names]) => (
        <fieldset key={group} className="mt-4 space-y-3">
          <legend className="text-xs font-medium text-[var(--ink-soft)]">{tr(`features.group.${group}`)}</legend>
          {names.map((name) => (
            <label key={name} className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={chosen.includes(name)}
                disabled={disabled}
                onChange={(e) =>
                  onChange(readFeatures(e.target.checked
                    ? [...chosen, name]
                    : chosen.filter((one) => one !== name && PART_OF[one] !== name)))
                }
              />
              <span>
                {tr(`features.${name}.label`)}
                <span className="block text-xs text-[var(--ink-faint)]">{tr(`features.${name}.description`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </details>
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
