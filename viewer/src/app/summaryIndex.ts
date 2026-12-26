import { endingOf, stoodAtTheEnd } from './ending.ts';
import { lossOf } from './lost.ts';
import { settlementOf, type World } from './store.ts';
import { kindOf, type Artifact, type Civilization, type EntityId, type Figure, type HistoryEvent, type Plot, type Settlement, type Title, type Undertaking } from './types.ts';

/** Where the last year left things, read once per world: a page asks for one realm, town or person. */
export interface LastYear {
  /** People living when the history stops, or on the eve of an author's last day. */
  alive: (id: EntityId | undefined) => boolean;
  stands: (realm: Civilization | undefined) => boolean;
  /** Offices still held, by the town, realm or faith they are over. */
  offices: Map<EntityId, { title: Title; holder: Figure }[]>;
  /** Searches for a lost thing nobody has given up, by the thing. */
  quests: Map<EntityId, { seeker: Figure; quest: Undertaking }[]>;
  plots: Plot[];
  /** Things left behind and never brought back, by the place. */
  lost: Map<EntityId, { thing: Artifact; year: number }[]>;
  /** Sicknesses with a first year and no last one. */
  plagues: { name: string; began: HistoryEvent; towns: Set<EntityId> }[];
  /** The last disputed succession each person won. */
  disputed: Map<EntityId, HistoryEvent>;
  legends: Artifact[];
  /** Living people with a plan or a quarrel still open, by the town they live in. */
  busy: Map<EntityId, Figure[]>;
  /** The last governor of a town, for the towns that have none now. */
  vacant: Map<EntityId, { holder: Figure; year: number }>;
  /** Living towns by realm, the largest first. */
  towns: Map<EntityId, Settlement[]>;
}

/** A town that has done without a governor for longer than this is not waiting for one. */
const LONG_EMPTY = 40;

const known = new WeakMap<World, LastYear>();

export function lastYearOf(world: World): LastYear {
  let found = known.get(world);
  if (!found) known.set(world, found = read(world));
  return found;
}

function read(world: World): LastYear {
  const data = world.export;
  const ending = endingOf(world);
  const lives = (figure: Figure) => figure.deathYear === undefined || figure.deathCause === 'WorldEnded';
  const lasts = (toYear: number | undefined) => toYear === undefined || (ending !== undefined && toYear === ending.year);

  const offices: LastYear['offices'] = new Map();
  const quests: LastYear['quests'] = new Map();
  const plots = new Map<number, Plot>();
  const alive = new Set<EntityId>();
  const busy: LastYear['busy'] = new Map();
  const vacant: LastYear['vacant'] = new Map();
  const governed = new Set<EntityId>();
  for (const figure of data.figures) {
    for (const { kind, scopeId, toYear } of figure.titles) {
      if (kind !== 'Governor' || !scopeId) continue;
      if (lasts(toYear)) governed.add(scopeId);
      else if (toYear! >= data.meta.endYear - LONG_EMPTY && toYear! >= (vacant.get(scopeId)?.year ?? -Infinity)) vacant.set(scopeId, { holder: figure, year: toYear! });
    }
    if (!lives(figure)) continue;
    alive.add(figure.id);
    for (const title of figure.titles) {
      if (lasts(title.toYear)) push(offices, title.scopeId ?? title.civilizationId, { title, holder: figure });
    }
    for (const quest of figure.undertakings) {
      if (quest.kind === 'Quest' && quest.state === 'Active' && quest.targetId) push(quests, quest.targetId, { seeker: figure, quest });
    }
    const home = figure.residences.at(-1)?.settlementId ?? figure.residenceSettlementId;
    if (home && (figure.undertakings.some(({ state }) => state === 'Active') || figure.disputes.some(({ outcome }) => outcome === 'Open')
      || figure.bonds.some(({ kinds }) => kinds.includes('Enemy') || kinds.includes('Rival')))) push(busy, home, figure);
    for (const plot of figure.plots) if (plot.outcome === 'Ongoing') plots.set(plot.id, plot);
  }

  for (const town of governed) vacant.delete(town);

  const lost: LastYear['lost'] = new Map();
  for (const thing of data.artifacts) {
    const loss = lossOf(thing);
    if (loss?.fate === 'LeftBehind' && loss.placeId) push(lost, loss.placeId, { thing, year: thing.lostYear! });
  }

  const plagues = new Map<string, LastYear['plagues'][number]>();
  const disputed: LastYear['disputed'] = new Map();
  for (const event of data.events) {
    if (event.kind === 'SuccessionDisputed') disputed.set(event.subject!, event);
    const name = event.data?.name;
    if (!name || !event.kind.startsWith('Plague')) continue;
    if (event.kind === 'PlagueEnded') plagues.delete(name);
    else if (event.kind === 'PlagueBegan') plagues.set(name, { name, began: event, towns: new Set([event.subject!]) });
    else if (event.kind === 'PlagueSpread') plagues.get(name)?.towns.add(event.subject!);
  }

  const towns: LastYear['towns'] = new Map();
  for (const town of data.settlements) if (stoodAtTheEnd(world, town)) push(towns, town.civilizationId, town);
  for (const own of towns.values()) own.sort((a, b) => b.population - a.population);

  return {
    alive: (id) => id !== undefined && alive.has(id),
    stands: (realm) => realm !== undefined && lasts(realm.endedYear),
    offices,
    quests,
    plots: [...plots.values()],
    lost,
    plagues: [...plagues.values()],
    disputed,
    legends: data.artifacts.filter((book) => book.tomeContents?.kind === 'Legend'),
    busy,
    vacant,
    towns,
  };
}

function push<T>(into: Map<EntityId, T[]>, key: EntityId, value: T): void {
  const held = into.get(key);
  if (held) held.push(value);
  else into.set(key, [value]);
}

/** Who reigns in the last year. An author's last day empties every throne: the one who held it that day is meant. */
export function rulerOf(world: World, realm: Civilization | undefined): EntityId | undefined {
  return realm && (realm.currentRulerId
    ?? lastYearOf(world).offices.get(realm.id)?.find(({ title }) => title.kind === 'Ruler')?.holder.id);
}

/** Towns next to this one by trade, the busiest way first, then the nearest. */
export function townsAround(world: World, town: Settlement, most: number): { town: Settlement; trades: boolean }[] {
  const ending = endingOf(world);
  const traffic = new Map<EntityId, number>();
  for (const route of world.export.tradeRoutes) {
    if (route.endedYear !== undefined && route.endedYear !== ending?.year) continue;
    const other = route.settlementAId === town.id ? route.settlementBId : route.settlementBId === town.id ? route.settlementAId : undefined;
    if (other) traffic.set(other, Math.max(traffic.get(other) ?? 0, route.traffic));
  }
  const partners = [...traffic].sort((a, b) => b[1] - a[1]).slice(0, most).flatMap(([id]) => {
    const other = settlementOf(world, id);
    return other && stoodAtTheEnd(world, other) ? [{ town: other, trades: true }] : [];
  });
  if (partners.length > 0) return partners;

  const { width, eastWestPeriodic } = world.export.world;
  const away = (other: Settlement) => {
    const x = Math.abs(other.x - town.x);
    return Math.hypot(eastWestPeriodic ? Math.min(x, width - x) : x, other.z - town.z);
  };
  return world.export.settlements
    .filter((other) => other.id !== town.id && stoodAtTheEnd(world, other))
    .sort((a, b) => away(a) - away(b))
    .slice(0, 3)
    .map((other) => ({ town: other, trades: false }));
}

/** Realms whose land touches this one's. */
export function realmsAround(world: World, realm: Civilization): EntityId[] {
  const next = new Set<EntityId>();
  for (const id of realm.territoryRegionIds) {
    const region = world.byId.get(id);
    if (!region || !('adjacent' in region)) continue;
    for (const other of region.adjacent) {
      const owner = (world.byId.get(other) as typeof region | undefined)?.owner;
      if (owner && owner !== realm.id && kindOf(owner) === 'civ') next.add(owner);
    }
  }
  return [...next];
}
