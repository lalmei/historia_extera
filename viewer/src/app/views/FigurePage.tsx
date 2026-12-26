import { DisasterEpisode } from '../components/DisasterEpisode';
import { ArtifactTable } from './EntityPages';
import { useLanguage } from '../i18n/LanguageProvider';
import { dataText } from '../narrate';
import { loreLabel } from '../i18n/lore.ts';
import { capital, phrase } from '../i18n/french.ts';
import { translateIn } from '../i18n/translations.ts';
import { beforeHouse, lettersAt, lettersTitle } from '../letters.ts';
import { useEffect, useMemo, useState } from 'react';
import { disasterForMemory, type DisasterLives } from '../disasterLives';
import { WithArms } from '../components/CoatOfArms';
import { EventList } from '../components/EventList';
import { JourneyDialog } from '../components/JourneyDialog';
import { QuestTrail } from '../components/QuestTrail';
import { LaterAccounts } from '../components/Legends';
import { accountsOf, isLegend } from '../legends';
import { journeyOutcomeAt, recordedItinerary, type RecordedItinerary } from '../journey';
import {
  FigureHero,
  KnownForPanel,
  LifeSummary,
  LifeArcPanel,
  RelationshipConstellation,
  RipplesPanel,
  StandingReadout,
} from './FigureLife';
import {
  affinityAt,
  bondsAt,
  buildBiographyEpisodes,
  disputeAt,
  historicalSignificance,
  standingAt,
  groupJourneys,
  buildLifeArc,
  lifeVantages,
  plotAt,
  relationshipImportance,
  relationshipReading,
  tiesUntoldAt,
  undertakingAt,
  visibleMemoryAt,
  type BiographyEpisode,
  type LifeContext,
} from '../biography';
import {
  Badge,
  Dials,
  EntityLink,
  Field,
  NotInThisExport,
  Panel,
  yearRange,
} from '../components/common';
import { href } from '../router';
import {
  cultureOf,
  dynastyOf,
  figures,
  treasuresOwnedBy,
  warOf,
  worksMadeBy,
  booksAbout,
  type World,
} from '../store';
import {
  AFFINITY_ORIGIN_LABELS,
  AFFINITY_OUTCOME_LABELS,
  AFFINITY_STAGE_LABELS,
  APPARITION_LABELS,
  BETRAYAL_CAUSE_LABELS,
  BETRAYAL_TIE_LABELS,
  bondRoleLabel,
  CAMPAIGN_ROLE_LABELS,
  CAREER_FAMILY_LABELS,
  JOURNEY_KIND_LABELS,
  JOURNEY_OUTCOME_LABELS,
  CLAIM_VERDICT_LABELS,
  DEATH_LABELS,
  FATE_LABELS,
  DISPUTE_CAUSE_LABELS,
  DISPUTE_OUTCOME_LABELS,
  DISPUTE_STAGE_LABELS,
  MEMORY_LABELS,
  OCCUPATION_LABELS,
  CRAFT_GRADE_LABELS,
  SAILOR_GRADE_LABELS,
  CRAFT_LABELS,
  ORIGIN_LABELS,
  PLOT_CAUSE_LABELS,
  PLOT_OBJECTIVE_LABELS,
  PLOT_OUTCOME_LABELS,
  PLOT_PHASE_LABELS,
  PLOT_TIE_LABELS,
  kindOf,
  type Affinity,
  type Betrayal as BetrayalRecord,
  type Campaign,
  type EntityId,
  type Figure,
  type Dispute,
  type FigureInjury,
  type HistoryEvent,
  type Journey,
  type Plot,
  type SalientMemory,
  type Undertaking,
} from '../types';
import { specialtyName } from '../trades.ts';

import { EntityColumns } from '../components/EntityColumns';
import { LegendsAbout } from './Legends';
import { PapersAbout } from './Papers';
import { SecretsHere } from './Secrets';
import { dispositionDials } from './valueDials';

export function FigurePage({ world, figure, disaster }: { world: World; figure: Figure; disaster?: DisasterLives }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const lastYear = world.export.meta.endYear;
  const firstYear = Math.max(world.export.meta.startYear, figure.birthYear);
  const initialYear = disaster?.event.year ?? lastYear;
  const [selectedYear, setSelectedYear] = useState(initialYear);

  useEffect(() => {
    setSelectedYear(initialYear);
  }, [figure.id, initialYear]);

  // One resolver for every whole-life derivation, so they all read the same world without any
  // of them importing the store.
  const life: LifeContext = useMemo(
    () => ({
      language,
      endYear: lastYear,
      figureOf: (id) => (kindOf(id) === 'fig' ? (world.byId.get(id) as Figure | undefined) : undefined),
      eventsFor: (id) => world.eventsFor(id),
      nameOf: (id) => world.nameOf(id),
      realmAt: (id, year) => world.timeline.realmAt(id, year),
      warEndOf: (id) => warOf(world, id)?.endYear,
    }),
    [world, lastYear, language],
  );

  const atLatest = selectedYear === lastYear;
  const deathYear = figure.deathYear;
  const deadAtPoint = deathYear !== undefined && deathYear <= selectedYear;
  // The year the whole-life panels read the world at. Past a person's death the selected year
  // stops telling you anything about them — a page left on the record's final year would report
  // someone six centuries dead as holding no office and knowing nobody — so those panels stand
  // at the last year the person was in the world, and say that they are doing so.
  const pointYear = Math.min(selectedYear, deathYear ?? lastYear);
  const allEvents = world.eventsFor(figure.id);
  const visibleEvents = allEvents.filter((event) => event.year <= selectedYear);
  const visibleTitles = figure.titles
    .filter((title) => title.fromYear <= selectedYear)
    .map((title) => ({
      ...title,
      toYear:
        title.toYear !== undefined && title.toYear <= selectedYear ? title.toYear : undefined,
    }));
  const activeTitle =
    visibleTitles.find((title) => title.toYear === undefined) ??
    [...visibleTitles].sort((a, b) => b.fromYear - a.fromYear)[0];

  // A rank is never laid down, so the operative rung is simply the last one reached by the
  // year being read — the same shape the titles above have, minus the ending.
  const visibleService = figure.service.filter((step) => step.year <= selectedYear);
  const rank = visibleService[visibleService.length - 1];

  const visibleLetters = lettersAt(figure, selectedYear);
  const post = visibleLetters[visibleLetters.length - 1];

  const house = dynastyOf(world, figure.dynastyId);
  const culture = cultureOf(world, figure.cultureId);
  const occupationEvent = [...visibleEvents]
    .reverse()
    .find((event) => event.kind === 'OccupationTaken');
  // A grade is never laid down, so the operative stage is the last one reached by the year being
  // read — the same shape the ranks above have.
  const visibleGrades = (figure.grades ?? []).filter((step) => step.year <= selectedYear);
  const grade = visibleGrades[visibleGrades.length - 1];

  // A guildsman is named by their craft where the export carries one: "Smith" says what
  // "Guild" cannot, and the craft outlives the guild membership that gave it. With a grade it is
  // named the way the rolls named it — "Master mason" — because that is the distinction the
  // ladder exists to draw, and a page that showed only "Mason" would hide it.
  const craftName =
    figure.craft && figure.craft !== 'None'
      ? grade && grade.grade !== 'None'
        ? figure.craft === 'Sailor'
          ? tr(SAILOR_GRADE_LABELS[grade.grade])
          : `${tr(CRAFT_GRADE_LABELS[grade.grade])} ${(tr(CRAFT_LABELS[figure.craft]) ?? figure.craft).toLowerCase()}`
        : (tr(CRAFT_LABELS[figure.craft]) ?? figure.craft)
      : undefined;
  const craftLabel = craftName && figure.specialty ? `${craftName} · ${specialtyName(figure.specialty, language, world.export.authored?.tradeNames)}` : craftName;
  const trade = atLatest
    ? craftLabel ??
      (figure.occupation && figure.occupation !== 'None'
        ? (tr(OCCUPATION_LABELS[figure.occupation]) ?? figure.occupation)
        : undefined)
    : occupationEvent?.data?.occupation;
  const role = activeTitle?.title ?? trade;
  const hasFamily =
    figure.motherId !== undefined ||
    figure.fatherId !== undefined ||
    figure.spouseIds.length > 0 ||
    figure.childIds.length > 0;
  const claimed = atLatest ? treasuresOwnedBy(world, figure.id) : [];
  // Scoped by the year rather than by `atLatest`, because what somebody has made is a fact about
  // a past year that stays true: a goldsmith dead three centuries still made the crown, and the
  // page at 400 should show the work of a man who died in 380.
  const works = useMemo(
    () => worksMadeBy(world, figure.id).filter((work) => work.createdYear <= selectedYear),
    [world, figure.id, selectedYear],
  );
  const writtenAbout = useMemo(
    () => booksAbout(world, figure.id).filter((book) => book.createdYear <= selectedYear && !isLegend(book)),
    [world, figure.id, selectedYear],
  );
  const accounts = useMemo(
    () => accountsOf(world, figure.id, selectedYear),
    [world, figure.id, selectedYear],
  );
  const arc = useMemo(
    () => buildLifeArc(figure, allEvents, life),
    [figure, allEvents, life],
  );
  const vantages = useMemo(() => lifeVantages(figure, arc, life), [figure, arc, life]);
  const lifeUndertakings = (figure.undertakings ?? [])
    .map((undertaking) => undertakingAt(undertaking, selectedYear))
    .filter((undertaking): undertaking is Undertaking => undertaking !== undefined)
    .sort((a, b) => {
      if (a.state === 'Active' && b.state !== 'Active') return -1;
      if (b.state === 'Active' && a.state !== 'Active') return 1;
      return (b.endYear ?? b.startYear) - (a.endYear ?? a.startYear);
    })
    .slice(0, 4);
  const importantRelationships = bondsAt(figure, selectedYear)
    .sort((a, b) => relationshipImportance(b) - relationshipImportance(a))
    .slice(0, 6);
  const tiesUntold = tiesUntoldAt(figure, selectedYear);
  const formativeMemories = (figure.memories ?? [])
    .filter((memory) => visibleMemoryAt(memory, selectedYear))
    .sort((a, b) => b.intensity - a.intensity || b.lastReinforcedYear - a.lastReinforcedYear)
    .slice(0, 6);
  const seenInTheSky = (figure.observations ?? [])
    .filter((observation) => observation.year <= selectedYear)
    .sort((a, b) => a.year - b.year);
  const heldAboutTheSky = (figure.claims ?? [])
    .filter((claim) => claim.year <= selectedYear)
    .map((claim) =>
      claim.settledYear !== undefined && claim.settledYear > selectedYear
        ? {
            ...claim,
            verdict: claim.register === 'Measured' ? ('Standing' as const) : ('NotTestable' as const),
            settledYear: undefined,
          }
        : claim,
    )
    .sort((a, b) => a.year - b.year);
  // Absent means an export written before schema 48, which the panel says outright rather than
  // showing a person with no friends. An empty list is a world that recorded none for them.
  const friendships = figure.affinities
    ?.map((affinity) => affinityAt(affinity, selectedYear))
    .filter((affinity): affinity is Affinity => affinity !== undefined)
    // Standing first, then the betrayals. Recency alone buries a turn under whatever acquaintance
    // went cold last, and the turn is the rarest thing on the page — a betrayal appears in about
    // one world in four, against friendships in the thousands.
    .sort((a, b) => {
      const rank = (affinity: Affinity) =>
        affinity.outcome === 'Open' ? 0 : affinity.outcome === 'Betrayed' ? 1 : 2;
      return rank(a) - rank(b) || (b.endYear ?? b.startYear) - (a.endYear ?? a.startYear);
    });
  // Absent means an export written before schema 51, for the reason friendships are. Not derived
  // from the friendship list: a marital betrayal has no friendship behind it, which is the whole
  // reason the record exists.
  const betrayals = figure.betrayals
    ?.filter((betrayal) => betrayal.year <= selectedYear)
    .sort((a, b) => b.year - a.year || a.otherId.localeCompare(b.otherId));
  const quarrels = (figure.disputes ?? [])
    .map((dispute) => disputeAt(dispute, selectedYear))
    .filter((dispute): dispute is Dispute => dispute !== undefined)
    .sort((a, b) => {
    if (a.outcome === 'Open' && b.outcome !== 'Open') return -1;
    if (b.outcome === 'Open' && a.outcome !== 'Open') return 1;
    return (b.endYear ?? b.startYear) - (a.endYear ?? a.startYear);
  });
  const conspiracies = (atLatest
    ? [...(figure.plots ?? [])]
    : (figure.plots ?? [])
        .map((plot) => plotAt(plot, figure.id, selectedYear))
        .filter((plot): plot is Plot => plot !== undefined)
  )
    .sort((a, b) => (b.endYear ?? b.startYear) - (a.endYear ?? a.startYear));
  const guardianships = (figure.guardianships ?? [])
    .filter((guardianship) => guardianship.startYear <= selectedYear)
    .map((guardianship) =>
      guardianship.endYear !== undefined && guardianship.endYear > selectedYear
        ? { ...guardianship, end: 'Ongoing' as const, endYear: undefined }
        : guardianship,
    )
    .sort(
    (a, b) => b.startYear - a.startYear || a.guardianId.localeCompare(b.guardianId),
  );
  const mentorships = (figure.mentorships ?? [])
    .filter((mentorship) => mentorship.startYear <= selectedYear)
    .sort(
    (a, b) => b.startYear - a.startYear || a.mentorId.localeCompare(b.mentorId),
  );
  const injuries = (figure.injuries ?? []).filter((injury) => injury.year <= selectedYear);
  const campaigns = (figure.campaigns ?? [])
    .filter((campaign) => campaign.year <= selectedYear)
    .map((campaign) => ({
      ...campaign,
      promotionYear:
        campaign.promotionYear !== undefined && campaign.promotionYear <= selectedYear
          ? campaign.promotionYear
          : undefined,
    }));
  const journeys = (figure.journeys ?? []).filter((journey) => journey.year <= selectedYear);
  const episodes = buildBiographyEpisodes(figure, allEvents, selectedYear);
  const positionPlace =
    activeTitle?.scopeId ??
    [...journeys].reverse().find((journey) => journey.returnSettlementId)?.returnSettlementId ??
    (atLatest ? figure.residenceSettlementId : undefined);
  const background =
    figure.background && figure.background.introducedYear <= selectedYear
      ? figure.background
      : undefined;
  const positionPlaceName = positionPlace ? world.nameOf(positionPlace) : undefined;
  // The header reads the same standing the panel below it does, at the same year, so the two
  // never disagree — a header showing a widow beside a readout showing a wife is the failure
  // mode that comes of deriving the summary twice.
  const standing = useMemo(() => standingAt(figure, pointYear, life), [figure, pointYear, life]);
  const significance = useMemo(
    () =>
      historicalSignificance(
        figure,
        allEvents,
        pointYear,
        life,
        treasuresOwnedBy(world, figure.id).length,
      ),
    [figure, allEvents, pointYear, life, world],
  );
  const hasLifeSummary =
    background !== undefined ||
    guardianships.length > 0 ||
    mentorships.length > 0 ||
    conspiracies.length > 0 ||
    lifeUndertakings.length > 0 ||
    importantRelationships.length > 0 ||
    formativeMemories.length > 0 ||
    quarrels.length > 0 ||
    seenInTheSky.length > 0 ||
    heldAboutTheSky.length > 0 ||
    injuries.length > 0;

  return (
    <div className="space-y-5">
      <FigureHero
        world={world}
        figure={figure}
        standing={standing}
        eyebrow={[role ? loreLabel(language, role, figure.sex) : (translateIn(language, 'inline', "Figure")), house?.name, culture?.name].filter(Boolean).join(' · ')}
        cultureId={figure.cultureId}
        recordStart={world.export.meta.startYear}
        recordEnd={lastYear}
        significance={significance.band}
        place={positionPlaceName}
      />
      <LifeSummary world={world} figure={figure} events={allEvents} throughYear={pointYear} ctx={life} />

      {disaster && selectedYear >= disaster.event.year && (
        <Panel title={translateIn(language, 'lists', 'disasterRecord')}>
          <DisasterEpisode world={world} event={disaster.event} view="figure" />
          {disaster.remembered.includes(figure.id) && <p>{translateIn(language, 'lists', 'remembered')}</p>}
          {disaster.namedDead.includes(figure.id) && <p>{translateIn(language, 'lists', 'namedDead')}</p>}
          {injuries.filter(injury => injury.sourceKind === 'DisasterStruck' && injury.year === disaster.event.year && injury.causeId === disaster.event.subject).map((injury, index) => (
            <p key={index}>{sentence(language, 'injury', injury.detail)} · {injury.permanent ? tr('permanent') : injury.recoveryYear <= selectedYear
              ? translateIn(language, 'inline', 'recovered by {v0}', { v0: injury.recoveryYear })
              : tr('still recovering')}<TravelRestrictions world={world} figure={figure} injury={injury} year={selectedYear} /></p>
          ))}
        </Panel>
      )}
      <LifeArcPanel
        arc={arc}
        birthYear={figure.birthYear}
        selectedYear={pointYear}
        onSelectYear={setSelectedYear}
      />

      <EntityColumns
        aside={
          <Panel title={translateIn(language, 'inline', "Chronicle")}>
            <EventList world={world} events={visibleEvents} viewpoint={figure.id} />
          </Panel>
        }
      >
        <Panel
          title={translateIn(language, 'inline', "Biography at a point in time")}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-[var(--ink-faint)]">
                {translateIn(language, 'inline', "Year")}{' '}
                <input
                  type="number"
                  aria-label={translateIn(language, 'inline', "Biography year")}
                  min={firstYear}
                  max={lastYear}
                  value={selectedYear}
                  onChange={(event) => {
                    const year = Number(event.target.value);
                    if (Number.isFinite(year)) {
                      setSelectedYear(Math.max(firstYear, Math.min(lastYear, year)));
                    }
                  }}
                  className="w-20 rounded border border-[var(--rule)] bg-[var(--input)] px-2 py-1 text-xs text-[var(--ink)]"
                />
              </label>
              <button
                type="button"
                onClick={() => setSelectedYear(lastYear)}
                disabled={atLatest}
                className="rounded border border-[var(--rule)] px-2 py-1 text-xs disabled:opacity-40"
              >
                {translateIn(language, 'inline', "Latest year")}
              </button>
            </div>
          }
        >
          <label htmlFor={`biography-year-${figure.id}`} className="block text-sm">
            {translateIn(language, 'inline', "Through year")} <strong>{selectedYear}</strong>
          </label>
          <input
            id={`biography-year-${figure.id}`}
            type="range"
            min={firstYear}
            max={lastYear}
            value={selectedYear}
            onChange={(event) => setSelectedYear(Number(event.target.value))}
            className="mt-2 w-full accent-[var(--primary)]"
          />
          <div className="mt-1 flex justify-between text-xs text-[var(--ink-faint)]">
            <span>{firstYear}</span>
            <span>{lastYear}</span>
          </div>
          {!atLatest && (
            <p className="mt-2 text-xs text-[var(--ink-faint)]">
              {translateIn(language, 'inline', "Later outcomes and facts without a historical snapshot are hidden.")}
            </p>
          )}

          <div className="mt-4 border-t border-[var(--rule)] pt-4">
            <StandingReadout
              world={world}
              figure={figure}
              year={selectedYear}
              ctx={life}
              vantages={vantages}
              place={positionPlaceName}
              onSelectYear={setSelectedYear}
            />
          </div>
        </Panel>

        <Panel title={translateIn(language, 'inline', "Known for")}>
          <KnownForPanel
            world={world}
            figure={figure}
            events={allEvents}
            throughYear={pointYear}
            ctx={life}
            artifactCount={treasuresOwnedBy(world, figure.id).length}
          />
        </Panel>

        <Panel title={translateIn(language, 'inline', "Those around them in {v0}", { v0: pointYear })}>
          <RelationshipConstellation world={world} figure={figure} year={pointYear} ctx={life} />
        </Panel>

        <Panel title={translateIn(language, 'inline', "Life at a glance")}>
          <div className="grid gap-5 lg:grid-cols-2">
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Position")}</h3>
              <p className="text-sm">
                {activeTitle ? (
                  <>
                    {loreLabel(language, activeTitle.title, figure.sex)}{translateIn(language, 'inline', " of  [views/EntityPages.tsx:1092]")}
                    <EntityLink world={world} id={activeTitle.scopeId ?? activeTitle.civilizationId} />
                  </>
                ) : (
                  trade ? tr(trade) : tr('No recorded adult position yet')
                )}
              </p>
              {activeTitle && trade && (
                <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Occupation")} · {trade ? tr(trade) : trade}</p>
              )}
              {rank && (
                <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Rank")} · {loreLabel(language, rank.title, figure.sex)}</p>
              )}
              {post && (
                <p className="mt-1 text-xs text-[var(--ink-faint)]">
                  {translateIn(language, 'letters', 'In letters')} ·{' '}
                  {post.houseId ? (
                    <>
                      {beforeHouse(world, language, post.title, post.houseId, figure.sex)}
                      <EntityLink world={world} id={post.houseId} />
                    </>
                  ) : (
                    lettersTitle(language, post.title, figure.sex)
                  )}
                </p>
              )}
              {activeTitle && grade && grade.grade !== 'None' && craftLabel && (
                <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Trade")} · {craftLabel}</p>
              )}
              {positionPlace && (
                <p className="mt-1 text-xs text-[var(--ink-faint)]">
                  {tr(atLatest ? 'Residence' : 'Last recorded place')} ·{' '}
                  <EntityLink world={world} id={positionPlace} />
                </p>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Origins and upbringing")}</h3>
              {background ? (
                <p className="text-sm">
                  {translateIn(language, 'inline', "Entered the record in")} {background.introducedYear}{translateIn(language, 'inline', " through ")}
                  {tr(CAREER_FAMILY_LABELS[background.careerFamily])}{translateIn(language, 'inline', " at ")}
                  <EntityLink world={world} id={background.originSettlementId} />.
                </p>
              ) : guardianships.length > 0 || mentorships.length > 0 ? (
                <p className="text-sm">
                  {guardianships.length > 0 && translateIn(
                    language,
                    'entityPages',
                    guardianships.length === 1 ? 'recordedGuardianship.one' : 'recordedGuardianship.other',
                    { count: guardianships.length },
                  )}
                  {guardianships.length > 0 && mentorships.length > 0 && ' · '}
                  {mentorships.length > 0 && translateIn(
                    language,
                    'entityPages',
                    mentorships.length === 1 ? 'recordedMentorship.one' : 'recordedMentorship.other',
                    { count: mentorships.length },
                  )}
                </p>
              ) : (
                <p className="text-sm text-[var(--ink-faint)]">{tr("No exceptional upbringing was recorded.")}</p>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Important relationships")}</h3>
              {importantRelationships.length > 0 ? (
                <ul className="space-y-1 text-sm">
                  {importantRelationships.slice(0, 3).map((bond) => (
                    <li key={bond.otherId}>
                      <EntityLink world={world} id={bond.otherId} />
                      <span className="ml-2 text-xs text-[var(--ink-faint)]">
                        {bond.kinds.map((kind) => tr(bondRoleLabel(kind)) ?? kind).join(', ')} ·{' '}
                        {relationshipReading(bond, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                !tiesUntold && (
                  <p className="text-sm text-[var(--ink-faint)]">{tr("No durable relationship is visible yet.")}</p>
                )
              )}
              {tiesUntold && (
                <p className="mt-2 text-xs text-[var(--ink-faint)]">
                  {translateIn(language, 'entityPages', 'tiesUntold')}
                </p>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("What they carried")}</h3>
              {formativeMemories.length > 0 || injuries.length > 0 ? (
                <ul className="space-y-1 text-sm">
                  {formativeMemories.slice(0, 2).map((memory, index) => (
                    <MemoryLine
                      key={`${memory.kind}:${memory.year}:${memory.aboutId ?? index}`}
                      world={world}
                      memory={memory}
                    />
                  ))}
                  {injuries.slice(-1).map((injury) => (
                    <li key={`${injury.causeId}:${injury.year}`}>
                      <span className="text-[var(--ink-faint)]">{injury.year} · </span>
                      {sentence(language, 'injury', injury.detail)}{translateIn(language, 'inline', " at ")}<EntityLink world={world} id={injury.causeId} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[var(--ink-faint)]">{tr("No formative memory or wound is visible yet.")}</p>
              )}
            </section>
          </div>

          {(lifeUndertakings.some((undertaking) => undertaking.state === 'Active') ||
            quarrels.some((dispute) => dispute.outcome === 'Open') ||
            conspiracies.some((plot) => plot.outcome === 'Ongoing')) && (
            <section className="mt-5 border-t border-[var(--rule)] pt-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Open threads")}</h3>
              <ul className="space-y-1.5 text-sm">
                {lifeUndertakings
                  .filter((undertaking) => undertaking.state === 'Active')
                  .slice(0, 2)
                  .map((undertaking) => (
                    <li key={`open-undertaking:${undertaking.id}`}>
                      {translateIn(language, 'inline', "Undertaking")} · {sentence(language, 'objective', undertaking.objective)}
                      {undertaking.targetId && (
                        <>
                          {' · '}
                          <EntityLink world={world} id={undertaking.targetId} />
                        </>
                      )}
                    </li>
                  ))}
                {quarrels
                  .filter((dispute) => dispute.outcome === 'Open')
                  .slice(0, 2)
                  .map((dispute) => (
                    <li key={`open-dispute:${dispute.id}:${dispute.otherId}`}>
                      {translateIn(language, 'inline', "Unresolved ")}{tr(DISPUTE_STAGE_LABELS[dispute.stage]).toLowerCase()}{translateIn(language, 'inline', " with ")}
                      <EntityLink world={world} id={dispute.otherId} />
                    </li>
                  ))}
                {conspiracies
                  .filter((plot) => plot.outcome === 'Ongoing')
                  .slice(0, 2)
                  .map((plot) => (
                    <li key={`open-plot:${plot.leaderId}:${plot.id}`}>
                      {translateIn(language, 'entityPages', plot.publicYear === undefined ? 'retrospectivelyRecorded' : 'revealed')}
                      {translateIn(language, 'inline', " conspiracy involving ")}
                      <EntityLink
                        world={world}
                        id={plot.viewpoint === 'Target' ? plot.leaderId : plot.targetId}
                      />
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {episodes.length > 0 && (
            <section className="mt-5 border-t border-[var(--rule)] pt-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Episodes that shaped this life")}</h3>
              <BiographyEpisodeList world={world} episodes={episodes} />
            </section>
          )}
        </Panel>

        <Panel title={translateIn(language, 'inline', "Details")}>
          <dl>
            <Field label={tr("Sex")}>{tr(figure.sex)}</Field>
            <Field label={tr("House")}>
              {house ? (
                <WithArms world={world} id={house.id}><EntityLink world={world} id={house.id} /></WithArms>
              ) : (
                <span className="text-[var(--ink-faint)]">{tr("Of no recorded house")}</span>
              )}
            </Field>
            <Field label={tr("Civilization")}>
              <EntityLink world={world} id={figure.civilizationId} />
            </Field>
            <Field label={tr("Culture")}>
              <EntityLink world={world} id={figure.cultureId} />
            </Field>
            <Field label={tr("Faith")}>
              {figure.religionId ? (
                <EntityLink world={world} id={figure.religionId} />
              ) : (
                <span className="text-[var(--ink-faint)]">{tr("None recorded")}</span>
              )}
            </Field>
            <Field label={tr("Born")}>
              {figure.birthYear}
              {figure.birthSettlementId && (
                <>
                  {tr(' in ')}
                  <EntityLink world={world} id={figure.birthSettlementId} />
                </>
              )}
            </Field>
            <Field label={tr("Occupation")}>{trade ? tr(trade) : tr('None recorded yet')}</Field>
            {figure.origin !== 'Unrecorded' && tr(ORIGIN_LABELS[figure.origin]) && (
              <Field label={tr("Rose from")}>{tr(ORIGIN_LABELS[figure.origin])}</Field>
            )}
            {deadAtPoint && figure.deathYear !== undefined && (
              <Field label={tr("Died")}>
                {figure.deathYear}
                {figure.deathCause !== 'Unknown' && (
                  <span className="ml-2 text-[var(--ink-faint)]">
                    {translateIn(language, 'inline', figure.deathCause === 'WorldEnded' ? 'in ' : 'of ')}{(figure.deathDetail && phrase(language, 'cause', figure.deathDetail)) ?? tr(DEATH_LABELS[figure.deathCause]) ?? figure.deathCause}
                  </span>
                )}
              </Field>
            )}
            {figure.fate && selectedYear >= world.export.meta.endYear && (
              <Field label={world.export.authored?.ending?.name ?? tr('Fate')}>{tr(FATE_LABELS[figure.fate])}</Field>
            )}
            {visibleGrades.length > 0 && (
              <Field label={tr("Trade")}>
                <ul className="space-y-0.5">
                  {visibleGrades.map((step, index) => (
                    <li key={index}>
                      {tr((figure.craft === 'Sailor' ? SAILOR_GRADE_LABELS : CRAFT_GRADE_LABELS)[step.grade]) ??
                        step.grade}
                      {step.settlementId !== undefined && (
                        <>
                          {tr(' of ')}
                          <EntityLink world={world} id={step.settlementId} />
                        </>
                      )}
                      <span className="ml-2 text-[var(--ink-faint)]">{step.year}</span>
                      {step.claim && (
                        <span className="ml-2 text-[var(--ink-faint)]">{phrase(language, 'claim', step.claim, figure.sex)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Field>
            )}
            {visibleService.length > 0 && (
              <Field label={tr("Service")}>
                <ul className="space-y-0.5">
                  {visibleService.map((step, index) => (
                    <li key={index}>
                      {loreLabel(language, step.title, figure.sex)}{translateIn(language, 'inline', " of  [views/EntityPages.tsx:1305]")}<EntityLink world={world} id={step.civilizationId} />
                      <span className="ml-2 text-[var(--ink-faint)]">{step.year}</span>
                      {step.claim && (
                        <span className="ml-2 text-[var(--ink-faint)]">{phrase(language, 'claim', step.claim, figure.sex)}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Field>
            )}
            {visibleLetters.length > 0 && (
              <Field label={translateIn(language, 'letters', 'In letters')}>
                <ul className="space-y-0.5">
                  {visibleLetters.map((step, index) => (
                    <li key={index}>
                      {step.houseId ? (
                        <>
                          {beforeHouse(world, language, step.title, step.houseId, figure.sex)}
                          <EntityLink world={world} id={step.houseId} />
                        </>
                      ) : (
                        lettersTitle(language, step.title, figure.sex)
                      )}
                      <span className="ml-2 text-[var(--ink-faint)]">{yearRange(step.fromYear, step.toYear)}</span>
                      {step.cause && (
                        <span className="ml-2 text-[var(--ink-faint)]">
                          {translateIn(language, 'letters', 'ended {cause}', { cause: phrase(language, 'cause', step.cause) })}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </Field>
            )}
            <Field label={tr("Titles")}>
              {visibleTitles.length === 0 ? (
                <span className="text-[var(--ink-faint)]">{tr("None")}</span>
              ) : (
                <ul className="space-y-0.5">
                  {visibleTitles.map((title, index) => (
                    <li key={index}>
                      {loreLabel(language, title.title, figure.sex)}{translateIn(language, 'inline', " of  [views/EntityPages.tsx:1322]")}<EntityLink world={world} id={title.civilizationId} />
                      <span className="ml-2 text-[var(--ink-faint)]">
                        {yearRange(title.fromYear, title.toYear)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Field>
          </dl>
        </Panel>

        <Panel title={translateIn(language, 'inline', "Disposition")}>
          {figure.disposition === undefined ? (
            <NotInThisExport what={tr("A figure's disposition")} version={world.schema.version} />
          ) : (
          <>
          <Dials dials={dispositionDials(figure.disposition, culture).map((dial) => ({ ...dial, label: typeof dial.label === 'string' ? tr(dial.label) : dial.label, hint: typeof dial.hint === 'string' ? tr(dial.hint) : dial.hint }))} />
          <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
            {translateIn(language, 'entityPages', 'disposition.intro')}
            {culture && (
              <>
                {translateIn(language, 'entityPages', 'disposition.culturePrefix')}
                <EntityLink world={world} id={culture.id} />
                {translateIn(language, 'entityPages', figure.religionId
                  ? 'disposition.cultureWithReligion'
                  : 'disposition.cultureWithoutReligion')}
                {figure.religionId && (
                  <>
                    <EntityLink world={world} id={figure.religionId} />
                    {translateIn(language, 'entityPages', 'disposition.afterReligion')}
                  </>
                )}
              </>
            )}
            {' '}{translateIn(language, 'entityPages', 'disposition.centralism')}
            {figure.disposition.independence !== undefined && (
              <> {translateIn(language, 'entityPages', 'disposition.independence')}</>
            )}
            {visibleTitles.length === 0 && (
              <> {translateIn(language, 'entityPages', 'disposition.noTitles')}</>
            )}
          </p>
          </>
          )}
        </Panel>

        {hasLifeSummary && (
          <Panel title={translateIn(language, 'inline', "Episode ledger")}>
            <div className="space-y-5">
              {(background || guardianships.length > 0 || mentorships.length > 0) && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Origins and upbringing")}</h3>
                  {background && (
                    <p className="text-sm">
                      {translateIn(language, 'inline', "Became part of the record in")} {background.introducedYear}{translateIn(language, 'inline', ", having risen through ")}
                      {tr(CAREER_FAMILY_LABELS[background.careerFamily])}{translateIn(language, 'inline', " at ")}
                      <EntityLink world={world} id={background.originSettlementId} />
                      {background.institutionId &&
                        background.institutionId !== background.originSettlementId && (
                          <>
                            {tr(' through ')}
                            <EntityLink world={world} id={background.institutionId} />
                          </>
                        )}
                      {background.sponsorId && (
                        <>
                          {tr(', backed by ')}
                          <EntityLink world={world} id={background.sponsorId} />
                        </>
                      )}
                      .
                    </p>
                  )}
                  {guardianships.length > 0 && (
                    <ul className={`${background ? 'mt-2 ' : ''}space-y-1.5 text-sm`}>
                      {guardianships.map((guardianship) => {
                        const wasGuardian = guardianship.guardianId === figure.id;
                        return (
                          <li key={`${guardianship.guardianId}:${guardianship.wardId}:${guardianship.startYear}`}>
                            <span className="text-[var(--ink-faint)]">{guardianship.startYear} · </span>
                            {translateIn(language, 'entityPages', wasGuardian
                              ? 'guardianship.guardianOf'
                              : 'guardianship.guardedBy')}
                            <EntityLink
                              world={world}
                              id={wasGuardian ? guardianship.wardId : guardianship.guardianId}
                            />
                            <span className="ml-2 text-xs text-[var(--ink-faint)]">
                              {guardianship.end === 'Ongoing'
                                ? tr('ongoing')
                                : (translateIn(language, 'inline', "until {v0}", { v0: guardianship.endYear ?? guardianship.startYear }))}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {mentorships.length > 0 && (
                    <ul
                      className={`${background || guardianships.length > 0 ? 'mt-2 ' : ''}space-y-1.5 text-sm`}
                    >
                      {mentorships.map((mentorship) => {
                        const taught = mentorship.mentorId === figure.id;
                        return (
                          <li key={`${mentorship.mentorId}:${mentorship.apprenticeId}:${mentorship.startYear}`}>
                            <span className="text-[var(--ink-faint)]">{mentorship.startYear} · </span>
                            {translateIn(language, 'entityPages', taught
                              ? 'mentorship.mentored'
                              : 'mentorship.mentoredIn')}
                            {taught ? (
                              <EntityLink world={world} id={mentorship.apprenticeId} />
                            ) : (
                              <>
                                {tr(CAREER_FAMILY_LABELS[mentorship.careerFamily])}{translateIn(language, 'inline', " by ")}
                                <EntityLink world={world} id={mentorship.mentorId} />
                              </>
                            )}
                            {mentorship.locationId && (
                              <span className="text-[var(--ink-faint)]">
                                {tr(' at ')}
                                <EntityLink world={world} id={mentorship.locationId} />
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}

              {lifeUndertakings.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Undertakings")}</h3>
                  <div className="space-y-3">
                    {lifeUndertakings.map((undertaking) => (
                      <LifeUndertaking
                        key={`${undertaking.id}:${undertaking.startYear}`}
                        world={world}
                        undertaking={undertaking}
                      />
                    ))}
                  </div>
                </section>
              )}

              {importantRelationships.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Important relationships")}</h3>
                  <ul className="space-y-2 text-sm">
                    {importantRelationships.map((bond) => (
                      <li key={bond.otherId} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <EntityLink world={world} id={bond.otherId} />
                        <span className="flex flex-wrap gap-1">
                          {bond.kinds.map((kind) => (
                            <Badge
                              key={kind}
                              tone={kind === 'Rival' || kind === 'Enemy' ? 'muted' : 'neutral'}
                            >
                              {tr(bondRoleLabel(kind)) ?? kind}
                            </Badge>
                          ))}
                        </span>
                        <span className="text-xs text-[var(--ink-faint)]">
                          {relationshipReading(bond, language)} · {translateIn(language, 'inline', "since")} {bond.sinceYear} ·{' '}
                          {eventReading(bond.lastEventKind, language)} {translateIn(language, 'inline', "in")} {bond.lastChangedYear}
                          {bond.lastEntityId &&
                            bond.lastEntityId !== bond.otherId &&
                            bond.lastEntityId !== figure.id && (
                            <>
                              {' · '}
                              <EntityLink world={world} id={bond.lastEntityId} />
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {formativeMemories.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Formative memories")}</h3>
                  {atLatest && <FeelingBadges feelings={figure.feelings} />}
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {formativeMemories.map((memory, index) => (
                      <MemoryLine
                        key={`${memory.kind}:${memory.year}:${memory.aboutId ?? index}`}
                        world={world}
                        memory={memory}
                      />
                    ))}
                  </ul>
                </section>
              )}

              {(friendships === undefined || friendships.length > 0) && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Friendships")}</h3>
                  {friendships === undefined ? (
                    <NotInThisExport
                      what={tr("A figure's friendships")}
                      since={48}
                      version={world.schema.version}
                    />
                  ) : (
                    <div className="space-y-3">
                      {friendships.map((affinity) => (
                        <Friendship
                          key={`${affinity.id}:${affinity.otherId}:${affinity.startYear}`}
                          world={world}
                          affinity={affinity}
                          self={figure.id}
                          throughYear={selectedYear}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/*
                No schema-gap note here, unlike the friendships above, and the difference is what
                the reader would conclude from an empty panel. Almost everybody has friends and
                almost nobody is betrayed, so a missing friendship list reads as a person with none
                and has to be corrected, while a missing betrayal list reads as what it almost
                always is. The banner on the reading view already names what a pre-v51 export
                predates; repeating it on thousands of pages that would be empty anyway is noise.
              */}
              {betrayals !== undefined && betrayals.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Betrayals")}</h3>
                  <ul className="space-y-2">
                    {betrayals.map((betrayal) => (
                      <Betrayal
                        key={`${betrayal.betrayerId}:${betrayal.id}`}
                        world={world}
                        betrayal={betrayal}
                      />
                    ))}
                  </ul>
                </section>
              )}

              {quarrels.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Quarrels")}</h3>
                  <div className="space-y-3">
                    {quarrels.map((dispute) => (
                      <Quarrel
                        key={`${dispute.id}:${dispute.otherId}:${dispute.startYear}`}
                        world={world}
                        dispute={dispute}
                        self={figure.id}
                      />
                    ))}
                  </div>
                </section>
              )}

              {conspiracies.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Conspiracies")}</h3>
                  <div className="space-y-3">
                    {conspiracies.map((plot) => (
                      <Conspiracy
                        key={`${plot.leaderId}:${plot.id}`}
                        world={world}
                        plot={plot}
                        self={figure.id}
                        historical={!atLatest}
                      />
                    ))}
                  </div>
                </section>
              )}

              {seenInTheSky.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Recorded in the sky")}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {seenInTheSky.map((seen, index) => (
                      <li key={`${seen.cometIndex}:${seen.year}:${index}`}>
                        <span className="text-[var(--ink-faint)]">{seen.year} · </span>
                        {tr(APPARITION_LABELS[seen.grade]) ?? seen.grade}
                        {seen.settlementId && (
                          <>
                            {tr(' at ')}
                            <EntityLink world={world} id={seen.settlementId} />
                          </>
                        )}
                        <span className="ml-2 text-xs text-[var(--ink-faint)]">
                          {seen.interval !== undefined
                            ? (translateIn(language, 'inline', "{v0} years after the last their people had written down", { v0: seen.interval }))
                            : (translateIn(language, 'inline', "the first their people had written down"))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {heldAboutTheSky.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Held about the sky")}</h3>
                  <ul className="space-y-2 text-sm">
                    {heldAboutTheSky.map((claim) => (
                      <li key={`${claim.id}:${claim.year}`} className="border-l border-[var(--line)] pl-3">
                        <p className="flex flex-wrap items-baseline gap-2">
                          <span>
                            {claim.year} ·{' '}
                            <a
                              href={href(`/knowledge/${figure.id}/${claim.id}`)}
                              className="underline decoration-[var(--rule)] decoration-1 underline-offset-2 transition-colors hover:text-[var(--accent)]"
                            >
                              {sentence(language, 'reading', claim.reading)}
                            </a>
                          </span>
                          <Badge
                            tone={
                              claim.verdict === 'Confirmed'
                                ? 'accent'
                                : claim.verdict === 'Refuted'
                                  ? 'muted'
                                  : 'neutral'
                            }
                          >
                            {tr(claim.register)}
                          </Badge>
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
                          {tr(CLAIM_VERDICT_LABELS[claim.verdict]) ?? claim.verdict}
                          {claim.predictedYear !== undefined && (translateIn(language, 'inline', " · looked for it in {v0}", { v0: claim.predictedYear }))}
                          {claim.settledYear !== undefined && (translateIn(language, 'inline', " · settled {v0}", { v0: claim.settledYear }))}
                          {claim.settledYear !== undefined &&
                            !claim.claimantSawTheAnswer &&
                            (translateIn(language, 'inline', ", after their death"))}
                        </p>
                        {claim.restsOnYears.length > 0 && (
                          <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
                            {translateIn(language, 'inline', "From sightings in")} {claim.restsOnYears.join(', ')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {injuries.length > 0 && (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-faint)]">{tr("Wounds carried")}</h3>
                  <ul className="space-y-1.5 text-sm">
                    {injuries.map((injury, index) => (
                      <li key={`${injury.causeId}:${injury.year}:${index}`}>
                        <span className="text-[var(--ink-faint)]">{injury.year} · </span>
                        {sentence(language, 'injury', injury.detail)}{' '}
                        {injury.sourceKind === 'DuelFought' ? tr('at the hand of') : tr(' at ').trim()}{' '}
                        <EntityLink world={world} id={injury.causeId} />
                        <span className="ml-2 text-xs text-[var(--ink-faint)]">
                          {injury.permanent
                            ? tr('permanent')
                            : injury.recoveryYear !== undefined && injury.recoveryYear <= selectedYear
                              ? (translateIn(language, 'inline', "recovered by {v0}", { v0: injury.recoveryYear }))
                              : tr('still recovering')}
                        </span>
                        <TravelRestrictions world={world} figure={figure} injury={injury} year={selectedYear} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </Panel>
        )}

        {hasFamily && atLatest && (
          <Panel title={translateIn(language, 'inline', "Family")}>
            <FamilyTree world={world} figure={figure} />
          </Panel>
        )}

        {campaigns.length > 0 && (
          <Panel title={translateIn(language, 'inline', "Campaigns")}>
            <CampaignList world={world} campaigns={campaigns} />
          </Panel>
        )}

        {journeys.length > 0 && (
          <Panel title={translateIn(language, 'inline', "Travels")}>
            <JourneyList world={world} figureName={figure.name} journeys={journeys} throughYear={selectedYear} />
          </Panel>
        )}

        {claimed.length > 0 && (
          <Panel title={translateIn(language, 'inline', "Treasures")}>
            <ArtifactTable world={world} artifacts={claimed} />
          </Panel>
        )}

        {works.length > 0 && (
          <Panel title={translateIn(language, 'inline', "Their work")}>
            <ArtifactTable world={world} artifacts={works} />
          </Panel>
        )}

        {writtenAbout.length > 0 && (
          <Panel title={translateIn(language, 'inline', "Written about them")}>
            <ArtifactTable world={world} artifacts={writtenAbout} />
          </Panel>
        )}

        {accounts && (
          <LaterAccounts world={world} figureId={figure.id} accounts={accounts} year={selectedYear} />
        )}

        {deadAtPoint && <LegendsAbout world={world} id={figure.id} />}

        <PapersAbout key={figure.id} world={world} ids={[figure.id]} until={selectedYear} />
        <SecretsHere world={world} id={figure.id} until={selectedYear} />

        {/* Only once they are dead: what followed them is not a fact about a living person. */}
        {deadAtPoint && (
          <Panel title={translateIn(language, 'inline', "After {v0}", { v0: figure.name })}>
            <RipplesPanel world={world} figure={figure} ctx={life} />
          </Panel>
        )}
      </EntityColumns>
    </div>
  );
}

function CampaignList({ world, campaigns }: { world: World; campaigns: Campaign[] }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  return (
    <ul className="space-y-1.5 text-sm">
      {campaigns.map((campaign, index) => (
        <li key={`${campaign.warId}:${campaign.battleId ?? 'war'}:${campaign.role}:${index}`}>
          <span className="text-[var(--ink-faint)]">{campaign.year} · </span>
          {tr(CAMPAIGN_ROLE_LABELS[campaign.role]) ?? campaign.role}
          {tr(' at ')}
          <EntityLink world={world} id={campaign.battleId ?? campaign.warId} />
          <span className="ml-2 text-[var(--ink-faint)]">
            {campaign.triumphant === undefined
              ? tr('outcome unsettled')
              : campaign.triumphant
                ? tr('triumphant')
                : tr('defeated')}
          </span>
          {campaign.fate !== 'Unresolved' && (
            <span className="ml-2 text-[var(--ink-faint)]">
              · {campaign.fate === 'ReturnedUnharmed' ? tr('returned unharmed') : tr(campaign.fate.toLowerCase())}
            </span>
          )}
          {campaign.renownGained > 0 && (
            <span className="ml-2 text-[var(--ink-faint)]">
              · {translateIn(language, 'inline', "renown")} +{campaign.renownGained}
            </span>
          )}
          {campaign.traumatized && (
            <span className="ml-2 text-[var(--ink-faint)]">· {translateIn(language, 'inline', "carried trauma")}</span>
          )}
          {campaign.deserted && (
            <span className="ml-2 text-[var(--ink-faint)]">· {translateIn(language, 'inline', "deserted")}</span>
          )}
          {campaign.promotionYear !== undefined && (
            <span className="ml-2 text-[var(--ink-faint)]">
              · {translateIn(language, 'inline', "led to promotion in")} {campaign.promotionYear}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function JourneyList({
  world,
  figureName,
  journeys,
  throughYear,
}: {
  world: World;
  figureName: string;
  journeys: Journey[];
  throughYear: number;
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const groups = groupJourneys(journeys, throughYear);
  const [following, setFollowing] = useState<{ journey: Journey; itinerary: RecordedItinerary }>();

  return (
    <>
      <ul className="space-y-1.5 text-sm">
        {groups.map((group) => {
          const journey = group.journeys[0];
          const repeated = group.journeys.length > 1;
          const itinerary = repeated ? undefined : recordedItinerary(world, journey);
          const outcome = journeyOutcomeAt(journey, throughYear);
          const durations = group.journeys.map((item) => item.durationDays);
          const shortest = Math.min(...durations);
          const longest = Math.max(...durations);
          const duration = shortest === longest ? `${shortest}` : `${shortest}–${longest}`;
          return (
            <li key={group.key}>
              <span className="text-[var(--ink-faint)]">
                {repeated ? `${group.firstYear}–${group.lastYear}` : journey.year} ·{' '}
              </span>
              {repeated && `${group.journeys.length} `}
              {tr(JOURNEY_KIND_LABELS[journey.kind]) ?? journey.kind}
              {repeated ? tr(' journeys') : ''}
              {tr(' from ')}
              <EntityLink world={world} id={journey.fromSettlementId} />
              {!repeated && journey.settlementIds && journey.settlementIds.length > 2 && (
                <>
                  {tr(' by way of ')}
                  {journey.settlementIds.slice(1, -1).map((id, index) => (
                    <span key={id}>
                      {index > 0 ? ', ' : ''}
                      <EntityLink world={world} id={id} />
                    </span>
                  ))}
                </>
              )}
              {tr(' to ')}
              <EntityLink world={world} id={journey.toSettlementId} />
              {journey.viaId && (
                <>
                  {journey.kind === 'Quest' ? translateIn(language, 'inline', ' in search of ') : tr(' via ')}
                  <EntityLink world={world} id={journey.viaId} />
                </>
              )}
              <span className="text-[var(--ink-faint)]">
                {' · '}
                {duration} {shortest === 1 && longest === 1 ? tr('day') : tr('days')}
                {repeated ? tr(' each') : ''}
                {!repeated && outcome?.kind === 'Returned' && outcome.year > journey.year
                  ? (translateIn(language, 'inline', " · returned {v0}", { v0: outcome.year }))
                  : ''}
              </span>
              {repeated && group.journeys.every(item => (item.returnYear ?? item.year) <= throughYear) && (
                <span className="text-[var(--ink-faint)]">{translateIn(language, 'inline', " — all returned")}</span>
              )}
              {!repeated && outcome && outcome.kind !== 'Returned' && (
                <span className="text-[var(--ink-faint)]">
                  {' — '}
                  {tr(JOURNEY_OUTCOME_LABELS[outcome.kind]) ?? outcome.kind}
                </span>
              )}
              {itinerary && (
                <button
                  type="button"
                  className="he-btn-secondary ml-2 px-2 py-1 text-xs"
                  aria-label={translateIn(language, 'journey', 'followDated', { year: journey.year, place: itinerary.stops[itinerary.stops.length - 1].name })}
                  onClick={(event) => {
                    event.currentTarget.focus();
                    setFollowing({ journey, itinerary });
                  }}
                >
                  {translateIn(language, 'journey', 'follow')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {following && (
        <JourneyDialog
          world={world}
          figureName={figureName}
          journey={following.journey}
          itinerary={following.itinerary}
          throughYear={throughYear}
          onClose={() => setFollowing(undefined)}
        />
      )}
    </>
  );
}

/**
 * One friendship, read from the page it is on.
 *
 * One record held by both parties, as a quarrel is, so the only thing that changes between their
 * two pages is the voice — one sought the other out, and the other was sought out. `betrayerId` is
 * the exception: it is the one field that tells the two pages apart in substance rather than
 * grammar, and it is why the ending is printed from it rather than from the resolution, which says
 * only that one of them turned.
 *
 * A friendship still standing when somebody died is the good ending. It is badged as plainly as it
 * happened and only a betrayal is given the accent, because the accent is for the thing a reader
 * would want to find on the page.
 */
function Friendship({
  world,
  affinity,
  self,
  throughYear,
}: {
  world: World;
  affinity: Affinity;
  self: EntityId;
  throughYear: number;
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const open = affinity.outcome === 'Open';
  const betrayer = affinity.betrayerId;
  // Still standing, so the span is read to the year being looked at rather than left unfinished.
  const years = (affinity.endYear ?? throughYear) - affinity.startYear;
  return (
    <article className="border-l border-[var(--line)] pl-3">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        <span>
          {affinity.sought ? tr('Sought out') : tr('Was sought out by')}{' '}
          <EntityLink world={world} id={affinity.otherId} />
        </span>
        <Badge tone={affinity.outcome === 'Betrayed' ? 'accent' : open ? 'neutral' : 'muted'}>
          {open ? tr(AFFINITY_STAGE_LABELS[affinity.stage]) : tr(AFFINITY_OUTCOME_LABELS[affinity.outcome])}
        </Badge>
      </p>
      <p className="mt-1 text-xs text-[var(--ink-faint)]">
        {tr(AFFINITY_ORIGIN_LABELS[affinity.origin])} · {affinity.startYear}
        {affinity.endYear !== undefined && affinity.endYear !== affinity.startYear
          ? `–${affinity.endYear}`
          : ''}
        {years > 0 && (translateIn(language, 'inline', " · known to each other for {e0} {e1}", { e0: years, e1: years === 1 ? 'year' : 'years', f0: years, f1: years === 1 ? 'an' : 'ans' }))}
        {!open
          && affinity.stage !== 'Friendship'
          && affinity.stage !== 'Lover'
          && tr(' · it never became a friendship')}
      </p>
      {betrayer !== undefined ? (
        <p className="mt-1 text-sm">
          {betrayer === self ? (
            <>
              {translateIn(language, 'inline', "Turned on")} <EntityLink world={world} id={affinity.otherId} />
            </>
          ) : (
            <>
              {translateIn(language, 'inline', "Was turned on by")} <EntityLink world={world} id={affinity.otherId} />
            </>
          )}
          {affinity.placeId && (
            <>
              {tr(' at ')}
              <EntityLink world={world} id={affinity.placeId} />
            </>
          )}
        </p>
      ) : (
        affinity.resolution && (
          <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Ended when ")}{phrase(language, 'resolution', affinity.resolution)}</p>
        )
      )}
      {affinity.acts.length > 0 && (
        <ol className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]">
          {affinity.acts.map((act, index) => (
            <li key={`${act.year}:${act.stage}:${index}`}>
              {act.year} · {phrase(language, 'act', act.detail, sexOf(world, act.actorId))}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/**
 * One betrayal, read from the page it is on.
 *
 * A line rather than a panel, and that is the decision worth saying out loud. A betrayed friendship
 * is already on this page in full — the record above holds the rungs it climbed and the acts that
 * got there — so repeating it here would be the same episode twice. What this list is for is that a
 * marital betrayal has no such record anywhere and used to be a chronicle line and one flag on a
 * bond, and that a reader asking who turned on this person should not have to know which kind of
 * tie it was to find out.
 *
 * `turned` is the only thing that differs between the two pages, so the whole line is built from
 * it: the same episode reads "turned on" here and "was turned on by" there.
 */
function Betrayal({ world, betrayal }: { world: World; betrayal: BetrayalRecord }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  return (
    <li className="text-sm">
      <span className="font-medium">
        {betrayal.turned ? tr('Turned on') : tr('Was turned on by')}{' '}
        <EntityLink world={world} id={betrayal.otherId} />
      </span>
      <span className="text-[var(--ink-faint)]">
        {' — '}
        {tr(BETRAYAL_TIE_LABELS[betrayal.tie]).toLowerCase()} · {betrayal.year}
        {betrayal.placeId && (
          <>
            {' · '}
            <EntityLink world={world} id={betrayal.placeId} />
          </>
        )}
      </span>
      <p className="text-xs text-[var(--ink-faint)]">
        {translateIn(language, 'inline', "Over ")}{tr(BETRAYAL_CAUSE_LABELS[betrayal.cause]).toLowerCase()}
      </p>
    </li>
  );
}

/**
 * One quarrel, read from the page it is on.
 *
 * The record is shared by both parties, so the only thing that changes between their two
 * pages is the voice: the aggrieved party fell out with someone, and the other party was
 * fallen out with. Printing the same episode twice with two different subjects is the
 * point — it is one fact about two lives, not two facts.
 */
function Quarrel({
  world,
  dispute,
  self,
}: {
  world: World;
  dispute: Dispute;
  self: EntityId;
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const open = dispute.outcome === 'Open';
  // The cause is worth a link only when it points somewhere the line does not already name.
  // An exposed plot's cause is the person it was against, which on their own page is this page.
  const cause =
    dispute.sourceEntityId && dispute.sourceEntityId !== self && dispute.sourceEntityId !== dispute.otherId
      ? dispute.sourceEntityId
      : undefined;
  return (
    <article className="border-l border-[var(--line)] pl-3">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        <span>
          {dispute.opened ? tr('Fell out with') : tr('Was fallen out with by')}{' '}
          <EntityLink world={world} id={dispute.otherId} />
        </span>
        <Badge tone={open ? 'accent' : 'muted'}>
          {open ? tr(DISPUTE_STAGE_LABELS[dispute.stage]) : tr(DISPUTE_OUTCOME_LABELS[dispute.outcome])}
        </Badge>
      </p>
      <p className="mt-1 text-xs text-[var(--ink-faint)]">
        {tr(DISPUTE_CAUSE_LABELS[dispute.cause]) ?? dispute.cause} · {dispute.startYear}
        {dispute.endYear !== undefined && dispute.endYear !== dispute.startYear
          ? `–${dispute.endYear}`
          : ''}
        {cause && (
          <>
            {' · '}
            <EntityLink world={world} id={cause} />
          </>
        )}
      </p>
      {dispute.resolution && (
        <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Ended when ")}{phrase(language, 'resolution', dispute.resolution)}</p>
      )}
      {dispute.arbiterId && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "Judged by")} <EntityLink world={world} id={dispute.arbiterId} />
        </p>
      )}
      {dispute.acts.length > 0 && (
        <ol className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]">
          {dispute.acts.map((act, index) => (
            <li key={`${act.year}:${act.stage}:${index}`}>
              {act.year} · {phrase(language, 'act', act.detail, sexOf(world, act.actorId))}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/**
 * One conspiracy, read from the page of someone who was in it.
 *
 * Two clocks, and keeping them apart is the point. `startYear` is when it began, which almost
 * nobody knew at the time; `publicYear` is when the world found out, and where it is absent the
 * world never did — so the page says so rather than quietly presenting a secret as public record.
 */
function Conspiracy({
  world,
  plot,
  self,
  historical = false,
}: {
  world: World;
  plot: Plot;
  self: EntityId;
  historical?: boolean;
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const open = plot.outcome === 'Ongoing';
  const revealed = plot.publicYear !== undefined;

  return (
    <article className="border-l border-[var(--line)] pl-3">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        <span>
          {plot.viewpoint === 'Leader'
            ? tr('Conspired against')
            : plot.viewpoint === 'Target'
              ? tr('Was the target of a conspiracy led by')
              : tr('Joined a conspiracy against')}{' '}
          <EntityLink
            world={world}
            id={plot.viewpoint === 'Target' ? plot.leaderId : plot.targetId}
          />
          {plot.viewpoint === 'Member' && (
            <>
              {tr(', led by ')}
              <EntityLink world={world} id={plot.leaderId} />
            </>
          )}
        </span>
        <Badge tone={open ? 'accent' : 'muted'}>
          {open ? tr(PLOT_PHASE_LABELS[plot.phase]) : tr(PLOT_OUTCOME_LABELS[plot.outcome])}
        </Badge>
      </p>
      <p className="mt-1 text-xs text-[var(--ink-faint)]">
        {tr(PLOT_OBJECTIVE_LABELS[plot.objective]) ?? plot.objective} ·{' '}
        {tr(PLOT_CAUSE_LABELS[plot.cause]) ?? plot.cause} · {plot.startYear}
        {plot.endYear !== undefined && plot.endYear !== plot.startYear ? `–${plot.endYear}` : ''}
      </p>
      <p className="mt-1 text-xs text-[var(--ink-faint)]">
        {revealed
          ? (translateIn(language, 'inline', "Known to the world from {v0}", { v0: plot.publicYear }))
          : tr('Never known to the world; recorded here in retrospect')}
      </p>
      {plot.resolution && (
        <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Ended when ")}{phrase(language, 'resolution', plot.resolution)}</p>
      )}
      {plot.members.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {plot.members.map((member) => (
            <li key={`${member.figureId}:${member.joinedYear}`}>
              <span className="text-[var(--ink-faint)]">{member.joinedYear} · </span>
              <EntityLink world={world} id={member.figureId} />
              <span className="text-[var(--ink-faint)]">
                {', '}
                {tr(PLOT_TIE_LABELS[member.tie]) ?? member.tie}
              </span>
            </li>
          ))}
        </ul>
      )}
      {plot.betrayerId && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "Given up by")} <EntityLink world={world} id={plot.betrayerId} />
        </p>
      )}
      {plot.acts.length > 0 && (
        <ol className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]">
          {plot.acts.map((act, index) => (
            <li key={`${act.year}:${act.phase}:${index}`}>
              {act.year} · {phrase(language, 'act', act.detail, sexOf(world, act.actorId))}
              {!act.known && <span className="ml-1 italic">{tr("— secret at the time")}</span>}
            </li>
          ))}
        </ol>
      )}
      {plot.targetId !== self && open && !historical && (
        <p className="mt-1 text-xs text-[var(--ink-faint)]">
          {plot.access >= 0.65
            ? tr('Close access to the target')
            : plot.access >= 0.35
              ? tr('Some access to the target')
              : tr('Little access to the target')}
          {' · '}
          {plot.suspicion >= 0.5
            ? tr('the court is watching')
            : plot.secrecy >= 0.7
              ? tr('closely guarded')
              : tr('rumours spreading')}
        </p>
      )}
    </article>
  );
}

function BiographyEpisodeList({
  world,
  episodes,
}: {
  world: World;
  episodes: BiographyEpisode[];
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const readings: Record<BiographyEpisode['kind'], string> = {
    Undertaking: tr('Completed an undertaking'),
    Conflict: tr('A conflict reached its outcome'),
    Plot: tr('A conspiracy became a defining political episode'),
    Campaign: tr('A campaign carried a lasting consequence'),
  };

  return (
    <ol className="space-y-2 text-sm">
      {episodes.map((episode) => (
        <li
          key={episode.key}
          className="border-l border-[var(--line)] pl-3"
          data-source-events={episode.sourceEventIds.join(',')}
          title={
            episode.sourceEventIds.length > 0
              ? (translateIn(language, 'inline', "Evidence: events {v0}", { v0: episode.sourceEventIds.join(', ') }))
              : tr('Evidence: structured life record')
          }
        >
          <span className="text-[var(--ink-faint)]">
            {yearRange(episode.startYear, episode.endYear)} ·{' '}
          </span>
          {readings[episode.kind]}
          {episode.primaryId && (
            <>
              {tr(' involving ')}
              <EntityLink world={world} id={episode.primaryId} />
            </>
          )}
          .
          <span
            className="ml-2 text-xs text-[var(--ink-faint)]"
            aria-label={
              episode.sourceEventIds.length > 0
                ? (translateIn(language, 'inline', "Evidence events {v0}", { v0: episode.sourceEventIds.join(', ') }))
                : tr('Evidence from the structured life record')
            }
          >
            {tr(episode.kind)}
            {episode.sourceEventIds.length > 0 &&
              (translateIn(language, 'inline', " · {e0} source {e1}", { e0: episode.sourceEventIds.length, e1: episode.sourceEventIds.length === 1 ? 'event' : 'events', f0: episode.sourceEventIds.length, f1: episode.sourceEventIds.length === 1 ? '' : 's', f2: episode.sourceEventIds.length === 1 ? '' : 's' }))}
          </span>
        </li>
      ))}
    </ol>
  );
}

function LifeUndertaking({ world, undertaking }: { world: World; undertaking: Undertaking }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const decisive = undertaking.steps.slice(-3);
  return (
    <article className="border-l border-[var(--line)] pl-3">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        <span>{sentence(language, 'objective', undertaking.objective)}</span>
        <Badge tone={undertaking.state === 'Active' ? 'accent' : 'muted'}>
          {tr(undertaking.state)}
        </Badge>
      </p>
      <p className="mt-1 text-xs text-[var(--ink-faint)]">
        {translateIn(language, 'inline', "Begun")} {undertaking.startYear} · {translateIn(language, 'inline', "motive:")} {tr(MEMORY_LABELS[undertaking.motive] ?? undertaking.motive)}
        {undertaking.motiveEntityId && (
          <>
            {' · '}
            <EntityLink world={world} id={undertaking.motiveEntityId} />
          </>
        )}
        {undertaking.kind !== 'Quest' && (
          <>
            {' · '}
            {undertaking.progress} {translateIn(language, 'inline', "of")} {undertaking.requiredProgress} {translateIn(language, 'inline', "stages")}
          </>
        )}
        {undertaking.state === 'Active' ? (translateIn(language, 'inline', " · due by {v0}", { v0: undertaking.deadlineYear })) : ''}
      </p>
      {undertaking.outcome && (
        <p className="mt-1 text-xs text-[var(--ink-faint)]">{translateIn(language, 'inline', "Outcome:")}{' '}
          {dataText(language, undertaking.state === 'Succeeded' ? 'outcome' : 'cause', undertaking.outcome)}
        </p>
      )}
      {undertaking.productId && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "Finished work:")} <EntityLink world={world} id={undertaking.productId} />
        </p>
      )}
      {undertaking.targetId && undertaking.targetId !== undertaking.sponsorId && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "Concerns")} <EntityLink world={world} id={undertaking.targetId} />
        </p>
      )}
      {undertaking.participantIds.length > 0 && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "With")}{' '}
          {undertaking.participantIds.map((id, index) => (
            <span key={id}>
              {index > 0 ? ', ' : ''}
              <EntityLink world={world} id={id} />
            </span>
          ))}
        </p>
      )}
      {undertaking.sponsorId && (
        <p className="mt-1 text-sm">
          {translateIn(language, 'inline', "Sponsored by")} <EntityLink world={world} id={undertaking.sponsorId} />
        </p>
      )}
      {undertaking.kind === 'Quest' && <QuestTrail world={world} steps={undertaking.steps} />}
      {undertaking.kind !== 'Quest' && decisive.length > 0 && (
        <ol className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]">
          {decisive.map((step, index) => (
            <li key={`${step.year}:${step.sourceKind}:${step.subjectId ?? index}`}>
              {step.year} · {phrase(language, 'outcome', step.outcome)}
              {step.subjectId && (
                <>
                  {' · '}
                  <EntityLink world={world} id={step.subjectId} />
                </>
              )}
              {!step.subjectId && step.placeId && (
                <>
                  {' · '}
                  <EntityLink world={world} id={step.placeId} />
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

function FeelingBadges({ feelings }: { feelings: Figure['feelings'] }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const entries: [string, number][] = [
    ['Grieving', feelings?.grief ?? 0],
    ['Afraid', feelings?.fear ?? 0],
    ['Angry', feelings?.anger ?? 0],
    ['Proud', feelings?.pride ?? 0],
    ['Loyal', feelings?.loyalty ?? 0],
  ];
  const visible = entries.filter(([, value]) => value >= 0.18);

  if (visible.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {visible.map(([label, value]) => (
        <Badge key={label} tone={value >= 0.65 ? 'accent' : 'muted'}>
          {tr(label)}
        </Badge>
      ))}
    </div>
  );
}

function TravelRestrictions({ world, figure, injury, year }: {
  world: World; figure: Figure; injury: FigureInjury; year: number;
}) {
  const { language } = useLanguage();
  return injury.travelRestrictedYears?.filter(recorded => recorded <= year).map(recorded => {
    const delay = injury.delayedDepartures?.find(item => item.year === recorded);
    const goal = delay && figure.undertakings.find(item => item.id === delay.undertakingId);
    if (!delay || !goal) return (
      <span key={recorded} className="block text-sm">
        {translateIn(language, 'inline', 'In {year}, this injury ruled out starting a journey.', { year: recorded })}
      </span>
    );

    // A later visit to the same town can belong to an entirely different undertaking.
    const leg = goal.steps.find(step => step.year > recorded && step.year <= year &&
      step.placeId === delay.destinationId && step.subjectId === delay.viaId &&
      (step.sourceKind === 'JourneyMade' || step.sourceKind === 'JourneyWaylaid'));
    const trip = leg && figure.journeys.find(item => item.year === leg.year &&
      item.toSettlementId === leg.placeId && item.viaId === leg.subjectId && item.outcome === leg.outcome);
    return (
      <span key={recorded} className="block text-sm">
        {translateIn(language, 'inline', 'In {year}, this injury delayed a planned trip to {place}.',
          { year: recorded, place: world.nameOf(delay.destinationId) })}{' '}
        {trip && translateIn(language, 'inline', 'Set out for {place} in {year}.',
          { place: world.nameOf(delay.destinationId), year: trip.year })}{' '}
        {(trip?.outcome === 'Returned' || trip?.outcome === 'Waylaid') && trip.returnYear !== undefined && trip.returnYear <= year &&
          translateIn(language, 'inline', 'Returned home in {year}.', { year: trip.returnYear })}
        {!trip && goal.endYear !== undefined && goal.endYear <= year &&
          translateIn(language, 'inline', 'The undertaking ended in {year} without another recorded departure for this leg.', { year: goal.endYear })}
      </span>
    );
  }) ?? null;
}

function DisasterLink({ world, event }: { world: World; event: HistoryEvent }) {
  const { language } = useLanguage();
  return <a className="text-[var(--accent)] underline" href={`#/disaster/${event.id}`}>
    {event.year} · {loreLabel(language, event.data?.kind ?? 'calamity')} · {world.nameOf(event.subject!)}
  </a>;
}

function MemoryLine({ world, memory }: { world: World; memory: SalientMemory }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const disaster = disasterForMemory(world, memory);
  return (
    <li>
      <span className="text-[var(--ink-faint)]">{memory.year} · </span>
      {tr(MEMORY_LABELS[memory.kind] ?? memory.kind)}
      {disaster && <> · <DisasterLink world={world} event={disaster} /></>}
      {!disaster && memory.aboutId && (
        <>
          {' · '}
          <EntityLink world={world} id={memory.aboutId} />
        </>
      )}
      {memory.locationId && memory.locationId !== memory.aboutId && (
        <span className="text-[var(--ink-faint)]">
          {tr(' at ')}
          <EntityLink world={world} id={memory.locationId} />
        </span>
      )}
      <span className="ml-2 text-xs text-[var(--ink-faint)]">
        {memory.intensity >= 0.7 ? tr('vivid') : memory.intensity >= 0.35 ? tr('enduring') : tr('fading')}
      </span>
    </li>
  );
}

function eventReading(kind: string, language: string = 'en'): string {
  const reading = kind.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return figureDetailLabel(language, reading);
}

/**
 * Three generations around one person: parents above, spouses beside, children below.
 *
 * Deliberately not a drawn tree. A rendered graph looks impressive on a king with two
 * children and falls apart on one with eleven, and the thing this view is actually for is
 * getting to the next person in one click — which a list of links does better than a
 * diagram, at any family size. Each child carries their own children's count, so the depth
 * of a line is visible without expanding it.
 */
function FamilyTree({ world, figure }: { world: World; figure: Figure }) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  const parents = figures(world, [figure.motherId, figure.fatherId].filter(Boolean) as EntityId[]);
  const spouses = figures(world, figure.spouseIds);
  const children = figures(world, figure.childIds);

  return (
    <div className="space-y-3 text-sm">
      <Relations world={world} label={tr("Parents")} people={parents} />
      <Relations world={world} label={tr("Married")} people={spouses} />
      <Relations world={world} label={tr("Children")} people={children} />
    </div>
  );
}

function Relations({
  world,
  label,
  people,
}: {
  world: World;
  label: string;
  people: Figure[];
}) {
  const { language } = useLanguage();
  const tr = (value: string) => figureDetailLabel(language, value);
  if (people.length === 0) return null;

  return (
    <div>
      <div className="mb-1 text-[0.7rem] font-medium tracking-wide uppercase text-[var(--ink-faint)]">
        {tr(label)}
      </div>
      <ul className="space-y-0.5">
        {people.map((person) => (
          <li key={person.id} className="flex flex-wrap items-baseline gap-x-2">
            <EntityLink world={world} id={person.id} />
            <span className="text-xs text-[var(--ink-faint)]">
              {yearRange(person.birthYear, person.deathYear)}
              {person.titles.length > 0 && ` · ${loreLabel(language, person.titles[0].title, person.sex)}`}
              {person.childIds.length > 0 &&
                (translateIn(language, 'inline', " · {e0} {e1}", { e0: person.childIds.length, e1: person.childIds.length === 1 ? 'child' : 'children', f0: person.childIds.length, f1: person.childIds.length === 1 ? '' : 's' }))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function sexOf(world: World, id: EntityId | undefined): string | undefined {
  return id === undefined ? undefined : (world.byId.get(id) as Figure | undefined)?.sex;
}

/** An engine phrase standing at the head of its own line, so capitalized once translated. */
function sentence(language: string, field: string, value: string): string {
  const found = phrase(language, field, value);
  return found === value ? value : capital(found);
}

/** Local presentation labels for figure sections; source enums and prose stay unchanged. */
function figureDetailLabel(language: string, value: string): string {
  const translated = translateIn(language, 'figureDetailLabels', value);
  return translated !== value ? translated : loreLabel(language, value);
}
