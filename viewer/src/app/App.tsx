import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { disasterLives, linkedDisaster } from './disasterLives';
import { CAN_GENERATE } from './generate';
import { canonicalWorldUrl, hashParams, href, linkedEra, linkedYear, useRoute, type Route } from './router';
import { CosmologyPage } from './components/CosmologyPanel';
import { FormationPage } from './components/FormationPage';
import { SiteFooter, SiteNav, generateHref } from './components/SiteChrome';
import { WorldNav } from './components/WorldNav';
import { OriginNote } from './components/OriginBadge';
import { peopleById } from './origins';
import { AuthoredOverview, AuthoredPeoplePage } from './views/Authored';
import { PeopleForm } from './views/PeopleForm';
import { ScheduleForm } from './views/ScheduleForm';
import { TensionSheet } from './views/TensionSheet';
import { SummaryLink, SummaryPage } from './views/SummarySheet';
import { hasSummary } from './summarySheet.ts';
import { loadWorld, WorldLoadError, type LoadProgress, type World } from './store';
import { LanguageProvider, useLanguage } from './i18n/LanguageProvider';
import { errorMessage } from './i18n/french.ts';
import { usePageText } from './i18n/pageText';
import { translateIn } from './i18n/translations.ts';
import { localizeWorld } from './i18n/world.ts';
import {
  kindOf,
  type Artifact,
  type Battle,
  type Civilization,
  type Culture,
  type Dynasty,
  type Figure,
  type HolySite,
  type HouseOfLetters,
  type Region,
  type Religion,
  type Settlement,
  type TradeRoute,
  type War,
} from './types';
import {
  ArtifactPage,
  BattlePage,
  CivilizationPage,
  CulturePage,
  DynastyPage,
  HolySitePage,
  RegionPage,
  ReligionPage,
  SettlementPage,
  TradeRoutePage,
  WarPage,
} from './views/EntityPages';
import {
  ArtifactList,
  CivilizationList,
  CultureList,
  DisasterList,
  DynastyList,
  FigureList,
  HolySiteList,
  Overview,
  PlagueList,
  RegionList,
  ReligionList,
  SettlementList,
  TradeRouteList,
  Timeline,
  WarList,
} from './views/Lists';
import { FigurePage } from './views/FigurePage';
import { HouseOfLettersList, HouseOfLettersPage } from './views/HouseOfLetters';
import { CustomsPage } from './views/Customs';
import { LegendsPage } from './views/Legends';
import { NaturePage } from './views/Nature';
import { TravelPage } from './views/Travel';
import { PaperPage, PapersPage } from './views/Papers';
import { SecretsPage } from './views/Secrets';
import { RuinsPage } from './views/Ruins';
import { ClaimPage, KnowledgePage } from './views/Knowledge';
import { MapPage } from './views/MapPage';
import { WorldsLibrary } from './views/WorldsLibrary';

/** Where the CLI writes by default. */
const DEFAULT_WORLD = `${import.meta.env.BASE_URL}/worlds/${import.meta.env.HISTORIA_SITE_WORLD || 'world.json'}`.replace(/\/{2,}/g, '/');

/**
 * A different export can be selected without rebuilding the static viewer.
 * Relative paths are resolved by fetch against the viewer page, so
 * `?world=worlds/custom.json` also works when the viewer has a base path.
 *
 * Accepted before the `#` (canonical — it survives navigation) or inside it,
 * which is where the parameter lands when appended to a copied deep link.
 *
 * Under the dev server, omitting `world` opens the Worlds Library instead of
 * assuming `worlds/world.json`. A built viewer still falls back to that default.
 */
function requestedWorldUrl(): string | null {
  const search = new URLSearchParams(window.location.search).get('world')?.trim();
  return search || hashParams().get('world')?.trim() || null;
}

function selectedWorldUrl(): string {
  return requestedWorldUrl() || DEFAULT_WORLD;
}

function AppContent() {
  const { language } = useLanguage();
  const [loaded, setWorld] = useState<World | null>(null);
  const world = loaded && localizeWorld(loaded, language);
  const [error, setError] = useState<LoadError | null>(null);
  const [progress, setProgress] = useState<LoadProgress>();
  const route = useRoute();
  const { t } = useLanguage();
  const browseLibrary = CAN_GENERATE && requestedWorldUrl() === null;
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (browseLibrary) return;
    const canonical = canonicalWorldUrl(window.location.href);
    if (canonical) window.history.replaceState(window.history.state, '', canonical);

    // Loaded once for the lifetime of the app. Routing is client-side precisely so
    // that navigating between entities never re-fetches or re-parses a file that
    // can run to tens of megabytes.
    loadWorld(selectedWorldUrl(), undefined, setProgress)
      .then(setWorld)
      .catch((cause: unknown) =>
        setError({
          message: cause instanceof Error ? cause.message : String(cause),
          reason: cause instanceof WorldLoadError ? cause.reason : 'unreadable',
        }),
      );
  }, [browseLibrary]);

  useEffect(() => {
    if (!world) return;

    const designation = world.export.world.designation;
    const previous = document.title;
    document.title = designation
      ? `${designation} — Historia Extera`
      : 'Historia Extera';
    return () => {
      document.title = previous;
    };
  }, [world]);

  // Hash navigation replaces the document inside a single scrolling column.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const bookmark = route.path === '/timeline' && window.history.state?.timelineBookmark;
    main.scrollTop = bookmark?.top ?? 0;
    const source = bookmark && main.querySelectorAll('a')[bookmark.link];
    if (source && source.hash === bookmark.hash) {
      source.focus({ preventScroll: true });
      // Reflow after resizing or switching language can move the link off screen.
      source.scrollIntoView({ block: 'nearest' });
    } else {
      main.focus({ preventScroll: true });
    }
  }, [route.path, world]);

  if (browseLibrary) return <WorldsLibrary />;
  if (error) return <LoadFailure {...error} />;
  if (!world) return <Loading progress={progress} />;

  const isMap = route.path === '/map';
  // Every entity page now reads as facts beside a chronicle, which is the layout the war page
  // was widened for — so they all get the same width rather than the old 720px prose column,
  // which squeezed two columns into one column's worth of room.
  const isSummary = route.path.startsWith('/summary/');
  const isEntity = route.path.includes(':') && !route.path.startsWith('/authored/') && !isSummary;
  const innerWidth = isMap || route.path === '/timeline'
    ? 'w-full'
    : isEntity || route.path.startsWith('/authored/')
      ? 'mx-auto w-full max-w-[1480px]'
      : 'mx-auto w-full max-w-6xl';

  return (
    <div className="he-app flex h-dvh flex-col overflow-hidden">
      <SiteNav active="reading" />
      <button
        type="button"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[var(--panel)] focus:p-3"
        onClick={() => mainRef.current?.focus()}
      >
        {t('nav.skip')}
      </button>
      <OlderSchemaBanner world={world} />
      <div className="he-app-body flex min-h-0 flex-1 flex-col sm:flex-row">
        <WorldNav world={world} activePath={route.path} />
        <main
          ref={mainRef}
          tabIndex={-1}
          aria-label={t('nav.reading')}
          onClickCapture={(event) => {
            if (route.path !== '/timeline') return;
            const link = (event.target as Element).closest('a');
            if (!link) return;
            const main = event.currentTarget;
            window.history.replaceState({
              ...window.history.state,
              timelineBookmark: {
                top: main.scrollTop,
                link: Array.from(main.querySelectorAll('a')).indexOf(link),
                hash: link.hash,
              },
            }, '');
          }}
          className={`min-h-0 min-w-0 flex-1 ${
            isMap ? 'flex min-h-0 overflow-hidden' : 'overflow-y-auto px-4 py-4 sm:py-6 md:px-8'
          }`}
        >
          {isMap ? (
            renderRoute(world, route)
          ) : (
            <div className={innerWidth}>
              {isEntity && <OriginNote world={world} id={route.path.replace(/^\//, '')} />}
              {isEntity && <SummaryNote world={world} id={route.path.replace(/^\//, '')} />}
              {renderRoute(world, route)}
            </div>
          )}
        </main>
      </div>
      <SiteFooter fluid />
    </div>
  );
}

/** A culture has no sheet of its own: its realm has one, when there is only one realm. */
function SummaryNote({ world, id }: { world: World; id: string }) {
  const realms = id.startsWith('cul:') ? world.export.civilizations.filter(({ cultureId }) => cultureId === id) : [];
  const about = realms.length === 1 ? realms[0].id : id;
  return hasSummary(about) ? <p className="mb-3 text-right text-sm"><SummaryLink id={about} /></p> : null;
}

/** Keep the warning visible without pushing the chronicle off small screens. */
function OlderSchemaBanner({ world }: { world: World }) {
  const [dismissed, setDismissed] = useState(false);
  const { language, t } = useLanguage();
  const { schema } = world;
  if (schema.state !== 'older' || dismissed) return null;

  return (
    <div className="flex shrink-0 items-start gap-3 border-b border-[var(--rule)] bg-[var(--surface-container-low)] px-3 text-sm text-[var(--ink-soft)] md:px-6">
      <details className="min-w-0 flex-1">
        <summary className="cursor-pointer py-2 hover:text-[var(--primary)]">
          {t('app.older', { version: schema.version ?? '' })}
        </summary>
        <div className="max-h-[30dvh] overflow-y-auto pb-3" tabIndex={0}>
          <p>{t('app.missing')}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {schema.missing.map(feature => (
              <li key={feature}>{translateIn(language, 'schemaFeatures', feature)}</li>
            ))}
          </ul>
        </div>
      </details>
      <button type="button" onClick={() => setDismissed(true)} className="shrink-0 py-2 text-[var(--primary)]">
        {t('app.dismiss')}
      </button>
    </div>
  );
}

function renderRoute(world: World, { path, params }: Route) {
  const target = path.replace(/^\//, '');

  switch (target) {
    case '':
      return <Overview world={world} />;
    case 'map':
    case 'timeline': {
      const episode = linkedDisaster(world, params.get('episode'));
      const year = linkedYear(params.get('year'), world.export.meta) ?? episode?.event.year;
      const key = `${year}/${episode?.event.id}`;
      return target === 'map'
        ? <MapPage key={key} era={linkedEra(params.get('era'))} source={selectedWorldUrl()} world={world} initialYear={year} episode={episode} />
        : <Timeline key={key} world={world} initialYear={year} episode={episode} />;
    }
    case 'cosmology':
      return <CosmologyPage world={world} />;
    case 'formation':
      return <FormationPage world={world} />;
    case 'knowledge':
      return <KnowledgePage world={world} />;
    case 'civ':
      return <CivilizationList world={world} />;
    case 'war':
      return <WarList world={world} />;
    case 'set':
      return <SettlementList world={world} />;
    case 'rte':
      return <TradeRouteList world={world} />;
    case 'dyn':
      return <DynastyList world={world} />;
    case 'fig':
      return <FigureList world={world} />;
    case 'rel':
      return <ReligionList world={world} />;
    case 'hol':
      return <HolySiteList world={world} />;
    case 'lib':
      return <HouseOfLettersList world={world} />;
    case 'ruins':
      return <RuinsPage world={world} />;
    case 'legends':
      return <LegendsPage world={world} />;
    case 'nature':
      return <NaturePage world={world} />;
    case 'travel':
      return <TravelPage world={world} params={params} />;
    case 'customs':
      return <CustomsPage world={world} />;
    case 'papers':
      return <PapersPage world={world} />;
    case 'secrets':
      return <SecretsPage world={world} params={params} />;
    case 'art':
      return <ArtifactList world={world} />;
    case 'plague':
      return <PlagueList world={world} />;
    case 'disaster':
      return <DisasterList world={world} />;
    case 'cul':
      return <CultureList world={world} />;
    case 'reg':
      return <RegionList world={world} />;
    default:
      break;
  }

  // Written peoples go by their id in the pack. One may have no realm to stand for it.
  const { authored } = world.export;
  if (authored && target === 'authored') return <AuthoredOverview world={world} authored={authored} />;
  if (target === 'sheets') return <PeopleForm world={world} />;
  if (authored && target === 'schedule') return <ScheduleForm world={world} authored={authored} />;
  if (authored && target.startsWith('authored/')) {
    const [people, other] = target.split('/').slice(1).map((id) => peopleById(world, decodeURIComponent(id)));
    if (people && other && people !== other) {
      const [one, two] = [people, other].map((side) => world.byId.get(side.civilizationId ?? ''));
      if (one && two) return <TensionSheet world={world} one={one as Civilization} other={two as Civilization} />;
    } else if (people && target.split('/').length === 2) return <AuthoredPeoplePage key={people.id} world={world} authored={authored} people={people} />;
  }

  if (target.startsWith('summary/')) {
    const about = target.slice('summary/'.length);
    return hasSummary(about) && world.byId.has(about) ? <SummaryPage key={about} world={world} id={about} /> : <NotFound id={target} />;
  }

  // Nor has a paper: it is addressed by its place in the list, which other papers name it by.
  if (target.startsWith('papers/')) {
    const index = Number(target.slice('papers/'.length));
    return world.export.features?.papers?.all?.[index] ? <PaperPage key={index} world={world} index={index} /> : <NotFound id={target} />;
  }

  // A claim has no entity id of its own — it is numbered within the life that made it — so the
  // section addresses one as `knowledge/<claimant>/<n>`, which is the same pair a transition and
  // a tome use to name it.
  if (target.startsWith('knowledge/')) {
    return <ClaimPage world={world} claimKey={target.slice('knowledge/'.length)} />;
  }

  const episodeRoute = /^(?:(fig:\d+)\/)?disaster\/(\d+)$/.exec(target);
  if (episodeRoute) {
    const record = disasterLives(world).get(Number(episodeRoute[2]));
    if (!record) return <NotFound id={target} />;
    const figureId = episodeRoute[1];
    if (!figureId) return <DisasterList world={world} record={record} />;
    const figure = world.byId.get(figureId) as Figure | undefined;
    if (figure && [record.namedDead, record.wounded, record.remembered].some(ids => ids.includes(figure.id))) {
      return <FigurePage key={target} world={world} figure={figure} disaster={record} />;
    }
    return <NotFound id={target} />;
  }

  // Anything else is an entity id, which is also its route — the readable id format
  // means no separate slug scheme is needed.
  const entity = world.byId.get(target);
  if (!entity) return <NotFound id={target} />;

  switch (kindOf(target)) {
    case 'civ':
      return <CivilizationPage world={world} civ={entity as Civilization} />;
    case 'set':
      return <SettlementPage world={world} settlement={entity as Settlement} />;
    case 'rte':
      return <TradeRoutePage world={world} route={entity as TradeRoute} />;
    case 'dyn':
      return <DynastyPage world={world} house={entity as Dynasty} />;
    case 'fig':
      return <FigurePage world={world} figure={entity as Figure} />;
    case 'reg':
      return <RegionPage world={world} region={entity as Region} />;
    case 'cul':
      return <CulturePage world={world} culture={entity as Culture} />;
    case 'war':
      return <WarPage world={world} war={entity as War} />;
    case 'bat':
      return <BattlePage world={world} battle={entity as Battle} />;
    case 'rel':
      return <ReligionPage world={world} religion={entity as Religion} />;
    case 'hol':
      return <HolySitePage world={world} site={entity as HolySite} />;
    case 'lib':
      return <HouseOfLettersPage world={world} house={entity as HouseOfLetters} />;
    case 'art':
      return <ArtifactPage world={world} artifact={entity as Artifact} />;
    default:
      return <NotFound id={target} />;
  }
}

function Loading({ progress }: { progress?: LoadProgress }) {
  const { t, language } = useLanguage();
  const megabytes = (bytes: number) =>
    (bytes / 1e6).toLocaleString(language === 'fr' ? 'fr-FR' : 'en', { maximumFractionDigits: 0 });
  // Reading is most of it. The last tenth is indexing, which cannot say how far along it is.
  const fraction = !progress?.total
    ? undefined
    : progress.section === null ? 0.95 : Math.min(1, progress.bytes / progress.total) * 0.9;
  const section = progress?.section && ['figures', 'events', 'series'].includes(progress.section)
    ? progress.section
    : 'world';
  return (
    <div className="flex min-h-screen flex-col">
      <SiteNav active="reading" />
      <div className="flex flex-1 items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <p role="status" className="text-sm text-[var(--ink)]">{t('app.loading')}</p>
          <div
            role="progressbar"
            aria-label={t('app.loading')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={fraction === undefined ? undefined : Math.round(fraction * 100)}
            className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-container-high)]"
          >
            <div
              className={`h-full rounded-full bg-[var(--primary)] ${fraction === undefined ? 'opacity-35 motion-safe:animate-pulse' : 'transition-[width] duration-150'}`}
              style={{ width: `${(fraction ?? 1) * 100}%` }}
            />
          </div>
          <p className="mt-2 flex justify-between gap-4 text-xs text-[var(--ink-faint)] tabular-nums">
            <span>{progress && t(progress.section === null ? 'app.loading.indexing' : `app.loading.${section}`)}</span>
            <span>
              {progress && (progress.total
                ? t('app.loading.of', { read: megabytes(progress.bytes), total: megabytes(progress.total) })
                : t('app.loading.read', { read: megabytes(progress.bytes) }))}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

interface LoadError {
  message: string;
  /** `missing` gets the "generate one" help; the others are about the file that was found. */
  reason: WorldLoadError['reason'] | 'unreadable';
}

const FAILURE_TITLES: Record<LoadError['reason'], string> = {
  missing: 'No world to show',
  'too-large': 'This world is too large to open here',
  malformed: 'This file is not a world the viewer can read',
  unreadable: 'This world could not be opened',
};

function LoadFailure({ message, reason }: LoadError) {
  const t = usePageText();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteNav active="reading" />
      <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-16">
        <h1 className="he-headline-md">{t(FAILURE_TITLES[reason])}</h1>
        <pre className="he-data mt-4 overflow-x-auto rounded-lg border border-[var(--rule)] bg-[var(--panel)] p-4 whitespace-pre-wrap">
          {errorMessage(t.language, message)}
        </pre>

        {CAN_GENERATE && (
          <p className="mt-4 text-sm">
            <a href={import.meta.env.BASE_URL} className="text-[var(--accent)] underline">
              {t('Worlds library')}
            </a>
            {' · '}
            <a href={generateHref()} className="text-[var(--accent)] underline">
              {t('Simulate one now')}
            </a>
          </p>
        )}

        {reason === 'missing' && (
          <>
            <p className="mt-4 text-sm text-[var(--ink-soft)]">
              {t('Or generate one from the repository root, then reload:')}
            </p>
            <pre className="mt-2 overflow-x-auto rounded border border-[var(--rule)] bg-[var(--panel)] p-3 text-sm">
              dotnet run --project src/HistoryEngine.Cli -- --seed 42
            </pre>
          </>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}

function NotFound({ id }: { id: string }) {
  const t = usePageText();
  return (
    <div className="py-12 text-center">
      <h1 className="he-headline-md">{t('Nothing here')}</h1>
      <p className="mt-2 text-sm text-[var(--ink-soft)]">
        {t.rich('{id} is not in this world file.', {
          id: <code className="rounded bg-[var(--panel)] px-1.5 py-0.5">{id}</code>,
        })}
      </p>
      <a href={href('/')} className="mt-4 inline-block text-sm text-[var(--accent)] underline">
        {t('Back to the overview')}
      </a>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
