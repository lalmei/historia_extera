import type { World } from '../store.ts';
import { kindOf, type EntityId, type TradeRoute } from '../types.ts';
import { frenchDesignation, frenchName, namePeople } from './french.ts';
import { translateIn, type Language } from './translations.ts';

const french = new WeakMap<World, World>();

/**
 * The same world with the names the engine composes in English put into the reader's language:
 * wars, battles, sieges, holy sites, artifacts, houses of letters, routes and the world's own designation.
 *
 * Only what is displayed changes. Ids, events and measures are the original objects, and
 * `written` leads back to the world as the file has it, for the code that reads meaning out of
 * an English name. Invented names are never touched.
 */
export function localizeWorld(world: World, language: Language): World {
  if (language !== 'fr') return world;
  const known = french.get(world);
  if (known) return known;

  const byId = new Map(world.byId);
  const named = <T extends { id: EntityId; name: string }>(entities: T[]): T[] =>
    entities.map((entity) => {
      const name = frenchName(entity.name);
      if (name === entity.name) return entity;
      const translated = { ...entity, name };
      byId.set(entity.id, translated as never);
      return translated;
    });

  const data = world.export;
  // An invented realm never has the name of its culture. A people somebody wrote has one name for both.
  const cultures = new Map(data.cultures.map(({ id, name }) => [id, name]));
  for (const { name, cultureId } of data.civilizations) if (cultures.get(cultureId) === name) namePeople(name);
  const nameOf = (id: EntityId): string => {
    const entity = byId.get(id);
    if (entity && 'name' in entity) return entity.name;
    if (entity && kindOf(id) === 'rte') {
      const route = entity as TradeRoute;
      return translateIn('fr', 'names', 'route', {
        from: nameOf(route.settlementAId), to: nameOf(route.settlementBId),
      });
    }
    return world.nameOf(id);
  };

  const localized: World = {
    ...world,
    export: {
      ...data,
      world: data.world.designation
        ? { ...data.world, designation: frenchDesignation(data.world.designation) }
        : data.world,
      wars: named(data.wars),
      battles: named(data.battles),
      holySites: named(data.holySites),
      artifacts: named(data.artifacts),
      houses: data.houses && named(data.houses),
    },
    byId,
    nameOf,
    written: world,
  };
  french.set(world, localized);
  return localized;
}

/** The world as the file words it, whatever language is on screen. */
export function writtenWorld(world: World): World {
  return world.written ?? world;
}
