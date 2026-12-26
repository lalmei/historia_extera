import { quarrelsBetween } from './between.ts';
import { endingOf } from './ending.ts';
import { dataText, type NarrationPart } from './narrate.ts';
import { phrase } from './i18n/french.ts';
import { civOf, figureOf, religionOf, settlementOf, type World } from './store.ts';
import { lastYearOf, rulerOf, type LastYear } from './summaryIndex.ts';
import type { SheetWords, Slots } from './summaryWords.ts';
import { DISPUTE_CAUSE_LABELS, type Civilization, type EntityId, type Figure, type Settlement } from './types.ts';
import { companiesOf, HOMAGE_CAUSE_LABELS, homagesOf } from './vassals.ts';

/**
 * Situations the last year leaves open. Each is a state the file records or an event nothing after it
 * closed, and names who or what it is about. None says what will come of it.
 */
interface Hook {
  kind: string;
  /** What to tell first. */
  weight: number;
  /** What a plan is for: several people may set out for the same thing. */
  aim?: string;
  parts: NarrationPart[];
}

const MOST = 5;
const FEW = 3;

interface Reading {
  world: World;
  words: SheetWords;
  last: LastYear;
  end: number;
  hooks: Hook[];
  add: (kind: string, weight: number, slots: Slots, sentence?: string) => void;
}

function reading(world: World, words: SheetWords): Reading {
  const hooks: Hook[] = [];
  return {
    world, words, last: lastYearOf(world), end: world.export.meta.endYear, hooks,
    add: (kind, weight, slots, sentence = kind) => {
      hooks.push({ kind, weight, aim: slots.data?.objective?.toString(), parts: words.say(`hook${sentence}`, slots) });
    },
  };
}

/** The strongest of each kind, then a second of a kind while there are too few. */
function chosen(hooks: Hook[]): NarrationPart[][] {
  const aims = new Set<string>();
  const sorted = [...hooks].sort((a, b) => b.weight - a.weight)
    .filter(({ aim }) => aim === undefined || (!aims.has(aim) && aims.add(aim)));
  const kinds = new Set<string>();
  const first = sorted.filter(({ kind }) => !kinds.has(kind) && kinds.add(kind));
  const more = sorted.filter((hook) => !first.includes(hook)).slice(0, Math.max(0, FEW - first.length));
  return [...first.slice(0, MOST), ...more].map(({ parts }) => parts);
}

export function realmHooks(world: World, words: SheetWords, realm: Civilization): NarrationPart[][] {
  const at = reading(world, words);
  if (at.last.stands(realm)) {
    dealings(at, realm);
    throne(at, realm);
    companies(at, (id) => id === realm.id);
    heresies(at, (town) => settlementOf(world, town)?.civilizationId === realm.id);
    const ruler = figureOf(world, rulerOf(world, realm));
    if (ruler) {
      plans(at, ruler, 43);
      feuds(at, ruler);
    }
  }

  const towns = at.last.towns.get(realm.id) ?? [];
  const names = new Set(towns.map(({ id }) => id));
  plagues(at, (town) => names.has(town));
  for (const town of towns) {
    townTroubles(at, town);
    for (const dweller of at.last.busy.get(town.id) ?? []) {
      if (dweller.id === rulerOf(world, realm)) continue;
      feuds(at, dweller);
      plans(at, dweller, 28);
    }
  }
  for (const [place, things] of at.last.lost) {
    if (settlementOf(world, place)?.civilizationId === realm.id) leftBehind(at, place, things);
  }
  for (const [thing, searches] of at.last.quests) {
    for (const { seeker } of searches) if (seeker.civilizationId === realm.id) quest(at, seeker, thing);
  }
  for (const { holder } of [...(at.last.offices.get(realm.id) ?? [])]) skies(at, holder);
  return chosen(at.hooks);
}

export function townHooks(world: World, words: SheetWords, town: Settlement): NarrationPart[][] {
  const at = reading(world, words);
  const things = at.last.lost.get(town.id);
  if (things) leftBehind(at, town.id, things);
  for (const [place, lost] of at.last.lost) {
    const own = lost.filter(({ thing }) => thing.originSettlementId === town.id);
    if (place !== town.id && own.length > 0) leftBehind(at, place, own);
  }

  plagues(at, (id) => id === town.id);
  if ((at.last.towns.get(town.civilizationId) ?? []).includes(town)) {
    townTroubles(at, town);
    heresies(at, (id) => id === town.id);
    companies(at, undefined, town.id);
    const realm = civOf(world, town.civilizationId);
    if (town.isCapital && realm) throne(at, realm);
    for (const dweller of at.last.busy.get(town.id) ?? []) {
      feuds(at, dweller);
      plans(at, dweller, 30);
    }
    for (const { holder } of at.last.offices.get(town.id) ?? []) skies(at, holder);
  }
  for (const [thing, searches] of at.last.quests) {
    for (const { seeker, quest: search } of searches) {
      if (lastTrace(search) === town.id) quest(at, seeker, thing);
    }
  }
  return chosen(at.hooks);
}

export function figureHooks(world: World, words: SheetWords, figure: Figure): NarrationPart[][] {
  const at = reading(world, words);
  if (at.last.alive(figure.id)) {
    const realm = world.export.civilizations.find((one) => at.last.stands(one)
      && (rulerOf(world, one) === figure.id || one.regentId === figure.id));
    if (realm) {
      throne(at, realm);
      dealings(at, realm);
    }
    feuds(at, figure);
    plans(at, figure, 65);
    skies(at, figure);
    for (const { wardId, guardianId, end } of figure.guardianships) {
      if (end === 'Ongoing') at.add('Ward', 40, { subject: guardianId, object: wardId, data: { age: ageOf(at, figureOf(world, wardId)) } });
    }
    for (const event of at.last.disputed.values()) {
      const reign = world.export.civilizations.find((one) => rulerOf(world, one) === event.subject && at.last.stands(one));
      if (event.object === figure.id && reign) disputedThrone(at, reign);
    }
    heresies(at, undefined, figure.id);
    companies(at, undefined, undefined, figure.id);
  }

  for (const [place, things] of at.last.lost) {
    const own = things.filter(({ thing }) => thing.creatorId === figure.id || thing.patronId === figure.id
      || thing.tomeContents?.subjectId === figure.id);
    if (own.length > 0) leftBehind(at, place, own);
    for (const { thing } of own) {
      for (const { seeker } of at.last.quests.get(thing.id) ?? []) if (seeker !== figure) quest(at, seeker, thing.id);
    }
  }
  return chosen(at.hooks);
}

// Between realms ------------------------------------------------------------------------------------

function dealings({ world, words, last, end, add }: Reading, realm: Civilization): void {
  for (const war of world.export.wars) {
    if (war.endYear !== undefined || !(war.attackers.includes(realm.id) || war.defenders.includes(realm.id))) continue;
    add('War', 100, { subject: war.id, object: war.aggressorId, location: war.defenderId, data: { year: war.startYear } });
  }

  for (const other of world.export.civilizations) {
    if (other.id === realm.id || !last.stands(other)) continue;
    const quarrels = quarrelsBetween(world, realm, other);
    let held = false;
    for (const quarrel of quarrels) {
      if (quarrel.kind === 'truce') {
        held = true;
        add('Truce', quarrel.until <= end + 5 ? 88 : 60, { subject: realm.id, object: other.id, data: { year: quarrel.until } });
      } else if (quarrel.kind === 'land') {
        add('Land', 74 - Math.min(20, (end - quarrel.year) / 10), { subject: quarrel.region, object: quarrel.from, location: quarrel.heldBy, data: { year: quarrel.year } });
      } else if (quarrel.kind === 'relic') {
        add('Relic', 77, { subject: quarrel.artifact, object: quarrel.from, location: quarrel.heldBy, data: { year: quarrel.year } });
      } else if (quarrel.kind === 'alliance') {
        add('Alliance', 54 - Math.min(20, (end - quarrel.year) / 10), { subject: realm.id, object: other.id, data: { year: quarrel.year } });
      }
    }
    // The words the diplomacy panel has for this are "hostile" and worse.
    const opinion = Math.min(
      realm.relations.find((relation) => relation.civilizationId === other.id)?.opinion ?? 0,
      other.relations.find((relation) => relation.civilizationId === realm.id)?.opinion ?? 0,
    );
    if (opinion <= -0.3 && !held && !quarrels.some(({ kind }) => kind === 'war')) {
      add('Hatred', 68 - opinion * 10, { subject: realm.id, object: other.id });
    }
  }

  for (const one of homagesOf(world)) {
    if (one.until !== undefined || (one.vassalId !== realm.id && one.overlordId !== realm.id)) continue;
    add('Homage', 80, {
      subject: one.vassalId, object: one.overlordId,
      data: { year: one.since, cause: words.inside(HOMAGE_CAUSE_LABELS[one.cause]) },
    });
  }
}

const BY_BIRTH: ReadonlySet<string> = new Set(['Agnatic', 'MalePreference', 'Absolute']);

function throne(at: Reading, realm: Civilization): void {
  const { world, last, end, add } = at;
  const ruler = figureOf(world, rulerOf(world, realm));
  if (!ruler || !last.alive(ruler.id)) {
    if (!endingOf(world)) add('Vacant', 94, { subject: realm.id });
    return;
  }

  if (realm.regentId && last.alive(realm.regentId)) {
    add('Regency', 90, { subject: realm.regentId, object: realm.id, location: ruler.id, data: { age: ageOf(at, ruler) } });
  }
  disputedThrone(at, realm);
  for (const plot of last.plots) {
    if (plot.targetId === ruler.id) add('Plot', 96, { subject: plot.leaderId, object: plot.targetId, data: { year: plot.startYear } });
  }

  const law = (world.byId.get(realm.cultureId) as { successionLaw?: string } | undefined)?.successionLaw;
  const childless = !ruler.childIds.some((id) => last.alive(id));
  if (law && BY_BIRTH.has(law) && childless && end - ruler.birthYear >= 40) {
    add('Heir', 70, { subject: ruler.id, object: realm.id, data: { age: ageOf(at, ruler) } });
  }
}

function disputedThrone({ world, last, add }: Reading, realm: Civilization): void {
  const event = last.disputed.get(rulerOf(world, realm) ?? '');
  // Somebody can win one throne and hold another later.
  if (event && event.year === realm.rulerSinceYear && last.alive(event.object)) {
    add('Throne', 92, { subject: event.subject, object: realm.id, location: event.object, data: { year: event.year } });
  }
}

function companies({ world, words, add }: Reading, raisedIn?: (realm: EntityId) => boolean, at?: EntityId, led?: EntityId): void {
  for (const one of companiesOf(world)) {
    if (one.standing !== 'Robbing' && one.standing !== 'Idle') continue;
    const base = settlementOf(world, one.baseId);
    if (!raisedIn?.(base?.civilizationId ?? one.originId) && one.baseId !== at && !(led && one.captains?.at(-1)?.figureId === led)) continue;
    add('Company', one.standing === 'Robbing' ? 78 : 61, {
      subject: one.baseId,
      data: { company: phrase(words.language, 'company', `the ${one.name}`), men: words.num(one.men) },
    }, one.standing === 'Robbing' ? 'Robbing' : 'Idle');
  }
}

function heresies({ world, words, add }: Reading, near?: (town: EntityId) => boolean, leader?: EntityId): void {
  for (const one of world.export.features?.heresies?.all ?? []) {
    if (one.endedYear !== undefined || !religionOf(world, one.faithId)) continue;
    const following = [...(one.following ?? [])].sort((a, b) => b.share - a.share);
    const town = leader === undefined
      ? following.find(({ settlementId }) => near?.(settlementId))
      : one.leaderId === leader ? following[0] : undefined;
    if (!town) continue;
    const realm = settlementOf(world, town.settlementId)?.civilizationId;
    add('Heresy', (one.condemnedBy?.length ? 73 : 56) + town.share, {
      subject: town.settlementId, object: one.faithId,
      location: realm && one.condemnedBy?.includes(realm) ? realm : undefined,
      data: { claim: phrase(words.language, 'heresy', one.claim) },
    });
  }
}

// Towns ---------------------------------------------------------------------------------------------

function plagues({ last, add }: Reading, near: (town: EntityId) => boolean): void {
  for (const { name, began, towns } of last.plagues) {
    if ([...towns].some(near)) add('Plague', 95, { subject: began.subject, data: { name, year: began.year } });
  }
}

/** What is wrong in one living town. */
function townTroubles({ world, words, last, end, add }: Reading, town: Settlement): void {
  const { features } = world.export;
  const holder = town.civilizationId;

  for (const event of world.eventsFor(town.id)) {
    if (event.subject !== town.id) continue;
    if (event.kind === 'RevoltBroke' && event.object === holder && event.year > end - 40) {
      add('Revolt', 40 + (event.year - end + 40) / 2, { subject: town.id, object: holder, data: { year: event.year } });
    } else if (event.kind === 'BrigandageWorsened' && event.year > end - 5) {
      add('Brigands', 63, { subject: town.id, data: { year: event.year } });
    } else if (event.kind === 'SettlementFamine' && event.year > end - 3) {
      add('Hunger', 52, { subject: town.id, data: { year: event.year } });
    }
  }

  if (town.foundedBy && town.foundedBy !== holder && last.stands(civOf(world, town.foundedBy))) {
    add('Taken', 66, { subject: town.id, object: town.foundedBy, location: holder });
  }
  const creed = civOf(world, holder)?.stateReligionId;
  if (creed && town.religionId && town.religionId !== creed) {
    add('Creed', 44 + Math.min(6, town.population / 2000), { subject: town.id, object: town.religionId, location: creed });
  }
  const seat = town.isCapital ? undefined : last.vacant.get(town.id);
  if (seat) add('Seat', 45 + Math.min(6, town.population / 2000), { subject: town.id, object: seat.holder.id, data: { year: seat.year } });
  if (town.yearsDepressed > 10) {
    add('Decline', 46 + Math.min(10, town.yearsDepressed / 10), {
      subject: town.id,
      data: { years: words.counted(town.yearsDepressed, 'year'), people: words.num(town.population), peak: words.num(town.peakPopulation) },
    });
  }

  for (const fire of features?.townFires?.calamities ?? []) {
    if (fire.settlementId === town.id && fire.kind === 'Fire' && fire.answeredYear === undefined) {
      add('Fire', 62, { subject: town.id, data: { year: fire.year, share: words.percent(fire.share) } });
    }
  }
  const country = features?.land?.countries.find((one) => one.regionId === town.regionId);
  if (country && country.leftYear === undefined && country.soil < 0.6) {
    add('Fields', 50 + (0.6 - country.soil) * 10, { subject: town.id, data: { share: words.percent(country.soil) } });
  }
  const mine = features?.mines?.deposits.find((one) => one.townId === town.id && one.workedOutYear === undefined);
  const best = Math.max(0, ...(mine?.seams.map((seam) => seam.left) ?? []));
  if (mine && best > 0 && best < 0.15) add('Mine', 51, { subject: town.id, data: { share: words.percent(best) } });
}

function leftBehind({ world, words, add }: Reading, place: EntityId, things: { thing: { id: EntityId }; year: number }[]): void {
  const latest = things.reduce((a, b) => (b.year > a.year ? b : a));
  const town = settlementOf(world, place);
  add('Lost', town?.abandonedYear === undefined ? 58 : 59, {
    subject: latest.thing.id, object: place,
    data: { year: latest.year, more: things.length > 1 ? words.num(things.length - 1) : undefined },
  });
}

// People --------------------------------------------------------------------------------------------

function lastTrace(search: { destinationId?: EntityId; steps: { leadId?: EntityId }[] }): EntityId | undefined {
  return search.steps.findLast(({ leadId }) => leadId !== undefined)?.leadId ?? search.destinationId;
}

function quest({ last, add }: Reading, seeker: Figure, thing: EntityId): void {
  const search = last.quests.get(thing)?.find((one) => one.seeker === seeker)?.quest;
  if (search) add('Quest', 82, { subject: seeker.id, object: thing, location: lastTrace(search) });
}

function plans(at: Reading, figure: Figure, weight: number): void {
  for (const plan of figure.undertakings) {
    if (plan.state !== 'Active') continue;
    if (plan.kind === 'Quest' && plan.targetId) quest(at, figure, plan.targetId);
    else {
      at.add('Plan', plan.kind === 'Revenge' ? 84 : weight, {
        subject: figure.id, data: { year: plan.startYear, objective: dataText(at.words.language, 'objective', plan.objective) },
      });
    }
  }
}

/** Quarrels, plots and grudges with somebody who still lives. */
function feuds({ world, words, last, add }: Reading, figure: Figure): void {
  const told = new Set<EntityId>();
  for (const plot of figure.plots) {
    if (plot.outcome !== 'Ongoing') continue;
    told.add(plot.leaderId).add(plot.targetId);
    add('Plot', 96, { subject: plot.leaderId, object: plot.targetId, data: { year: plot.startYear } });
  }
  for (const quarrel of figure.disputes) {
    if (quarrel.outcome !== 'Open' || !last.alive(quarrel.otherId)) continue;
    told.add(quarrel.otherId);
    add('Quarrel', 76, {
      subject: figure.id, object: quarrel.otherId,
      data: { year: quarrel.startYear, cause: words.inside(DISPUTE_CAUSE_LABELS[quarrel.cause]) },
    });
  }
  for (const bond of figure.bonds) {
    if (told.has(bond.otherId) || !last.alive(bond.otherId)) continue;
    const kind = bond.kinds.includes('Enemy') ? 'enemy' : bond.kinds.includes('Rival') ? 'rival' : undefined;
    if (!kind) continue;
    const form = figureOf(world, bond.otherId)?.sex === 'Female' ? 'female' : 'male';
    add('Rival', 57 + bond.grievance, {
      subject: figure.id, object: bond.otherId, data: { kind: words.t(`foe.${kind}.${form}`) },
    });
  }
}

/** A return of a comet somebody foretold and nobody has been able to check. */
function skies({ end, add }: Reading, figure: Figure): void {
  for (const claim of figure.claims) {
    if (claim.predictedYear === undefined || claim.predictedYear < end) continue;
    if (claim.verdict !== 'Standing' && claim.verdict !== 'Untested') continue;
    add('Sky', 55, { subject: figure.id, data: { year: claim.predictedYear } });
  }
}

function ageOf({ words, end }: Reading, figure: Figure | undefined): string | undefined {
  return figure && words.counted(end - figure.birthYear, 'age');
}
