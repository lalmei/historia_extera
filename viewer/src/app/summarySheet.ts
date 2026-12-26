import { lifeSummary, type LifeContext } from './biography.ts';
import { endingOf } from './ending.ts';
import { CUSTOM_TYPES, customLine, customName, customsOf, customsOfTown, isGone, namesOnly, realmCustoms } from './features/customs.ts';
import { isAbout, presentTelling, taleLine, taleWorld } from './features/legends.ts';
import { asEvent, rumoursAbout } from './features/rumours.ts';
import { stateName, stillThere } from './features/ruinText.ts';
import { lifeLine } from './features/nature.ts';
import { papersAbout, paperTitle } from './features/papers.ts';
import { clueLine, secretLine, trailsAt } from './features/secrets.ts';
import { innName } from './features/travel.ts';
import { loreLabel } from './i18n/lore.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { tomePassage } from './i18n/prose.ts';
import { translateIn, type Language } from './i18n/translations.ts';
import { narrate, type NarrationPart } from './narrate.ts';
import { isInEra, peopleOf } from './origins.ts';
import { civOf, cultureOf, figureOf, settlementOf, warOf, type World } from './store.ts';
import { figureHooks, realmHooks, townHooks } from './summaryHooks.ts';
import { lastYearOf, realmsAround, rulerOf, townsAround, type LastYear } from './summaryIndex.ts';
import { joinParts, sheetWords, type SheetWords } from './summaryWords.ts';
import { escaped } from './tensionSheet.ts';
import { TRUTH_LABELS, truthOfEntity, truthOfEvent, truthOfPassage, type Truth } from './truth.ts';
import { kindOf, SPECIALIZATION_LABELS, type Civilization, type EntityId, type Figure, type HistoryEvent, type OfficeKind, type Settlement, type Title } from './types.ts';
import { homagesOf } from './vassals.ts';

/**
 * The essentials of a realm, a town or a person, on one page.
 *
 * Everything here is data: names stay links, and the page and the text file draw the same sections.
 */
export interface SummarySheet {
  id: EntityId;
  title: string;
  /** "Realm", "Town" or "Person", in the reader's language. */
  kind: string;
  truth: Truth;
  /** Who or what it is, in two or three sentences. */
  lead: NarrationPart[];
  /** Only those with something in them, in reading order. */
  sections: SummarySection[];
}

export type SectionKey = 'state' | 'dates' | 'people' | 'ways' | 'told' | 'hooks';

export interface SummarySection {
  key: SectionKey;
  title: string;
  lines: SummaryLine[];
}

export interface SummaryLine {
  /** The year of a date that mattered. */
  year?: number;
  /** What somebody is to the subject of the sheet. */
  role?: string;
  parts: NarrationPart[];
  /** Left out where the sheet as a whole says enough. */
  truth?: Truth;
}

/** Kinds of entity that have a sheet. */
export const hasSummary = (id: EntityId): boolean => /^(?:civ|set|fig):\d+$/.test(id);

export function summarySheet(world: World, id: EntityId, language: Language): SummarySheet | undefined {
  if (!hasSummary(id) || !world.byId.has(id)) return undefined;
  const at: Making = {
    world, language, words: sheetWords(world, language), last: lastYearOf(world), end: world.export.meta.endYear,
    templates: getNarrationTemplates(world.export.narration, language),
  };
  const realm = civOf(world, id);
  const town = settlementOf(world, id);
  const made = realm ? realmParts(at, realm) : town ? townParts(at, town) : figureParts(at, figureOf(world, id)!);
  const { t } = at.words;

  const section = (key: SectionKey, lines: SummaryLine[]): SummarySection[] =>
    lines.length > 0 ? [{ key, title: t(`head.${key}`, { year: at.end }), lines }] : [];
  return {
    id,
    title: world.nameOf(id),
    kind: t(`kind.${kindOf(id)}`),
    truth: truthOfEntity(world, id),
    lead: joinParts(made.lead),
    sections: [
      ...section('state', [...ended(at), ...made.state]),
      ...section('dates', datesOf(at, id)),
      ...section('people', made.people.filter(({ parts }) => parts.length > 0)),
      ...section('ways', waysOf(at, id)),
      ...section('told', toldOf(at, id)),
      ...section('hooks', [...made.hooks.map((parts) => ({ parts })), ...cluesOf(at, id)]),
    ],
  };
}

interface Making {
  world: World;
  language: Language;
  words: SheetWords;
  last: LastYear;
  end: number;
  templates: Record<string, string>;
}

interface Parts {
  lead: NarrationPart[][];
  state: SummaryLine[];
  people: SummaryLine[];
  hooks: NarrationPart[][];
}

/** On an author's last day everything stops at once. The sheet keeps to the eve of it, and says so. */
function ended({ world, words }: Making): SummaryLine[] {
  const ending = endingOf(world);
  return ending ? [{ parts: words.say('worldEnded', { data: { name: ending.name } }), truth: 'written' }] : [];
}

const plain = (parts: NarrationPart[]): SummaryLine => ({ parts });

// Realm ---------------------------------------------------------------------------------------------

function realmParts(at: Making, realm: Civilization): Parts {
  const { world, words, last, end } = at;
  const { say, num } = words;
  const culture = cultureOf(world, realm.cultureId);
  const standing = last.stands(realm);
  const ruler = rulerOf(world, realm);
  const towns = last.towns.get(realm.id) ?? [];
  const wars = world.export.wars.filter((war) => war.attackers.includes(realm.id) || war.defenders.includes(realm.id));
  const founding = world.eventsFor(realm.id).find(({ kind, subject }) => kind === 'CivilizationFounded' && subject === realm.id);

  const lead = [
    say('realmWho', {
      location: founding?.location,
      data: { form: words.inside(culture?.government ?? 'Realm'), year: realm.foundedYear },
    }),
    ...(culture && culture.name !== realm.name ? [say('realmCulture', { object: culture.id })] : []),
    standing
      ? say('realmPast', { data: { rulers: num(realm.rulerIds.length), wars: num(wars.length) } })
      : say('realmFallen', { data: { year: realm.endedYear } }),
  ];

  const state: SummaryLine[] = [];
  const era = eraOf(at, realm.id);
  if (standing) {
    state.push(plain(say('realmCount', {
      data: { year: end, people: num(realm.population), towns: num(towns.length), peak: num(realm.peakPopulation) },
    })));
    if (ruler) {
      const title = openTitle(last, realm.id, ruler, 'Ruler');
      state.push(plain(say('realmRuler', {
        subject: ruler, data: { year: realm.rulerSinceYear, title: title && titled(at, title, ruler) },
      })));
    }
    if (realm.capitalId) state.push(plain(say('realmSeat', { location: realm.capitalId })));
    if (realm.stateReligionId) state.push(plain(say('faith', { object: realm.stateReligionId })));
    const fighting = wars.filter((war) => war.endYear === undefined);
    state.push(plain(fighting.length > 0 ? listed(at, 'atWar', fighting.map(({ id }) => id)) : say('atPeace')));
    if (era) state.push({ parts: say('era', { data: { title: era } }), truth: 'written' });
  } else {
    const heirs = new Set(world.export.settlements
      .filter((town) => town.foundedBy === realm.id && town.civilizationId !== realm.id && last.towns.get(town.civilizationId)?.includes(town))
      .map(({ civilizationId }) => civilizationId));
    if (heirs.size > 0) state.push(plain(listed(at, 'heirs', [...heirs])));
  }

  const offices = last.offices.get(realm.id) ?? [];
  const oaths = homagesOf(world).filter(({ until }) => until === undefined);
  const standingRealm = (id: EntityId) => last.stands(civOf(world, id));
  const allies = realm.allies.map(({ civilizationId }) => civilizationId).filter(standingRealm);
  const foes = [...new Set([
    ...wars.filter((war) => war.endYear === undefined)
      .flatMap((war) => (war.attackers.includes(realm.id) ? war.defenders : war.attackers)),
    ...[...realm.relations].sort((a, b) => a.opinion - b.opinion)
      .filter(({ opinion }) => opinion <= -0.3).map(({ civilizationId }) => civilizationId),
  ])].filter(standingRealm);
  const around = realmsAround(world, realm).filter((id) => standingRealm(id) && !allies.includes(id) && !foes.includes(id));

  const people: SummaryLine[] = standing ? [
    person(at, 'ruler', ruler),
    person(at, 'regent', realm.regentId),
    ...offices.filter(({ title }) => title.kind === 'Marshal' || title.kind === 'HighPriest').slice(0, 2)
      .map(({ title, holder }) => person(at, title.kind === 'Marshal' ? 'marshal' : 'highPriest', holder.id)),
    many(at, 'heirs', (figureOf(world, ruler)?.childIds ?? []).filter(last.alive)),
    many(at, 'house', realm.rulingDynastyId ? [realm.rulingDynastyId] : []),
    many(at, 'overlord', oaths.filter(({ vassalId }) => vassalId === realm.id).map(({ overlordId }) => overlordId)),
    many(at, 'vassals', oaths.filter(({ overlordId }) => overlordId === realm.id).map(({ vassalId }) => vassalId)),
    many(at, 'allies', allies),
    many(at, 'foes', foes),
    many(at, 'neighbours', around),
  ] : [many(at, 'lastRuler', realm.rulerIds.slice(-1))];

  return { lead, state, people, hooks: realmHooks(world, words, realm) };
}

/** The name an author gave the years the history ends in. */
function eraOf({ world, end }: Making, realm: EntityId): string | undefined {
  const eras = peopleOf(world, realm)?.eras ?? [];
  return eras.find((era) => isInEra(eras, era, end))?.title;
}

// Town ----------------------------------------------------------------------------------------------

function townParts(at: Making, town: Settlement): Parts {
  const { world, words, last, end } = at;
  const { say, num } = words;
  const lived = last.towns.get(town.civilizationId)?.includes(town) ?? false;
  const seat = town.isCapital && lived;

  const lead = [
    say('townWho', {
      object: town.civilizationId,
      location: town.foundedBy !== town.civilizationId ? town.foundedBy : undefined,
      data: { tier: words.inside(town.tier), year: town.foundedYear },
    }),
    ...(seat ? [say('townSeat')] : []),
    ...(town.specialization !== 'None'
      ? [say('townKnown', { data: { what: words.inside(SPECIALIZATION_LABELS[town.specialization]) } })] : []),
  ];

  const state: SummaryLine[] = [];
  if (lived) {
    state.push(plain(say('townCount', { data: { year: end, people: num(town.population), peak: num(town.peakPopulation) } })));
    if (town.isFortified) state.push(plain(say('townWalls')));
    if (town.religionId) state.push(plain(say('faith', { object: town.religionId })));
  } else {
    state.push(plain(say('townEmpty', { data: { year: town.abandonedYear, peak: num(town.peakPopulation) } })));
    const ruin = world.export.features?.ruins?.places?.find(({ id }) => id === town.id);
    if (ruin) {
      const left = stillThere(ruin.remains, end, at.language).toLocaleLowerCase(at.language);
      state.push(plain(left ? say('townLeft', { data: { left } }) : say('townState', { data: { state: stateName(ruin.state, at.language) } })));
      if (ruin.builtOverBy) state.push(plain(say('townOver', { object: ruin.builtOverBy })));
    }
  }

  const holders = last.offices.get(town.id) ?? [];
  const realm = civOf(world, town.civilizationId);
  const around = lived ? townsAround(world, town, 4) : [];
  const people: SummaryLine[] = [
    ...(seat ? [person(at, 'ruler', rulerOf(world, realm))] : []),
    ...holders.filter(({ title }) => title.kind === 'Governor').slice(0, 1).map(({ holder }) => person(at, 'governor', holder.id)),
    ...(lived && !seat ? [person(at, 'lord', rulerOf(world, realm))] : []),
    many(at, 'guilds', holders.filter(({ title }) => title.kind === 'GuildMaster').map(({ holder }) => holder.id)),
    many(at, 'trade', around.filter(({ trades }) => trades).map(({ town: { id } }) => id)),
    many(at, 'nearby', around.filter(({ trades }) => !trades).map(({ town: { id } }) => id)),
    ...(lived ? [] : [many(at, 'refuge', refugeOf(world, town.id))]),
  ];

  return { lead, state, people, hooks: townHooks(world, words, town) };
}

function refugeOf(world: World, town: EntityId): EntityId[] {
  const refuge = world.export.features?.ruins?.places?.find(({ id }) => id === town)?.refugeId;
  return refuge ? [refuge] : [];
}

// Person --------------------------------------------------------------------------------------------

const OFFICES: readonly OfficeKind[] = ['Ruler', 'Regent', 'Marshal', 'HighPriest', 'Governor', 'GuildMaster', 'Consort'];

function figureParts(at: Making, figure: Figure): Parts {
  const { world, language, words, last, end } = at;
  const { say } = words;
  const alive = last.alive(figure.id);
  const life: LifeContext = {
    language, endYear: end,
    figureOf: (id) => figureOf(world, id),
    eventsFor: world.eventsFor,
    nameOf: world.nameOf,
    realmAt: (id, year) => world.timeline.realmAt(id, year),
    warEndOf: (id) => warOf(world, id)?.endYear,
  };

  const state: SummaryLine[] = [];
  const children = figure.childIds.filter(last.alive);
  if (alive) {
    for (const title of openTitles(at, figure)) {
      state.push(plain(say('figureOffice', {
        subject: title.scopeId ?? title.civilizationId, data: { title: titled(at, title, figure.id), year: title.fromYear },
      })));
    }
    const home = figure.residences.at(-1)?.settlementId ?? figure.residenceSettlementId;
    if (home) state.push(plain(say('figureHome', { location: home })));
    if (figure.religionId) state.push(plain(say('figureFaith', { object: figure.religionId })));
    const wound = figure.injuries.findLast(({ permanent }) => permanent);
    if (wound) state.push(plain(say('figureWound', { data: { year: wound.year } })));
  } else {
    state.push(plain(say('figureDead', { subject: figure.id, data: { years: words.counted(end - figure.deathYear!, 'year') } })));
    if (children.length > 0) state.push(plain(say('figureChildren', { data: { n: words.num(children.length) } })));
  }

  // Nobody is told twice: the closest tie comes first.
  const named = new Set<EntityId>([figure.id]);
  const once = (ids: (EntityId | undefined)[]) =>
    ids.filter((id): id is EntityId => id !== undefined && world.byId.has(id) && !named.has(id) && Boolean(named.add(id)));
  const bonds = [...figure.bonds].filter(({ otherId }) => !alive || last.alive(otherId));
  const tied = (kinds: string[], by: (bond: Figure['bonds'][number]) => number) => bonds
    .filter((bond) => bond.kinds.some((kind) => kinds.includes(kind)))
    .sort((a, b) => by(b) - by(a)).map(({ otherId }) => otherId);

  const people: SummaryLine[] = [
    many(at, 'parents', once([figure.motherId, figure.fatherId])),
    many(at, 'spouses', once(figure.spouseIds)),
    many(at, 'children', once(alive ? children : figure.childIds)),
    many(at, 'foes', once(tied(['Enemy', 'Rival'], ({ grievance }) => grievance)).slice(0, 3)),
    many(at, 'friends', once(tied(['Friend', 'Lover'], ({ affection }) => affection)).slice(0, 3)),
    many(at, 'patrons', once(tied(['Client', 'Apprentice'], ({ obligation }) => obligation)).slice(0, 2)),
    many(at, 'house', once([figure.dynastyId])),
    many(at, 'realm', once([figure.civilizationId])),
  ];

  return {
    lead: [lifeSummary(figure, world.eventsFor(figure.id), end, life, at.templates)],
    state,
    people,
    hooks: figureHooks(world, words, figure),
  };
}

function openTitles({ last }: Making, figure: Figure): Title[] {
  return [...last.offices.values()].flat()
    .filter(({ holder }) => holder.id === figure.id)
    .map(({ title }) => title)
    .sort((a, b) => OFFICES.indexOf(a.kind) - OFFICES.indexOf(b.kind))
    .slice(0, 3);
}

function openTitle(last: LastYear, over: EntityId, holder: EntityId, kind: OfficeKind): Title | undefined {
  return last.offices.get(over)?.find((office) => office.holder.id === holder && office.title.kind === kind)?.title;
}

const titled = ({ world, language }: Making, title: Title, holder: EntityId): string =>
  loreLabel(language, title.title, figureOf(world, holder)?.sex);

// Who matters ---------------------------------------------------------------------------------------

function person(at: Making, role: string, id: EntityId | undefined): SummaryLine {
  return many(at, role, id && at.world.byId.has(id) ? [id] : []);
}

const MOST_NAMES = 6;

function many(at: Making, role: string, ids: EntityId[]): SummaryLine {
  const shown = ids.slice(0, MOST_NAMES);
  const truth = ids.length === 1 ? truthOfEntity(at.world, ids[0]) : 'generated';
  return {
    role: at.words.t(`role.${role}.${ids.length === 1 ? 'one' : 'other'}`),
    parts: [...names(shown), ...rest(at, ids.length - shown.length)],
    ...(truth !== 'generated' && { truth }),
  };
}

const names = (ids: EntityId[]): NarrationPart[] =>
  joinParts(ids.map((id) => [{ type: 'entity' as const, id }]), ', ');

const rest = ({ words }: Making, count: number): NarrationPart[] =>
  count > 0 ? [{ type: 'text', text: ` ${words.t('more', { n: words.num(count) })}` }] : [];

/** A phrase that ends in a list of names. */
function listed(at: Making, key: string, ids: EntityId[]): NarrationPart[] {
  const shown = ids.slice(0, MOST_NAMES);
  return [{ type: 'text', text: `${at.words.t(`list.${key}`)} ` }, ...names(shown), ...rest(at, ids.length - shown.length), { type: 'text', text: '.' }];
}

// Dates that mattered -------------------------------------------------------------------------------

type Weights = Readonly<Record<string, number>>;

const REALM_DATES: Weights = {
  CivilizationFounded: 100, CivilizationFell: 100, WorldEnded: 99, VassalAnnexed: 78, HomageSworn: 75, TributeRefused: 72, VassalFreed: 70,
  WarDeclared: 70, WarEnded: 62, SettlementSacked: 55, RulerDeposed: 60, StateFaithChanged: 55, CapitalMoved: 55, RegionCeded: 50,
  HistoryWritten: 50, TechniqueFound: 45, RevoltBroke: 45, WarJoined: 42, AllianceFormed: 40, DynastyAscended: 40, HeresyForbidden: 40,
  SettlementOccupied: 40, AllianceBroken: 38, RulerCrowned: 25, DearYear: 22, FigureDied: 5,
};

const TOWN_DATES: Weights = {
  SettlementFounded: 100, SettlementAbandoned: 100, SettlementSacked: 85, SettlementOccupied: 75, CapitalMoved: 70,
  TownBurned: 65, SiegeBegan: 60, ReligionFounded: 60, SettlementRestored: 60, PlagueBegan: 60, TechniqueFound: 60, RevoltBroke: 55,
  DisasterStruck: 55, MineWorkedOut: 55, RegionCeded: 50, HistoryWritten: 50, HouseOfLettersLost: 50, HouseOfLettersFounded: 45,
  ReligionSchism: 45, BattleFought: 45, MiningRush: 42, SettlementPromoted: 40, SettlementFortified: 40, PlagueSpread: 40,
  GroupUncovered: 55, RisingStirred: 50, GroupTried: 48, NightKilling: 45, ThingStolen: 38, GoodsSmuggled: 34,
  WaterSickened: 40, HolySiteFounded: 36, HeresyArose: 36, ReligionAdopted: 30, SettlementFamine: 25, SettlementDeclined: 20,
};

const FIGURE_DATES: Weights = {
  FigureDied: 100, RulerCrowned: 95, RulerDeposed: 90, ReligionFounded: 90, DynastyFounded: 85, FigureBorn: 80, SettlementFounded: 80,
  NightKilling: 90, GroupTried: 80, ConspiracyAttempted: 80, ConspiracyExposed: 80, DuelFought: 75, TechniqueFound: 70, SuccessionDisputed: 70, RegencyBegan: 60,
  HeresyArose: 60, SpouseBetrayed: 55, FriendshipBetrayed: 55, RulerTermEnded: 52, HistoryWritten: 50, OfficeGranted: 50,
  ArtifactCreated: 45, FigureWounded: 45, FigureMarried: 45, UndertakingCompleted: 42, BattleFought: 40, JourneyWaylaid: 35,
  SkyClaimMade: 35, CraftAdvanced: 25, RankGranted: 22, OccupationTaken: 15,
};

/** On a person's sheet these count only when they are the one it happened to. */
const THEIR_OWN: ReadonlySet<string> = new Set([
  'FigureBorn', 'FigureDied', 'RulerCrowned', 'RulerDeposed', 'RulerTermEnded', 'OfficeGranted', 'RankGranted', 'OccupationTaken', 'CraftAdvanced',
  'FigureWounded', 'JourneyWaylaid', 'UndertakingCompleted', 'SkyClaimMade',
]);

const MOST_DATES = 7;
const FEWEST_DATES = 3;

function datesOf({ world, templates }: Making, id: EntityId): SummaryLine[] {
  const kind = kindOf(id);
  const weights = kind === 'civ' ? REALM_DATES : kind === 'set' ? TOWN_DATES : FIGURE_DATES;
  const left = world.eventsFor(id).flatMap((event) => {
    if (kind === 'fig' && THEIR_OWN.has(event.kind) && event.subject !== id) return [];
    const truth = truthOfEvent(world, event);
    const own = weights[event.kind] ?? (event.significance === 'Notable' && truth !== 'generated' ? 20 : 0);
    // What the author wrote or asked for is what the reader came to find again.
    const weight = own && own + (truth === 'written' ? 40 : truth === 'scheduled' ? 25 : 0);
    return weight > 0 ? [{ event, truth, weight }] : [];
  });

  // One of each kind before a second: seven sackings would say less than one of everything.
  const picked: typeof left = [];
  const seen = new Map<string, number>();
  while (picked.length < MOST_DATES && left.length > 0) {
    const worth = ({ event, weight }: (typeof left)[number]) => weight - 18 * (seen.get(event.kind) ?? 0);
    let best = 0;
    for (let index = 1; index < left.length; index++) if (worth(left[index]) > worth(left[best])) best = index;
    if (worth(left[best]) < 30 && picked.length >= FEWEST_DATES) break;
    const [one] = left.splice(best, 1);
    seen.set(one.event.kind, (seen.get(one.event.kind) ?? 0) + 1);
    picked.push(one);
  }

  return picked.sort((a, b) => a.event.id - b.event.id).map(({ event, truth }) => ({
    year: event.year, truth, parts: told(world, event, templates),
  }));
}

function told(world: World, event: HistoryEvent, templates: Record<string, string>): NarrationPart[] {
  return narrate(event, templates, world.nameOf, undefined, (id) => figureOf(world, id)?.sex);
}

// What is told --------------------------------------------------------------------------------------

const MOST_RUMOURS = 4;
const MOST_LEGENDS = 3;

/** Papers take the place of rumours, so that a sheet stays a page. */
function toldOf(at: Making, id: EntityId): SummaryLine[] {
  const papers = papersOf(at, id);
  return [...legendsOf(at, id), ...papers, ...rumoursOf(at, id, MOST_RUMOURS - papers.length)];
}

function rumoursOf({ world, language, templates }: Making, id: EntityId, most: number): SummaryLine[] {
  const happened = new Map(world.eventsFor(id).map((event) => [event.id, event]));
  return rumoursAbout(world.export.features?.rumours, id, world.eventsFor(id)).slice(-most)
    .map((rumour): SummaryLine => {
      const event = asEvent(rumour);
      // Many tellings name a place and not what befell it, so what did happen follows.
      const about = happened.get(rumour.about);
      const known = about ? told(world, about, templates) : [];
      return {
        parts: [
          ...told(world, event, templates),
          ...(about ? [{ type: 'text' as const, text: ` (${about.year}${language === 'fr' ? ' ' : ''}: ` }, ...known, { type: 'text' as const, text: ')' }] : []),
        ],
        truth: truthOfEvent(world, event),
      };
    });
}

/** The legends about this place, realm or person: the books first, then what is only told. */
function legendsOf({ world, language, last }: Making, id: EntityId): SummaryLine[] {
  const books = last.legends
    .filter(({ tomeContents: contents }) => contents!.subjectId === id
      || (kindOf(id) !== 'fig' && contents!.sections[0]?.references?.includes(id)))
    .slice(0, MOST_LEGENDS)
    .map((book): SummaryLine => ({
      parts: [
        { type: 'entity', id: book.id },
        { type: 'text', text: `${language === 'fr' ? ' ' : ''}: ${tomePassage(world, language, book, book.tomeContents!.sections[0])}` },
      ],
      truth: truthOfPassage(world, { book }),
    }));

  const known = taleWorld(world);
  const tales = (world.export.features?.legends?.all ?? [])
    .filter((legend) => isAbout(legend, id) && !legend.tellings.some(({ bookId }) => bookId !== undefined))
    .slice(0, MOST_LEGENDS - books.length)
    .map((legend): SummaryLine => {
      const telling = presentTelling(legend, known);
      return {
        parts: joinParts((['opening', 'core', 'marvel'] as const).map((slot) => taleLine(language, known, legend, telling, slot))),
        truth: 'legend',
      };
    });
  return [...books, ...tales];
}

const MOST_PAPERS = 2;

/** What people of the time wrote: their own papers before those that only name them. */
function papersOf({ world, language, words }: Making, id: EntityId): SummaryLine[] {
  const known = { nameOf: world.nameOf, sexOf: (one: EntityId) => figureOf(world, one)?.sex };
  return papersAbout(world.export.features?.papers, id)
    .map(({ paper }) => ({ paper, near: Number(paper.authorId === id) * 2 + Number(paper.toId === id) }))
    .sort((a, b) => b.near - a.near || b.paper.year - a.paper.year).slice(0, MOST_PAPERS)
    .map(({ paper }) => ({
      role: words.t('way.paper'), parts: [{ type: 'text', text: `${paperTitle(language, known, paper)} (${paper.year})` }], truth: 'generated',
    }));
}

const MOST_CLUES = 2;

/** Where a trail can be picked up. The truth it leads to is never on a sheet. */
function cluesOf({ world, language, words }: Making, id: EntityId): SummaryLine[] {
  const made = world.export.features?.secrets;
  if (!made) return [];
  const known = taleWorld(world);
  const here = trailsAt(made, id);
  // A realm holds no clue itself: its trails are those that start in its towns.
  const trails = kindOf(id) !== 'civ' ? here : (made.all ?? []).flatMap((secret, index) =>
    settlementOf(world, secret.placeId ?? '')?.civilizationId === id ? [{ secret, index, clue: secret.clues[0] }] : []);
  return trails.filter(({ clue }) => clue).sort((a, b) => b.secret.year - a.secret.year).slice(0, MOST_CLUES).map(({ secret, clue }) => ({
    role: words.t('way.clue'),
    parts: [
      ...secretLine(language, known, made, secret, 'title'), { type: 'text', text: ` (${secret.year}). ` },
      ...clueLine(language, known, made, secret, clue!),
    ],
  }));
}

// How they live ------------------------------------------------------------------------------------

/** One law, one feast and one saying still in use, and what is on the table. */
function waysOf({ world, language, words }: Making, id: EntityId): SummaryLine[] {
  const { customs, nature } = world.export.features ?? {};
  const realm = kindOf(id) === 'civ' ? id : undefined;
  if (!realm && kindOf(id) !== 'set') return [];
  const names = namesOnly(world.nameOf);
  const own = realmCustoms(customs, realm ?? '');
  const all = (realm ? own && customsOf(own) : customs && customsOfTown(customs, id)) ?? [];
  const lines = CUSTOM_TYPES.flatMap((type): SummaryLine[] => {
    const custom = all.find((one) => one.type === type && !isGone(one));
    if (!custom) return [];
    const text = customLine(language, names, custom, 'text');
    return [{
      role: words.t(`way.${type}`),
      parts: type === 'saying' ? text : [{ type: 'text', text: `${customName(language, names, custom)}. ` }, ...text],
      truth: 'generated',
    }];
  });

  const seat = realm ? civOf(world, realm)?.capitalId : id;
  const life = nature?.towns?.find((one) => one.id === seat);
  for (const slot of life ? (['poor', 'drink'] as const) : []) {
    const parts = lifeLine(language, life!, slot, world.nameOf);
    if (parts.length) lines.push({ role: words.t(`way.${slot}`), parts, truth: 'generated' });
  }
  const inn = realm ? undefined : world.export.features?.travel?.towns?.find((one) => one.id === id)?.inns?.[0];
  if (inn) lines.push({ role: words.t('way.inn'), parts: [{ type: 'text', text: `${innName(language, inn)}. ${translateIn(language, 'travel', `note.${inn.note}`)}` }], truth: 'generated' });
  return lines;
}

// As text -------------------------------------------------------------------------------------------

/** The same sheet as plain Markdown, for whoever has no viewer at hand. */
export function summaryMarkdown(world: World, sheet: SummarySheet, language: Language): string {
  const words = sheetWords(world, language);
  const text = (parts: NarrationPart[]) => escaped(parts.map((part) => part.type === 'text' ? part.text : world.nameOf(part.id)).join(''));
  const badge = (truth: Truth | undefined) => (truth ? ` *(${words.label(TRUTH_LABELS[truth])})*` : '');
  const colon = language === 'fr' ? ' :' : ':';

  const out = [
    `# ${escaped(sheet.title)}`, '',
    `*${words.t('from', { kind: sheet.kind, world: escaped(world.export.world.name), year: world.export.meta.endYear })}*${badge(shownTruth(world, sheet))}`, '',
    text(sheet.lead),
  ];
  for (const { title, lines } of sheet.sections) {
    out.push('', `## ${title}`, '');
    for (const { year, role, parts, truth } of lines) {
      const mark = year !== undefined ? `**${year}**${colon} ` : role ? `**${role}**${colon} ` : '';
      out.push(`- ${mark}${text(parts)}${badge(truth)}`);
    }
  }
  return `${out.join('\n')}\n`;
}

/** Beside the title, a world nobody wrote for has nothing to say. */
export const shownTruth = (world: World, sheet: SummarySheet): Truth | undefined =>
  world.export.authored ? sheet.truth : undefined;
