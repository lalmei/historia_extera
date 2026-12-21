import { figureOf, type World } from './store.ts';
import type { EntityId, HistoryEvent, SalientMemory } from './types.ts';

export interface DisasterLives {
  event: HistoryEvent;
  namedDead: EntityId[];
  wounded: EntityId[];
  remembered: EntityId[];
}

const episodesByWorld = new WeakMap<World, Map<string, DisasterLives>>();

export function disasterForMemory(world: World, memory: SalientMemory) {
  if (memory.kind !== 'Hardship' || memory.sourceKind !== 'DisasterStruck' ||
      !memory.aboutId || memory.aboutId !== memory.locationId) return undefined;
  disasterLives(world);
  return episodesByWorld.get(world)?.get(`${memory.lastReinforcedYear}/${memory.aboutId}`)?.event;
}

const cache = new WeakMap<World, Map<number, DisasterLives>>();

/** DisasterSystem strikes a given settlement at most once per year. Mere residence there
 * isn't evidence: use the casualty list, an injury's cause, or a sourced hardship memory. */
export function disasterLives(world: World): ReadonlyMap<number, DisasterLives> {
  const cached = cache.get(world);
  if (cached) return cached;
  const rows = new Map<number, DisasterLives>();
  const episodes = new Map<string, DisasterLives>();
  for (const event of world.export.events) {
    if (event.kind !== 'DisasterStruck') continue;
    const row: DisasterLives = {
      event, namedDead: [...new Set(event.extra?.filter(id => figureOf(world, id)))],
      wounded: [], remembered: [],
    };
    rows.set(event.id, row);
    if (event.subject) episodes.set(`${event.year}/${event.subject}`, row);
  }
  if (episodes.size) {
    for (const figure of world.export.figures) {
      const wounds = new Set<DisasterLives>();
      for (const injury of figure.injuries) {
        if (injury.sourceKind !== 'DisasterStruck') continue;
        const row = episodes.get(`${injury.year}/${injury.causeId}`);
        if (row) wounds.add(row);
      }
      for (const row of wounds) row.wounded.push(figure.id);
      for (const memory of figure.memories) {
        if (memory.kind !== 'Hardship' || memory.sourceKind !== 'DisasterStruck') continue;
        // Reinforcement updates the source and place, not the memory's original year.
        const row = episodes.get(`${memory.lastReinforcedYear}/${memory.aboutId}`);
        if (row && memory.locationId === row.event.subject) {
          row.remembered.push(figure.id);
        }
      }
    }
  }
  episodesByWorld.set(world, episodes);
  cache.set(world, rows);
  return rows;
}

/** The highest reported toll for which the reader can actually follow a life. */
export function featuredDisaster(rows: ReadonlyMap<number, DisasterLives>): DisasterLives | undefined {
  let best: DisasterLives | undefined;
  for (const row of rows.values()) {
    if (!(row.namedDead.length || row.wounded.length || row.remembered.length)) continue;
    if (!best || Number(row.event.data?.lost ?? 0) > Number(best.event.data?.lost ?? 0)) best = row;
  }
  return best;
}

/** A dated route can carry a disaster context without changing the selected year. */
export function linkedDisaster(world: World, raw: string | null): DisasterLives | undefined {
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? disasterLives(world).get(id) : undefined;
}
