import { quarrelsBetween } from './between.ts';
import { fillLine, PRONOUNS } from './features/legends.ts';
import { phrase } from './i18n/french.ts';
import { numberLocale, translateIn, translationTree, type Language, type LinkedPart } from './i18n/translations.ts';
import { dataText } from './narrate.ts';
import { civOf, figureOf, religionOf, settlementOf, type World } from './store.ts';
import { lastYearOf, rulerOf, type LastYear } from './summaryIndex.ts';
import { kindOf, type Civilization, type EntityId, type Figure, type HistoryEvent, type Settlement } from './types.ts';
import { companiesOf, homagesOf } from './vassals.ts';

/**
 * What the last year leaves unsettled: who wants what, against whom, why, and what each has to press with.
 *
 * Everything is read from the finished world, from the same facts as `summaryHooks.ts`: the wars, the last
 * holder of each land and relic, the oaths, the lost successions. A conflict without a dated cause in the
 * history is left out. What may come of it is only ever said as a possibility.
 */
export interface Conflict {
  kind: string;
  /** What to read first. */
  weight: number;
  a: EntityId;
  b: EntityId;
  /** What it is about, and what the second one holds instead. */
  c?: EntityId;
  d?: EntityId;
  year?: number;
  /** A company of soldiers, which has no page. It stands in the place of `a`, and `a` is its town. */
  company?: { name: string; men: number };
  claim?: string;
  cause?: string;
  /** An age, in a regency. */
  n?: number;
  share?: number;
  truce?: number;
  eventIds: number[];
}

type Slots = Record<string, string | number | undefined>;

/** Most of each kind, so that eighty small towns do not hide a war. */
const MOST = 5;

const known = new WeakMap<World, Conflict[]>();

export function conflictsOf(world: World): Conflict[] {
  let found = known.get(world);
  if (!found) known.set(world, found = read(world));
  return found;
}

export function conflictsAbout(world: World, id: EntityId): Conflict[] {
  return conflictsOf(world).filter((one) => one.a === id || one.b === id || one.c === id || one.d === id);
}

function read(world: World): Conflict[] {
  const last = lastYearOf(world);
  const end = world.export.meta.endYear;
  const all: Conflict[] = [];
  const add = (one: Omit<Conflict, 'eventIds'>, ...events: (HistoryEvent | undefined)[]) => {
    all.push({ ...one, eventIds: events.flatMap((event) => event?.id ?? []) });
  };

  betweenRealms(world, last, end, add);
  thrones(world, last, end, add);
  towns(world, last, end, add);
  faiths(world, last, end, add);
  people(world, last, end, add);

  // Three relics between the same two courts are one quarrel, and the first is enough to tell it.
  const counts = new Map<string, number>();
  const told = new Set<string>();
  return all.sort((one, other) => other.weight - one.weight).filter(({ kind, a, b, c }) => {
    const quarrel = [`${kind}/${a}/${b}`, ...(kind === 'Relic' ? [`${kind}/${c}`] : [])];
    if (quarrel.some((one) => told.has(one))) return false;
    for (const one of quarrel) told.add(one);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    return counts.get(kind)! <= MOST;
  });
}

type Add = (one: Omit<Conflict, 'eventIds'>, ...events: (HistoryEvent | undefined)[]) => void;

/** The last event of these kinds on somebody's page that the other had a part in. */
function lastBetween(world: World, one: EntityId, other: EntityId, kinds: readonly string[]): HistoryEvent | undefined {
  return world.eventsFor(one).findLast((event) => kinds.includes(event.kind)
    && [event.subject, event.object, event.location, ...(event.extra ?? [])].includes(other));
}

function betweenRealms(world: World, last: LastYear, end: number, add: Add): void {
  const { wars, civilizations } = world.export;
  for (const war of wars) {
    if (war.endYear !== undefined) continue;
    add({ kind: 'War', weight: 100, a: war.aggressorId, b: war.defenderId, year: war.startYear, cause: war.cause },
      lastBetween(world, war.aggressorId, war.id, ['WarDeclared']));
  }

  const standing = civilizations.filter((realm) => last.stands(realm));
  standing.forEach((one, index) => {
    for (const other of standing.slice(index + 1)) {
      const quarrels = quarrelsBetween(world, one, other);
      if (quarrels.some(({ kind }) => kind === 'war')) continue;
      const truce = quarrels.find((quarrel) => quarrel.kind === 'truce')?.until;
      let open = false;
      for (const quarrel of quarrels) {
        if (quarrel.kind !== 'land' && quarrel.kind !== 'relic') continue;
        const about = quarrel.kind === 'land' ? quarrel.region : quarrel.artifact;
        const taking = quarrel.kind === 'land' ? ['RegionCeded'] : ['ArtifactTaken', 'ArtifactClaimed'];
        open = true;
        add({
          kind: quarrel.kind === 'land' ? 'Land' : 'Relic', a: quarrel.from, b: quarrel.heldBy, c: about, year: quarrel.year, truce,
          weight: (quarrel.kind === 'land' ? 80 : 82) - Math.min(20, (end - quarrel.year) / 10),
        }, world.eventsFor(about).findLast((event) => taking.includes(event.kind) && event.year === quarrel.year));
      }

      const [colder, warmer] = [[one, other], [other, one]]
        .map(([from, to]) => ({ from, to, opinion: from.relations.find((relation) => relation.civilizationId === to.id)?.opinion ?? 0 }))
        .sort((x, y) => x.opinion - y.opinion);
      if (open || colder.opinion > -0.3 || warmer.opinion > 0.3) continue;
      const fought = wars.findLast((war) => war.endYear !== undefined
        && [war.aggressorId, war.defenderId].includes(one.id) && [war.aggressorId, war.defenderId].includes(other.id));
      if (!fought) continue;
      add({ kind: 'Hatred', weight: 68 - colder.opinion * 10, a: colder.from.id, b: colder.to.id, year: fought.endYear, truce },
        world.eventsFor(fought.id).findLast((event) => event.kind === 'WarEnded'));
    }
  });

  for (const oath of homagesOf(world)) {
    if (oath.until !== undefined) continue;
    add({ kind: 'Homage', weight: 78, a: oath.vassalId, b: oath.overlordId, year: oath.since },
      lastBetween(world, oath.vassalId, oath.overlordId, ['HomageSworn']));
  }
}

function thrones(world: World, last: LastYear, end: number, add: Add): void {
  const rises = world.export.events.filter((event) => event.kind === 'DynastyAscended');
  for (const realm of world.export.civilizations) {
    const ruler = figureOf(world, rulerOf(world, realm));
    if (!last.stands(realm) || !ruler || !last.alive(ruler.id)) continue;

    const lost = last.disputed.get(ruler.id);
    if (lost?.object && lost.year === realm.rulerSinceYear && last.alive(lost.object)) {
      add({ kind: 'Throne', weight: 95, a: lost.object, b: ruler.id, c: realm.id, year: lost.year }, lost);
    }
    if (realm.regentId && realm.regentId !== ruler.id && last.alive(realm.regentId)) {
      add({ kind: 'Regency', weight: 90, a: realm.regentId, b: ruler.id, c: realm.id, n: end - ruler.birthYear },
        world.eventsFor(realm.regentId).findLast((event) => event.kind === 'RegencyBegan'));
    }

    const rose = rises.findLast((event) => event.object === realm.id);
    const before = rose && rises.findLast((event) => event.object === realm.id && event.id < rose.id);
    if (!rose?.subject || !before?.subject || rose.subject !== realm.rulingDynastyId || before.subject === rose.subject) continue;
    if (rose.year < end - 80 || !livingOf(world, last, before.subject, end).length) continue;
    add({ kind: 'House', weight: 74 - (end - rose.year) / 8, a: before.subject, b: rose.subject, c: realm.id, year: rose.year }, rose);
  }
}

function livingOf(world: World, last: LastYear, house: EntityId, end: number): Figure[] {
  const members = (world.byId.get(house) as { memberIds?: EntityId[] } | undefined)?.memberIds ?? [];
  return members.flatMap((id) => figureOf(world, id) ?? []).filter((one) => last.alive(one.id) && end - one.birthYear >= 16);
}

function towns(world: World, last: LastYear, end: number, add: Add): void {
  for (const own of last.towns.values()) {
    for (const town of own) {
      const holder = town.civilizationId;
      const founder = civOf(world, town.foundedBy);
      const since = world.timeline.holdingAt(town.regionId, end)?.since;
      if (founder && founder.id !== holder && last.stands(founder) && since !== undefined && since > town.foundedYear) {
        add({ kind: 'Taken', weight: 58 + Math.min(8, town.population / 1500), a: town.id, b: holder, c: founder.id, year: since },
          [...world.eventsFor(town.regionId), ...world.eventsFor(town.id)]
            .find((event) => event.year === since && ['RegionCeded', 'RevoltPrevailed', 'RevoltSeceded'].includes(event.kind)));
      }

      const rising = world.eventsFor(town.id)
        .findLast((event) => event.kind === 'RevoltBroke' && event.subject === town.id && event.object === holder && event.year > end - 40);
      if (rising) add({ kind: 'Revolt', weight: 50 + (rising.year - end + 40) / 2, a: town.id, b: holder, year: rising.year }, rising);
    }
  }

  for (const company of companiesOf(world)) {
    if (company.standing !== 'Robbing') continue;
    add({ kind: 'Robbers', weight: 76, a: company.baseId, b: company.baseId, company, year: company.contracts?.at(-1)?.to ?? company.raisedYear },
      world.eventsFor(company.baseId).findLast((event) => event.kind === 'CompanyTurnedRobber' || event.kind === 'CompanyRaised'));
  }
}

function faiths(world: World, last: LastYear, end: number, add: Add): void {
  for (const own of last.towns.values()) {
    for (const town of own) {
      const court = civOf(world, town.civilizationId)?.stateReligionId;
      if (!court || !town.religionId || town.religionId === court || !religionOf(world, court)) continue;
      add({
        kind: 'Creed', weight: 46 + Math.min(10, town.population / 1500), a: town.id, b: town.civilizationId, c: town.religionId, d: court,
        year: town.convertedYear,
      }, world.eventsFor(town.id).findLast((event) => event.kind === 'ReligionAdopted' && event.year === town.convertedYear));
    }
  }

  for (const one of world.export.features?.heresies?.all ?? []) {
    const [strongest] = [...(one.following ?? [])].sort((x, y) => y.share - x.share);
    if (one.endedYear !== undefined || !strongest) continue;
    add({
      kind: 'Heresy', weight: (one.condemnedBy?.length ? 72 : 57) + strongest.share, a: strongest.settlementId, b: one.faithId,
      year: one.year, claim: one.claim, share: strongest.share,
    }, world.eventsFor(one.faithId).find((event) => event.kind === 'HeresyArose' && event.year === one.year));
  }

  for (const event of world.export.events) {
    if (event.kind !== 'ReligionSchism' || event.year < end - 100) continue;
    if (![event.subject, event.object].every((id) => followed(world, last, id).length > 0)) continue;
    add({ kind: 'Schism', weight: 64 - (end - event.year) / 10, a: event.subject!, b: event.object!, year: event.year }, event);
  }
}

const followedBy = new WeakMap<World, Map<EntityId, Settlement[]>>();

function followed(world: World, last: LastYear, faith: EntityId | undefined): Settlement[] {
  let byFaith = followedBy.get(world);
  if (!byFaith) {
    followedBy.set(world, byFaith = new Map());
    for (const town of [...last.towns.values()].flat()) {
      if (town.religionId) byFaith.set(town.religionId, [...(byFaith.get(town.religionId) ?? []), town]);
    }
  }
  return (faith && byFaith.get(faith)) || [];
}

/** What a living person may still hold against another, where the chronicle says when it happened. */
const GRUDGES = ['DisputeOpened', 'FriendshipBetrayed', 'SpouseBetrayed', 'ConspiracyExposed', 'ConspiracyAttempted', 'OfficeRevoked', 'DuelFought'];

function people(world: World, last: LastYear, end: number, add: Add): void {
  const told = new Set<string>();
  const once = (one: EntityId, other: EntityId) => {
    const pair = [one, other].sort().join('/');
    return !told.has(pair) && Boolean(told.add(pair));
  };

  for (const event of world.export.events) {
    if (event.kind !== 'OfficePassedOver' || event.year < end - 25 || !last.alive(event.subject) || !last.alive(event.object)) continue;
    const kept = figureOf(world, event.object)?.titles.some((title) => title.fromYear === event.year && !(title.toYear! < end));
    if (kept && once(event.subject!, event.object!)) {
      add({ kind: 'Chair', weight: 60 + (event.year - end) / 2, a: event.subject!, b: event.object!, year: event.year }, event);
    }
  }

  for (const figure of [...last.busy.values()].flat()) {
    for (const plan of figure.undertakings) {
      if (plan.state !== 'Active' || plan.kind !== 'Revenge') continue;
      const target = [plan.targetId, plan.motiveEntityId].find((id) => id && kindOf(id) === 'fig' && last.alive(id));
      if (target && once(figure.id, target)) add({ kind: 'Revenge', weight: 85, a: figure.id, b: target, year: plan.startYear });
    }
    for (const bond of figure.bonds) {
      if (!last.alive(bond.otherId) || !bond.kinds.some((kind) => kind === 'Enemy' || kind === 'Rival')) continue;
      const cause = lastBetween(world, figure.id, bond.otherId, GRUDGES);
      if (cause && once(figure.id, bond.otherId)) {
        add({ kind: 'Rivals', weight: 55 + bond.grievance * 20, a: figure.id, b: bond.otherId, year: cause.year }, cause);
      }
    }
  }
}

// In words -----------------------------------------------------------------------------------------

export type ConflictSlot = 'title' | 'a' | 'b' | 'why' | `may.${number}`;

/** The three possibilities to tell of a conflict, of all that are written for its kind, always the same for the same one. */
export function mayOf(one: Conflict): ConflictSlot[] {
  const kinds = translationTree('en', 'secrets').open as unknown as Record<string, { may: Record<string, string> }>;
  const count = Object.keys(kinds[one.kind].may).length;
  let sum = one.year ?? 0;
  for (const letter of `${one.a}/${one.b}/${one.c}`) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  const step = count > 3 && sum % 2 === 1 ? 2 : 1;
  return [0, 1, 2].map((index) => `may.${(sum + index * step) % count}` as const);
}

export function conflictLine(language: Language, world: World, one: Conflict, slot: ConflictSlot): LinkedPart[] {
  const sex = (id: EntityId) => (figureOf(world, id)?.sex === 'Female' ? 'Female' : 'Male');
  return fillLine(language, translateIn(language, 'secrets', `open.${one.kind}.${slot}`), world.nameOf, { a: one.a, b: one.b, c: one.c, d: one.d }, {
    year: one.year?.toString(),
    n: one.n?.toString(),
    company: one.company && phrase(language, 'company', `the ${one.company.name}`),
    claim: one.claim && phrase(language, 'heresy', one.claim),
    cause: translateIn(language, 'secrets', `warCause.${one.cause ?? 'Unknown'}`),
    lb: PRONOUNS.fr[sex(one.b)].le,
    ea: PRONOUNS.fr[sex(one.a)].e,
  });
}

export function truceLine(language: Language, one: Conflict): string | undefined {
  return one.truce === undefined ? undefined : translateIn(language, 'secrets', 'truceNote', { year: one.truce });
}

/** What one side has to press with: three things at most, each a fact of the last year. */
export function leversOf(language: Language, world: World, one: Conflict, side: 'a' | 'b'): LinkedPart[][] {
  const last = lastYearOf(world);
  const said: LinkedPart[][] = [];
  const number = (value: number) => value.toLocaleString(numberLocale(language));
  const say = (key: string, slots: Slots = {}, x?: EntityId) => {
    if (said.length < 3) {
      said.push(fillLine(language, translateIn(language, 'secrets', `lever.${key}`), world.nameOf, { x },
        Object.fromEntries(Object.entries(slots).map(([name, value]) => [name, typeof value === 'number' ? number(value) : value]))));
    }
  };
  const id = one[side];

  if (side === 'a' && one.company) say('men', { n: one.company.men });
  else if (side === 'a' && one.kind === 'Heresy') say('share', { n: Math.max(1, Math.round((one.share ?? 0) * 100)) });
  else {
    if (side === 'b' && ['Land', 'Relic', 'Taken', 'House', 'Throne'].includes(one.kind)) say('holds');
    switch (kindOf(id)) {
      case 'civ': realm(civOf(world, id)); break;
      case 'set': town(settlementOf(world, id)); break;
      case 'fig': person(figureOf(world, id)); break;
      case 'dyn': house(id); break;
      case 'rel': faith(id); break;
      default: break;
    }
  }
  if (said.length === 0) say('nothing');
  return said;

  function realm(civ: Civilization | undefined) {
    if (!civ) return;
    const own = last.towns.get(civ.id) ?? [];
    const people = own.reduce((sum, { population }) => sum + population, 0);
    say(own.length === 1 ? 'realmOne' : 'realm', { n: own.length, m: people });
    for (const oath of homagesOf(world)) {
      if (oath.until === undefined && oath.overlordId === civ.id && oath.vassalId !== one.a && oath.vassalId !== one.b) say('vassal', {}, oath.vassalId);
    }
    const ally = civ.allies.find(({ civilizationId }) => civilizationId !== one.a && civilizationId !== one.b && last.stands(civOf(world, civilizationId)));
    if (ally) say('ally', {}, ally.civilizationId);
  }

  function town(place: Settlement | undefined) {
    if (!place) return;
    say('people', { n: place.population });
    if (place.isFortified) say('walls');
    if (one.kind === 'Taken' && one.c) say('founder', {}, one.c);
    if (one.kind === 'Creed') {
      const court = world.export.civilizations.find((civ) => civ.id !== place.civilizationId && civ.stateReligionId === place.religionId && last.stands(civ));
      if (court) say('creed', {}, court.id);
    }
    const roads = world.export.tradeRoutes.filter((route) => route.endedYear === undefined
      && (route.settlementAId === place.id || route.settlementBId === place.id)).length;
    if (roads > 1) say('roads', { n: roads });
  }

  function person(figure: Figure | undefined) {
    if (!figure) return;
    const ends = world.export.meta.endYear;
    const post = figure.titles.findLast(({ toYear }) => toYear === undefined);
    if (post) say('title', { title: dataText(language, 'office', post.title) });
    const court = rulerOf(world, civOf(world, figure.civilizationId));
    if (court && court !== figure.id && court !== one.a && court !== one.b
      && [figure.motherId, figure.fatherId, ...figure.childIds, ...figure.spouseIds].includes(court)) say('kin', {}, court);
    if (figure.dynastyId) say('house', {}, figure.dynastyId);
    const friends = figure.bonds.filter((bond) => bond.kinds.includes('Friend') && last.alive(bond.otherId)).length;
    if (friends > 1) say('friends', { n: friends });
    if (said.length === 0) say('patience', { n: ends - figure.birthYear });
  }

  function house(dynasty: EntityId) {
    const reigned = (world.byId.get(dynasty) as { rulerIds?: EntityId[] } | undefined)?.rulerIds?.length ?? 0;
    say('members', { n: livingOf(world, last, dynasty, world.export.meta.endYear).length });
    if (reigned > 0) say(reigned === 1 ? 'one' : 'reigned', { n: reigned });
  }

  function faith(religion: EntityId) {
    const places = followed(world, last, religion).length;
    if (places > 0) say(places === 1 ? 'faithTown' : 'faithTowns', { n: places });
    const court = world.export.civilizations.find((civ) => civ.stateReligionId === religion && last.stands(civ));
    if (court) say('court', {}, court.id);
  }
}
