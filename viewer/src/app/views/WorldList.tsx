import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ContinueDialog, type ContinueChoice } from '../components/ContinueForm';
import { IconChevronRight, IconPlay, IconRefresh, IconSettings, IconTrash } from '../components/icons';
import { RunDialog } from '../components/RunProgress';
import { generateHref } from '../components/SiteChrome';
import { useLanguage } from '../i18n/LanguageProvider';
import { errorMessage, frenchDesignation } from '../i18n/french.ts';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import {
  BOUNDS,
  POLL_MS,
  cancelRun,
  continueRun,
  finishRun,
  generatorUrl,
  readRun,
  runningRun,
  startRun,
  sameWorldFile,
  worldFileName,
  type Run,
  type RunParams,
} from '../generate';
import { evolutionText } from '../evolution/labels';
import { eraHref } from '../router';
import { MIN_SCHEMA_VERSION, schemaVerdict, type SchemaVerdict } from '../compat';
import { BIOME_ORDER, FLAG_COAST, type Biome } from '../types';
import { SCHEMA_VERSION } from '../types';
import {
  displayNameOf,
  listWorlds,
  loadWorldExpansion,
  deleteWorld,
  type SavedWorld,
  type WorldEndState,
  type WorldPreview,
} from '../worlds';

export function WorldList({ query = '' }: { query?: string }) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', key, values);
  const [worlds, setWorlds] = useState<SavedWorld[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [opening, setOpening] = useState(false);
  const [continuing, setContinuing] = useState<SavedWorld | null>(null);

  const running = run?.status === 'running';
  const synthesizing = run !== null && run.status !== 'cancelled';

  // A history left running, by going back or reloading, is picked up again here.
  useEffect(() => {
    let stopped = false;
    runningRun()
      .then((found) => {
        if (!stopped && found) setRun((current) => current ?? found);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, []);

  // Poll while the CLI is working. Keyed on id and status rather than the run object, so an
  // answer that only moved the clock forward does not tear the timer down and rebuild it.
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
        setActionError(messageOf(cause));
        setRun(null);
      }
    }, POLL_MS);

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [run?.id, run?.status]);

  // Then open what came out. Running a seed and staying on the catalog would leave the reader
  // to find the row again and guess which of two identical-looking exports was the new one.
  useEffect(() => {
    if (run?.status !== 'done' || !run.world) return;
    setOpening(true);
    window.location.assign(`${import.meta.env.BASE_URL}?world=${run.world}`);
  }, [run?.status, run?.world]);

  useEffect(() => {
    let stopped = false;

    listWorlds()
      .then((found) => {
        if (!stopped) setWorlds(found);
      })
      .catch((cause: unknown) => {
        if (!stopped) setError(cause instanceof Error ? cause.message : String(cause));
      });

    return () => {
      stopped = true;
    };
  }, []);

  const visible = useMemo(() => {
    if (!worlds) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return worlds;
    return worlds.filter((world) => matchesQuery(world, needle));
  }, [worlds, query]);

  // A seed can have several histories with the same name, even at the same length.
  // Keep the identifying filename visible when a search narrows those down to one.
  const repeatedNames = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const world of worlds ?? []) {
      const title = displayNameOf(world);
      if (seen.has(title)) repeated.add(title);
      seen.add(title);
    }
    return repeated;
  }, [worlds]);

  /**
   * Runs a saved world's settings again, here, rather than opening a form about them.
   *
   * The Run and Regenerate buttons used to be the same link to `/new`, so pressing Run ran
   * nothing: it filled in a form the reader then had to submit, and — when the settings were
   * unchanged — confirm an overwrite of. Run now means run. Regenerate still opens the form,
   * which is the one place these numbers can be changed before the engine sees them.
   */
  async function rerun(world: SavedWorld) {
    const params = worldParams(world);
    if (!params) return;

    // The generator names its output from the settings, so an older export whose filename
    // predates the size suffix is reproduced beside itself rather than over itself. Say which.
    const output = worldFileName(params);
    const fate = tr(
      sameWorldFile(output, world.name) ? 'rerun.replace' : 'rerun.newFile',
      { output, name: world.name },
    );

    const confirmed = window.confirm(
    tr('rerun.confirm', {
      name: displayNameOf(world),
      seed: params.seed,
      years: params.years.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
      civs: params.civs,
      civilizationWord: tr(params.civs === 1 ? 'rerun.civilization.one' : 'rerun.civilization.other'),
      size: params.size.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
      fate,
    }),
    );
    if (!confirmed) return;

    setActionError(null);
    setNotice(null);

    try {
      setRun(await startRun(params));
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  }

  async function carryOn(world: SavedWorld, choice: ContinueChoice) {
    setContinuing(null);
    setActionError(null);
    setNotice(null);
    try {
      const started = await continueRun(world.name, choice, (cost) =>
        window.confirm(translateIn(language, 'generator', cost === 'forms' ? 'continue.forms' : 'continue.replace', { name: world.name, years: choice.years })),
      );
      if (started) setRun(started);
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  }

  async function finish() {
    if (!run) return;
    try {
      setRun(await finishRun(run.id));
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  }

  async function abandon() {
    if (!run) return;

    try {
      await cancelRun(run.id);
    } catch (cause) {
      setActionError(messageOf(cause));
    } finally {
      setRun(null);
      setOpening(false);
      setNotice(tr('status.aborted'));
    }
  }

  function dismissFailed() {
    setActionError(run?.error ?? translateIn(language, 'runProgress', 'error'));
    setRun(null);
    setOpening(false);
  }

  async function remove(world: SavedWorld) {
    const confirmed = window.confirm(
      tr('error.deleteConfirm', { name: world.name }) +
        (world.orogen ? '\n\n' + evolutionText(language)('remove') : ''),
    );
    if (!confirmed) return;

    setDeleting(world.name);
    setActionError(null);
    setNotice(null);

    try {
      const deleted = await deleteWorld(world.name, true);
      setWorlds((current) => current?.filter((item) => item.name !== world.name) ?? null);
      setNotice(tr('status.deleted', { name: deleted.name }));
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div>
      {notice && (
        <p aria-live="polite" className="mb-3 text-sm text-[var(--ink-soft)]">
          {notice}
        </p>
      )}
      {actionError && (
        <p aria-live="assertive" className="mb-3 text-sm text-[var(--error)]">
          {tr('error.action', { error: errorMessage(language, actionError) })}
        </p>
      )}

      {error ? (
        <p role="alert" className="text-sm text-[var(--error)]">{tr('error.list', { error: errorMessage(language, error) })}</p>
      ) : worlds === null ? (
        <p role="status" className="text-sm text-[var(--ink-faint)]">{tr('loading.worlds')}</p>
      ) : worlds.length === 0 ? (
        <EmptyLibrary />
      ) : visible.length === 0 ? (
        <p role="status" className="wrap-anywhere border border-[var(--rule)] px-4 py-10 text-center text-sm text-[var(--ink-soft)]">
          {tr('searchEmpty', { query: query.trim() })}
        </p>
      ) : (
        <div className="border border-[var(--rule)]">
          <table className="w-full border-collapse text-left text-sm max-[69rem]:block">
            <thead className="max-[69rem]:hidden">
              <tr>
                <th scope="col" className="he-label w-[38%] px-4 py-3">{tr('columns.world')}</th>
                <th scope="col" className="he-label px-3 py-3">{tr('columns.exported')}</th>
                <th scope="col" className="he-label px-3 py-3">{tr('columns.seed')}</th>
                <th scope="col" className="he-label px-3 py-3">{tr('columns.years')}</th>
                <th scope="col" className="he-label px-3 py-3">{tr('columns.civilizations')}</th>
                <th scope="col" className="he-label px-4 py-3 text-right">{tr('columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="max-[69rem]:block">
              {visible.map((world) => (
                <WorldRow
                  key={world.name}
                  world={world}
                  repeated={repeatedNames.has(displayNameOf(world))}
                  deleting={deleting === world.name}
                  deleteDisabled={deleting !== null || running}
                  runDisabled={running || opening}
                  onContinue={() => setContinuing(world)}
                  onRerun={() => rerun(world)}
                  onDelete={() => remove(world)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {continuing?.years && (
        <ContinueDialog
          name={displayNameOf(continuing)}
          years={continuing.years}
          resumable={Boolean(continuing.resumable)}
          onContinue={(choice) => void carryOn(continuing, choice)}
          onClose={() => setContinuing(null)}
        />
      )}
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

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function EmptyLibrary() {
  const { language } = useLanguage();
  return (
    <div className="border border-[var(--rule)] px-4 py-12 text-center">
      <p className="text-sm text-[var(--ink-faint)]">
        {translateIn(language, 'library', 'empty.message')}
      </p>
      <a href={generateHref()} className="he-btn-primary mt-4 inline-block px-3 py-1.5 text-sm font-medium">
        {translateIn(language, 'library', 'empty.button')}
      </a>
    </div>
  );
}

function WorldRow({
  world,
  repeated,
  deleting,
  deleteDisabled,
  runDisabled,
  onContinue,
  onRerun,
  onDelete,
}: {
  world: SavedWorld;
  repeated: boolean;
  deleting: boolean;
  deleteDisabled: boolean;
  runDisabled: boolean;
  onContinue: () => void;
  onRerun: () => void;
  onDelete: () => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', key, values);
  const [expanded, setExpanded] = useState(false);
  const [expansion, setExpansion] = useState<{
    preview: WorldPreview;
    endState: WorldEndState;
  } | null>(null);
  const [expansionError, setExpansionError] = useState(false);
  const [expansionLoading, setExpansionLoading] = useState(false);
  // Three outcomes, not two: current, older-but-readable, and refused. Collapsing the middle
  // one into "incompatible" is what used to hide a perfectly readable world behind a greyed
  // name, and a title attribute nobody hovers is not a way to say which of the three it is.
  const verdict = schemaVerdict(world.schemaVersion);
  const params = worldParams(world);
  // From its saved state, or failing that by running the seed again for longer.
  const continuable = Boolean((world.resumable || params) && world.years && world.years < BOUNDS.years.max);
  const title = displayNameOf(world);
  const name = repeated ? `${title} (${world.name})` : title;
  const subtitle = repeated ? world.name : world.worldName && world.designation &&
    (language === 'fr' ? frenchDesignation(world.designation) : world.designation);
  const openUrl = verdict.readable ? viewerUrl(world.world) : undefined;
  const openHint = verdict.readable
    ? tr('actions.open', { name })
    : verdict.state === 'unreadable'
      ? (world.error ? errorMessage(language, world.error) : schemaSummary(verdict, language))
      : schemaSummary(verdict, language);

  const toggle = () => setExpanded((current) => !current);

  useEffect(() => {
    if (!expanded || expansion) return;
    let cancelled = false;
    setExpansionLoading(true);
    setExpansionError(false);
    loadWorldExpansion(world.world)
      .then((loaded) => {
        if (!cancelled) setExpansion(loaded);
      })
      .catch(() => {
        if (!cancelled) setExpansionError(true);
      })
      .finally(() => {
        if (!cancelled) setExpansionLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, expansion, world.world]);

  return (
    <>
      <tr
        className={`cursor-pointer border-t border-[var(--rule)] hover:bg-[var(--hover)] max-[69rem]:grid max-[69rem]:grid-cols-[1fr_1fr_1fr_0.5fr_1.25fr_1.25fr] sm:max-[69rem]:grid-cols-6 max-[69rem]:items-center max-[69rem]:gap-y-3 max-[69rem]:[&_td]:min-w-0 max-[69rem]:px-3 max-[69rem]:py-3 ${expanded ? 'bg-[var(--surface-container-low)]' : ''}`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a, .he-row-actions')) return;
          toggle();
        }}
      >
        <td className="col-span-full row-start-1 min-w-0 sm:col-span-4 min-[69rem]:px-4 min-[69rem]:py-3">
          <div className="flex items-start gap-2 wrap-anywhere">
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={tr(expanded ? 'actions.collapse' : 'actions.expand', { name })}
              // The row toggles too, so without stopping here the chevron toggled twice and
              // therefore never at all — which left the compatibility detail below reachable
              // only by clicking somewhere other than the control that says it opens it.
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              className="-mt-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded text-[var(--ink-soft)] hover:bg-[var(--surface-container-high)] hover:text-[var(--primary)]"
            >
              <IconChevronRight
                className={`size-4 motion-safe:transition-transform ${expanded ? 'rotate-90' : ''}`}
              />
            </button>
            <div className="min-w-0">
              {openUrl ? (
                <a href={openUrl} aria-label={openHint} className="text-base font-semibold text-[var(--primary)]! underline-offset-4 hover:underline focus-visible:underline">
                  {title}
                </a>
              ) : (
                <div className="font-medium text-[var(--ink-soft)]" title={openHint}>
                  {title}
                </div>
              )}
              {subtitle && (
                <div className="mt-0.5 text-xs text-[var(--ink-soft)]">
                  {subtitle}
                </div>
              )}
              <SchemaChip verdict={verdict} />
              {world.orogen && (
                <a href={viewerUrl(world.world) + eraHref('planet')}
                  className="mt-1 block w-fit text-xs text-[var(--primary)] hover:underline"
                  title={evolutionText(language)('saved')}>
                  {evolutionText(language)('layers')} →
                </a>
              )}
            </div>
          </div>
        </td>
        <td className="he-data col-span-3 row-start-3 text-[var(--ink-soft)] sm:col-span-2 sm:row-start-2 min-[69rem]:px-3 min-[69rem]:whitespace-nowrap">
          <span className="he-label block font-sans min-[69rem]:hidden">{tr('columns.exported')}</span>
          {formatExportDate(world.modifiedAt)}
        </td>
        <td className="he-data col-span-2 row-start-2 wrap-anywhere text-[var(--ink-soft)] min-[69rem]:px-3">
          <span className="he-label block font-sans min-[69rem]:hidden">{tr('columns.seed')}</span>
          {world.seed ?? params?.seed ?? '—'}
        </td>
        <td className="he-data col-span-2 row-start-2 wrap-anywhere text-[var(--ink-soft)] sm:col-span-1 min-[69rem]:px-3">
          <span className="he-label block font-sans min-[69rem]:hidden">{tr('columns.years')}</span>
          {(world.years ?? params?.years)?.toLocaleString(numberLocale(language)) ?? '—'}
        </td>
        <td className="he-data col-span-2 row-start-2 wrap-anywhere text-[var(--ink-soft)] sm:col-span-1 min-[69rem]:px-3">
          <span className="he-label block font-sans min-[69rem]:hidden">{tr('columns.civilizations')}</span>
          {world.initialCivilizations ?? params?.civs ?? '—'}
        </td>
        <td className="col-span-3 row-start-3 sm:col-span-2 sm:row-start-1 min-[69rem]:px-4">
          <div className="he-row-actions flex items-center justify-end gap-1">
            <IconAction
              disabled={!continuable || runDisabled}
              onClick={onContinue}
              label={
                continuable
                  ? tr('actions.continue', { name })
                  : tr(world.years && world.years >= BOUNDS.years.max ? 'actions.longest' : 'actions.cannotContinue')
              }
            >
              <IconPlay className="h-4 w-4" />
            </IconAction>
            <IconAction
              disabled={!params || runDisabled}
              onClick={onRerun}
              label={
                params
                  ? tr('actions.run', { name })
                    : translateRerunReason(world.rerunReason, language)
              }
            >
              <IconRefresh className="h-4 w-4" />
            </IconAction>
            <IconAction
              href={params ? generatorUrl(params, world.name) : undefined}
              disabled={!params || runDisabled}
              label={
                params
                  ? tr('actions.settings', { name })
                  : translateRerunReason(world.rerunReason, language)
              }
            >
              <IconSettings className="h-4 w-4" />
            </IconAction>
            <IconAction
              disabled={deleteDisabled}
              destructive
              label={deleting ? tr('actions.deleting') : tr('actions.delete', { name })}
              onClick={onDelete}
            >
              <IconTrash className="h-4 w-4" />
            </IconAction>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-[var(--rule)] bg-[var(--surface-container-low)] max-[69rem]:block">
          <td colSpan={6} className="px-3 py-4 max-[69rem]:block sm:px-5">
            <div className="grid items-start gap-5 wrap-anywhere sm:grid-cols-[8rem_minmax(0,1fr)] min-[69rem]:grid-cols-[8rem_18rem_minmax(0,1fr)]">
              <WorldThumb
                preview={expansion?.preview}
                loading={expansionLoading}
                error={expansionError && !expansion}
              />
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                {world.designation && (
                  <>
                    <dt className="text-[var(--ink-faint)]">{tr('details.designation')}</dt>
                    <dd>{language === 'fr' ? frenchDesignation(world.designation) : world.designation}</dd>
                  </>
                )}
                <dt className="text-[var(--ink-faint)]">{tr('details.kind')}</dt>
                <dd>{world.kind ? translateIn(language, 'worldNav', world.kind) : '—'}</dd>
                <dt className="text-[var(--ink-faint)]">{tr('details.extent')}</dt>
                <dd>
                  {params
                    ? tr('details.units', {
                      size: params.size.toLocaleString(language === 'fr' ? 'fr-FR' : undefined),
                    })
                    : '—'}
                  {params?.eastWestPeriodic ? tr('details.joined') : ''}
                </dd>
                <dt className="text-[var(--ink-faint)]">{tr('details.engine')}</dt>
                <dd className="he-data">
                  {world.engineVersion ?? '—'}
                  {world.schemaVersion !== null ? tr('details.schema', { version: world.schemaVersion }) : ''}
                </dd>
                <dt className="text-[var(--ink-faint)]">{tr('details.reads')}</dt>
                <dd>
                  <p className="text-[var(--ink-soft)]">{schemaSummary(verdict, language)}</p>
                  {verdict.missing.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-[var(--ink-faint)]">
                      {verdict.missing.map((feature) => (
                        <li key={feature}>{translateIn(language, 'schemaFeatures', feature)}</li>
                      ))}
                    </ul>
                  )}
                </dd>
                {!params && (
                  <>
                    <dt className="text-[var(--ink-faint)]">{tr('details.rerun')}</dt>
                    <dd>{translateRerunReason(world.rerunReason, language)}</dd>
                  </>
                )}
                <dt className="text-[var(--ink-faint)]">{tr('details.file')}</dt>
                <dd className="he-data min-w-0">
                  <span className="block">{world.name}</span>
                  <span className="text-[var(--ink-faint)]">{formatBytes(world.bytes, language)}</span>
                </dd>
                {openUrl && (
                  <>
                    <dt className="text-[var(--ink-faint)]">{tr('details.read')}</dt>
                    <dd>
                      <a href={openUrl} className="text-[var(--primary)]! hover:underline">
                        {tr('actions.openChronicle')}
                        <span className="sr-only"> {name}</span>
                      </a>
                    </dd>
                  </>
                )}
              </dl>
              <div className="min-w-0 max-[69rem]:col-span-full">
                <EndStatePanel
                  eventCount={world.eventCount}
                  endState={expansion?.endState}
                  loading={expansionLoading}
                  error={expansionError && !expansion}
                />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * The row's compatibility, in the row.
 *
 * This used to live only in a `title` attribute on a greyed-out name, which meant the library
 * looked like it had lost half the worlds on disk and said why only to a reader who happened
 * to rest a pointer on one. A world that still opens says so; one that does not says why, in
 * the place the eye already is.
 */
function SchemaChip({ verdict }: { verdict: SchemaVerdict }) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', key, values);
  if (verdict.state === 'current') return null;

  const label =
    verdict.state === 'older'
      ? tr('schema.older', { version: verdict.version ?? '' })
      : verdict.state === 'too-new'
        ? tr('schema.newer', { version: verdict.version ?? '' })
        : verdict.state === 'too-old'
          ? tr('schema.tooOld', { version: verdict.version ?? '' })
          : tr('schema.unreadable');

  const tone =
    verdict.state === 'older'
      ? 'border-[var(--rule)] text-[var(--ink-faint)]'
      : 'border-[var(--error)] text-[var(--error)]';

  return (
    <span
      title={verdict.summary}
      className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[11px] tracking-wide uppercase ${tone}`}
    >
      {label}
    </span>
  );
}

const PREVIEW_COLOURS: Record<Biome, [number, number, number]> = {
  Ocean: [42, 74, 105],
  Lake: [74, 120, 158],
  Glacier: [236, 240, 244],
  Tundra: [168, 172, 158],
  Taiga: [70, 100, 82],
  TemperateForest: [70, 118, 74],
  Grassland: [140, 164, 90],
  Steppe: [176, 168, 112],
  Desert: [206, 186, 134],
  Savanna: [186, 170, 96],
  TropicalForest: [46, 106, 62],
  Wetland: [96, 122, 104],
  Alpine: [148, 146, 148],
};

function EndStatePanel({
  eventCount,
  endState,
  loading,
  error,
}: {
  eventCount?: number | null;
  endState?: WorldEndState;
  loading: boolean;
  error: boolean;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', key, values);
  if (error) {
    return (
      <p className="min-w-0 flex-1 text-sm text-[var(--ink-faint)]">{tr('loading.endStateError')}</p>
    );
  }

  if (loading || !endState) {
    return (
      <p className="min-w-0 flex-1 text-sm text-[var(--ink-faint)]">{tr('loading.endState')}</p>
    );
  }

  const standing = endState.civilizations.filter((civ) => civ.endedYear === undefined);
  const inhabited = endState.settlements.filter((settlement) => settlement.abandonedYear === undefined);
  const cities = inhabited.filter((settlement) => settlement.tier === 'City');
  const extant = endState.dynasties.filter((house) => house.endedYear === undefined);
  const openWars = endState.wars.filter((war) => war.endedYear === undefined);
  const activeRoutes = endState.tradeRoutes.filter((route) => route.endedYear === undefined);
  const livingFaiths = endState.religions.filter((faith) => faith.endedYear === undefined);
  const realms = [...endState.civilizations].sort((a, b) => {
    const aGone = a.endedYear !== undefined;
    const bGone = b.endedYear !== undefined;
    if (aGone !== bGone) return aGone ? 1 : -1;
    return b.population - a.population;
  });

  const stats: { label: string; value: string }[] = [
    {
      label: tr('endState.civilizations'),
      value: `${standing.length} / ${endState.civilizations.length}`,
    },
    {
      label: tr('endState.settlements'),
      value: `${inhabited.length} · ${tr(cities.length === 1 ? 'endState.city' : 'endState.cities', { count: cities.length })}`,
    },
    {
      label: tr('endState.houses'),
      value: `${extant.length} / ${endState.dynasties.length}`,
    },
    {
      label: tr('endState.wars'),
      value: `${openWars.length} / ${endState.wars.length}`,
    },
    {
      label: tr('endState.trade'),
      value: `${activeRoutes.length} / ${endState.tradeRoutes.length}`,
    },
    {
      label: tr('endState.faiths'),
      value: `${livingFaiths.length} / ${endState.religions.length}`,
    },
    { label: tr('endState.battles'), value: endState.battles.toLocaleString(language === 'fr' ? 'fr-FR' : undefined) },
    { label: tr('endState.artifacts'), value: endState.artifacts.toLocaleString(language === 'fr' ? 'fr-FR' : undefined) },
    { label: tr('endState.holySites'), value: endState.holySites.toLocaleString(language === 'fr' ? 'fr-FR' : undefined) },
  ];

  if (eventCount != null) {
    stats.unshift({ label: tr('endState.events'), value: eventCount.toLocaleString(language === 'fr' ? 'fr-FR' : undefined) });
  }

  return (
    <div className="min-w-0 flex-1">
      <div className="he-label mb-2">{tr('endState.yearEnd')}</div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label}>
            <div className="text-[11px] text-[var(--ink-faint)]">{stat.label}</div>
            <div className="he-data">{stat.value}</div>
          </div>
        ))}
      </div>
      {realms.length > 0 && (
        <ol className="mt-3 columns-1 gap-x-6 text-sm sm:columns-2">
          {realms.map((civ) => (
            <li key={civ.name} className="mb-1 flex break-inside-avoid items-baseline justify-between gap-3">
              <span className={civ.endedYear === undefined ? '' : 'text-[var(--ink-faint)] line-through'}>
                {civ.name}
              </span>
              <span className="he-data shrink-0 text-[var(--ink-faint)]">
                {civ.population.toLocaleString(numberLocale(language))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function WorldThumb({
  preview,
  loading,
  error,
}: {
  preview?: WorldPreview;
  loading: boolean;
  error: boolean;
}) {
  const { language } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!preview || !canvasRef.current) return;
    paintPreview(canvasRef.current, preview);
  }, [preview]);

  return (
    <div className="relative h-32 w-32 shrink-0 overflow-hidden border border-[var(--rule)] bg-[var(--canvas)]">
      {loading && (
        <p className="absolute inset-0 flex items-center justify-center p-2 text-center text-[11px] text-[var(--ink-faint)]">
          {translateIn(language, 'library', 'loading.terrain')}
        </p>
      )}
      {error && (
        <p className="absolute inset-0 flex items-center justify-center p-2 text-center text-[11px] text-[var(--ink-faint)]">
          {translateIn(language, 'library', 'loading.terrainError')}
        </p>
      )}
      <canvas
        ref={canvasRef}
        width={128}
        height={128}
        className={`h-full w-full ${preview ? '' : 'opacity-0'}`}
      />
    </div>
  );
}

function paintPreview(
  canvas: HTMLCanvasElement,
  preview: WorldPreview,
) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const { size, height, biome, flags, minHeight, maxHeight } = preview;
  canvas.width = size;
  canvas.height = size;
  const image = context.createImageData(size, size);
  const span = Math.max(1e-6, maxHeight - minHeight);
  const seaByte = ((0 - minHeight) / span) * 255;

  for (let i = 0; i < size * size; i++) {
    const biomeName = BIOME_ORDER[biome[i]] ?? 'Ocean';
    let [r, g, b] = PREVIEW_COLOURS[biomeName] ?? [120, 120, 120];
    const heightByte = height[i];
    const submerged = heightByte < seaByte;
    if (!submerged) {
      const relief = 0.82 + ((heightByte - seaByte) / Math.max(1, 255 - seaByte)) * 0.42;
      r = Math.min(255, r * relief);
      g = Math.min(255, g * relief);
      b = Math.min(255, b * relief);
    }
    if ((flags[i] & FLAG_COAST) !== 0) {
      r = Math.min(255, r * 0.82);
      g = Math.min(255, g * 0.86);
      b = Math.min(255, b * 0.94);
    }
    const offset = i * 4;
    image.data[offset] = r;
    image.data[offset + 1] = g;
    image.data[offset + 2] = b;
    image.data[offset + 3] = 255;
  }

  context.imageSmoothingEnabled = false;
  context.putImageData(image, 0, 0);
}

function IconAction({
  href,
  disabled,
  destructive,
  label,
  onClick,
  children,
}: {
  href?: string;
  disabled?: boolean;
  destructive?: boolean;
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  const className = destructive
    ? 'inline-flex size-9 items-center justify-center rounded text-[var(--ink-faint)] transition-colors hover:text-[var(--error)] disabled:pointer-events-none disabled:opacity-35'
    : 'inline-flex size-9 items-center justify-center rounded text-[var(--ink-faint)] transition-colors hover:text-[var(--primary)] disabled:pointer-events-none disabled:opacity-35';

  if (href && !disabled) {
    return (
      <a href={href} title={label} aria-label={label} className={className}>
        {children}
      </a>
    );
  }

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {children}
    </button>
  );
}

function matchesQuery(world: SavedWorld, needle: string): boolean {
  const params = worldParams(world);
  const haystack = [
    world.worldName,
    world.designation,
    world.name,
    world.engineVersion,
    String(world.seed ?? params?.seed ?? ''),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

function worldParams(world: SavedWorld): RunParams | null {
  return world.params ?? null;
}

function viewerUrl(world: string): string {
  return `${import.meta.env.BASE_URL}?world=${encodeURIComponent(world)}`;
}

function formatExportDate(value: string | undefined): string {
  if (!value) return '—';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return `${date.toISOString().replace('T', ' ').slice(0, 16)}Z`;
}

function formatBytes(bytes: number, language: string): string {
  const [b, kb, mb] = language === 'fr' ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'];
  if (bytes < 1024) return `${bytes} ${b}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} ${kb}`;
  const size = (bytes / (1024 * 1024)).toLocaleString(language, {
    minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false,
  });
  return `${size} ${mb}`;
}

function translateRerunReason(reason: string | null | undefined, language: string): string {
  const key = 'details.noRecipe';
  const fallback = 'No generation recipe. Use the original CLI command.';
  if (!reason || reason === fallback) return translateIn(language, 'library', key);
  return translateIn(language, 'library.rerunReasons', reason);
}

function schemaSummary(verdict: SchemaVerdict, language: string): string {
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'library', `schemaSummary.${key}`, values);
  switch (verdict.state) {
    case 'current':
      return tr('current', { version: verdict.version ?? '' });
    case 'older':
      return tr('older', {
        version: verdict.version ?? '',
        count: verdict.missing.length,
        additions: translateIn(language, 'library', verdict.missing.length === 1
          ? 'schemaSummary.addition.one'
          : 'schemaSummary.addition.other', { count: verdict.missing.length }),
      });
    case 'too-new':
      return tr('tooNew', { version: verdict.version ?? '', max: SCHEMA_VERSION });
    case 'too-old':
      return tr('tooOld', { version: verdict.version ?? '', min: MIN_SCHEMA_VERSION });
    case 'unreadable':
      return tr('unreadable');
  }
}
