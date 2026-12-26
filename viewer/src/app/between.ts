import type { World } from './store.ts';
import type {
  Artifact, Battle, Civilization, EntityId, Figure, HistoryEvent, HolySite, Relation, TradeRoute, War,
} from './types.ts';
import { kindOf } from './types.ts';

/**
 * What passed between two realms, read back from the finished world.
 *
 * Nothing here is simulated or guessed: every line is an event, or a state the file records on the
 * last day. Where the file does not say something, the sheet does not either.
 */
export interface Between {
  one: Civilization;
  other: Civilization;
  /** The first recorded dealing of any kind. Two realms may well have known each other before it. */
  first?: HistoryEvent;
  /** Wars the two fought as the main opponents. */
  wars: War[];
  /** Wars in which one of them stood with the other's enemy, without leading a side. */
  sideWars: War[];
  /** Alliances, battles, sacks, land and relics: everything but the three below. */
  dealings: HistoryEvent[];
  marriages: HistoryEvent[];
  routes: TradeRoute[];
  sides: [Side, Side];
  quarrels: Quarrel[];
}

/** How one of the two sees the other. The two halves never have to agree. */
export interface Side {
  realm: Civilization;
  towards: Civilization;
  relation?: Relation;
  alliedSince?: number;
  /** What it suffered at the other's hands. */
  grievances: HistoryEvent[];
}

export type Quarrel =
  | { kind: 'land'; region: EntityId; from: EntityId; heldBy: EntityId; year: number }
  | { kind: 'relic'; artifact: EntityId; from: EntityId; heldBy: EntityId; year: number }
  | { kind: 'war'; war: EntityId; year: number }
  | { kind: 'truce'; until: number }
  | { kind: 'alliance'; year: number };

const DEALINGS: ReadonlySet<string> = new Set([
  'AllianceFormed', 'AllianceBroken', 'WarDeclared', 'WarJoined', 'WarEnded', 'BattleFought',
  'RegionCeded', 'SettlementSacked', 'SettlementOccupied', 'SettlementRestored', 'ArtifactTaken',
  'ArtifactClaimed', 'HistoryWritten', 'HomageSworn', 'TributeRefused', 'VassalFreed', 'VassalAnnexed',
]);

/** The realms an event is between, as far as the file tells. Never more than the ones it names. */
export function realmsOf(world: World, event: HistoryEvent): Set<EntityId> {
  const realms = new Set<EntityId>();
  const add = (id: EntityId | undefined) => { if (id) realms.add(id); };

  if (event.kind === 'RegionCeded' && event.subject) {
    add(event.object);
    add(formerHolder(world, event.subject, event.year));
    return realms;
  }

  for (const id of [event.subject, event.object, event.location, ...(event.extra ?? [])]) {
    if (!id) continue;
    switch (kindOf(id)) {
      case 'civ': add(id); break;
      case 'set': add(world.timeline.realmAt(id, event.year)); break;
      case 'fig': add(realmOfFigure(world, id)); break;
      case 'hol': add(world.timeline.realmAt((world.byId.get(id) as HolySite)?.settlementId ?? '', event.year)); break;
      case 'war': {
        const war = world.byId.get(id) as War | undefined;
        add(war?.aggressorId); add(war?.defenderId);
        break;
      }
      case 'bat': {
        const battle = world.byId.get(id) as Battle | undefined;
        add(battle?.attackerId); add(battle?.defenderId);
        break;
      }
      case 'rte': {
        const route = world.byId.get(id) as TradeRoute | undefined;
        if (route) for (const end of endsOf(world, route)) add(end);
        break;
      }
      default: break;
    }
  }
  return realms;
}

/** By birth, not by residence: someone who married abroad is still the match that was made. */
function realmOfFigure(world: World, id: EntityId): EntityId | undefined {
  const figure = world.byId.get(id) as Figure | undefined;
  return world.export.civilizations.find((realm) => realm.cultureId === figure?.cultureId)?.id
    ?? figure?.civilizationId;
}

function formerHolder(world: World, region: EntityId, year: number): EntityId | undefined {
  return world.timeline.historyOf(region).find((held) => held.until === year)?.owner;
}

/** Whose towns a route joined when it opened. */
function endsOf(world: World, route: TradeRoute): (EntityId | undefined)[] {
  return [route.settlementAId, route.settlementBId]
    .map((town) => world.timeline.realmAt(town, route.foundedYear));
}

export function between(world: World, one: Civilization, other: Civilization): Between {
  const pair = [one.id, other.id];
  const joins = (ids: Iterable<EntityId | undefined>) => {
    const set = new Set(ids);
    return pair.every((id) => set.has(id));
  };

  const dealings: HistoryEvent[] = [];
  const marriages: HistoryEvent[] = [];
  let first: HistoryEvent | undefined;
  for (const event of world.export.events) {
    const wedding = event.kind === 'FigureMarried';
    const route = event.kind === 'TradeRouteOpened';
    if (!wedding && !route && !DEALINGS.has(event.kind)) continue;
    if (!joins(realmsOf(world, event))) continue;
    // A battle names both leaders; an ally's is theirs only if they fought it.
    first ??= event;
    if (wedding) marriages.push(event);
    else if (!route) dealings.push(event);
  }

  const principals = (war: War) => joins([war.aggressorId, war.defenderId]);
  const wars = world.export.wars.filter(principals);
  const sideWars = world.export.wars.filter((war) => !principals(war)
    && ((war.attackers.includes(one.id) && war.defenders.includes(other.id))
      || (war.attackers.includes(other.id) && war.defenders.includes(one.id))));

  return {
    one,
    other,
    first,
    wars,
    sideWars,
    dealings,
    marriages,
    routes: world.export.tradeRoutes.filter((route) => joins(endsOf(world, route))),
    sides: [side(world, one, other, dealings), side(world, other, one, dealings)],
    quarrels: quarrels(world, one, other, wars, dealings),
  };
}

function side(world: World, realm: Civilization, towards: Civilization, dealings: HistoryEvent[]): Side {
  return {
    realm,
    towards,
    relation: realm.relations.find((relation) => relation.civilizationId === towards.id),
    alliedSince: realm.allies.find((pact) => pact.civilizationId === towards.id)?.sinceYear,
    grievances: dealings.filter((event) => suffered(world, event, realm.id, towards.id)),
  };
}

/** Whether an event is something `by` did to `realm`. */
function suffered(world: World, event: HistoryEvent, realm: EntityId, by: EntityId): boolean {
  switch (event.kind) {
    case 'WarDeclared':
      return event.subject === by && event.object === realm;
    case 'RegionCeded':
      return event.object === by && formerHolder(world, event.subject!, event.year) === realm;
    case 'SettlementSacked':
    case 'SettlementOccupied':
    case 'ArtifactTaken':
    case 'ArtifactClaimed':
      return event.object === by;
    case 'WarEnded': {
      const war = world.byId.get(event.subject ?? '') as War | undefined;
      return war !== undefined
        && ((war.outcome === 'AggressorVictory' && war.aggressorId === by)
          || (war.outcome === 'DefenderVictory' && war.defenderId === by));
    }
    default:
      return false;
  }
}

const UNSETTLING: ReadonlySet<string> = new Set([
  'RegionCeded', 'ArtifactTaken', 'ArtifactClaimed', 'AllianceFormed', 'AllianceBroken',
]);

/** Only what is still unsettled between two realms, without reading the whole chronicle for it. */
export function quarrelsBetween(world: World, one: Civilization, other: Civilization): Quarrel[] {
  const both = (set: Set<EntityId>) => set.has(one.id) && set.has(other.id);
  const events = new Map([...world.eventsFor(one.id), ...world.eventsFor(other.id)]
    .filter((event) => UNSETTLING.has(event.kind) && both(realmsOf(world, event)))
    .map((event) => [event.id, event]));
  const wars = world.export.wars.filter((war) => both(new Set([war.aggressorId, war.defenderId])));
  return quarrels(world, one, other, wars, [...events.values()].sort((a, b) => a.id - b.id));
}

function quarrels(
  world: World, one: Civilization, other: Civilization, wars: War[], dealings: HistoryEvent[],
): Quarrel[] {
  const open: Quarrel[] = [];
  const { endYear } = world.export.meta;
  const isPair = (a: EntityId | undefined, b: EntityId | undefined) =>
    (a === one.id && b === other.id) || (a === other.id && b === one.id);

  for (const war of wars) {
    if (war.endYear === undefined) open.push({ kind: 'war', war: war.id, year: war.startYear });
  }

  // Only the last taking counts, and only while the taker still holds the thing. Winning back what one
  // had lost settles the matter instead of opening a new one.
  const land = new Map<EntityId, Quarrel & { kind: 'land' }>();
  const relics = new Map<EntityId, Quarrel & { kind: 'relic' }>();
  for (const { kind, subject, object: heldBy, year } of dealings) {
    if (!subject || !heldBy) continue;
    if (kind === 'RegionCeded') {
      const from = formerHolder(world, subject, year);
      const wonBack = land.get(subject)?.from === heldBy;
      land.delete(subject);
      if (from && !wonBack && isPair(from, heldBy)) land.set(subject, { kind: 'land', region: subject, from, heldBy, year });
    } else if (kind === 'ArtifactTaken' || kind === 'ArtifactClaimed') {
      const from = heldBy === one.id ? other.id : one.id;
      const wonBack = relics.get(subject)?.from === heldBy;
      relics.delete(subject);
      if (!wonBack && isPair(from, heldBy)) relics.set(subject, { kind: 'relic', artifact: subject, from, heldBy, year });
    }
  }
  for (const quarrel of land.values()) {
    const now = world.timeline.holdingAt(quarrel.region, endYear);
    if (now?.owner === quarrel.heldBy && now.since === quarrel.year) open.push(quarrel);
  }
  for (const quarrel of relics.values()) {
    const holder = (world.byId.get(quarrel.artifact) as Artifact | undefined)?.holderId;
    if (holder && world.timeline.realmAt(holder, endYear) === quarrel.heldBy) open.push(quarrel);
  }

  const until = Math.max(
    one.relations.find((relation) => relation.civilizationId === other.id)?.truceUntilYear ?? -Infinity,
    other.relations.find((relation) => relation.civilizationId === one.id)?.truceUntilYear ?? -Infinity,
  );
  if (until >= endYear) open.push({ kind: 'truce', until });

  const pact = dealings.filter((event) =>
    (event.kind === 'AllianceFormed' || event.kind === 'AllianceBroken') && isPair(event.subject, event.object)).at(-1);
  if (pact?.kind === 'AllianceBroken') open.push({ kind: 'alliance', year: pact.year });
  return open;
}

/** One word for an opinion from -1 to 1. */
export function standingLabel(opinion: number): string {
  if (opinion <= -0.6) return 'implacable';
  if (opinion <= -0.3) return 'hostile';
  if (opinion <= -0.1) return 'cold';
  if (opinion < 0.1) return 'indifferent';
  if (opinion < 0.28) return 'cordial';
  return 'friendly';
}
