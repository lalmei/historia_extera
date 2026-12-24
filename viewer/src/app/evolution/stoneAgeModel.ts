import { journey, type Journey } from './stoneMigration.ts';
import { evolveCultures } from './stoneCulture.ts';
import { foodSupply, survival, harvest, type Stocks } from './stoneEcology.ts';
import { cultivate, type Farm } from './stoneAgriculture.ts';
export { foodSupply, foodPotential } from './stoneEcology.ts';
import { routes, type Route } from './stoneRoutes.ts';
import { canoeFishing, SKILLS, index as skill, practice, PREREQUISITE } from './stoneSkills.ts';
import type { PlanetTerrain } from './terrain.ts';

// One sample per cell of an equirectangular grid. The coast and travel paths
// still use the finer source masks, so an arid neighbor isn't open water.
export const COLUMNS = 128;
export const ROWS = 64;
export const MILLENNIA = 100;
export const MIN_BAND = 15;
const EARTH_KM = 6371;
export const CAMP_SIZE = 40;
export const camps = (people: number) => (people > 0 ? Math.max(1, Math.round(people / CAMP_SIZE)) : 0);
export function areaKm2(c: Habitat) {
  // Integral of a latitude strip, excluding open water and unusable ground.
  return (
    ((4 * Math.PI * EARTH_KM ** 2) / COLUMNS) *
    Math.sin(Math.PI / (2 * ROWS)) *
    Math.sin(Math.PI * c.y) *
    (c.landFraction ?? 1)
  );
}

export interface Habitat {
  x: number;
  y: number;
  quality: number;
  temperature: number;
  rain: number;
  landFraction?: number;
  wild?: number;
  game?: number;
  fish?: number;
  altitude?: number;
  rainfed?: number;
  routes?: Route[];
  coast: boolean;
  lakeside: boolean;
  neighbors: number[];
  straits: number[];
}

export function habitats(terrain: PlanetTerrain, eastWestPeriodic: boolean): Habitat[] {
  const { width, height, heightM, ocean, lake, temperatureC, rainfallMm } = terrain;
  function index(x: number, y: number) {
    const column = (Math.floor((x * width) / COLUMNS) + width) % width;
    return Math.floor((y * height) / ROWS) * width + column;
  }
  const cells: Habitat[] = [];
  const grid = new Int32Array(COLUMNS * ROWS).fill(-1);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const i = index(col + 0.5, row + 0.5);
      const altitude = heightM[i],
        temperature = temperatureC[i],
        rain = rainfallMm[i];
      if (
        ocean[i] ||
        lake[i] ||
        altitude <= 1 ||
        altitude >= 3000 ||
        !(temperature > -6 && temperature < 35 && rain > 160 && Number.isFinite(rain))
      )
        continue;
      // Integrate the food raster over each region. Averaging avoids treating
      // a single exceptional fishing beach as the yield of an entire cell.
      let usable = 0,
        samples = 0,
        harvests = 0,
        wild = 0,
        game = 0,
        fish = 0;
      for (let y = Math.floor((row * height) / ROWS); y < Math.floor(((row + 1) * height) / ROWS); y++) {
        for (
          let x = Math.floor((col * width) / COLUMNS);
          x < Math.floor(((col + 1) * width) / COLUMNS);
          x++
        ) {
          const j = y * width + x;
          samples++;
          if (
            ocean[j] ||
            lake[j] ||
            heightM[j] <= 1 ||
            heightM[j] >= 3000 ||
            temperatureC[j] <= -6 ||
            temperatureC[j] >= 35 ||
            rainfallMm[j] <= 160
          )
            continue;
          usable++;
          harvests += terrain.rainfed?.[j] ?? 0;
          if (terrain.food) {
            wild += terrain.food.wild[j];
            game += terrain.food.game?.[j] ?? 0;
            fish += terrain.food.fish[j];
          }
        }
      }
      if (!usable) continue;
      const quality = Math.exp(
        -(((temperature - 17) / 17) ** 2) - (Math.log(rain / 1100) / 1.6) ** 2 - altitude / 2400,
      );
      grid[row * COLUMNS + col] = cells.length;
      cells.push({
        x: (col + 0.5) / COLUMNS,
        y: (row + 0.5) / ROWS,
        quality,
        altitude,
        rainfed: harvests / usable,
        landFraction: usable / samples,
        wild: terrain.food ? wild / usable : undefined,
        game: terrain.food?.game ? game / usable : undefined,
        fish: terrain.food ? fish / usable : undefined,
        temperature,
        rain,
        coast: false,
        lakeside: false,
        straits: [],
        neighbors: [],
      });
    }
  }
  for (const cell of cells) {
    const cx = cell.x * COLUMNS,
      cy = cell.y * ROWS;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if ((!dx && !dy) || cy + dy < 0 || cy + dy >= ROWS) continue;
        if (!eastWestPeriodic && (cx + dx < 0 || cx + dx >= COLUMNS)) continue;
        const other = grid[Math.floor(cy + dy) * COLUMNS + ((Math.floor(cx + dx) + COLUMNS) % COLUMNS)];
        // Check every intervening pixel on the journey, including across the map seam.
        const steps = Math.ceil(Math.max(width / COLUMNS, height / ROWS));
        let passable = true,
          waterSteps = 0,
          lakeSteps = 0;
        for (let k = 1; k <= steps; k++) {
          const i = index(cx + (dx * k) / steps, cy + (dy * k) / steps);
          if (ocean[i]) {
            cell.coast = true;
            waterSteps++;
          }
          if (lake[i]) {
            cell.lakeside = true;
            lakeSteps++;
          }
          if (ocean[i] || lake[i]) passable = false;
        }
        if (passable && other >= 0) cell.neighbors.push(other);
        // A coarse grid step is hundreds of kilometres. Measure just the
        // intervening sea on the finer mask, never leap across an ocean cell.
        const stepKm = ((2 * Math.PI * EARTH_KM) / COLUMNS) * (dx ? Math.sin(Math.PI * cell.y) : 1);
        if (other >= 0 && !lakeSteps && waterSteps && !(dx * dy) && (waterSteps * stepKm) / steps <= 60)
          cell.straits.push(other);
      }
    }
  }
  routes(cells, terrain, eastWestPeriodic);
  return cells;
}

function randomStream(seed: number) {
  let value = (seed ^ Math.floor(seed / 2 ** 32)) >>> 0;
  // Mix the counter before drawing. Adjacent centuries must not repeat shocks.
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let n = Math.imul(value ^ (value >>> 15), 1 | value);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

// Intelligence and the founder band occupy exactly the same habitat.
// Prefer productive, connected land but allow a species confined to an island.
export function emergence(cells: Habitat[], seed: number) {
  const random = randomStream(seed);
  let origin = -1,
    best = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const score =
      cell.quality *
      (cell.wild === undefined ? 1 : Math.min(1, cell.wild / 0.15)) *
      (cell.landFraction ?? 1) *
      (0.35 + 0.08 * cell.neighbors.length) *
      (0.65 + 0.35 * random());
    if (score > best) {
      origin = i;
      best = score;
    }
  }
  const learning = [0];
  if (origin >= 0) {
    const fit = Math.max(0.2, cells[origin].quality);
    while (learning.at(-1)! < 1)
      learning.push(Math.min(1, learning.at(-1)! + fit * (0.008 + 0.043 * random())));
  }
  return { origin, seed, learning };
}

export interface Culture {
  id: number;
  parent: number | null;
  year: number;
  region: number;
  founding: Float32Array;
  specialty: number;
}
export type Shock = 'drought' | 'cold' | 'illness' | 'prey';
export type EventKind =
  | Shock
  | 'migration'
  | 'canoe'
  | 'scarcity'
  | 'return'
  | 'crossing'
  | 'split'
  | 'lost'
  | 'learned'
  | 'contact'
  | 'origin'
  | 'extinct'
  | 'merge'
  | 'failed'
  | 'scout'
  | 'arrival'
  | 'management'
  | 'cultivation'
  | 'domestication'
  | 'farming'
  | 'adoption'
  | 'abandon';
export interface Memory {
  year: number;
  region: number;
  kind: EventKind;
  culture: number;
  skill?: number;
  from?: number;
  migrants?: number;
  into?: number;
  origin?: number; // index in Frame.origins
  route?: Route;
  sent?: number;
  returned?: number;
  deaths?: number;
  stops?: number;
  reason?: Journey['reason'];
  expedition?: boolean;
  founded?: boolean;
}
/** Local community of residential camps. Journey parties carry real headcounts. */
export interface Band {
  people: number;
  skills: Float32Array;
  culture: number;
  minority: number;
  share: number;
  /** Accumulated divergence from the largest connected component. */
  isolated: number;
  /** Sustained exposure to another tradition through intermarriage. */
  remote?: number;
  partner?: number;
  traits?: number[];
  farm?: Farm;
  mastered?: number;
}
export interface Contact {
  from: number;
  to: number;
  strength: number;
  migrants: number;
}
export interface Options {
  agriculture?: boolean;
  exploration?: number;
  exchange?: number;
  experimentation?: number;
  // Perturb random draws independently of the homeland and climatic forcing.
  trial?: number;
}
export interface Frame {
  contacts: Contact[];
  stocks: Map<number, Stocks>;
  origins: { region: number; year: number; culture: number }[];
  // Cumulative net natural changes, with losses in transit and below viability separate.
  ledger: {
    initial: number;
    gains: number;
    declines: number;
    sent: number;
    arrived: number;
    returned: number;
    deaths: number;
    collapse: number;
  };
  year: number;
  bands: Map<number, Band>;
  cultures: Culture[];
  events: Memory[];
  // Last occupation makes abandoned places inspectable and distinguishes resettlement.
  lastLoss: Map<number, Memory>;
}
export function culture(
  id: number,
  parent: number | null,
  year: number,
  region: number,
  founding: Float32Array,
  ancestor?: Culture,
): Culture {
  // Weight the skills this group developed since its parent culture formed.
  // A small group can remain a branch of the same craft tradition.
  let specialty = 0,
    score = 0;
  for (let i = 0; i < founding.length; i++) {
    const increase = Math.max(0, founding[i] - (ancestor?.founding[i] ?? 0));
    const v = founding[i] * 0.45 + increase * 0.55;
    if (v > score) {
      score = v;
      specialty = i;
    }
  }
  return { id, parent, year, region, founding, specialty };
}
export function found(life: ReturnType<typeof emergence>): Frame {
  const frame: Frame = {
    contacts: [],
    stocks: new Map(),
    origins: [],
    ledger: {
      initial: life.origin < 0 ? 0 : 120,
      gains: 0,
      declines: 0,
      sent: 0,
      arrived: 0,
      returned: 0,
      deaths: 0,
      collapse: 0,
    },
    year: 0,
    bands: new Map(),
    cultures: [],
    events: [],
    lastLoss: new Map(),
  };
  if (life.origin < 0) return frame;
  const skills = new Float32Array(SKILLS.length);
  skills.set([0.36, 0.22, 0.11]);
  frame.bands.set(life.origin, {
    people: frame.ledger.initial,
    mastered: 1,
    culture: 0,
    minority: 0,
    share: 0,
    isolated: 0,
    skills,
  });
  frame.cultures.push(culture(0, null, 0, life.origin, skills.slice()));
  frame.events.push({ year: 0, region: life.origin, culture: 0, kind: 'origin' });
  return frame;
}

interface Arrival {
  people: number;
  skills: Float32Array;
  groups: Map<number, number>;
  traits?: number[];
  teachers?: number;
}
// Accumulate knowledge and identities by headcount before any group learns.
// Keep the two largest traditions per region, with the smaller share measured
// against the full population. The remainder assimilates into the larger one.
function arrive(destinations: Map<number, Arrival>, region: number, b: Band, n: number) {
  if (n <= 0) return;
  let a = destinations.get(region);
  if (!a) {
    a = { people: 0, skills: new Float32Array(SKILLS.length), groups: new Map() };
    destinations.set(region, a);
  }
  a.people += n;
  if (b.traits) {
    a.traits ??= b.traits.map(() => 0);
    a.teachers = (a.teachers ?? 0) + n;
    for (let i = 0; i < b.traits.length; i++) a.traits[i] += b.traits[i] * n;
  }
  for (let i = 0; i < SKILLS.length; i++) a.skills[i] += b.skills[i] * n;
  a.groups.set(b.culture, (a.groups.get(b.culture) ?? 0) + n * (1 - b.share));
  if (b.share) a.groups.set(b.minority, (a.groups.get(b.minority) ?? 0) + n * b.share);
}

export function mixed(b: Band) {
  return b.share >= 0.1;
}
function combine(a: Arrival, previous?: Band): Band {
  let first = -1,
    second = -1,
    high = 0,
    low = 0;
  for (const [id, n] of a.groups) {
    if (n > high) {
      second = first;
      low = high;
      first = id;
      high = n;
    } else if (n > low) {
      second = id;
      low = n;
    }
  }
  for (let i = 0; i < SKILLS.length; i++) a.skills[i] /= a.people;
  // Ancestry persists in the lineage, while the distinct local practice of
  // a minority gradually blends into the majority without renewed contact.
  const share = (low / a.people) * 0.9;
  return {
    people: a.people,
    skills: a.skills,
    culture: first,
    minority: share > 0.005 ? second : first,
    share: share > 0.005 ? share : 0,
    isolated: previous?.culture === first ? previous.isolated : 0,
    traits: a.traits?.map((v) => v / a.teachers!),
    partner: previous?.culture === first ? previous.partner : undefined,
    remote: previous?.culture === first ? previous.remote : 0,
  };
}

// A tick closes its books before the next one starts. All decisions read the
// same pre-departure skills and stocks. Incoming groups cannot depart again.
export function century(cells: Habitat[], frame: Frame, seed: number, options: Options = {}) {
  frame.year += 100;
  const { year, bands, events, lastLoss, cultures, ledger } = frame;
  const tick = seed + year * 2654435761 + (options.trial ?? 0) * 1000003;
  const arrivals = new Map<number, Arrival>(),
    causes = new Map<number, Shock>();
  const moves: Contact[] = [];
  const active = new Map<number, number>();
  const incoming = new Map<number, number>();
  const stocks = new Map(frame.stocks);
  for (const [i, b] of bands) {
    active.set(b.culture, i);
    if (b.share) active.set(b.minority, i);
    const cell = cells[i];
    const random = randomStream(tick + 17 * i);
    const supply = foodSupply(cell, b.skills, year, seed, frame.stocks.get(i), b.farm);
    stocks.set(i, harvest(cell, b, supply, year, frame.stocks.get(i)));
    const { people, cause, crowding } = survival(cell, b, supply.total, random);
    if (cause) causes.set(i, cause);
    ledger.gains += Math.max(0, people - b.people);
    ledger.declines += Math.max(0, b.people - people);
    let remaining = people;
    const trip = journey(
      cells,
      i,
      { ...b, people },
      crowding,
      !!cause,
      (j) => {
        const local = bands.get(j);
        return (
          foodSupply(cells[j], local?.skills ?? b.skills, year, seed, frame.stocks.get(j), local?.farm)
            .total -
          (local?.people ?? 0) -
          (incoming.get(j) ?? 0)
        );
      },
      random,
      options.exploration ?? 1,
    );
    if (trip) {
      const { sent, arrived, returned, deaths, route, expedition, stops, reason } = trip;
      if (sent > people || sent !== arrived + returned + deaths || Math.min(arrived, returned, deaths) < 0)
        throw new Error('Unbalanced journey');
      ledger.sent += sent;
      ledger.arrived += arrived;
      ledger.returned += returned;
      ledger.deaths += deaths;
      remaining -= sent - returned;
      const j = route.to;
      const founded = arrived >= MIN_BAND && !bands.has(j) && !incoming.has(j);
      if (arrived) {
        incoming.set(j, (incoming.get(j) ?? 0) + arrived);
        arrive(arrivals, j, b, arrived);
        moves.push({ from: i, to: j, migrants: arrived, strength: 1 });
      }
      const kind = !arrived
        ? reason === 'scout'
          ? 'scout'
          : 'failed'
        : route.sea
          ? 'crossing'
          : !founded
            ? 'arrival'
            : lastLoss.has(j)
              ? 'return'
              : 'migration';
      events.push({
        kind,
        year,
        region: j,
        from: i,
        culture: b.culture,
        migrants: arrived,
        sent,
        returned,
        deaths,
        route,
        expedition,
        stops,
        reason,
        founded,
      });
    }
    arrive(arrivals, i, b, remaining);
  }
  frame.stocks = stocks;
  const next = new Map<number, Band>();
  for (const [i, old] of bands) {
    if ((arrivals.get(i)?.people ?? 0) >= MIN_BAND) continue;
    const loss = { year, region: i, kind: causes.get(i) ?? ('scarcity' as const), culture: old.culture };
    lastLoss.set(i, loss);
    events.push(loss);
  }
  for (const [i, a] of arrivals) {
    if (a.people < MIN_BAND) {
      ledger.collapse += a.people;
      continue;
    }
    const old = bands.get(i),
      b = combine(a, old);
    const random = randomStream(tick + 17 * i + 1);
    practice(cells[i], b.skills, b.people, b.share * 2, cultures[b.culture].specialty, random);
    next.set(i, b);
  }
  frame.bands = next;
  evolveCultures(cells, frame, moves, randomStream(tick + 2), options.exchange ?? 1);
  for (const [i, b] of next) {
    const old = bands.get(i);
    const log = (kind: EventKind, skill?: number) =>
      events.push({ year, region: i, kind, culture: b.culture, skill });
    if (mixed(b) && (!old || !mixed(old))) log('contact');
    if (canoeFishing(cells[i], b.skills) && (!old || !canoeFishing(cells[i], old.skills)))
      log('canoe', skill.watercraft);
    b.mastered = old?.mastered ?? 0;
    for (let k = 0; k < SKILLS.length; k++) {
      const mask = 1 << k;
      if (b.mastered & mask && !b.skills[k]) {
        log('lost', k);
        b.mastered &= ~mask;
      } else if (!(b.mastered & mask) && b.skills[k] >= PREREQUISITE) {
        if (old && k !== skill.watercraft) log('learned', k);
        b.mastered |= mask;
      }
    }
  }
  if (options.agriculture !== false)
    cultivate(cells, frame, bands, moves, randomStream(tick + 3), options.experimentation ?? 1);
  for (const b of next.values()) {
    active.delete(b.culture);
    if (b.share) active.delete(b.minority);
  }
  if (active.size) {
    for (let k = events.length - 1; k >= 0 && events[k].year === year; k--)
      if (events[k].kind === 'merge') active.delete(events[k].culture);
    for (const [culture, region] of active) events.push({ kind: 'extinct', year, region, culture });
  }
}

export function stoneAge(cells: Habitat[], life: ReturnType<typeof emergence>, options: Options = {}) {
  const cache = [found(life)];
  return (millennium: number) => {
    if (!Number.isInteger(millennium) || millennium < 0 || millennium > MILLENNIA)
      throw new RangeError('Invalid millennium');
    while (cache.length <= millennium) {
      const prev = cache.at(-1)!;
      const value: Frame = {
        ...prev,
        cultures: prev.cultures.slice(),
        ledger: { ...prev.ledger },
        origins: prev.origins.slice(),
        lastLoss: new Map(prev.lastLoss),
        events: [],
      };
      for (let i = 0; i < 10; i++) century(cells, value, life.seed, options);
      cache.push(value);
    }
    return cache[millennium];
  };
}

export function describe(frame: Frame) {
  let people = 0,
    shared = 0;
  const census = new Map<number, number>();
  const skills = SKILLS.map(() => 0);
  for (const b of frame.bands.values()) {
    people += b.people;
    if (mixed(b)) shared++;
    census.set(b.culture, (census.get(b.culture) ?? 0) + b.people * (1 - b.share));
    if (b.share) census.set(b.minority, (census.get(b.minority) ?? 0) + b.people * b.share);
    for (let j = 0; j < skills.length; j++) skills[j] += b.people * b.skills[j];
  }
  return {
    people,
    shared,
    occupied: frame.bands.size,
    census,
    skills: skills.map((n) => (people ? n / people : 0)),
  };
}
