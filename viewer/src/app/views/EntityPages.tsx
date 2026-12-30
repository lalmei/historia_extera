import { StoneOrigins } from '../evolution/StoneOrigins';
import { EntityColumns } from '../components/EntityColumns';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import { beforeHouse, lettersTitle } from '../letters.ts';
import { dataText } from '../narrate';
import { valueDials } from './valueDials';
import { useMemo, useState, type ReactNode } from 'react';
import { EventList, NarratedEvent } from '../components/EventList';
import { AnnalsCompared } from '../components/AnnalsCompared';
import { Historiography } from '../components/Historiography';
import { SkyBook } from '../components/SkyBook';
import { HistoryPanels } from '../components/History';
import { QuestTrail } from '../components/QuestTrail';
import { CraftSupplyHistory } from './CraftSupplyHistory';
import { LandPanel } from './Land';
import { MinesPanel } from './Mines';
import { TownThroughTheYears } from './TownTrades';
import { TownHerds } from './Herds';
import { TownNomads } from '../components/Nomads';
import { HordesPanel } from '../components/Hordes';
import { TownSupplyPanel } from '../components/Supply';
import { TownPeoplePanel } from '../components/Demography';
import { RealmSeasons, TownStoresPanel } from '../components/HardSeasons';
import { FaithHeresiesPanel, RealmRumoursPanel, TownFirePanel, TownRumoursPanel, TownTechniquesPanel } from './Living';
import { ManualTeaching, RealmPractices, TownPractices } from './Practices';
import { HouseOfLettersTable } from './HouseOfLetters';
import { housesIn } from '../houseOfLetters';
import { readersOf } from '../readers';
import { LegendNote } from '../components/Legends';
import { RealmPrices, RoutePrices, TownPrices } from '../components/Prices';
import { TownNeighbours, TownRaids } from '../components/FirstPeoples';
import { RegionCamps, TownRefugees } from '../components/Refugees';
import { RealmCompanies, RealmOaths, WarHelpers } from '../components/Vassals';
import {
  Badge,
  type Column,
  DataTable,
  type Dial,
  Dials,
  EntityLink,
  type Facet,
  Field,
  NotInThisExport,
  PageTitle,
  Panel,
  Stat,
  yearRange,
} from '../components/common';
import { CoatOfArms, PageArms } from '../components/CoatOfArms';
import { TextExport } from '../components/TextExport';
import { WarGraphPanel } from '../components/WarGraph';
import { standingLabel } from '../between';
import { usePageText, type PageText } from '../i18n/pageText';
import { proseHeading, proseText, tomePassage } from '../i18n/prose.ts';
import { writtenWorld } from '../i18n/world.ts';
import { IconCity, IconClock, IconPeople, IconSwords } from '../components/icons';
import {
  battlesOf,
  cultureOf,
  figureOf,
  figures,
  guildsOf,
  questsFor,
  regionOf,
  settlementOf,
  tradeRoutesOf,
  treasuresOf,
  warOf,
  type Guild,
  type World,
} from '../store';
import { COPY_LOSS_LABELS, FATE_FACETS, FATE_WORDS, foundInPlace, LOSS_LABELS, lossOf } from '../lost';
import {
  ARTIFACT_LABELS,
  CAMPAIGN_ROLE_LABELS,
  CAUSE_LABELS,
  DEATH_LABELS,
  AFTERLIFE_LABELS,
  AUTHORITY_LABELS,
  CLERGY_LABELS,
  DEITY_LABELS,
  DIET_LABELS,
  DOGMA_LABELS,
  DRESS_LABELS,
  FESTIVAL_LABELS,
  HOLY_SITE_DEDICATION_LABELS,
  HOLY_SITE_LABELS,
  KIND_LABELS,
  CRAFT_LABELS,
  OUTCOME_LABELS,
  PRAYER_LABELS,
  SACRED_TRADITION_LABELS,
  SITE_LABELS,
  SOUL_LABELS,
  SPECIALIZATION_LABELS,
  SUCCESSION_LABELS,
  TIER_ORDER,
  TOME_CONTENT_LABELS,
  WEALTH_LABELS,
  kindOf,
  type Artifact,
  type Battle,
  type Campaign,
  type Civilization,
  type Culture,
  type Dynasty,
  type EntityId,
  type TomeContentKind,
  type TomeContents,
  type Figure,
  type Fortunes,
  type FaithCharacter,
  type HolySite,
  type HolySiteDedicationKind,
  type HistoryEvent,
  type Region,
  type Relation,
  type Religion,
  type Settlement,
  type TradeRoute,
  type War,
  type FaithCanon,
} from '../types';
import { endedWithWorld, endingOf, stoodAtTheEnd } from '../ending';
import { NO_PATH, pathLegs } from '../routePath';
import { CultureCustomsPanel, RealmCustomsPanels, TownCustomsPanel } from './Customs';
import { LegendOfBook, LegendsAbout, LegendsToldHere } from './Legends';
import { RealmDailyLife, RegionNature, TownDailyLife } from './Nature';
import { PapersAbout } from './Papers';
import { SecretsHere } from './Secrets';
import { RuinPanel } from './Ruins';
import { RoadsFromHere } from './Travel';

/**
 * The entity pages.
 *
 * Every page follows the same shape: identity at the top, structured facts on the
 * left, and this entity's slice of the chronicle alongside them — pulled straight
 * from the export's per-entity index, so it costs an array lookup rather than a
 * scan. Every reference is an EntityLink, which is what makes
 * king → dynasty → war → battle → city browsable through the same linked archive.
 */

export function CivilizationPage({ world, civ }: { world: World; civ: Civilization }) {
  const t = usePageText();
  const culture = cultureOf(world, civ.cultureId);
  const capital = settlementOf(world, civ.capitalId);
  const settlements = civ.settlementIds
    .map((id) => settlementOf(world, id))
    .filter((s): s is Settlement => s !== undefined);
  const living = settlements.filter((s) => stoodAtTheEnd(world, s));
  const ending = endingOf(world);
  const wars = useMemo(() => warsOf(world, civ.id), [world, civ.id]);

  return (
    <div className="space-y-5">
      <PageTitle
        picture={<PageArms world={world} id={civ.id} />}
        eyebrow={culture ? `${t(culture.government)} · ${culture.name}` : t('Civilization')}
        title={civ.name}
        meta={
          <>
            <Badge tone={civ.endedYear === undefined && !ending ? 'accent' : 'muted'}>
              {civ.endedYear === undefined && ending
                ? t('Stood until {name}', { name: ending.name })
                : t(civ.endedYear === undefined ? 'Standing' : 'Fallen')}
            </Badge>
            <span className="text-[var(--ink-faint)]">{yearRange(civ.foundedYear, civ.endedYear)}</span>
          </>
        }
      />

      <TextExport world={world} realm={civ.id} />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Population" value={t.num(civ.population)} />
        <Stat label="Peak" value={t.num(civ.peakPopulation)} />
        <Stat label="Settlements" value={`${living.length} / ${settlements.length}`} hint="Active of all ever founded" />
        <Stat label="Territory" value={t.count(civ.territoryRegionIds.length, '{n} region', '{n} regions')} />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(civ.id)} separateRegister />
          </Panel>
        }
      >
        <Panel title="Details">
          <dl>
            <Field label="Culture">
              <EntityLink world={world} id={civ.cultureId} />
            </Field>
            <Field label="Capital">
              <EntityLink world={world} id={civ.capitalId} />
              {capital && (
                <span className="ml-2 text-[var(--ink-faint)]">
                  {t(capital.tier)}, {t.count(capital.population, '{n} person', '{n} people')}
                </span>
              )}
            </Field>
            <Field label="Current ruler">
              <EntityLink world={world} id={civ.currentRulerId} />
              {civ.currentRulerId && (
                <span className="ml-2 text-[var(--ink-faint)]">{t('since {year}', { year: civ.rulerSinceYear })}</span>
              )}
            </Field>
            {civ.regentId && (
              <Field label="Regent">
                <EntityLink world={world} id={civ.regentId} />
                <span className="ml-2 text-[var(--ink-faint)]">{t('governing for a minor')}</span>
              </Field>
            )}
            <Field label="Ruling house">
              <EntityLink world={world} id={civ.rulingDynastyId} />
            </Field>
            <Field label="Faith">
              {civ.stateReligionId ? (
                <EntityLink world={world} id={civ.stateReligionId} />
              ) : (
                <span className="text-[var(--ink-faint)]">{t('No faith took hold at its seat')}</span>
              )}
            </Field>
            {culture && (
              <Field label="Succession">
                {t(SUCCESSION_LABELS[culture.successionLaw] ?? culture.successionLaw)}
                {culture.termYears > 0 && (
                  <span className="ml-2 text-[var(--ink-faint)]">
                    {t.count(culture.termYears, 'terms of {n} year', 'terms of {n} years')}
                  </span>
                )}
              </Field>
            )}
          </dl>
        </Panel>

        <Panel title="Extent">
          <ExtentChart world={world} civ={civ} />
        </Panel>

        <Panel title={`${t('Rulers')} (${civ.rulerIds.length})`}>
          <Succession world={world} rulerIds={civ.rulerIds} />
        </Panel>

        <Panel title="Standing with its neighbours">
          <DiplomacyPanel world={world} civ={civ} />
        </Panel>

        <RealmOaths world={world} civ={civ} />

        <WarGraphPanel world={world} wars={wars} realm={civ.id} />

        <Panel title="Wars">
          <WarTable world={world} wars={wars} />
        </Panel>

        <RealmCompanies world={world} civ={civ} />

        <RealmPrices world={world} realm={civ.id} />

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="The values it is governed by">
            <Dials dials={valueDials(civ.effectiveValues, culture)} />
            <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
              {t.rich(
                culture
                  ? 'Its culture’s own values, moved toward whoever was governing in {year} and then shifted by what the realm had lately been through. Ticks mark {culture}’s reading of the same dial; the gap is the reign. Tradition and learning never move with a realm’s fortunes — a plague leaves nobody less attached to their ancestral sites.'
                  : 'The dials the realm was actually governed by in {year}.',
                {
                  year: world.export.meta.endYear,
                  culture: culture && <EntityLink world={world} id={culture.id} />,
                },
              )}
            </p>
          </Panel>

          <Panel title="What it has lately been through">
            <Dials dials={fortuneDials(civ.fortunes)} />
            <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
              {t('Where the last years left it, not a running total: all four decay, and grievance decays slowest. Being beaten exhausts a realm and being humiliated angers it, which is why weariness and grievance are counted apart.')}
            </p>
          </Panel>
        </div>

        {/* Both panels above are the last year alone. These are every year of it. */}
        <HistoryPanels world={world} id={civ.id} />

        {culture && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Cultural values">
              <Dials dials={valueDials(culture)} />
            </Panel>
            <Panel title="Naming language">
              <LexiconPanel culture={culture} />
            </Panel>
          </div>
        )}

        <Panel title={`${t('Settlements')} (${settlements.length})`}>
          <SettlementTable world={world} settlements={settlements} />
        </Panel>

        <RealmPractices world={world} civ={civ} />

        <RealmDailyLife world={world} civ={civ} />
        <RealmSeasons world={world} realm={civ.id} />
        <HordesPanel world={world} id={civ.id} />

        <RealmRumoursPanel world={world} civ={civ} />

        <RealmCustomsPanels world={world} civ={civ} />

        <LegendsAbout world={world} id={civ.id} />

        <PapersAbout key={civ.id} world={world} ids={[civ.id]} />
        <SecretsHere world={world} id={civ.id} />
      </EntityColumns>
    </div>
  );
}

/**
 * Why a settlement is the size it is, rather than only how large it is.
 *
 * A population figure cannot tell a town that stands on exceptional ground from one that
 * stands on six trade routes from one held together by a capital's administration, and those
 * are three different histories. The engine already itemises carrying capacity into exactly
 * those sources, so this is a matter of showing what it computed.
 *
 * <b>The share of the fields is the interesting number, and it is the one a reader would never
 * guess.</b> A village on excellent ground that never grew is not a failure of the soil — it
 * is a place whose neighbour took the fields, and nothing else on the page says so.
 */
function SupportBreakdown({
  settlement,
  support,
}: {
  settlement: Settlement;
  support: NonNullable<Settlement['support']>;
}) {
  const t = usePageText();
  const parts = [
    { label: 'Its fields', value: support.fromLand, source: 'Land' as const },
    { label: 'The roads', value: support.fromTrade, source: 'Trade' as const },
    { label: 'The site', value: support.fromSite, source: 'Site' as const },
  ].filter((part) => part.value > 0);

  // Against the capacity rather than the largest part, so the bars read as shares of one
  // whole and a settlement fed by a single source looks like one.
  const total = Math.max(1, support.capacity);
  const filled = settlement.population / total;

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-faint)]">
        {t(SUPPORT_SUMMARY[support.principal])}{' '}
        {t.rich(
          filled < 0.85
            ? 'It could support {capacity} people and holds {share} of that — it is still growing into the room it has, or lately lost people.'
            : filled > 1.05
              ? 'It could support {capacity} people and holds more, which it will shed over the coming years.'
              : 'It could support {capacity} people.',
          {
            capacity: <span className="text-[var(--ink)]">{t.num(support.capacity)}</span>,
            share: t.percent(filled),
          },
        )}
      </p>

      <dl className="space-y-2">
        {parts.map((part) => (
          <div key={part.label} className="flex items-center gap-3">
            <dt className="w-24 shrink-0 text-sm text-[var(--ink-faint)]">{t(part.label)}</dt>
            <dd className="flex min-w-0 flex-1 items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--rule)]">
                <div
                  className={`h-full rounded-full ${
                    part.source === support.principal
                      ? 'bg-[var(--accent)]'
                      : 'bg-[var(--ink-faint)]'
                  }`}
                  style={{ width: `${Math.min(100, (part.value / total) * 100)}%` }}
                />
              </div>
              <span className="w-16 shrink-0 text-right text-xs tabular-nums text-[var(--ink-faint)]">
                {t.num(part.value)}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <dl>
        <Field label="Share of the fields">
          {t.percent(support.landShare)}
          <span className="ml-2 text-[var(--ink-faint)]">
            {t(support.landShare > 0.85
              ? 'nothing else is near enough to want them'
              : support.landShare > 0.45
                ? 'shared with its neighbours'
                : 'most of the country around it is worked from somewhere larger')}
          </span>
        </Field>
        <Field label="Traffic reaching it">
          {support.routeTraffic > 0 ? (
            <>
              {t.decimal(support.routeTraffic)}
              <span className="ml-2 text-[var(--ink-faint)]">
                {t('across every live route that reaches it')}
              </span>
            </>
          ) : (
            <span className="text-[var(--ink-faint)]">
              {t('No live trade route reaches it — it lives on its own land')}
            </span>
          )}
        </Field>
      </dl>
    </div>
  );
}

/** A witness of a war or of a town's years need not have known one person: which words say so. */
const WITNESS_OF: Partial<Record<TomeContentKind, string>> = {
  Campaign: 'Campaign',
  Annals: 'Years',
  RealmChronicle: 'Years',
};

const SUPPORT_SUMMARY: Record<NonNullable<Settlement['support']>['principal'], string> = {
  Land: 'Fed chiefly by the country around it.',
  Trade: 'Fed chiefly by what the roads bring in — it eats more than it grows.',
  Site: 'Fed chiefly by the ground it stands on rather than by the fields around it.',
};

export function SettlementPage({ world, settlement }: { world: World; settlement: Settlement }) {
  const t = usePageText();
  const region = regionOf(world, settlement.regionId);
  const treasures = treasuresOf(world, settlement.id);
  const routes = tradeRoutesOf(world, settlement.id);
  const holySites = world.export.holySites.filter((site) => site.settlementId === settlement.id);
  const guilds = guildsOf(world, settlement.id);
  const libraries = housesIn(world, settlement.id);
  const { language } = useLanguage();

  return (
    <div className="space-y-5">
      <PageTitle
        picture={<PageArms world={world} id={settlement.id} />}
        eyebrow={`${t(settlement.tier)} · ${world.nameOf(settlement.civilizationId)}`}
        title={settlement.name}
        meta={
          <>
            {settlement.isCapital && <Badge tone="accent">{t('Capital')}</Badge>}
            {settlement.isFortified && <Badge>{t('Fortified')}</Badge>}
            {settlement.specialization !== 'None' && (
              <Badge>{t(SPECIALIZATION_LABELS[settlement.specialization])}</Badge>
            )}
            {settlement.yearsDepressed > 10 && settlement.abandonedYear === undefined && (
              <Badge tone="muted">{t.count(settlement.yearsDepressed, 'declining {n}y', 'declining {n}y')}</Badge>
            )}
            <Badge tone={settlement.abandonedYear === undefined ? 'accent' : 'muted'}>
              {endedWithWorld(world, settlement)
                ? t('Destroyed in {name}', { name: endingOf(world)!.name })
                : t(settlement.abandonedYear === undefined ? 'Inhabited' : 'Abandoned')}
            </Badge>
            <span className="text-[var(--ink-faint)]">
              {yearRange(settlement.foundedYear, settlement.abandonedYear)}
            </span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Population" value={t.num(settlement.population)} />
        <Stat label="Peak" value={t.num(settlement.peakPopulation)} />
        <Stat label="Founded" value={settlement.foundedYear} />
        <Stat
          label="Position"
          value={`${settlement.x}, ${settlement.z}`}
          hint="World coordinates — real map location in Phase 2"
        />
      </div>

      <StoneOrigins world={world} id={settlement.id} />
      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(settlement.id)} />
          </Panel>
        }
      >
        <Panel title="Details">
          <dl>
            <Field label={t('Known for [settlement]')}>
              {settlement.specialization === 'None' ? (
                <span className="text-[var(--ink-faint)]">
                  {t('Too small to have a character of its own')}
                </span>
              ) : (
                <>
                  {t(SPECIALIZATION_LABELS[settlement.specialization])}
                  {settlement.specializedYear !== undefined && (
                    <span className="ml-2 text-[var(--ink-faint)]">
                      {t('since {year}', { year: settlement.specializedYear })}
                    </span>
                  )}
                </>
              )}
            </Field>
            <Field label="Built here for">
              {settlement.site === 'Plain' ? (
                <span className="text-[var(--ink-faint)]">
                  {t('Its soil — nothing else marks the spot')}
                </span>
              ) : (
                t(SITE_LABELS[settlement.site])
              )}
            </Field>
            <Field label="Civilization">
              <EntityLink world={world} id={settlement.civilizationId} />
            </Field>
            {settlement.foundedBy && settlement.foundedBy !== settlement.civilizationId && (
              <Field label="Founded by">
                <EntityLink world={world} id={settlement.foundedBy} />
              </Field>
            )}
            <Field label="Region">
              <EntityLink world={world} id={settlement.regionId} />
              {region && (
                <span className="ml-2 text-[var(--ink-faint)]">
                  {t(region.biome)}
                  {region.hasRiver && ` · ${t('on a river')}`}
                  {region.isCoastal && ` · ${t('coastal')}`}
                </span>
              )}
            </Field>
            <Field label="Faith">
              {settlement.religionId ? (
                <>
                  <EntityLink world={world} id={settlement.religionId} />
                  {settlement.convertedYear !== undefined && (
                    <span className="ml-2 text-[var(--ink-faint)]">
                      {t('since {year}', { year: settlement.convertedYear })}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[var(--ink-faint)]">{t('Keeps its own counsel')}</span>
              )}
            </Field>
          </dl>
        </Panel>

        <TownRefugees world={world} town={settlement.id} />

        <TownNeighbours world={world} town={settlement.id} />

        <TownRaids world={world} town={settlement.id} />

        <RuinPanel world={world} id={settlement.id} />

        <TownThroughTheYears key={`years/${settlement.id}`} world={world} settlement={settlement} />

        {settlement.support && (
          <Panel title="What supports it">
            <SupportBreakdown settlement={settlement} support={settlement.support} />
          </Panel>
        )}

        <CraftSupplyHistory settlement={settlement} />
        <MinesPanel world={world} regionId={settlement.regionId} townId={settlement.id} />
        <LandPanel world={world} regionId={settlement.regionId} />

        <TownPrices world={world} town={settlement.id} />

        <TownPractices world={world} settlement={settlement} />

        <TownPeoplePanel world={world} settlement={settlement} />
        <TownSupplyPanel world={world} settlement={settlement} />
        <TownStoresPanel world={world} settlement={settlement} />
        <TownNomads world={world} settlement={settlement} />
        <HordesPanel world={world} id={settlement.id} />
        <TownHerds world={world} settlement={settlement} />
        <TownTechniquesPanel world={world} settlement={settlement} />

        <TownFirePanel world={world} settlement={settlement} />

        <TownDailyLife world={world} town={settlement} />

        <RoadsFromHere world={world} id={settlement.id} />

        <TownRumoursPanel world={world} settlement={settlement} />

        <TownCustomsPanel world={world} settlement={settlement} />

        <LegendsAbout world={world} id={settlement.id} />

        <SecretsHere world={world} id={settlement.id} />

        <LegendsToldHere world={world} id={settlement.id} />

        <PapersAbout key={settlement.id} world={world} ids={[settlement.id]} />

        <Panel title="What it has lately been through">
          <Dials dials={fortuneDials(settlement.fortunes)} />
          <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
            {t('Where the last years left this place, not a running total: all four decay, and grievance decays slowest. A sack or a lost siege exhausts a town; occupation and cession are the humiliation that outlives the exhaustion. Plague, fire and famine are the hurt it cannot fight.')}
          </p>
        </Panel>

        {/* The panel above is the last year alone. These are every year of it. */}
        <HistoryPanels world={world} id={settlement.id} />

        {treasures.length > 0 && (
          <Panel title="Treasury">
            <ArtifactTable world={world} artifacts={treasures} />
          </Panel>
        )}

        {routes.length > 0 && (
          <Panel title={`${t('Trade routes')} (${routes.length})`}>
            <TradeRouteTable world={world} routes={routes} />
          </Panel>
        )}

        {libraries.length > 0 && (
          <Panel title={translateIn(language, 'housesOfLetters', 'Libraries and universities')}>
            <HouseOfLettersTable world={world} houses={libraries} inTown />
          </Panel>
        )}

        {guilds.length > 0 && (
          <Panel title={`${t('Guilds')} (${guilds.length})`}>
            <GuildTable world={world} guilds={guilds} />
          </Panel>
        )}

        {holySites.length > 0 && (
          <Panel title={`${t('Holy sites')} (${holySites.length})`}>
            <HolySiteTable world={world} sites={holySites} />
          </Panel>
        )}
      </EntityColumns>
    </div>
  );
}

export function TradeRoutePage({ world, route }: { world: World; route: TradeRoute }) {
  const t = usePageText();
  const a = settlementOf(world, route.settlementAId);
  const b = settlementOf(world, route.settlementBId);

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t(`${route.mode} trade route`)}
        title={`${a?.name ?? route.settlementAId}–${b?.name ?? route.settlementBId}`}
        meta={
          <>
            <Badge tone={route.status === 'Prosperous' ? 'accent' : 'muted'}>
              {t(route.status)}
            </Badge>
            <span className="text-[var(--ink-faint)]">
              {yearRange(route.foundedYear, route.endedYear)}
            </span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Current traffic" value={t.percent(route.traffic)} />
        <Stat label="Peak traffic" value={t.percent(route.peakTraffic)} />
        <Stat label="Opened" value={route.foundedYear} />
        <Stat
          label="Duration"
          value={t.count((route.endedYear ?? world.export.meta.endYear) - route.foundedYear + 1, '{n} year', '{n} years')}
        />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(route.id)} />
          </Panel>
        }
      >
        <Panel title="Connection">
          <dl>
            <Field label="Endpoints">
              <EntityLink world={world} id={route.settlementAId} />
              <span className="mx-2 text-[var(--ink-faint)]">↔</span>
              <EntityLink world={world} id={route.settlementBId} />
            </Field>
            <Field label="Transport">{t(route.mode)}</Field>
            <Field label="Physical path">
              <RoutePath route={route} />
            </Field>
          </dl>
        </Panel>

        <RoutePrices world={world} route={route} />

        <SecretsHere world={world} id={route.id} />

        <HistoryPanels world={world} id={route.id} />
      </EntityColumns>
    </div>
  );
}

/** The ways the route's traffic took, and the road that replaced them if one was built. */
function RoutePath({ route }: { route: TradeRoute }) {
  const t = usePageText();
  const legs = pathLegs(route);
  if (legs.length === 0) return <span className="text-[var(--ink-faint)]">{t(NO_PATH)}</span>;

  return (
    <ul>
      {legs.map(({ text, length, since }) => (
        <li key={text + since}>{t(text, { length: t.num(Math.round(length)), since })}</li>
      ))}
    </ul>
  );
}

export function TradeRouteTable({ world, routes }: { world: World; routes: TradeRoute[] }) {
  const t = usePageText();
  const columns: Column<TradeRoute>[] = [
    {
      key: 'route',
      header: 'Route',
      cell: (route) => <EntityLink world={world} id={route.id} />,
      sort: (route) => world.nameOf(route.id),
    },
    {
      key: 'endpoints',
      header: 'Endpoints',
      cell: (route) => (
        <span>
          <EntityLink world={world} id={route.settlementAId} />
          <span className="mx-1 text-[var(--ink-faint)]">↔</span>
          <EntityLink world={world} id={route.settlementBId} />
        </span>
      ),
      sort: (route) => world.nameOf(route.settlementAId),
    },
    {
      key: 'mode',
      header: 'Transport',
      cell: (route) => t(route.mode),
      sort: (route) => t(route.mode),
    },
    {
      key: 'traffic',
      header: 'Traffic',
      cell: (route) => t.percent(route.traffic),
      sort: (route) => route.traffic,
      align: 'right',
    },
    {
      key: 'peak',
      header: 'Peak',
      cell: (route) => t.percent(route.peakTraffic),
      sort: (route) => route.peakTraffic,
      align: 'right',
    },
    {
      key: 'span',
      header: 'Span',
      cell: (route) => (
        <span className={route.endedYear !== undefined ? 'text-[var(--ink-faint)]' : ''}>
          {yearRange(route.foundedYear, route.endedYear)}
        </span>
      ),
      sort: (route) => route.foundedYear,
    },
  ];

  const facets: Facet<TradeRoute>[] = [
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'open', label: 'Open', match: (route) => route.endedYear === undefined },
        { value: 'closed', label: 'Closed', match: (route) => route.endedYear !== undefined },
        { value: 'prosperous', label: 'Prosperous', match: (route) => route.status === 'Prosperous' },
        { value: 'declining', label: 'Declining', match: (route) => route.status === 'Declining' },
      ],
    },
    {
      key: 'mode',
      label: 'Transport',
      options: ['Overland', 'River', 'Coastal'].map((mode) => ({
        value: mode,
        label: mode,
        match: (route: TradeRoute) => route.mode === mode,
      })),
    },
  ];

  return (
    <DataTable
      rows={routes}
      columns={columns}
      facets={facets}
      searchText={(route) =>
        `${world.nameOf(route.settlementAId)} ${world.nameOf(route.settlementBId)} ${t(route.mode)}`
      }
      placeholder="Search trade routes…"
      initialSort={{ key: 'traffic', descending: true }}
      emptyMessage="No trade route was established here."
    />
  );
}

/**
 * A list of rulers in accession order, marking where the crown changed house.
 *
 * The house break is the interesting event in any list of rulers, and it is invisible in a
 * plain sequence of names — so it is called out where it happens rather than left to be
 * inferred by opening each reign in turn.
 */
function Succession({ world, rulerIds }: { world: World; rulerIds: EntityId[] }) {
  const t = usePageText();
  const rulers = figures(world, rulerIds);

  if (rulers.length === 0) {
    return <p className="text-sm text-[var(--ink-faint)]">{t('None recorded.')}</p>;
  }

  return (
    <ol className="space-y-1 text-sm">
      {rulers.map((ruler, index) => {
        const previous = index > 0 ? rulers[index - 1] : undefined;
        const changedHouse =
          previous !== undefined && ruler.dynastyId !== previous.dynastyId;
        // By kind. This read `title.title !== 'Regent'` until offices existed, which meant a
        // ruler who had earlier been a marshal or a governor had that posting rendered as
        // their reign — wrongly, and without anything failing to say so.
        const reign = ruler.titles.find((title) => title.kind === 'Ruler');

        return (
          <li key={`${ruler.id}-${index}`} className="flex flex-wrap items-baseline gap-x-2">
            <span className="w-6 shrink-0 text-right text-xs tabular-nums text-[var(--ink-faint)]">
              {index + 1}
            </span>
            <EntityLink world={world} id={ruler.id} />
            {reign && (
              <span className="text-xs tabular-nums text-[var(--ink-faint)]">
                {yearRange(reign.fromYear, reign.toYear)}
              </span>
            )}
            {changedHouse && ruler.dynastyId && (
              <span className="text-xs text-[var(--ink-faint)]">
                {t.rich('— the crown passed to {house}', {
                  house: <EntityLink world={world} id={ruler.dynastyId} />,
                })}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function DynastyPage({ world, house }: { world: World; house: Dynasty }) {
  const t = usePageText();
  const members = figures(world, house.memberIds);
  const living = members.filter((member) => member.deathYear === undefined);
  const founder = figureOf(world, house.founderId);

  // Blood only — a house that counted its consorts as members could never die out.
  const consorts = new Map<EntityId, Figure>();
  for (const member of members) {
    for (const spouseId of member.spouseIds) {
      const spouse = figureOf(world, spouseId);
      if (spouse && spouse.dynastyId !== house.id) consorts.set(spouse.id, spouse);
    }
  }

  const thrones = new Set(figures(world, house.rulerIds).map((r) => r.civilizationId));

  return (
    <div className="space-y-5">
      <PageTitle
        picture={<PageArms world={world} id={house.id} />}
        eyebrow={t('House')}
        title={house.name}
        meta={
          <>
            <Badge tone={house.endedYear === undefined ? 'accent' : 'muted'}>
              {t(house.endedYear === undefined ? 'Extant' : 'Died out')}
            </Badge>
            <span className="text-[var(--ink-faint)]">
              {yearRange(house.foundedYear, house.endedYear)}
            </span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Rulers" value={house.rulerIds.length} hint="Reigns held, across all realms" />
        <Stat label="Blood" value={`${living.length} / ${members.length}`} hint="Living of all born" />
        <Stat label="Married in" value={consorts.size} />
        <Stat label="Thrones" value={thrones.size} />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(house.id)} />
          </Panel>
        }
      >
        <Panel title="Details">
          <dl>
            <Field label="Founder">
              <EntityLink world={world} id={house.founderId} />
              {founder && (
                <span className="ml-2 text-[var(--ink-faint)]">
                  {yearRange(founder.birthYear, founder.deathYear)}
                </span>
              )}
            </Field>
            <Field label="Rose in">
              <EntityLink world={world} id={house.originCivilizationId} />
            </Field>
            <Field label="Culture">
              <EntityLink world={world} id={house.cultureId} />
            </Field>
          </dl>
        </Panel>

        <Panel title={`${t('Reigns')} (${house.rulerIds.length})`}>
          <Succession world={world} rulerIds={house.rulerIds} />
        </Panel>

        <Panel title={`${t('Members')} (${members.length})`}>
          <MemberTable world={world} members={members} />
        </Panel>

        <SecretsHere world={world} id={house.id} />
      </EntityColumns>
    </div>
  );
}

function MemberTable({ world, members }: { world: World; members: Figure[] }) {
  const t = usePageText();
  const columns: Column<Figure>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (f) => <EntityLink world={world} id={f.id} />,
      sort: (f) => f.name,
    },
    { key: 'sex', header: 'Sex', cell: (f) => t(f.sex), sort: (f) => f.sex },
    {
      key: 'title',
      header: t('Held [title]'),
      cell: (f) =>
        f.titles.length === 0 ? (
          <span className="text-[var(--ink-faint)]">—</span>
        ) : (
          t.label('title', f.titles[0].title, f.sex)
        ),
      sort: (f) => (f.titles[0] ? t.label('title', f.titles[0].title, f.sex) : ''),
    },
    {
      key: 'born',
      header: 'Born',
      cell: (f) => f.birthYear,
      sort: (f) => f.birthYear,
      align: 'right',
    },
    {
      key: 'died',
      header: 'Died',
      cell: (f) =>
        f.deathYear === undefined ? (
          <span className="text-[var(--ink-faint)]">—</span>
        ) : (
          `${f.deathYear}, ${t.phrase('cause', f.deathDetail ?? DEATH_LABELS[f.deathCause] ?? f.deathCause)}`
        ),
      sort: (f) => f.deathYear ?? Number.MAX_SAFE_INTEGER,
    },
    {
      key: 'children',
      header: 'Children',
      cell: (f) => f.childIds.length,
      sort: (f) => f.childIds.length,
      align: 'right',
    },
  ];

  return (
    <DataTable
      rows={members}
      columns={columns}
      searchText={(f) => `${f.name} ${f.titles[0] ? t.phrase('title', f.titles[0].title, f.sex) : ''}`}
      placeholder="Search the house…"
      initialSort={{ key: 'born', descending: false }}
    />
  );
}

export function RegionPage({ world, region }: { world: World; region: Region }) {
  const t = usePageText();
  const settlements = world.export.settlements.filter((s) => s.regionId === region.id);
  const holySites = world.export.holySites.filter((site) => site.regionId === region.id);

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={`${t('Region')} · ${t(region.biome)}`}
        title={region.name}
        meta={
          <>
            {region.hasRiver && <Badge>{t('River [region]')}</Badge>}
            {region.isCoastal && <Badge>{t('Coastal')}</Badge>}
            {!region.isLand && <Badge tone="muted">{t('Open water')}</Badge>}
            {region.owner && (
              <span>
                {t.rich('claimed by {realm}', { realm: <EntityLink world={world} id={region.owner} /> })}
              </span>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Habitability" value={t.decimal(region.habitability)} />
        <Stat label="Fertility" value={t.decimal(region.fertility)} />
        <Stat label="Mean height" value={`${Math.round(region.meanHeight)} m`} />
        <Stat label="Extent" value={`${region.width} × ${region.height}`} />
        <Stat
          label="Corner"
          value={`${region.minX}, ${region.minZ}`}
          hint="World coordinates of its north-west corner"
        />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(region.id)} separateRegister />
          </Panel>
        }
      >
        <RegionCamps world={world} region={region.id} />

        <Panel title="Ground">
          <dl>
            <Field label="Biome">{t(region.biome)}</Field>
            <Field label="Terrain">
              {t(region.isLand ? 'Land' : 'Open water')}
              {region.hasRiver && ` · ${t('a river runs through it')}`}
              {region.isCoastal && ` · ${t('meets the sea')}`}
              {!region.hasRiver && !region.isCoastal && region.isLand && ` · ${t('no river, no coast')}`}
            </Field>
            <Field label="Claimed by">
              {region.owner ? (
                <EntityLink world={world} id={region.owner} />
              ) : (
                <span className="text-[var(--ink-faint)]">{t('Unclaimed at the end of the run')}</span>
              )}
            </Field>
          </dl>
        </Panel>

        <LandPanel world={world} regionId={region.id} />

        <RegionNature world={world} region={region} />

        <LegendsAbout world={world} id={region.id} />

        <SecretsHere world={world} id={region.id} />
        <MinesPanel world={world} regionId={region.id} />

        <Panel title={t('Held by [region]')}>
          <Tenures world={world} region={region} />
        </Panel>

        <Panel title="Neighbours">
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
            {region.adjacent.map((id) => (
              <EntityLink key={id} world={world} id={id} />
            ))}
          </div>
        </Panel>

        {settlements.length > 0 && (
          <Panel title="Settlements">
            <SettlementTable world={world} settlements={settlements} />
          </Panel>
        )}

        {holySites.length > 0 && (
          <Panel title="Holy sites">
            <HolySiteTable world={world} sites={holySites} />
          </Panel>
        )}
      </EntityColumns>
    </div>
  );
}

/**
 * Every realm that ever held one region, and for how long.
 *
 * Replayed from the chronicle rather than read from the export, which only carries the last
 * owner. A frontier province that changed hands three times is the most interesting thing a
 * region has to say about itself, and the flat field says none of it.
 */
function Tenures({ world, region }: { world: World; region: Region }) {
  const t = usePageText();
  const held = world.timeline.historyOf(region.id);

  if (held.length === 0) {
    return (
      <p className="text-sm text-[var(--ink-faint)]">
        {t('No realm ever claimed this ground.')}
      </p>
    );
  }

  return (
    <ol className="space-y-1.5 text-sm">
      {held.map((tenure, index) => (
        <li key={index} className="flex items-baseline justify-between gap-3">
          <span className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: world.colourOf(tenure.owner) }}
            />
            <EntityLink world={world} id={tenure.owner} />
          </span>
          <span className="shrink-0 tabular-nums text-[var(--ink-faint)]">
            {yearRange(tenure.since, tenure.until)}
            {tenure.until !== undefined && (
              <span className="ml-2">
                {t.count(tenure.until - tenure.since, '{n} year', '{n} years')}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * How much land a realm held, year by year, with the years it spent at war behind it.
 *
 * The single number the export ships — regions held at the end — cannot distinguish a realm
 * that grew steadily from one that was carved up and clawed its way back. Put the wars behind
 * the curve and the causation is visible without a word of explanation: the steps up land on
 * the bands.
 */
function ExtentChart({ world, civ }: { world: World; civ: Civilization }) {
  const t = usePageText();
  const { startYear, endYear } = world.export.meta;
  const series = world.timeline.extentOf(civ.id);
  const wars = warsOf(world, civ.id);

  const peak = Math.max(1, ...series);
  const peakYear = startYear + series.indexOf(peak);
  const width = 300;
  const height = 60;
  const top = 6;

  const x = (year: number) =>
    ((year - startYear) / Math.max(1, endYear - startYear)) * width;
  const y = (count: number) => height - (count / peak) * (height - top);

  // One step per year, drawn as steps rather than a smooth line: territory changes on the
  // day a treaty is signed, and a diagonal would imply a province arriving by degrees.
  const steps = series
    .map((count, index) => `${index === 0 ? 'M' : 'L'}${x(startYear + index)} ${y(count)}`)
    .join('');

  const colour = world.colourOf(civ.id);

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-24 w-full" preserveAspectRatio="none">
        {/* Neutral rather than a war-like red: realm colours run the whole wheel, and one of
            them is always red. A band that reads as "shaded" beside every hue is worth more
            than one that reads as "bloody" beside seven and vanishes beside the eighth. */}
        {wars.map((war) => (
          <rect
            key={war.id}
            x={x(war.startYear)}
            y={0}
            width={Math.max(0.6, x(war.endYear ?? endYear) - x(war.startYear))}
            height={height}
            fill="var(--ink)"
            fillOpacity={0.1}
          />
        ))}

        <path d={`${steps}L${x(endYear)} ${height}L${x(startYear)} ${height}z`} fill={colour} fillOpacity={0.22} />
        <path
          d={steps}
          fill="none"
          stroke={colour}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-[var(--ink-faint)]">
        <span className="tabular-nums">
          {startYear} – {endYear}
        </span>
        <span>
          {t.rich(peak === 1 ? '{n} region at its height, in {year}' : '{n} regions at its height, in {year}', {
            n: <span className="tabular-nums">{peak}</span>,
            year: <span className="tabular-nums">{peakYear}</span>,
          })}
          {wars.length > 0 && <span> · {t('shaded where it was at war')}</span>}
        </span>
      </div>
    </div>
  );
}

/**
 * A faith: where it was first preached, who follows it, and what it broke from.
 *
 * The congregation is drawn for the selected end state, but the curve above it is replayed —
 * a faith that took half a continent and then lost it says so in one glance, which the flat
 * settlement list underneath cannot.
 */
export function ReligionPage({ world, religion }: { world: World; religion: Religion }) {
  const t = usePageText();
  const following = world.export.settlements.filter(
    (s) => s.religionId === religion.id && stoodAtTheEnd(world, s),
  );

  const faithful = world.export.figures.filter((f) => f.religionId === religion.id);
  const notable = faithful.filter((f) => f.titles.length > 0);
  const offshoots = world.export.religions.filter((r) => r.parentId === religion.id);
  const relics = world.export.artifacts.filter((a) => a.religionId === religion.id);
  const holySites = world.export.holySites.filter((site) => site.religionId === religion.id);
  const canon = religion.canon && (religion.canon.gods.length > 0 || religion.canon.beliefs.length > 0)
    ? religion.canon
    : undefined;

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t(religion.parentId ? 'Faith · an offshoot' : 'Faith')}
        title={religion.name}
        meta={
          <>
            <Badge tone={religion.endedYear === undefined ? 'accent' : 'muted'}>
              {t(religion.endedYear === undefined ? 'Followed' : 'Forgotten')}
            </Badge>
            <Badge>{t(DEITY_LABELS[religion.character.deity])}</Badge>
            {!canon && <Badge>{t(AUTHORITY_LABELS[religion.character.authority])}</Badge>}
            {canon?.only && <Badge>{t('The one faith of its people')}</Badge>}
            <span className="text-[var(--ink-faint)]">
              {yearRange(religion.foundedYear, religion.endedYear)}
            </span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Settlements" value={following.length} hint="Following it now" />
        <Stat label="Figures" value={faithful.length} hint={t('{n} held office', { n: notable.length })} />
        <Stat label="At its height" value={religion.peakSettlements} />
        <Stat
          label="Fervour"
          value={t.decimal(religion.fervour)}
          hint="How hard it presses outwards"
        />
        <Stat label="Offshoots" value={offshoots.length} />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(religion.id)} />
          </Panel>
        }
      >
        <Panel title="Following">
          <FollowingChart world={world} religion={religion} />
        </Panel>

        {canon ? <WrittenFaith canon={canon} /> : (
        <>
        <Panel title="Beliefs">
          <dl>
            <Field label="Gods">{t(DEITY_LABELS[religion.character.deity])}</Field>
            <Field label="Afterlife">{t(AFTERLIFE_LABELS[religion.character.afterlife])}</Field>
            <Field label="Soul">{t(SOUL_LABELS[religion.character.soul])}</Field>
            <Field label="Virtue">{t(DOGMA_LABELS[religion.character.dogma])}</Field>
          </dl>
        </Panel>

        <Panel title="Church">
          <dl>
            <Field label="Authority">{t(AUTHORITY_LABELS[religion.character.authority])}</Field>
            <Field label="Clergy">
              {t(CLERGY_LABELS[religion.character.clergy])}
              {religion.character.celibateClergy ? ` · ${t('celibate')}` : ''}
            </Field>
            <Field label="Wealth">{t(WEALTH_LABELS[religion.character.wealth])}</Field>
            <Field label="Prayer">{t(PRAYER_LABELS[religion.character.prayer])}</Field>
            <Field label="Diet">{t(DIET_LABELS[religion.character.diet])}</Field>
            <Field label="Dress">{t(DRESS_LABELS[religion.character.dress])}</Field>
            <Field label="Festival">{t(FESTIVAL_LABELS[religion.character.festival])}</Field>
          </dl>
        </Panel>

        <SecretsHere world={world} id={religion.id} />

        <Panel title="Temper">
          <Dials dials={faithDials(religion.character)} />
        </Panel>
        </>
        )}

        <Panel title="Details">
          <dl>
            <Field label="First preached">
              {t.rich('{place} in {year}', {
                place: <EntityLink world={world} id={religion.originSettlementId} />,
                year: religion.foundedYear,
              })}
            </Field>
            <Field label="By">
              <EntityLink world={world} id={religion.founderId} />
            </Field>
            <Field label="Arose among">
              <EntityLink world={world} id={religion.cultureId} />
            </Field>
            {religion.parentId && (
              <Field label="Broke from">
                <EntityLink world={world} id={religion.parentId} />
              </Field>
            )}
            {offshoots.length > 0 && (
              <Field label="Broken by">
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {offshoots.map((r) => (
                    <EntityLink key={r.id} world={world} id={r.id} />
                  ))}
                </span>
              </Field>
            )}
          </dl>
        </Panel>

        <FaithHeresiesPanel world={world} religion={religion} />

        {relics.length > 0 && (
          <Panel title="Sacred to it">
            <ArtifactTable world={world} artifacts={relics} />
          </Panel>
        )}

        {holySites.length > 0 && (
          <Panel title={`${t('Holy sites')} (${holySites.length})`}>
            <HolySiteTable world={world} sites={holySites} />
          </Panel>
        )}

        {notable.length > 0 && (
          <Panel title={`${t('Notable faithful')} (${notable.length})`}>
            <MemberTable world={world} members={notable} />
          </Panel>
        )}

        {following.length > 0 && (
          <Panel title={`${t('Settlements')} (${following.length})`}>
            <SettlementTable world={world} settlements={following} />
          </Panel>
        )}
      </EntityColumns>
    </div>
  );
}

/** A faith as its author wrote it. The engine's own doctrines are left out: they would stand beside it as if written. */
function WrittenFaith({ canon }: { canon: FaithCanon }) {
  const t = usePageText();
  return (
    <>
      {canon.gods.length > 0 && (
        <Panel title="Gods">
          <dl className="space-y-4">
            {canon.gods.map((god) => (
              <div key={god.name}>
                <dt className="text-lg font-medium">
                  {god.name}
                  {god.title && <span className="text-[var(--ink-faint)]">, {god.title}</span>}
                </dt>
                {god.text && <dd className="mt-1 text-sm leading-relaxed whitespace-pre-line">{god.text}</dd>}
              </div>
            ))}
          </dl>
        </Panel>
      )}
      <Panel title="Beliefs">
        <div className="space-y-4">
          {canon.beliefs.map((belief) => (
            <article key={belief.title}>
              <h3 className="text-lg font-medium">{belief.title}</h3>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-line">{belief.text}</p>
            </article>
          ))}
          <p className="text-sm text-[var(--ink-faint)]">
            {t(!canon.priests ? 'Nobody is a priest of this faith.'
              : canon.rulerLeads ? 'The ruler is its high priest.'
              : 'It has priests.')}
          </p>
        </div>
      </Panel>
    </>
  );
}

/** A temple, church or sanctuary, including independent locations beyond settlement walls. */
export function HolySitePage({ world, site }: { world: World; site: HolySite }) {
  const t = usePageText();
  // Absent in every export before schema 45. The site itself is still a place with a faith,
  // a region and a chronicle, so the page stands; only the written account of it is missing.
  const { description } = site;
  const dedicateeDeed =
    description?.dedicateeEventId !== undefined
      ? world.export.events[description.dedicateeEventId]
      : undefined;

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={`${t('Holy site')} · ${t(HOLY_SITE_LABELS[site.kind])}`}
        title={site.name}
        meta={
          <>
            <Badge tone={site.settlementId ? 'accent' : 'muted'}>
              {t(site.settlementId ? 'Within a settlement' : 'Independent location')}
            </Badge>
            {description && !description.byAuthor && <Badge>{t(SACRED_TRADITION_LABELS[description.tradition])}</Badge>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Kind" value={t(HOLY_SITE_LABELS[site.kind])} />
        <Stat label="Founded" value={site.foundedYear} />
        {!description?.byAuthor && (
          <>
            <Stat label="Scale" value={description ? t(description.scale) : '—'} />
            <Stat
              label="Dedication"
              value={description ? t(HOLY_SITE_DEDICATION_LABELS[description.dedicationKind]) : '—'}
            />
          </>
        )}
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(site.id)} />
          </Panel>
        }
      >
        <RuinPanel world={world} id={site.id} />

        <Panel title="The place">
          {description?.byAuthor ? (
            <p className="text-sm leading-relaxed whitespace-pre-line">{description.dedication}</p>
          ) : description ? (
            <div className="space-y-5">
              <HolySitePassage
                heading="Dedication"
                text={description.dedication}
                mention={description.dedicateeId}
                evidence={dedicateeDeed}
                world={world}
              />
              <HolySitePassage world={world} heading="Style & visuals" text={description.style} />
              <HolySitePassage world={world} heading="Atmosphere" text={description.atmosphere} />
              <HolySitePassage world={world} heading="Size" text={description.capacity} />
              <HolySitePassage
                world={world}
                heading={description.hasStatue ? 'Statue' : 'Focal point'}
                text={description.focalPoint}
              />
              <HolySitePassage world={world} heading="Offering area" text={description.offering} />
            </div>
          ) : (
            <NotInThisExport
              what="A written account of the place"
              since={45}
              version={world.schema.version}
            />
          )}
        </Panel>

        <SecretsHere world={world} id={site.id} />

        <Panel title="Details">
          <dl>
            <Field label="Faith">
              <EntityLink world={world} id={site.religionId} />
            </Field>
            <Field label="Region">
              <EntityLink world={world} id={site.regionId} />
            </Field>
            <Field label="Location">
              {site.settlementId ? (
                <EntityLink world={world} id={site.settlementId} />
              ) : (
                <span className="text-[var(--ink-faint)]">
                  {t('A distinct site outside any settlement')}
                </span>
              )}
            </Field>
            {!description?.byAuthor && (
              <Field label="Tradition">
                {description ? t(SACRED_TRADITION_LABELS[description.tradition]) : '—'}
              </Field>
            )}
            <Field label="Position">
              <span className="tabular-nums">
                {site.x}, {site.z}
              </span>
            </Field>
          </dl>
        </Panel>
      </EntityColumns>
    </div>
  );
}

function HolySitePassage({
  heading,
  text,
  mention,
  evidence,
  world,
}: {
  heading: string;
  text: string;
  mention?: EntityId;
  evidence?: HistoryEvent;
  world: World;
}) {
  const t = usePageText();
  return (
    <article>
      <h3 className="text-lg font-medium">{t(heading)}</h3>
      <p className="mt-1 text-sm leading-relaxed text-[var(--ink-soft)]">
        {proseText(world, t.language, text, { figure: mention })}
      </p>
      {mention && (
        <div className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-medium tracking-wide uppercase">{t('Honours')}</span>
            <EntityLink world={world} id={mention} />
          </div>
          {evidence && (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-medium tracking-wide uppercase">{t('Recorded deed')}</span>
              <span className="tabular-nums">{evidence.year}</span>
              <NarratedEvent world={world} event={evidence} viewpoint={mention} />
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** How many settlements followed a faith, year by year. */
function FollowingChart({ world, religion }: { world: World; religion: Religion }) {
  const t = usePageText();
  const { startYear, endYear } = world.export.meta;
  const { timeline } = world;

  const series: number[] = [];
  for (let year = startYear; year <= endYear; year++) {
    series.push(timeline.followingAt(religion.id, year));
  }

  const peak = Math.max(1, ...series);
  const width = 300;
  const height = 60;
  const top = 6;

  const x = (year: number) => ((year - startYear) / Math.max(1, endYear - startYear)) * width;
  const y = (count: number) => height - (count / peak) * (height - top);

  const steps = series
    .map((count, index) => `${index === 0 ? 'M' : 'L'}${x(startYear + index)} ${y(count)}`)
    .join('');

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-24 w-full" preserveAspectRatio="none">
        <path
          d={`${steps}L${x(endYear)} ${height}L${x(startYear)} ${height}z`}
          fill="var(--accent)"
          fillOpacity={0.2}
        />
        <path
          d={steps}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-[var(--ink-faint)]">
        <span className="tabular-nums">
          {startYear} – {endYear}
        </span>
        <span className="tabular-nums">{t.count(peak, '{n} settlement at its height', '{n} settlements at its height')}</span>
      </div>
    </div>
  );
}

/** Where the scribe who wrote a book stood in letters that year. */
function AuthorPost({ world, contents, authorId }: { world: World; contents: TomeContents; authorId: EntityId }) {
  const { language } = useLanguage();
  const sex = figureOf(world, authorId)?.sex;
  return (
    <span className="ml-2 text-[var(--ink-faint)]">
      {contents.authorHouseId ? (
        <>
          {beforeHouse(world, language, contents.authorTitle!, contents.authorHouseId, sex)}
          <EntityLink world={world} id={contents.authorHouseId} />
        </>
      ) : (
        lettersTitle(language, contents.authorTitle!, sex)
      )}
    </span>
  );
}

/**
 * One made thing, and everywhere it has been.
 *
 * The provenance list is the page. An object that was made in one realm, looted into a second
 * and lost when a third burned the place down carries three centuries of history in five lines,
 * and every one of them is a link.
 */
export function ArtifactPage({ world, artifact }: { world: World; artifact: Artifact }) {
  const t = usePageText();
  const { language } = useLanguage();
  // A book's creator is its author, and most authors wrote for themselves: naming them only when
  // somebody else paid left those books saying whom they were made for and never who wrote them.
  const byAuthor = artifact.kind === 'Tome' && artifact.creatorId !== undefined;
  const copies = artifact.tomeContents?.copies ?? [];
  const surviving = copies.filter((copy) => copy.lostYear === undefined).length;
  const loss = lossOf(artifact);
  const quests = questsFor(world, artifact.id);
  const sections = artifact.tomeContents?.sections ?? [];
  // The subject is read out of the name the engine wrote, not the one on screen.
  const written = writtenWorld(world);
  const writtenName = written.nameOf(artifact.id);
  const subjectMarker = writtenName.indexOf(' of ');
  const briefSubject =
    subjectMarker >= 0
      ? writtenName.slice(subjectMarker + 4)
      : world.nameOf(artifact.originSettlementId);
  const briefSubjectId =
    artifact.tomeContents?.subjectId ?? uniqueEntityNamed(written, briefSubject);
  const brief = (subject: ReactNode) => t.rich('A brief written account concerning the {role} {subject}.', {
    role: t(briefSubjectId ? (KIND_LABELS[kindOf(briefSubjectId)] ?? 'Entity') : 'named subject').toLowerCase(),
    subject,
  });

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={[
          t(ARTIFACT_LABELS[artifact.kind] ?? artifact.kind),
          ...(artifact.dyed ? [t('dyed')] : []),
          t('made {year}', { year: artifact.createdYear }),
        ].join(' · ')}
        title={artifact.name}
        meta={
          artifact.lostYear === undefined ? (
            <>
              <Badge tone="accent">{t('Held [artifact]')}</Badge>
              <span>
                {t.rich(artifact.ownerId ? 'at {place}, claimed by {owner}' : 'at {place}', {
                  place: <EntityLink world={world} id={artifact.holderId} />,
                  owner: <EntityLink world={world} id={artifact.ownerId} />,
                })}
              </span>
            </>
          ) : (
            <>
              <Badge tone="muted">
                {translateIn(language, 'inline', LOSS_LABELS[loss?.fate ?? 'Unknown'], { year: artifact.lostYear })}
              </Badge>
              {loss?.fate === 'LeftBehind' && <EntityLink world={world} id={loss.placeId} />}
            </>
          )
        }
      />

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(artifact.id)} />
          </Panel>
        }
      >
        <Panel title="Details">
          <dl>
            <Field label="Made at">
              <EntityLink world={world} id={artifact.originSettlementId} />
            </Field>
            {byAuthor ? (
              <Field label={translateIn(language, 'inline', 'Written by')}>
                <EntityLink world={world} id={artifact.creatorId} />
                {artifact.tomeContents?.authorTitle && (
                  <AuthorPost world={world} contents={artifact.tomeContents} authorId={artifact.creatorId!} />
                )}
              </Field>
            ) : artifact.creatorId && artifact.creatorId !== artifact.patronId && (
              <Field label="Made by">
                <EntityLink world={world} id={artifact.creatorId} />
              </Field>
            )}
            {!(byAuthor && artifact.creatorId === artifact.patronId) && (
              <Field label="Made for">
                <EntityLink world={world} id={artifact.patronId} />
              </Field>
            )}
            {artifact.houseId && (
              <Field label={translateIn(language, 'housesOfLetters', 'Kept in')}>
                <EntityLink world={world} id={artifact.houseId} />
              </Field>
            )}
            {artifact.ownerId && (
              <Field label="Claimed by">
                <EntityLink world={world} id={artifact.ownerId} />
              </Field>
            )}
            {artifact.religionId && (
              <Field label="Sacred to">
                <EntityLink world={world} id={artifact.religionId} />
              </Field>
            )}
            {artifact.tomeContents && (
              <>
                <Field label="Contents">
                  {t(TOME_CONTENT_LABELS[artifact.tomeContents.kind] ?? artifact.tomeContents.kind)}
                </Field>
                <Field label="Subject">
                  <EntityLink world={world} id={artifact.tomeContents.subjectId} />
                </Field>
                {artifact.tomeContents.contextId && (
                  <Field label="Campaign">
                    <EntityLink world={world} id={artifact.tomeContents.contextId} />
                  </Field>
                )}
                {artifact.tomeContents.basis && (
                  <Field label="Written from">
                    {translateIn(
                      language,
                      'entityPages',
                      `lifeBasis.${artifact.tomeContents.basis === 'Witness' ? WITNESS_OF[artifact.tomeContents.kind] ?? '' : ''}${artifact.tomeContents.basis}`,
                    )}
                  </Field>
                )}
                <Field label="Circulation">
                  {(artifact.tomeContents.copyLimit ?? 0) === 0
                    ? t('Unique manuscript')
                    : copies.length === 0
                      ? t('Not yet copied')
                      : t.count(copies.length, '{n} additional settlement copy', '{n} additional settlement copies') +
                        (surviving === copies.length
                          ? ''
                          : `, ${surviving === 0
                            ? t('none surviving')
                            : t.count(surviving, '{n} surviving [one]', '{n} surviving')}`)}
                </Field>
              </>
            )}
            <Field label="Changed hands">
              {t.count(artifact.provenance.length - 1, '{n} time', '{n} times')}
            </Field>
          </dl>
        </Panel>

        {artifact.tomeContents?.teaches && (
          <Panel title={translateIn(language, 'practices', 'manual.title')}>
            <ManualTeaching world={world} teaches={artifact.tomeContents.teaches} />
          </Panel>
        )}

        <LegendOfBook world={world} id={artifact.id} />

        <PapersAbout key={artifact.id} world={world} ids={[artifact.id]} />

        <LegendsAbout world={world} id={artifact.id} />

        <SecretsHere world={world} id={artifact.id} />

        {artifact.kind === 'Tome' && (
          <Panel title="Contents">
            {artifact.tomeContents?.kind === 'Legend' && <LegendNote world={world} artifact={artifact} />}
            {sections.length > 0 ? (
              <div className="space-y-5">
                {sections.map((section, index) => (
                  <article key={`${section.heading}-${index}`}>
                    <h3 className="text-lg font-medium">
                      {proseHeading(t.language, section.heading)}
                      {section.year ? (
                        <span className="ml-2 text-xs font-normal text-[var(--ink-faint)]">
                          {t(section.year > artifact.createdYear ? 'Continuation' : 'Original account')} · {section.year}
                        </span>
                      ) : null}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--ink-soft)]">
                      {tomePassage(world, t.language, artifact, section)}
                    </p>
                    {section.references.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-[var(--ink-faint)]">
                        <span className="font-medium tracking-wide uppercase">{t('Mentions')}</span>
                        {section.references.map((id) => (
                          <EntityLink key={id} world={world} id={id} />
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : artifact.tomeContents ? (
              <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                {brief(<EntityLink world={world} id={artifact.tomeContents.subjectId} />)}
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                {brief(briefSubjectId ? <EntityLink world={world} id={briefSubjectId} /> : briefSubject)}
              </p>
            )}
          </Panel>
        )}

        {artifact.tomeContents?.kind === 'Campaign' && <Historiography world={world} artifact={artifact} />}
        <AnnalsCompared world={world} artifact={artifact} />
        <SkyBook world={world} artifact={artifact} />

        {copies.length > 0 && (
          <Panel title="Circulation">
            <ol className="space-y-1.5 text-sm">
              {copies.map((copy, index) => (
                <li key={`${copy.year}-${copy.settlementId}-${index}`} className="flex items-baseline gap-3">
                  <span className="w-14 shrink-0 text-right tabular-nums text-[var(--ink-faint)]">
                    {copy.year}
                  </span>
                  <span>
                    {translateIn(language, 'inline', !copy.recovered
                      ? 'Copied at'
                      : foundInPlace(world, copy) ? 'Found again at' : 'Brought to')}{' '}
                    <EntityLink world={world} id={copy.settlementId} />
                    {!foundInPlace(world, copy) && (
                      <>
                        {translateIn(language, 'inline', copy.recovered ? ' from' : ' from the exemplar at')}{' '}
                        <EntityLink world={world} id={copy.sourceSettlementId} />
                      </>
                    )}
                    {copy.recovered && translateIn(language, 'inline', ', where it had been left')}
                    {copy.houseId && copy.lostYear === undefined && (
                      <>
                        {translateIn(language, 'housesOfLetters', ', kept in the ')}
                        <EntityLink world={world} id={copy.houseId} />
                      </>
                    )}
                    {copy.lostYear !== undefined && (
                      <span className="text-[var(--ink-faint)]">
                        {' '}
                        — {translateIn(language, 'inline', COPY_LOSS_LABELS[copy.lostFate ?? 'Unknown'], { year: copy.lostYear })}
                        {copy.lostCause ? `, ${dataText(language, 'how', copy.lostCause)}` : ''}
                        {copy.houseId && (
                          <>
                            {translateIn(language, 'housesOfLetters', ', with the ')}
                            <EntityLink world={world} id={copy.houseId} />
                          </>
                        )}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        )}

        {quests.length > 0 && (
          <Panel title={translateIn(language, 'inline', 'Those who looked for it')}>
            <ol className="space-y-4">
              {quests.map(({ seeker, quest }) => (
                <li key={`${seeker.id}:${quest.id}`} className="border-l border-[var(--line)] pl-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="tabular-nums text-[var(--ink-faint)]">
                      {yearRange(quest.startYear, quest.endYear)}
                    </span>
                    <EntityLink world={world} id={seeker.id} />
                    <span className="text-[var(--ink-faint)]">
                      {quest.outcome
                        ? dataText(language, quest.state === 'Succeeded' ? 'outcome' : 'cause', quest.outcome)
                        : translateIn(language, 'inline', 'still looking')}
                    </span>
                  </p>
                  <QuestTrail world={world} steps={quest.steps} />
                </li>
              ))}
            </ol>
          </Panel>
        )}

        {artifact.kind === 'Tome' && <Readers world={world} artifact={artifact} />}

        <Panel title="Provenance">
          <ol className="space-y-1.5 text-sm">
            {artifact.provenance.map((holding, index) => (
              <li key={index} className="flex items-baseline gap-3">
                <span className="w-14 shrink-0 text-right tabular-nums text-[var(--ink-faint)]">
                  {holding.year}
                </span>
                <span>
                  {holding.settlementId ? (
                    <EntityLink world={world} id={holding.settlementId} />
                  ) : (
                    <span className="text-[var(--ink-faint)]">
                      {translateIn(language, 'inline', FATE_WORDS[holding.fate ?? 'Unknown'])}
                    </span>
                  )}
                  {holding.ownerId && (
                    <>
                      {', '}
                      <EntityLink world={world} id={holding.ownerId} />
                    </>
                  )}
                  <span className="ml-2 text-[var(--ink-faint)]">{dataText(language, 'how', holding.how)}</span>
                  {holding.houseId && (
                    <>
                      {translateIn(language, 'housesOfLetters', ', with the ')}
                      <EntityLink world={world} id={holding.houseId} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      </EntityColumns>
    </div>
  );
}

/** Who could read a book, in a year the reader chooses. Absent for worlds that never counted readers. */
function Readers({ world, artifact }: { world: World; artifact: Artifact }) {
  const { language } = useLanguage();
  const { endYear } = world.export.meta;
  const [year, setYear] = useState(endYear);
  if (!world.export.series?.some((one) => one.metric === 'literacy')) return null;

  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'inline', key, values);
  const locale = language === 'fr' ? 'fr-FR' : 'en';
  const towns = readersOf(world, artifact, year);
  return (
    <Panel title={t('Who could read it')}>
      <label className="flex items-center gap-3 text-sm">
        <span className="shrink-0 tabular-nums text-[var(--ink-faint)]">{t('Year {year}', { year })}</span>
        <input
          type="range"
          min={artifact.createdYear}
          max={endYear}
          value={year}
          onChange={(event) => setYear(Number(event.target.value))}
          className="w-full accent-[var(--primary)]"
        />
      </label>
      {towns.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--ink-faint)]">{t('No town held it that year.')}</p>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {towns.map((town) => (
            <li key={town.settlementId} className="flex flex-wrap items-baseline justify-between gap-3">
              <EntityLink world={world} id={town.settlementId} />
              <span className="tabular-nums text-[var(--ink-soft)]">
                {t('{readers} readers, {share} of the town', {
                  readers: town.readers.toLocaleString(locale),
                  share: town.share.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 1 }),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Resolve a legacy book's name-derived subject only when the name is unambiguous. */
function uniqueEntityNamed(world: World, name: string): EntityId | undefined {
  let found: EntityId | undefined;

  for (const id of world.byId.keys()) {
    if (world.nameOf(id) !== name) continue;
    if (found !== undefined) return undefined;
    found = id;
  }

  return found;
}

export function ArtifactTable({ world, artifacts }: { world: World; artifacts: Artifact[] }) {
  const t = usePageText();
  const { language } = useLanguage();
  const fates = present(artifacts.flatMap((a) => lossOf(a)?.fate ?? []));
  const columns: Column<Artifact>[] = [
    {
      key: 'name',
      header: 'Artifact',
      cell: (a) => <EntityLink world={world} id={a.id} />,
      sort: (a) => a.name,
    },
    {
      key: 'kind',
      header: 'Kind',
      cell: (a) => t(ARTIFACT_LABELS[a.kind] ?? a.kind),
      sort: (a) => a.kind,
    },
    {
      key: 'made',
      header: 'Made',
      cell: (a) => a.createdYear,
      sort: (a) => a.createdYear,
      align: 'right',
    },
    {
      key: 'origin',
      header: 'Made at',
      cell: (a) => <EntityLink world={world} id={a.originSettlementId} />,
      sort: (a) => world.nameOf(a.originSettlementId),
    },
    {
      key: 'held',
      header: 'Held at',
      cell: (a) =>
        a.lostYear === undefined ? (
          <EntityLink world={world} id={a.holderId} />
        ) : (
          <Badge tone="muted">
            {translateIn(language, 'inline', FATE_WORDS[lossOf(a)?.fate ?? 'Unknown'])} {a.lostYear}
          </Badge>
        ),
      sort: (a) => (a.holderId ? world.nameOf(a.holderId) : '~'),
    },
    {
      key: 'owner',
      header: 'Claimed by',
      cell: (a) =>
        a.ownerId ? (
          <EntityLink world={world} id={a.ownerId} />
        ) : (
          <span className="text-[var(--ink-faint)]">{t('treasury')}</span>
        ),
      sort: (a) => (a.ownerId ? world.nameOf(a.ownerId) : '~'),
    },
    {
      key: 'moves',
      header: 'Moves',
      cell: (a) => a.provenance.length - 1,
      sort: (a) => a.provenance.length,
      align: 'right',
    },
  ];

  const facets: Facet<Artifact>[] = [
    {
      key: 'kind',
      label: 'Kind',
      options: present(artifacts.map((a) => a.kind)).map((kind) => ({
        value: kind,
        label: ARTIFACT_LABELS[kind] ?? kind,
        match: (a: Artifact) => a.kind === kind,
      })),
    },
    {
      key: 'fate',
      label: 'Fate',
      options: [
        { value: 'held', label: 'Still held', match: (a) => a.lostYear === undefined },
        { value: 'lost', label: 'Lost', match: (a) => a.lostYear !== undefined },
        ...fates.map((fate) => ({
          value: fate,
          label: translateIn(language, 'inline', FATE_FACETS[fate]),
          match: (a: Artifact) => lossOf(a)?.fate === fate,
        })),
        { value: 'moved', label: 'Changed hands', match: (a) => a.provenance.length > 1 },
        { value: 'sacred', label: 'Sacred to a faith', match: (a) => a.religionId !== undefined },
      ],
    },
  ];

  return (
    <DataTable
      rows={artifacts}
      columns={columns}
      facets={facets}
      searchText={(a) =>
        `${a.name} ${t(ARTIFACT_LABELS[a.kind] ?? a.kind)} ${a.tomeContents ? t(TOME_CONTENT_LABELS[a.tomeContents.kind]) : ''} ${
          a.tomeContents?.sections.map((s) => tomePassage(world, t.language, a, s)).join(' ') ?? ''
        }`
      }
      placeholder="Search artifacts…"
      initialSort={{ key: 'made' }}
      emptyMessage="Nothing was made here worth remembering."
    />
  );
}

type CultureTitleStyle = {
  office: string;
  titles: readonly string[];
};

/** The culture-specific vocabulary behind the offices recorded on figure pages. */
const CULTURE_OFFICE_STYLES: Record<
  Culture['government'],
  readonly CultureTitleStyle[]
> = {
  Chiefdom: [
    { office: 'Regent', titles: ['Regent'] },
    { office: 'Consort', titles: ["Chief's Wife", "Chief's Husband"] },
    { office: 'Marshal', titles: ['War-leader'] },
    { office: 'High priest', titles: ['Elder'] },
    { office: 'Governor', titles: ['Headman'] },
  ],
  Monarchy: [
    { office: 'Regent', titles: ['Regent'] },
    { office: 'Consort', titles: ['Queen', 'Prince Consort'] },
    { office: 'Marshal', titles: ['Marshal'] },
    { office: 'High priest', titles: ['High Priest'] },
    { office: 'Governor', titles: ['Governor'] },
  ],
  Theocracy: [
    { office: 'Regent', titles: ['Regent'] },
    { office: 'Consort', titles: ['Consort'] },
    { office: 'Marshal', titles: ['Champion'] },
    { office: 'High priest', titles: ['Hierophant'] },
    { office: 'Governor', titles: ['Warden'] },
  ],
  Oligarchy: [
    { office: 'Regent', titles: ['Regent'] },
    { office: 'Consort', titles: ['Consort'] },
    { office: 'Marshal', titles: ['Strategos'] },
    { office: 'High priest', titles: ['High Priest'] },
    { office: 'Governor', titles: ['Eparch'] },
  ],
  Republic: [
    { office: 'Regent', titles: ['Regent'] },
    { office: 'Consort', titles: ['Consort'] },
    { office: 'Marshal', titles: ['Praetor'] },
    { office: 'High priest', titles: ['Pontifex'] },
    { office: 'Governor', titles: ['Prefect'] },
  ],
};

export function CulturePage({ world, culture }: { world: World; culture: Culture }) {
  const t = usePageText();
  const civs = world.export.civilizations.filter((civ) => civ.cultureId === culture.id);
  const titleStyles: readonly CultureTitleStyle[] = [
    { office: 'Ruler', titles: [culture.rulerTitle] },
    ...CULTURE_OFFICE_STYLES[culture.government],
  ];

  // No event kind currently references a culture, so this is normally empty. Rendered
  // conditionally rather than removed, since later milestones may add culture-level events.
  const cultureEvents = world.eventsFor(culture.id);

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={`${t('Culture')} · ${t(culture.government)}`}
        title={culture.name}
        meta={<Badge>{t('Rulers styled “{title}”', { title: t.label('title', culture.rulerTitle) })}</Badge>}
      />

      <StoneOrigins world={world} id={culture.id} />
      <EntityColumns
        aside={
          cultureEvents.length > 0 ? (
            <Panel title="Chronicle">
              <EventList world={world} events={cultureEvents} />
            </Panel>
          ) : null
        }
      >
        <Panel title="Details">
          <dl>
            <Field label="Government">{t(culture.government)}</Field>
            <Field label="Succession">
              {t(SUCCESSION_LABELS[culture.successionLaw] ?? culture.successionLaw)}
            </Field>
            <Field label="Term">
              {culture.termYears > 0 ? (
                t.count(culture.termYears, '{n} year, then the office is filled again', '{n} years, then the office is filled again')
              ) : (
                <span className="text-[var(--ink-faint)]">{t('Held for life')}</span>
              )}
            </Field>
          </dl>
        </Panel>

        <Panel title="Titles">
          <dl>
            {titleStyles.map(({ office, titles }) => (
              <Field key={office} label={office}>
                {titles.map((title) => t.label('title', title)).join(' / ')}
              </Field>
            ))}
          </dl>
        </Panel>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Cultural values">
            <Dials dials={valueDials(culture)} />
            <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
              {t('Fixed at worldgen and read by the systems rather than hard-coded into them. What a realm is actually governed by is this, moved toward its ruler and its recent past — see any of its civilizations below.')}
            </p>
          </Panel>
          <Panel title="Naming language">
            <LexiconPanel culture={culture} />
          </Panel>
        </div>

        <CultureCustomsPanel world={world} culture={culture} />

        <Panel title="Civilizations">
          <ul className="space-y-1 text-sm">
            {civs.map((civ) => (
              <li key={civ.id}>
                <EntityLink world={world} id={civ.id} />
                <span className="ml-2 text-[var(--ink-faint)]">
                  {yearRange(civ.foundedYear, civ.endedYear)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </EntityColumns>
    </div>
  );
}

/**
 * Shows how a culture's names are built.
 *
 * The corpus blend and sound shifts are the whole recipe, and seeing them next to sample
 * output is what makes an invented language legible rather than just decorative — you can
 * read "slavic + semitic, b→p" and then see Ekallatograd and understand where it came from.
 */
function LexiconPanel({ culture }: { culture: Culture }) {
  const t = usePageText();
  const { lexicon } = culture;

  if (!lexicon || lexicon.sources.length === 0) {
    return (
      <p className="text-sm text-[var(--ink-faint)]">
        {t('This world was generated with placeholder names.')}
      </p>
    );
  }

  const total = lexicon.sources.reduce((sum, s) => sum + s.weight, 0);

  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1.5 text-[0.7rem] font-medium tracking-wide uppercase text-[var(--ink-faint)]">
          {t('Roots')}
        </div>
        <div className="space-y-1">
          {lexicon.sources.map((source) => (
            <div key={source.family} className="flex items-center gap-2">
              <span className="w-20 shrink-0 capitalize">{t.phrase('family', source.family)}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--rule)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${Math.round((source.weight / total) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {lexicon.soundShifts.length > 0 && (
        <div>
          <div className="mb-1.5 text-[0.7rem] font-medium tracking-wide uppercase text-[var(--ink-faint)]">
            {t('Sound shifts')}
          </div>
          <div className="flex flex-wrap gap-1">
            {lexicon.soundShifts.map((shift) => (
              <code
                key={shift}
                className="rounded border border-[var(--rule)] px-1.5 py-0.5 font-mono text-xs"
              >
                {shift}
              </code>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-1 text-[0.7rem] font-medium tracking-wide uppercase text-[var(--ink-faint)]">
          {t('The language would also produce')}
        </div>
        <p className="text-[var(--ink-soft)]">{lexicon.sampleNames.join(' · ')}</p>
        <p className="mt-0.5 text-[var(--ink-soft)]">{lexicon.samplePlaces.join(' · ')}</p>
      </div>
    </div>
  );
}

function faithDials(character: FaithCharacter): Dial[] {
  return [
    {
      label: 'Fervour',
      value: character.fervour,
      hint: 'How hard it presses outwards',
    },
    {
      label: 'Zealotry',
      value: character.zealotry,
      hint: 'How hard a congregation defends what it already believes',
    },
    {
      label: 'Tolerance',
      value: character.tolerance,
      hint: 'Whether it will coexist rather than overwrite a neighbour',
    },
    {
      label: 'Schism',
      value: character.schismProneness,
      hint: 'How readily a large congregation splits',
    },
    {
      label: 'Syncretism',
      value: character.syncretism,
      hint: 'How readily it treats a neighbour’s faith as kin',
    },
  ];
}

/**
 * The six dials, in the order the engine declares them.
 *
 * One table drives a culture's own values, the values a realm is actually governed by, and a
 * person's disposition — because they are the same six dials, and a reader comparing a king
 * against his people should not have to check that the rows line up.
 */
/** The four decaying measures of what a realm or a place has lately been through. */
function fortuneDials(fortunes: Fortunes): Dial[] {
  return [
    {
      label: 'Weariness',
      value: fortunes.weariness,
      hint: 'Bled and knows it — damps aggression, inclines it to trade. Halves in twelve years',
    },
    {
      label: 'Calamity',
      value: fortunes.calamity,
      hint: 'Hurt by something it cannot fight — damps expansion, drives it to the temple',
    },
    { label: 'Triumph', value: fortunes.triumph, hint: 'It is going well, and everyone can feel it' },
    {
      label: 'Grievance',
      value: fortunes.grievance,
      hint: 'Ground lost and not recovered. Halves in twenty-five years, so it outlives the exhaustion',
    },
  ];
}

/**
 * The companies a town has had, and who has spoken for each.
 *
 * A list rather than a sortable table: a town holds a handful of guilds, and the only order
 * worth reading is the one the record made them in. Each row is a trade, so a town with two
 * centuries of smiths is one line with its masters under it rather than eight rows that all
 * say "Smiths" — which is the whole reason the mastery names its craft.
 */
export function GuildTable({ world, guilds }: { world: World; guilds: Guild[] }) {
  const t = usePageText();
  return (
    <ul className="space-y-3">
      {guilds.map((guild) => {
        const standing = guild.masteries.find((held) => held.title.toYear === undefined);

        return (
          <li key={guild.craft}>
            <div className="flex items-baseline gap-2">
              <span className="font-medium">{t(CRAFT_LABELS[guild.craft] ?? guild.craft)}</span>
              <span className="text-xs text-[var(--ink-faint)]">
                {t.count(guild.masteries.length, '{n} master recorded', '{n} masters recorded')}
                {standing === undefined && ` · ${t('none standing')}`}
              </span>
            </div>
            <ul className="mt-1 space-y-0.5 text-sm">
              {[...guild.masteries].reverse().map((held) => (
                <li key={`${held.master.id}-${held.title.fromYear}`}>
                  <EntityLink world={world} id={held.master.id} />
                  <span className="ml-2 text-[var(--ink-faint)]">
                    {t.label('title', held.title.title, held.master.sex)} · {yearRange(held.title.fromYear, held.title.toYear)}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

export function HolySiteTable({ world, sites }: { world: World; sites: HolySite[] }) {
  const t = usePageText();
  const columns: Column<HolySite>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (site) => <EntityLink world={world} id={site.id} />,
      sort: (site) => site.name,
    },
    {
      key: 'kind',
      header: 'Kind',
      cell: (site) => t(HOLY_SITE_LABELS[site.kind]),
      sort: (site) => site.kind,
    },
    {
      key: 'dedication',
      header: 'Dedication',
      cell: (site) =>
        site.description ? t(HOLY_SITE_DEDICATION_LABELS[site.description.dedicationKind]) : '—',
      sort: (site) => site.description?.dedicationKind ?? '',
    },
    {
      key: 'tradition',
      header: 'Tradition',
      cell: (site) => (site.description ? t(SACRED_TRADITION_LABELS[site.description.tradition]) : '—'),
      sort: (site) => site.description?.tradition ?? '',
    },
    {
      key: 'faith',
      header: 'Faith',
      cell: (site) => <EntityLink world={world} id={site.religionId} />,
      sort: (site) => world.nameOf(site.religionId),
    },
    {
      key: 'location',
      header: 'Location',
      cell: (site) =>
        site.settlementId ? (
          <EntityLink world={world} id={site.settlementId} />
        ) : (
          <span>
            <EntityLink world={world} id={site.regionId} />
            <Badge tone="muted">{t('independent')}</Badge>
          </span>
        ),
      sort: (site) => world.nameOf(site.settlementId ?? site.regionId),
    },
    {
      key: 'founded',
      header: 'Founded',
      cell: (site) => site.foundedYear,
      sort: (site) => site.foundedYear,
      align: 'right',
    },
  ];

  const facets: Facet<HolySite>[] = [
    {
      key: 'setting',
      label: 'Setting',
      options: [
        { value: 'settlement', label: 'Within settlements', match: (site) => site.settlementId !== undefined },
        { value: 'independent', label: 'Independent sites', match: (site) => site.settlementId === undefined },
      ],
    },
    {
      key: 'kind',
      label: 'Kind',
      options: present(sites.map((site) => site.kind)).map((kind) => ({
        value: kind,
        label: HOLY_SITE_LABELS[kind],
        match: (site: HolySite) => site.kind === kind,
      })),
    },
    {
      key: 'tradition',
      label: 'Tradition',
      options: present(sites.map((site) => site.description?.tradition)).map((tradition) => ({
        value: tradition,
        label: SACRED_TRADITION_LABELS[tradition],
        match: (site: HolySite) => site.description?.tradition === tradition,
      })),
    },
    {
      key: 'dedication',
      label: 'Dedication',
      options: present(sites.map((site) => site.description?.dedicationKind)).map(
        (kind: HolySiteDedicationKind) => ({
          value: kind,
          label: HOLY_SITE_DEDICATION_LABELS[kind],
          match: (site: HolySite) => site.description?.dedicationKind === kind,
        }),
      ),
    },
  ];

  return (
    <DataTable
      rows={sites}
      columns={columns}
      facets={facets}
      searchText={(site) =>
        `${site.name} ${t(HOLY_SITE_LABELS[site.kind])} ${site.description ? t(SACRED_TRADITION_LABELS[site.description.tradition]) : ''} ${site.description ? t(HOLY_SITE_DEDICATION_LABELS[site.description.dedicationKind]) : ''} ${site.description?.dedication ?? ''} ${site.description?.style ?? ''} ${world.nameOf(site.religionId)} ${world.nameOf(site.settlementId ?? site.regionId)}`
      }
      placeholder="Search holy sites…"
      initialSort={{ key: 'founded', descending: false }}
      emptyMessage="No holy site was established here."
    />
  );
}

export function SettlementTable({
  world,
  settlements,
}: {
  world: World;
  settlements: Settlement[];
}) {
  const t = usePageText();
  const columns: Column<Settlement>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (s) => (
        <span className="flex items-center gap-1.5">
          <CoatOfArms world={world} id={s.id} />
          <EntityLink world={world} id={s.id} />
          {s.isCapital && <Badge tone="accent">{t('seat')}</Badge>}
        </span>
      ),
      sort: (s) => s.name,
    },
    { key: 'tier', header: 'Tier', cell: (s) => t(s.tier), sort: (s) => s.population },
    {
      key: 'trade',
      header: t('Known for [settlement]'),
      cell: (s) => (
        <span className={s.specialization === 'None' ? 'text-[var(--ink-faint)]' : ''}>
          {t(SPECIALIZATION_LABELS[s.specialization] ?? s.specialization)}
        </span>
      ),
      sort: (s) => s.specialization,
    },
    {
      key: 'population',
      header: 'Population',
      cell: (s) => t.num(s.population),
      sort: (s) => s.population,
      align: 'right',
    },
    {
      key: 'founded',
      header: 'Founded',
      cell: (s) => s.foundedYear,
      sort: (s) => s.foundedYear,
      align: 'right',
    },
    {
      key: 'status',
      header: 'Status',
      cell: (s) =>
        s.abandonedYear === undefined ? (
          <span className="text-[var(--ink-faint)]">—</span>
        ) : (
          <Badge tone="muted">{t('abandoned {year}', { year: s.abandonedYear })}</Badge>
        ),
      sort: (s) => s.abandonedYear ?? Number.MAX_SAFE_INTEGER,
    },
  ];

  const facets: Facet<Settlement>[] = [
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'standing', label: 'Standing', match: (s) => s.abandonedYear === undefined },
        { value: 'gone', label: 'Abandoned', match: (s) => s.abandonedYear !== undefined },
        { value: 'seat', label: 'Seat of a realm', match: (s) => s.isCapital },
        { value: 'walled', label: 'Walled', match: (s) => s.isFortified },
      ],
    },
    {
      key: 'tier',
      label: 'Tier',
      options: TIER_ORDER.map((tier) => ({
        value: tier,
        label: tier,
        match: (s: Settlement) => s.tier === tier,
      })),
    },
    {
      key: 'trade',
      label: t('Known for [settlement]'),
      options: present(settlements.map((s) => s.specialization)).map((specialization) => ({
        value: specialization,
        label: SPECIALIZATION_LABELS[specialization] ?? specialization,
        match: (s: Settlement) => s.specialization === specialization,
      })),
    },
    ...realmFacet(world, settlements, (s) => [s.civilizationId]),
  ];

  return (
    <DataTable
      rows={settlements}
      columns={columns}
      facets={facets}
      searchText={(s) => `${s.name} ${t(s.tier)} ${t(SPECIALIZATION_LABELS[s.specialization] ?? s.specialization)}`}
      placeholder="Search settlements…"
      initialSort={{ key: 'population', descending: true }}
    />
  );
}

/**
 * A "whose?" facet, offered only when the rows actually span more than one realm.
 *
 * The same tables serve a global index and a single realm's page. Rather than a flag at every
 * call site, the filter simply does not appear when it would have one option.
 */
function realmFacet<T>(
  world: World,
  rows: T[],
  civsOf: (row: T) => (EntityId | undefined)[],
  label = 'Realm',
): Facet<T>[] {
  const involved = new Set<EntityId>();
  for (const row of rows) {
    for (const id of civsOf(row)) {
      if (id !== undefined) involved.add(id);
    }
  }

  if (involved.size < 2) return [];

  return [
    {
      key: 'realm',
      label,
      options: world.export.civilizations
        .filter((civ) => involved.has(civ.id))
        .map((civ) => ({
          value: civ.id,
          label: civ.name,
          match: (row: T) => civsOf(row).includes(civ.id),
        })),
    },
  ];
}

/** The distinct values actually present, in first-seen order, minus the "none" placeholder. */
/**
 * The distinct values worth offering as a filter.
 *
 * Drops `undefined` as well as the two "no answer" members, because an export older than the
 * field being faceted on has neither — see `compat.ts`. A facet offering `undefined` renders
 * a blank checkbox that matches nothing.
 */
function present<T extends string>(values: (T | undefined)[]): T[] {
  return [...new Set(values)].filter(
    (value): value is T => value !== undefined && value !== 'None' && value !== 'Unknown',
  );
}

// ---------------------------------------------------------------------------
// Wars and battles
// ---------------------------------------------------------------------------

function battleStamp(year: number, day: number): string {
  return day === 0 ? `${year}` : `${year}.${day}`;
}

function battleSpan(battle: Battle): string {
  const began = battleStamp(battle.year, battle.day);
  if (battle.endYear === undefined || battle.endDay === undefined) return `${began}–`;

  const ended = battleStamp(battle.endYear, battle.endDay);
  return began === ended ? began : `${began}–${ended}`;
}

function battleOutcome(world: World, battle: Battle, t: PageText): string {
  const say = (key: string, id: EntityId) => t(key, { realm: world.nameOf(id) });
  if (!battle.wasSiege) return say('{realm} prevailed', battle.victorId);

  switch (battle.siegeOutcome) {
    case 'Carried':
      return say('{realm} carried the siege', battle.attackerId);
    case 'Relieved':
      return say('{realm} relieved the siege', battle.defenderId);
    case 'Lifted':
      return t('Siege lifted');
    default:
      return t('Siege ongoing');
  }
}

/**
 * A war: who fought it, where it was decided, and what it moved.
 *
 * The battle list is the spine of the page, because a war is only legible through the
 * engagements that decided it — a name, two coalitions and an outcome say nothing about
 * whether the thing was a border skirmish or twenty years at the same walls.
 */
export function WarPage({ world, war }: { world: World; war: War }) {
  const t = usePageText();
  const battles = battlesOf(world, war);
  const events = world.eventsFor(war.id);
  const dead = war.attackerLosses + war.defenderLosses;
  const victor = victorOf(war);
  const duration = (war.endYear ?? world.export.meta.endYear) - war.startYear;
  const sieges = battles.filter((battle) => battle.wasSiege).length;
  const fieldBattles = battles.length - sieges;

  return (
    <div className="space-y-5 pb-2">
      <PageTitle
        eyebrow={t(CAUSE_LABELS[war.cause] ?? 'War')}
        title={war.name}
        meta={
          <>
            <Badge tone={war.outcome === 'Ongoing' ? 'accent' : 'muted'}>
              {t(OUTCOME_LABELS[war.outcome] ?? war.outcome)}
            </Badge>
            <span className="text-[var(--ink-faint)]">
              {yearRange(war.startYear, war.endYear)}
            </span>
          </>
        }
      />

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={events} timeline />
          </Panel>
        }
      >
        <section className="he-war-metrics grid grid-cols-2 overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--panel)] sm:grid-cols-4">
          <WarMetric
            icon={<IconSwords />}
            label="Battles"
            value={battles.length}
          />
          <WarMetric
            icon={<IconPeople />}
            label={t('Dead [toll]')}
            value={t.num(dead)}
            tone="danger"
            hint="Across both coalitions"
          />
          <WarMetric
            icon={<IconCity />}
            label="Territory"
            value={war.cededRegionIds.length}
            unit={t(war.cededRegionIds.length === 1 ? 'region' : 'regions')}
            hint="Changed hands at the peace"
          />
          <WarMetric
            icon={<IconClock />}
            label="Length"
            value={t('{n}y', { n: duration })}
            tone="accent"
          />
        </section>

        <Panel title="Belligerents">
          <dl>
            <Field label="Declared by">
              <EntityLink world={world} id={war.aggressorId} />
            </Field>
            <Field label="Declared on">
              <EntityLink world={world} id={war.defenderId} />
            </Field>
            {war.claimedRelicId && (
              <Field label="Relic sought">
                <EntityLink world={world} id={war.claimedRelicId} />
              </Field>
            )}
            {war.aggressorReligionId && war.defenderReligionId && (
              <Field label="Faiths">
                <EntityLink world={world} id={war.aggressorReligionId} />
                {` ${t('against')} `}
                <EntityLink world={world} id={war.defenderReligionId} />
              </Field>
            )}
            {war.attackers.length > 1 && (
              <Field label="Attacking">
                <Coalition world={world} ids={war.attackers} />
              </Field>
            )}
            {war.defenders.length > 1 && (
              <Field label="Defending">
                <Coalition world={world} ids={war.defenders} />
              </Field>
            )}
            <WarHelpers world={world} war={war} />
            <Field label="Outcome">
              {t(OUTCOME_LABELS[war.outcome] ?? war.outcome)}
              {victor && (
                <>
                  {' — '}
                  <EntityLink world={world} id={war.attackers.includes(victor) ? war.aggressorId : war.defenderId} />
                </>
              )}
            </Field>
            {war.cededRegionIds.length > 0 && (
              <Field label="Ceded">
                <Coalition world={world} ids={war.cededRegionIds} />
              </Field>
            )}
          </dl>
        </Panel>

        <Panel title="Battles">
          {battles.length === 0 ? (
            <p className="p-4 text-sm text-[var(--ink-faint)]">
              {t('The two sides never came within reach of each other.')}
            </p>
          ) : (
            <BattleTable world={world} battles={battles} />
          )}
        </Panel>

        <Panel title="Context & consequences">
          <div className="grid gap-0 md:grid-cols-3 md:divide-x md:divide-[var(--rule)]">
            <WarConsequence
              eyebrow="The peace"
              text={
                war.cededRegionIds.length === 0
                  ? t('No region changed hands when the fighting ended.')
                  : t.count(
                    war.cededRegionIds.length,
                    '{n} region changed hands at the peace.',
                    '{n} regions changed hands at the peace.',
                  )
              }
            />
            <WarConsequence
              eyebrow="The cost"
              text={t('{attackers} fell among the attackers and {defenders} among the defenders.', {
                attackers: t.num(war.attackerLosses), defenders: t.num(war.defenderLosses),
              })}
            />
            <WarConsequence
              eyebrow="The campaign"
              text={t('{sieges} and {battles} were recorded across {years}.', {
                sieges: t.count(sieges, '{n} siege', '{n} sieges'),
                battles: t.count(fieldBattles, '{n} field battle', '{n} field battles'),
                years: t.count(duration, '{n} year', '{n} years'),
              })}
            />
          </div>
        </Panel>

        <PapersAbout key={war.id} world={world} ids={[war.id, ...battles.map((battle) => battle.id)]} />
      </EntityColumns>
    </div>
  );
}

function WarMetric({
  icon,
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  tone?: 'neutral' | 'accent' | 'danger';
}) {
  const t = usePageText();
  const valueTone = {
    neutral: 'text-[var(--ink)]',
    accent: 'text-[var(--primary)]',
    danger: 'text-[var(--error)]',
  }[tone];

  return (
    <div
      title={hint === undefined ? undefined : t(hint)}
      className="he-war-metric flex min-h-28 flex-col items-center justify-center px-3 py-4 text-center"
    >
      <span className="mb-1.5 text-xl text-[var(--ink-soft)]">{icon}</span>
      <span className={`he-data text-2xl ${valueTone}`}>{value}</span>
      <span className="he-label mt-1 text-[10px]">{t(label)}</span>
      {unit && <span className="text-[11px] text-[var(--ink-faint)]">{unit}</span>}
    </div>
  );
}

function WarConsequence({ eyebrow, text }: { eyebrow: string; text: string }) {
  const t = usePageText();
  return (
    <div className="border-b border-[var(--rule)] px-1 py-3 first:pt-0 last:border-b-0 last:pb-0 md:border-b-0 md:px-5 md:py-0 md:first:pl-0 md:last:pr-0">
      <div className="he-label mb-2 text-[10px]">{t(eyebrow)}</div>
      <p className="text-sm leading-relaxed text-[var(--ink-soft)]">{text}</p>
    </div>
  );
}

/** The winning coalition's principal, or undefined when nobody won. */
function victorOf(war: War): EntityId | undefined {
  if (war.outcome === 'AggressorVictory') return war.aggressorId;
  if (war.outcome === 'DefenderVictory') return war.defenderId;
  return undefined;
}

function presentAt(world: World, battleId: EntityId) {
  const rows: { figure: Figure; campaign: Campaign }[] = [];
  for (const figure of world.export.figures) {
    for (const campaign of figure.campaigns ?? []) {
      if (campaign.battleId === battleId) rows.push({ figure, campaign });
    }
  }
  return rows;
}

function Coalition({ world, ids }: { world: World; ids: EntityId[] }) {
  return (
    <span className="flex flex-wrap gap-x-2 gap-y-1">
      {ids.map((id, index) => (
        <span key={id}>
          <EntityLink world={world} id={id} />
          {index < ids.length - 1 && <span className="text-[var(--ink-faint)]">,</span>}
        </span>
      ))}
    </span>
  );
}

/**
 * One engagement.
 *
 * Commanders are the reason this is a page rather than a row: a ruler who led in person
 * links a battle straight into the family tree, and a ruler who died at one is how a
 * house ends.
 */
export function BattlePage({ world, battle }: { world: World; battle: Battle }) {
  const t = usePageText();
  const war = warOf(world, battle.warId);
  const present = presentAt(world, battle.id);

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={war ? war.name : t(battle.wasSiege ? 'Siege' : 'Battle')}
        title={battle.name}
        meta={
          <>
            <Badge tone={battle.siegeOutcome === 'Ongoing' ? 'accent' : 'muted'}>
              {battleOutcome(world, battle, t)}
            </Badge>
            {battle.wasSiege && <Badge>{t('Siege')}</Badge>}
            {battle.sacked && <Badge tone="muted">{t('Sacked')}</Badge>}
            <span className="text-[var(--ink-faint)]">{battleSpan(battle)}</span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label="Attacker"
          value={t.num(battle.attackerStrength)}
          hint={`${world.nameOf(battle.attackerId)} · ${t.count(battle.attackerLosses, '{n} lost', '{n} lost')}`}
        />
        <Stat
          label="Defender"
          value={t.num(battle.defenderStrength)}
          hint={`${world.nameOf(battle.defenderId)} · ${t.count(battle.defenderLosses, '{n} lost', '{n} lost')}`}
        />
        <Stat label={t('Dead [toll]')} value={t.num(battle.attackerLosses + battle.defenderLosses)} />
        <Stat label="When" value={battleSpan(battle)} />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(battle.id)} />
          </Panel>
        }
      >
        <Panel title="Details">
          <dl>
            <Field label="War">
              <EntityLink world={world} id={battle.warId} />
            </Field>
            <Field label="Attacker">
              <EntityLink world={world} id={battle.attackerId} />
            </Field>
            <Field label="Defender">
              <EntityLink world={world} id={battle.defenderId} />
            </Field>
            {battle.wasSiege && <Field label="Outcome">{battleOutcome(world, battle, t)}</Field>}
            <Field label="Ground">
              <EntityLink world={world} id={battle.regionId} />
            </Field>
            {battle.settlementId && (
              <Field label={battle.wasSiege ? 'Besieged' : 'Fought over'}>
                <EntityLink world={world} id={battle.settlementId} />
                {battle.sacked && <span className="ml-2 text-[var(--ink-faint)]">{t('put to the sack')}</span>}
              </Field>
            )}
            {battle.attackerCommanderId && (
              <Field label="Led the attack">
                <EntityLink world={world} id={battle.attackerCommanderId} />
              </Field>
            )}
            {battle.defenderCommanderId && (
              <Field label="Led the defence">
                <EntityLink world={world} id={battle.defenderCommanderId} />
              </Field>
            )}
          </dl>
        </Panel>

        {present.length > 0 && (
          <Panel title="Present">
            <ul className="space-y-1.5 text-sm">
              {present.map(({ figure, campaign }) => (
                <li key={`${figure.id}:${campaign.role}`}>
                  <EntityLink world={world} id={figure.id} />
                  <span className="ml-2 text-[var(--ink-faint)]">
                    {t(CAMPAIGN_ROLE_LABELS[campaign.role] ?? campaign.role)}
                    {campaign.triumphant === undefined
                      ? ''
                      : campaign.triumphant
                        ? ` · ${t('triumphant')}`
                        : ` · ${t('defeated')}`}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </EntityColumns>
    </div>
  );
}

export function BattleTable({ world, battles }: { world: World; battles: Battle[] }) {
  const t = usePageText();
  const columns: Column<Battle>[] = [
    {
      key: 'name',
      header: 'Battle',
      cell: (b) => (
        <span className="flex items-center gap-1.5">
          <EntityLink world={world} id={b.id} />
          {b.sacked && <Badge tone="muted">{t('sacked')}</Badge>}
        </span>
      ),
      sort: (b) => b.name,
    },
    {
      key: 'year',
      header: 'When',
      cell: (b) => battleSpan(b),
      sort: (b) => b.year * 1000 + b.day,
      align: 'right',
    },
    {
      key: 'victor',
      header: 'Outcome',
      cell: (b) => battleOutcome(world, b, t),
      sort: (b) => battleOutcome(world, b, t),
    },
    {
      key: 'strength',
      header: 'Strength',
      cell: (b) => `${t.num(b.attackerStrength)} / ${t.num(b.defenderStrength)}`,
      sort: (b) => b.attackerStrength + b.defenderStrength,
      align: 'right',
    },
    {
      key: 'losses',
      header: t('Dead [toll]'),
      cell: (b) => t.num(b.attackerLosses + b.defenderLosses),
      sort: (b) => b.attackerLosses + b.defenderLosses,
      align: 'right',
    },
  ];

  const facets: Facet<Battle>[] = [
    {
      key: 'kind',
      label: 'Kind',
      options: [
        { value: 'siege', label: 'Siege', match: (b) => b.wasSiege },
        { value: 'field', label: 'Field battle', match: (b) => !b.wasSiege },
        { value: 'sack', label: 'Ended in a sacking', match: (b) => b.sacked },
        {
          value: 'royal',
          label: 'A ruler led in person',
          match: (b) => b.attackerCommanderId !== undefined || b.defenderCommanderId !== undefined,
        },
      ],
    },
    {
      key: 'side',
      label: 'Decided for',
      options: [
        {
          value: 'attacker',
          label: 'The attacker',
          match: (b) =>
            b.wasSiege ? b.siegeOutcome === 'Carried' : b.victorId === b.attackerId,
        },
        {
          value: 'defender',
          label: 'The defender',
          match: (b) =>
            b.wasSiege ? b.siegeOutcome === 'Relieved' : b.victorId === b.defenderId,
        },
      ],
    },
    ...realmFacet(world, battles, (b) => [b.attackerId, b.defenderId], 'Fought by'),
  ];

  return (
    <DataTable
      rows={battles}
      columns={columns}
      facets={facets}
      searchText={(b) => `${b.name} ${world.nameOf(b.victorId)}`}
      placeholder="Search battles…"
      initialSort={{ key: 'year' }}
      emptyMessage="No battles."
    />
  );
}

/**
 * A realm's standing with everyone it has met.
 *
 * Directed, so this is one realm's own view and the other side's page will usually
 * disagree — which is the model rather than an inconsistency, and the reason a beaten
 * realm comes back for its province a generation later.
 */
export function DiplomacyPanel({ world, civ }: { world: World; civ: Civilization }) {
  const t = usePageText();
  const allies = new Map(civ.allies.map((pact) => [pact.civilizationId, pact.sinceYear]));
  const ranked = [...civ.relations].sort((a, b) => b.opinion - a.opinion);

  if (ranked.length === 0) {
    return (
      <p className="p-4 text-sm text-[var(--ink-faint)]">
        {t('No other realm ever came within reach.')}
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--rule)]">
      {ranked.map((relation) => (
        <li key={relation.civilizationId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
          <span className="min-w-40 flex-1">
            <EntityLink world={world} id={relation.civilizationId} />
          </span>
          <OpinionBar opinion={relation.opinion} />
          <span className="w-28 text-right text-xs text-[var(--ink-faint)]">
            {t(standingLabel(relation.opinion))}
          </span>
          <span className="flex gap-1.5">
            {allies.has(relation.civilizationId) && (
              <Badge tone="accent">{t('allied since {year}', { year: allies.get(relation.civilizationId) })}</Badge>
            )}
            {truceHolds(world, relation) && (
              <Badge tone="muted">{t('truce to {year}', { year: relation.truceUntilYear })}</Badge>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function truceHolds(world: World, relation: Relation): boolean {
  return relation.truceUntilYear !== undefined
    && relation.truceUntilYear >= world.export.meta.endYear;
}

/** Diverging from the centre, so hostility and warmth read as opposite directions. */
function OpinionBar({ opinion }: { opinion: number }) {
  const width = Math.min(Math.abs(opinion), 1) * 50;
  const hostile = opinion < 0;

  return (
    <span className="relative hidden h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-[var(--rule)] sm:block">
      <span
        className={`absolute top-0 h-full ${hostile ? 'bg-[var(--ink-faint)]' : 'bg-[var(--accent)]'}`}
        style={hostile ? { right: '50%', width: `${width}%` } : { left: '50%', width: `${width}%` }}
      />
    </span>
  );
}

/** Every war a realm was a belligerent in, oldest first. */
export function warsOf(world: World, civId: EntityId): War[] {
  return world.export.wars.filter(
    (war) => war.attackers.includes(civId) || war.defenders.includes(civId),
  );
}

export function WarTable({ world, wars }: { world: World; wars: War[] }) {
  const t = usePageText();
  const columns: Column<War>[] = [
    {
      key: 'name',
      header: 'War',
      cell: (w) => <EntityLink world={world} id={w.id} />,
      sort: (w) => w.name,
    },
    {
      key: 'cause',
      header: 'Cause',
      cell: (w) => t(CAUSE_LABELS[w.cause] ?? w.cause),
      sort: (w) => w.cause,
    },
    {
      key: 'sides',
      header: 'Fought between',
      cell: (w) => (
        <span className="flex flex-wrap items-center gap-1">
          <EntityLink world={world} id={w.aggressorId} />
          <span className="text-[var(--ink-faint)]">{t('v')}</span>
          <EntityLink world={world} id={w.defenderId} />
          {w.attackers.length + w.defenders.length > 2 && (
            <Badge tone="muted">+{w.attackers.length + w.defenders.length - 2}</Badge>
          )}
        </span>
      ),
      sort: (w) => world.nameOf(w.aggressorId),
    },
    {
      key: 'span',
      header: 'Span',
      cell: (w) => yearRange(w.startYear, w.endYear),
      sort: (w) => w.startYear,
    },
    {
      key: 'battles',
      header: 'Battles',
      cell: (w) => w.battleIds.length,
      sort: (w) => w.battleIds.length,
      align: 'right',
    },
    {
      key: 'outcome',
      header: 'Outcome',
      cell: (w) =>
        w.outcome === 'Stalemate' ? (
          <Badge tone="muted">{t('exhaustion')}</Badge>
        ) : w.outcome === 'Ongoing' ? (
          <Badge tone="accent">{t('ongoing')}</Badge>
        ) : (
          <span className="flex items-center gap-1">
            <EntityLink
              world={world}
              id={w.outcome === 'AggressorVictory' ? w.aggressorId : w.defenderId}
            />
            {w.cededRegionIds.length > 0 && (
              <Badge tone="muted">+{w.cededRegionIds.length}</Badge>
            )}
          </span>
        ),
      sort: (w) => w.outcome,
    },
  ];

  const facets: Facet<War>[] = [
    {
      key: 'cause',
      label: 'Cause',
      options: present(wars.map((w) => w.cause)).map((cause) => ({
        value: cause,
        label: CAUSE_LABELS[cause] ?? cause,
        match: (w: War) => w.cause === cause,
      })),
    },
    {
      key: 'outcome',
      label: 'Outcome',
      options: [
        ...present(wars.map((w) => w.outcome)).map((outcome) => ({
          value: outcome,
          label: OUTCOME_LABELS[outcome] ?? outcome,
          match: (w: War) => w.outcome === outcome,
        })),
        // The question the war list exists to answer: which of these actually moved a border?
        { value: 'ceded', label: 'Moved a border', match: (w: War) => w.cededRegionIds.length > 0 },
      ],
    },
    ...realmFacet(world, wars, (w) => [...w.attackers, ...w.defenders], 'Fought by'),
  ];

  return (
    <DataTable
      rows={wars}
      columns={columns}
      facets={facets}
      searchText={(w) => `${w.name} ${t(CAUSE_LABELS[w.cause] ?? w.cause)} ${world.nameOf(w.aggressorId)} ${world.nameOf(w.defenderId)}`}
      placeholder="Search wars…"
      initialSort={{ key: 'span' }}
      emptyMessage="This realm was never at war."
    />
  );
}
