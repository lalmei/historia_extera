import { realmsOf } from '../between.ts';
import { endedWithWorld, stoodAtTheEnd } from '../ending.ts';
import { getNarrationTemplates } from '../i18n/narration.ts';
import { localizeWorld } from '../i18n/world.ts';
import type { Language } from '../i18n/translations.ts';
import { frenchName } from '../i18n/french.ts';
import { proseText } from '../i18n/prose.ts';
import { narrateText } from '../narrate.ts';
import { originOfEntity, originOfEvent, type Origin } from '../origins.ts';
import { figureOf, holySiteOf, regionOf, settlementOf, type World } from '../store.ts';
import type { Artifact, Civilization, EntityId, Figure, HistoryEvent, Religion, Settlement, Title } from '../types.ts';
import { kindOf } from '../types.ts';
import { line, link, plain, ref, type Block } from './markdown.ts';
import { wordsIn, type Words } from './words.ts';

/**
 * How far a line can be trusted. The first three are what the file says of its author; a rumour is one of
 * `features.rumours`, and a legend is a book written as one.
 */
export type Truth = 'written' | 'scheduled' | 'generated' | 'rumour' | 'legend';
export const TRUTHS: readonly Truth[] = ['written', 'scheduled', 'generated', 'rumour', 'legend'];
const OF_ORIGIN: Readonly<Record<Origin, Truth>> = { canon: 'written', scheduled: 'scheduled', generated: 'generated' };

/** What every page is written from, worked out once for a world. */
export interface Context {
  world: World;
  w: Words;
  start: number;
  end: number;
  /** An event as the chronicle tells it, ready for Markdown. */
  tell: (event: HistoryEvent) => string;
  /** The name of an entity, leading to where it is told. */
  name: (id: EntityId | undefined) => string;
  names: (ids: readonly EntityId[]) => string;
  /** A name the engine makes in English and gives no id, such as that of a plague. */
  given: (name: string) => string;
  prose: (text: string, about?: { subject?: EntityId; figure?: EntityId; until?: number }) => string;
  truthOf: (id: EntityId) => Truth;
  truthOfEvent: (event: HistoryEvent) => Truth;
  /** "(generated, set:12)": what follows every dated line. */
  mark: (truth: Truth, ...ids: (EntityId | undefined)[]) => string;
  dated: (years: string | number, text: string, truth: Truth, ids: readonly (EntityId | undefined)[], ...holds: EntityId[]) => Block;
  event: (event: HistoryEvent, own?: EntityId, more?: string) => Block;
  /** Towns with people in them when the history stops, the largest first. */
  townsOf: (realm: EntityId) => Settlement[];
  /** Towns nobody lives in any more, by the realm that held them last. */
  emptyOf: (realm: EntityId) => Settlement[];
  peopleOf: (realm: EntityId) => Figure[];
  reignsOf: (realm: EntityId) => { figure: Figure; title: Title }[];
  faithsOf: (realm: EntityId) => Religion[];
  worksOf: (realm: EntityId) => Artifact[];
  sitesOf: (realm: EntityId) => EntityId[];
  /** Everything told of a realm in the chronicle, once `sortEvents` has run. */
  eventsOf: Map<EntityId, HistoryEvent[]>;
  /** What no realm can be named for. */
}

function grouped<T>(items: readonly T[], keyOf: (item: T) => EntityId | undefined): Map<EntityId, T[]> {
  const groups = new Map<EntityId, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export function contextOf(written: World, language: Language): Context {
  const world = localizeWorld(written, language);
  const data = world.export;
  const w = wordsIn(language);
  const templates = getNarrationTemplates(data.narration, language);
  const sexOf = (id: EntityId) => figureOf(world, id)?.sex;
  const realms = new Set(data.civilizations.map(({ id }) => id));
  const real = (id: EntityId | undefined) => (id && realms.has(id) ? id : undefined);

  const truthOf = (id: EntityId): Truth => OF_ORIGIN[originOfEntity(world, id) ?? 'generated'];
  const truthOfEvent = (event: HistoryEvent): Truth => OF_ORIGIN[originOfEvent(world, event) ?? 'generated'];
  const mark = (truth: Truth, ...ids: (EntityId | undefined)[]) =>
    `*(${[w.t(`truth.${truth}`), ...new Set(ids.filter((id) => id !== undefined).map(ref))].join(', ')})*`;
  // The line names its realms already, and every folder is one: their ids only stand where there is no other.
  const pointed = (ids: readonly (EntityId | undefined)[]) => {
    const known = ids.filter((id) => id !== undefined), others = known.filter((id) => kindOf(id) !== 'civ');
    return (others.length ? others : known).slice(0, 3);
  };
  const dated: Context['dated'] = (years, text, truth, ids, ...holds) =>
    line(`**${years}** · ${text} ${mark(truth, ...pointed(ids))}`, ...holds);
  // The engine sets a cause off with a long dash, which this export writes as a colon.
  const tell = (event: HistoryEvent) => plain(narrateText(event, templates, world.nameOf, undefined, sexOf).replace(/\s—\s/g, language === 'fr' ? '\u00a0: ' : ': '));

  // Where each thing belongs, as the file tells it: who holds it now, or who held the place when it began.
  const holderOf = (town: EntityId | undefined, year: number) => {
    const settlement = settlementOf(world, town);
    return settlement && real(world.timeline.realmAt(settlement.id, Math.max(year, settlement.foundedYear)) ?? settlement.civilizationId);
  };
  const lived = data.settlements.filter((town) => stoodAtTheEnd(world, town));
  const towns = grouped(lived, (town) => real(town.civilizationId));
  for (const group of towns.values()) group.sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || b.population - a.population || b.peakPopulation - a.peakPopulation);
  const empty = grouped(data.settlements.filter((town) => !stoodAtTheEnd(world, town)), (town) => real(town.civilizationId));
  const people = grouped(data.figures, (figure) => real(figure.civilizationId));
  const faiths = grouped(data.religions, (faith) => holderOf(faith.originSettlementId, faith.foundedYear));
  const works = grouped(data.artifacts, (work) => holderOf(work.holderId, data.meta.endYear)
    ?? holderOf(work.originSettlementId, work.createdYear));
  const sites = grouped(data.holySites, (site) => {
    const town = settlementOf(world, site.settlementId);
    return real(town?.civilizationId ?? regionOf(world, site.regionId)?.owner) ?? holderOf(world.export.religions.find(({ id }) => id === site.religionId)?.originSettlementId, site.foundedYear);
  });

  const reigns = new Map<EntityId, { figure: Figure; title: Title }[]>();
  for (const figure of data.figures) {
    for (const title of figure.titles) {
      if (title.kind !== 'Ruler') continue;
      const known = reigns.get(title.civilizationId);
      if (known) known.push({ figure, title });
      else reigns.set(title.civilizationId, [{ figure, title }]);
    }
  }
  for (const known of reigns.values()) known.sort((a, b) => a.title.fromYear - b.title.fromYear);

  const name = (id: EntityId | undefined) => (id ? link(id, plain(world.nameOf(id))) : '');

  return {
    world, w, start: data.meta.startYear, end: data.meta.endYear, tell, name, truthOf, truthOfEvent, mark, dated,
    names: (ids) => w.list(ids.map(name)),
    given: (text) => plain(language === 'fr' ? frenchName(text) : text),
    prose: (text, about) => plain(proseText(world, language, text, about)),
    event: (event, own, more = '') => {
      const all = [...new Set([event.subject, event.object, event.location, ...(event.extra ?? [])])]
        .filter((id): id is EntityId => id !== undefined && world.byId.has(id));
      const known = all.filter((id) => kindOf(id) !== 'reg' && id !== own);
      // An entry that tells of a town keeps the town rather than its realm when there is nothing else to name.
      const ids = own && kindOf(own) !== 'civ' && known.every((id) => kindOf(id) === 'civ') ? [own] : known.length ? known : all.slice(0, 1);
      return dated(event.year, tell(event) + more, truthOfEvent(event), ids.length ? ids : [`event:${event.id}`]);
    },
    townsOf: (realm) => towns.get(realm) ?? [],
    emptyOf: (realm) => empty.get(realm) ?? [],
    peopleOf: (realm) => people.get(realm) ?? [],
    reignsOf: (realm) => reigns.get(realm) ?? [],
    faithsOf: (realm) => faiths.get(realm) ?? [],
    worksOf: (realm) => works.get(realm) ?? [],
    sitesOf: (realm) => (sites.get(realm) ?? []).map(({ id }) => id),
    eventsOf: new Map(),
  };
}

/** Whether people still live there, which after a written ending means on its eve. */
export const isLived = (ctx: Context, town: Settlement) => town.abandonedYear === undefined || endedWithWorld(ctx.world, town);

export const standsAtTheEnd = (ctx: Context, realm: Civilization) => realm.endedYear === undefined || realm.endedYear >= ctx.end;

export const siteOf = (ctx: Context, id: EntityId) => holySiteOf(ctx.world, id)!;

// ---- What a chronology keeps ----

/**
 * How much an event weighs in a chronology that has no room for all. 0 leaves it to the other pages: a post given is
 * told with the person, a route with the trade. A kind this list does not know, from a newer engine, is a small event.
 */
const WEIGHTS: Readonly<Record<string, number>> = {
  WorldEnded: 5, CivilizationFounded: 5, CivilizationFell: 5, HistoryWritten: 5, RevoltPrevailed: 4, RevoltSeceded: 5, RevoltUsurped: 5,
  WarDeclared: 4, WarEnded: 4, VassalAnnexed: 4, CapitalMoved: 4, SettlementSacked: 4, RulerDeposed: 4, RegionCeded: 3.5,
  HomageSworn: 3.5, VassalFreed: 3.5, TributeRefused: 3.5, WarJoined: 3, StateFaithChanged: 3.5, ConspiracyAttempted: 3.5, HeirAdopted: 2.5,
  RulerAbdicated: 3.5, SettlementOccupied: 3, SettlementRestored: 2.5, BattleFought: 2.6, SiegeBegan: 2.2, SiegeLifted: 2.2,
  RevoltBroke: 3, RevoltCrushed: 2.2, ReligionFounded: 3, ReligionSchism: 2.6, HeresyArose: 2.4, HeresyForbidden: 2, HeresyTried: 2.6,
  HeresyAccepted: 2.8, ReligionFaded: 1.4, AllianceFormed: 2.8, AllianceBroken: 2.8, SuccessionDisputed: 2.6, DynastyAscended: 3,
  DynastyEnded: 2, ConspiracyExposed: 3, SpouseBetrayed: 2, FriendshipBetrayed: 1.8, DuelFought: 2, PlagueBegan: 3, PlagueSpread: 2.4,
  DisasterStruck: 2.6, TownBurned: 2.4, TownRebuilt: 1, WaterSickened: 1.8, WaterBrought: 1.6, SettlementFamine: 2.2, SettlementAbandoned: 2.8,
  SettlementFounded: 2.2, SettlementFortified: 1.4, SettlementPromoted: 0.8, SettlementDeclined: 0.6, RulerCrowned: 1.9, RegencyBegan: 2,
  HouseOfLettersFounded: 2, HouseOfLettersLost: 2.6, HolySiteFounded: 1.2, TechniqueFound: 3, TechniqueLost: 2.6, TechniqueRestored: 2.6,
  TechniqueReached: 1.4, MineWorkedOut: 2.4, MiningRush: 2.2, FieldsWornOut: 2, LastWoodFelled: 2.2, FisheryFailed: 2, FisheryReturned: 1.2,
  StoresHeld: 1.2, WintersLearned: 2.2, HarvestLeftStanding: 1.4, GrainLevied: 2, FedByRoads: 1.8, StoresSent: 1.8, GrewByArrivals: 2,
  CaravanBegan: 1.6, CaravanEnded: 1.2, HordeGathered: 3, HordeChiefFollowed: 2, HordeStruck: 2.6, HordePaid: 2.4, HordeEnded: 2.8,
  MurrainBegan: 1.8, ClimatePeriodBegan: 2.6, AshDimmedSun: 2.8, OmenSeen: 2.8, OmenRemembered: 2.2, DearYear: 2, CoinDebased: 2.2,
  CoinReformed: 1.8, MarketRuined: 1.8, CompanyRaised: 2, CompanyTurnedRobber: 2.2, BrigandageWorsened: 1.6, ArtifactTaken: 2.4,
  ArtifactLost: 1.6, ArtifactDestroyed: 2, ArtifactClaimed: 2.4, ArtifactRecovered: 2, RoadPaved: 1, EpithetEarned: 1,
  NightKilling: 2.6, ThingStolen: 2, GoodsSmuggled: 1.4, RisingStirred: 2.6, GroupUncovered: 2.8, GroupTried: 2.6,
  // Told on the pages of people, trade and books, or a second telling of an event that is kept.
  FigureBorn: 0, FigureMarried: 0, OfficeGranted: 0, OfficeRevoked: 0.5, UndertakingStarted: 0, UndertakingCompleted: 0.5, UndertakingFailed: 0,
  JourneyMade: 0, JourneyWaylaid: 0, ArtifactGiven: 0, ArtifactCopied: 0, ArtifactRevised: 0, ArtifactCopyLost: 0, ArtifactCreated: 0,
  CraftAdvanced: 0, PracticeArrived: 0, PracticeLost: 0, RankGranted: 0, LettersPostGranted: 0, LettersPostLost: 0, FigureWounded: 0,
  ClaimLost: 0, SkyClaimMade: 0, SkyClaimConfirmed: 0.5, SkyClaimRefuted: 0, TradeRouteOpened: 0, TradeRouteFlourished: 0,
  TradeRouteDeclined: 0, TradeRouteClosed: 0, RoadBuilt: 0, SettlementSpecialized: 0, ReligionAdopted: 0, RulerTermEnded: 0, RegencyEnded: 0,
  FortuneMade: 0, FortuneLost: 0, DebtPaid: 0, DebtUnpaid: 0, PartnersMade: 0, WorkshopOpened: 0, WorkshopLost: 0, AccidentSurvived: 0,
  BookSaved: 0, HolyPlaceKept: 0, ClerkNamed: 0, ClerkDismissed: 0, HoldingGained: 0, HoldingLost: 0,
  RegionReleased: 0, PlagueEnded: 0, MurrainEnded: 0, ClimatePeriodEnded: 0, WorkRaised: 0, CompanyDisbanded: 0, WorldCreated: 0, DynastyFounded: 0,
};

/** Of a kind that strikes many towns in one year, a chronology tells the worst and names the others. */
const GATHERED: ReadonlySet<string> = new Set(['PlagueSpread', 'SettlementFamine', 'DisasterStruck', 'WaterSickened', 'TownBurned']);
export const MOST_PER_CENTURY = 35;

export function weightOf(ctx: Context, event: HistoryEvent): number {
  if (ctx.truthOfEvent(event) !== 'generated') return 6;
  if (event.significance === 'Routine') return 0;
  const lost = Number((event.data?.lost ?? event.data?.dead ?? '0').replaceAll(',', ''));
  // The death of somebody who reigned matters to a realm; other deaths are told with the person.
  const base = event.kind === 'FigureDied'
    ? (figureOf(ctx.world, event.subject)?.titles.some((title) => title.kind === 'Ruler' && title.toYear === event.year) ? 1.7 : 0)
    : WEIGHTS[event.kind] ?? 1;
  return base === 0 ? 0 : base + (lost > 0 ? Math.min(0.9, Math.log10(lost) / 5) : 0);
}

/**
 * The realms an event is told under. A commander or a spouse born elsewhere does not bring an event to their own realm,
 * so people only count where nothing else says whose event it is.
 */
function ownersOf(ctx: Context, event: HistoryEvent): ReadonlySet<EntityId> {
  const of = (id: EntityId | undefined, ...kinds: string[]) => id !== undefined && kinds.includes(kindOf(id));
  const told = [event.subject, event.object].some((id) => of(id, 'civ', 'war', 'bat'));
  const kept = (id: EntityId | undefined) => (told && of(id, 'fig') ? undefined : id);
  return realmsOf(ctx.world, { ...event, subject: kept(event.subject), object: kept(event.object), extra: event.extra?.filter((id) => !of(id, 'fig')) });
}

/** Puts every event a chronology may keep under the realms it is about, some at a time. */
export function* sortEvents(ctx: Context): Generator<void> {
  let seen = 0;
  for (const event of ctx.world.export.events) {
    if (++seen % 4000 === 0) yield;
    if (weightOf(ctx, event) === 0) continue;
    for (const realm of ownersOf(ctx, event)) {
      const known = ctx.eventsOf.get(realm);
      if (known) known.push(event);
      else ctx.eventsOf.set(realm, [event]);
    }
  }
}

export interface Kept { event: HistoryEvent; also: EntityId[] }

/** The weightiest events of a list, in order, with the towns that share the fate of one gathered under it. */
export function keepBest(ctx: Context, events: readonly HistoryEvent[], most: number): { kept: Kept[]; of: number } {
  const all: (Kept & { weight: number })[] = [];
  const open = new Map<string, Kept & { weight: number }>();
  for (const event of events) {
    const weight = weightOf(ctx, event);
    const one = { event, also: [], weight };
    if (weight === 0) continue;
    if (!GATHERED.has(event.kind)) { all.push(one); continue; }
    const key = `${event.year}/${event.kind}/${event.data?.name ?? ''}/${ctx.truthOfEvent(event)}`;
    const before = open.get(key);
    if (!before) { open.set(key, one); all.push(one); continue; }
    const other = weight > before.weight ? before.event : event;
    if (weight > before.weight) Object.assign(before, { event, weight });
    if (other.subject && other.subject !== before.event.subject && !before.also.includes(other.subject)) before.also.push(other.subject);
  }
  const kept = all.length <= most ? all : [...all].sort((a, b) => b.weight - a.weight || a.event.id - b.event.id).slice(0, Math.max(most, all.filter(({ weight }) => weight >= 6).length));
  return { kept: [...kept].sort((a, b) => a.event.year - b.event.year || a.event.id - b.event.id), of: all.length };
}

export function keptLine(ctx: Context, { event, also }: Kept, own?: EntityId): Block {
  const more = also.length === 0 ? '' : ` ${ctx.w.t('sameYear', { names: also.length > 6
    ? ctx.w.count(also.length, 'otherTowns') : ctx.w.list(also.map((id) => plain(ctx.world.nameOf(id)))) })}`;
  return ctx.event(event, own, more);
}

/** The years 1 to 100 are the first century. */
export function centuries(ctx: Context): [number, number][] {
  const found: [number, number][] = [];
  for (let from = Math.floor((ctx.start - 1) / 100) * 100 + 1; from <= ctx.end; from += 100) {
    found.push([Math.max(from, ctx.start), Math.min(from + 99, ctx.end)]);
  }
  return found;
}
