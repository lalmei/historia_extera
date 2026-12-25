// The abandoned places of a history on a game map, as they would be found so many years after its end.
// @ts-check
import { bridgesStand, decayOf, overgrowth, placeState, wayLeft } from '../../src/app/features/decay.ts';
import { landLine, partName, partsIn, stateName, traceLine, causeName } from '../../src/app/features/ruinText.ts';
import { frenchName } from '../../src/app/i18n/french.ts';

const FIELDS = ['open', 'weeds', 'young', 'grown'];
/** @param {(language: string) => string} say */
const both = (say) => ({ en: say('en'), fr: say('fr') });

/**
 * @param {any} world an export made with `--with ruins`, `reclaim` or both
 * @param {{ after: number, town: (id: string) => { x: number, z: number } | undefined,
 *   place: (x: number, z: number) => { x: number, z: number } | undefined }} map how many years after the history ends to look,
 *   and where a town or a point of the world lies on the map, in blocks, or nothing outside of it
 */
export function ruinsOf(world, { after, town, place }) {
  const decay = decayOf(world);
  if (!decay) throw new Error('this world says nothing of its ruins: make it again with --with ruins,reclaim');
  const { ruins, reclaim } = world.features;
  if (after > 0 && !reclaim) throw new Error('--years-after needs a world made with --with reclaim');
  const year = world.meta.endYear + after;
  const sites = new Map(world.holySites.map((/** @type {any} */ site) => [site.id, site]));
  const houses = new Map((world.houses ?? []).map((/** @type {any} */ house) => [house.id, house]));
  const towns = new Map(world.settlements.map((/** @type {any} */ one) => [one.id, one]));
  const works = new Map((world.artifacts ?? []).map((/** @type {any} */ work) => [work.id, work.name]));
  const people = new Map((world.figures ?? []).map((/** @type {any} */ figure) => [figure.id, figure.name]));
  /** @param {string} id */
  const nameOf = (id) => (towns.get(id) ?? sites.get(id) ?? houses.get(id))?.name ?? id;

  // Without `ruins` there is still what each town leaves, but not why.
  const told = ruins ? ruins.places ?? [] : (reclaim.towns ?? []).map((/** @type {any} */ one) => ({ id: one.id, year: one.since, remains: one.remains ?? [] }));
  const list = told.flatMap((/** @type {any} */ ruin) => {
    const site = sites.get(ruin.id), house = houses.get(ruin.id);
    const at = site ? place(site.x, site.z) : town(house ? house.settlementId : ruin.id);
    if (!at) return [];
    const of = site ?? house ?? towns.get(ruin.id), years = year - ruin.year;
    const land = after > 0 && !ruin.builtOverBy ? decay.landOf(of.regionId) : undefined;
    const state = ruin.remains.length ? placeState(ruin.remains, year) : undefined;
    return [{
      id: ruin.id,
      name: both((language) => (language === 'fr' ? frenchName(of.name) : of.name)),
      kind: site ? 'holySite' : house ? 'houseOfLetters' : 'town',
      x: at.x, z: at.z,
      leftIn: ruin.year, yearsEmpty: years,
      ...(ruin.cause && { cause: { key: ruin.cause, ...both((language) => causeName(ruin, language)) } }),
      ...(ruin.heightPeople !== undefined && { height: { people: ruin.heightPeople, year: ruin.heightYear }, peopleAtTheEnd: ruin.endPeople }),
      // Somebody lives on top of it, so the map shows that town.
      ...(ruin.builtOverBy && { builtOverBy: nameOf(ruin.builtOverBy) }),
      ...(ruin.lastToLeave && { lastToLeave: ruin.lastToLeave.map((/** @type {string} */ id) => people.get(id) ?? id) }),
      ...(state && { state: { key: state, ...both((language) => stateName(state, language)) } }),
      stands: partsIn(ruin.remains, year).map(({ kind, state }) => ({
        part: kind, state, material: ruin.remains.find((/** @type {any} */ part) => part.kind === kind).material,
        ...both((language) => `${partName(kind, language)}, ${stateName(state, language)}`),
      })),
      traces: (ruin.traces ?? []).map((/** @type {any} */ trace) => ({ key: trace.kind, year: world.events[trace.eventId].year, ...both((language) => traceLine(trace, world.events, language)) })),
      leftBehind: (ruin.leftBehind ?? []).map((/** @type {any} */ thing) => ({ name: works.get(thing.workId) ?? thing.workId, copy: thing.copy, year: thing.year })),
      ...(land && { land: { becomes: land.becomes, fields: FIELDS[overgrowth(land, years)], harbourSilted: decay.silted(ruin.id, year), ...both((language) => landLine(land, years, language)) } }),
    }];
  });

  const roads = (world.tradeRoutes ?? []).flatMap((/** @type {any} */ route) => {
    const way = decay.way(route.id);
    const left = way && route.road ? wayLeft(way, year) : 0;
    if (!way || left === 0) return [];
    /** @type {[number, number][]} */
    const line = [];
    for (let i = 0; i + 1 < route.road.points.length; i += 2) {
      const at = place(route.road.points[i], route.road.points[i + 1]);
      if (at) line.push([at.x, at.z]);
    }
    return line.length < 2 ? [] : [{
      from: nameOf(route.settlementAId), to: nameOf(route.settlementBId), surface: way.surface, leftIn: way.since,
      left: Math.round(left * 100) / 100, bridgesStand: bridgesStand(way, year), line,
    }];
  });

  return { lastYear: world.meta.endYear, yearsAfter: after, units: 'blocks from the north-west corner of the map, x to the east and z to the south', ruins: list, roads };
}
