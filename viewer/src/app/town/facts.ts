import type { World } from '../store.ts';
import type { Biome, EntityId, ExportRiver, Settlement, TradeRoute } from '../types.ts';
import { waysOf, type Point } from '../ways.ts';
import { wallSpans, type WallSpan } from '../walls.ts';
import { drawnAt } from '../ashore.ts';
import { seaward } from './shore.ts';
import { apart, type Trade, type Water } from './watabou/plan.ts';

/** One main direction out of a town, with every route that ever left that way. */
export interface Way { angle: number; routes: TradeRoute[] }

export type WayState = 'none' | 'path' | 'track' | 'paved' | 'disused';

/** All that the chronicle knows about a town and that its plan follows. */
export interface TownFacts {
  id: EntityId;
  seed: number;
  founded: number;
  /** The first year with nobody left, if there is one. */
  ended?: number;
  lastYear: number;
  /** The highest number of inhabitants in the years that can be shown. */
  peak: number;
  /** Inhabitants in a year. Without yearly numbers, the last ones are all there is. */
  population: (year: number) => number;
  yearly: boolean;
  trade: Trade;
  tradeYear: number;
  walls: WallSpan[];
  citadelYear?: number;
  marketYear?: number;
  /** When each temple was built. */
  temples: number[];
  capitalYear?: number;
  ways: Way[];
  water: Water;
  land: Land;
}

export type Climate = 'temperate' | 'cold' | 'snow' | 'dry' | 'tropical';

/** The country around a town. */
export interface Land {
  climate: Climate;
  /** How much of it is ploughed, from 0 to 1. */
  arable: number;
  /** How much of it is under trees, in eight sectors from the east by the south. */
  woods: number[];
}

const TRADES: Partial<Record<Settlement['specialization'], Trade>> = {
  Farming: 'Farming', Pastoral: 'Farming', Fishing: 'Fishing', Mining: 'Mining', Crafts: 'Crafts', Trade: 'Trade',
  Military: 'Military',
};

export function factsOf(world: World, town: Settlement): TownFacts {
  const data = world.export;
  const events = world.eventsFor(town.id);
  const own = events.filter((event) => event.subject === town.id);
  const lastYear = data.meta.endYear;

  const series = world.seriesFor(town.id).find((one) => one.metric === 'population');
  const population = (year: number) =>
    series?.values[Math.min(series.values.length - 1, Math.max(0, year - series.fromYear))]
    ?? (town.abandonedYear === undefined ? town.population : town.peakPopulation);
  const peak = Math.max(1, series ? Math.max(...series.values) : town.peakPopulation);

  const grown = own.find((event) => event.kind === 'SettlementPromoted' && /^(town|city)$/i.test(event.data?.tier ?? ''));
  const big = town.tier === 'Town' || town.tier === 'City';

  const seat = events.find((event) => event.location === town.id
    && (event.kind === 'CapitalMoved' || event.kind === 'CivilizationFounded'));
  const capitalYear = seat?.year ?? (town.isCapital ? town.foundedYear : undefined);
  const tradeYear = town.specializedYear ?? town.foundedYear;
  const citadel = [capitalYear, town.specialization === 'Military' ? tradeYear : undefined]
    .filter((year) => year !== undefined);

  return {
    id: town.id,
    seed: data.meta.seed,
    founded: town.foundedYear,
    ended: town.abandonedYear,
    lastYear,
    peak,
    population,
    yearly: series !== undefined,
    trade: TRADES[town.specialization] ?? 'Other',
    tradeYear,
    walls: wallSpans(own, town),
    citadelYear: citadel.length ? Math.min(...citadel) : undefined,
    marketYear: grown?.year ?? (big ? town.foundedYear : undefined),
    temples: templesOf(world, town),
    capitalYear,
    ways: roadsOf(world, town, peak < 1500 ? 3 : peak < 10_000 ? 4 : 6),
    water: waterOf(world, town),
    land: landOf(world, town),
  };
}

/**
 * A temple for each recorded holy site, or one for the faith alone.
 *
 * A faith its author wrote has the places its author gave it and no others: some have no temples at all.
 */
function templesOf(world: World, town: Settlement): number[] {
  const sites = world.export.holySites.filter((site) => site.settlementId === town.id);
  if (sites.length) return sites.map((site) => site.foundedYear).sort((a, b) => a - b).slice(0, 3);

  const made = new Set(world.export.religions.filter((faith) => !faith.canon).map((faith) => faith.id));
  const adopted = world.eventsFor(town.id).find((event) =>
    event.kind === 'ReligionAdopted' && event.subject === town.id && event.object && made.has(event.object));
  if (adopted) return [adopted.year];
  return town.religionId && made.has(town.religionId) ? [town.convertedYear ?? town.foundedYear] : [];
}

function roadsOf(world: World, town: Settlement, most: number): Way[] {
  const { width, eastWestPeriodic } = world.export.world;
  const across = (dx: number) => (eastWestPeriodic ? dx - width * Math.round(dx / width) : dx);
  const towns = new Map(world.export.settlements.map((one) => [one.id, one]));

  const found = waysOf(world);
  const routes = world.export.tradeRoutes
    // Ships leave from the quays, not by a gate.
    .filter((route) => found.courses.get(route.id)?.[0]?.kind !== 'sea' && (route.settlementAId === town.id || route.settlementBId === town.id))
    .sort((a, b) => Number(!!b.road) - Number(!!a.road) || b.peakTraffic - a.peakTraffic || a.foundedYear - b.foundedYear);

  const ways: Way[] = [];
  for (const route of routes) {
    const other = towns.get(route.settlementAId === town.id ? route.settlementBId : route.settlementAId);
    if (!other) continue;
    const toward = roadLeaves(found.lineOf(route.id, route.foundedYear), route.settlementBId === town.id, width)
      ?? { x: across(other.x - town.x), z: other.z - town.z };
    const angle = Math.atan2(toward.z, toward.x);
    const same = ways.find((way) => apart(way.angle, angle) < Math.PI / 4.5);
    if (same) same.routes.push(route);
    else if (ways.length < most) ways.push({ angle, routes: [route] });
  }
  return ways;
}

/** Where a road is headed on the map as it leaves the drawing of the town. */
function roadLeaves(line: Point[] | null, reversed: boolean, width: number) {
  if (!line || line.length < 2) return null;
  const outward = reversed ? [...line].reverse() : line;
  const [start] = outward;
  const steps = outward.map(({ x, z }) => ({ x: x - start.x, z: z - start.z }));
  return steps.find(({ x, z }) => Math.hypot(x, z) > width * 0.012) ?? steps[steps.length - 1];
}

export function wayState(way: Way, year: number): WayState {
  const rank: WayState[] = ['none', 'disused', 'path', 'track', 'paved'];
  let best = 0;
  for (const { foundedYear, endedYear, road } of way.routes) {
    const open = foundedYear <= year && (endedYear === undefined || year < endedYear);
    const built = road !== undefined && road.builtYear <= year;
    const state: WayState = !open
      ? built ? 'disused' : 'none'
      : !built ? 'path' : road.pavedYear !== undefined && road.pavedYear <= year ? 'paved' : 'track';
    best = Math.max(best, rank.indexOf(state));
  }
  return rank[best];
}

const WOODED: Partial<Record<Biome, number>> = {
  Taiga: 0.75, TemperateForest: 0.65, TropicalForest: 0.9, Wetland: 0.25, Savanna: 0.1, Grassland: 0.1, Alpine: 0.2, Steppe: 0.02,
};
const ARABLE: Partial<Record<Biome, number>> = {
  Taiga: 0.35, TemperateForest: 0.75, TropicalForest: 0.5, Wetland: 0.4, Savanna: 0.5, Grassland: 0.85, Alpine: 0.2, Steppe: 0.4,
  Tundra: 0.05, Desert: 0.12,
};

const CLIMATE: Partial<Record<Biome, Climate>> = {
  Taiga: 'cold', Tundra: 'snow', Glacier: 'snow', Alpine: 'snow', Desert: 'dry', Steppe: 'dry', Savanna: 'dry', TropicalForest: 'tropical',
};

function landOf(world: World, town: Settlement): Land {
  const { minX, minZ, width, height, eastWestPeriodic } = world.export.world;
  const { resolution, biomeAt } = world.raster;
  const biome = (dx: number, dy: number): Biome => {
    let col = Math.floor(((town.x - minX) / width) * resolution) + dx;
    const row = Math.floor(((town.z - minZ) / height) * resolution) + dy;
    if (eastWestPeriodic) col = (col + resolution) % resolution;
    return col < 0 || row < 0 || col >= resolution || row >= resolution ? 'Ocean' : biomeAt(row * resolution + col);
  };
  const here = biome(0, 0);
  const around = Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 0.5) * Math.PI) / 4;
    return biome(Math.round(Math.cos(angle) * 1.4), Math.round(Math.sin(angle) * 1.4));
  });
  return {
    climate: CLIMATE[here] ?? 'temperate',
    arable: ARABLE[here] ?? 0.3,
    woods: around.map((there) => ((WOODED[here] ?? 0) + (WOODED[there] ?? WOODED[here] ?? 0)) / 2),
  };
}

/** Rivers are recorded in straight pieces: enough for the side they pass on, not for their banks. */
const RIVER_REACH = 64;

function waterOf(world: World, town: Settlement): Water {
  const { site } = town;
  const water: Water = {};
  if (site === 'Coastal' || site === 'Harbour' || site === 'Estuary') {
    water.sea = seaward(drawnAt(world, town), world.export.world, world.raster) ?? Math.PI / 2;
  }

  const byRiver = site === 'Riverside' || site === 'Confluence' || site === 'Estuary';
  if (site === 'Plain' || site === 'Coastal' || site === 'Harbour') return water;

  const near = riversNear(world, town);
  if (!byRiver && (near.length === 0 || near[0].away > RIVER_REACH)) return water;

  const piece = near[0];
  const along = piece ? Math.atan2(piece.dz, piece.dx) : (water.sea ?? 0) + Math.PI / 2;
  if (water.sea !== undefined) {
    const from = piece && piece.away < RIVER_REACH * 2
      ? turned(along, water.sea + Math.PI)
      : water.sea + Math.PI;
    water.river = { from, to: water.sea, near: from + Math.PI / 2 };
    return water;
  }

  const side = piece && piece.away > 1 ? Math.atan2(piece.z, piece.x) : along + Math.PI / 2;
  water.river = { from: along, to: along + Math.PI, near: side };
  if (site === 'Confluence') {
    const other = near.slice(0, 8).find(({ dx, dz }) => {
      const cross = apart(Math.atan2(dz, dx), along);
      return cross > Math.PI / 6 && cross < (Math.PI * 5) / 6;
    });
    water.joined = other ? turned(Math.atan2(other.dz, other.dx), side) : side;
  }
  return water;
}

/** The end of a line that points more towards an angle. */
const turned = (line: number, to: number) => (apart(line, to) > Math.PI / 2 ? line + Math.PI : line);

function riversNear(world: World, town: Settlement) {
  const { width, eastWestPeriodic } = world.export.world;
  const place = (reach: ExportRiver) => {
    let x1 = reach.x1 - town.x;
    if (eastWestPeriodic) x1 -= width * Math.round(x1 / width);
    const z1 = reach.z1 - town.z;
    let dx = reach.x2 - reach.x1;
    if (eastWestPeriodic) dx -= width * Math.round(dx / width);
    const dz = reach.z2 - reach.z1;
    const t = Math.min(1, Math.max(0, -(x1 * dx + z1 * dz) / (dx * dx + dz * dz || 1)));
    const [x, z] = [x1 + dx * t, z1 + dz * t];
    return { dx, dz, x, z, away: Math.hypot(x, z) };
  };
  return world.export.world.rivers.map(place).sort((a, b) => a.away - b.away).slice(0, 12);
}
