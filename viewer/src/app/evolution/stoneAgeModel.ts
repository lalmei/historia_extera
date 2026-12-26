import { journey, type Journey } from './stoneMigration.ts';
import { evolveCultures } from './stoneCulture.ts';
import { foodSupply, survival, harvest, type Stocks } from './stoneEcology.ts';
import { CHARACTER, firstCharacter, founders, neutral, shape } from './stoneCharacter.ts';
import { climate, glacialDepth, glaciations } from './stoneClimate.ts';
import { cultivate, type Farm } from './stoneAgriculture.ts';
export { foodSupply, foodPotential } from './stoneEcology.ts';
import { routes, type Route } from './stoneRoutes.ts';
import { breadth, canoeFishing, focus, SKILLS, index as skill, practice, PREREQUISITE } from './stoneSkills.ts';
import { attention, countryOf, customsOf, leading, selfName, type Country, type Customs } from './traditions.ts';
import type { Gathering, Monument } from './stoneGatherings.ts';
import type { PlanetTerrain } from './terrain.ts';

// One sample per cell of an equirectangular grid. The coast and travel paths
// still use the finer source masks, so an arid neighbor isn't open water.
export const COLUMNS = 128;
export const ROWS = 64;
export const MILLENNIA = 100;
export const MIN_BAND = 15;
const EARTH_KM = 6371;
export function distanceKm(a: { x: number; y: number }, b: { x: number; y: number }) {
  const north = Math.PI * (0.5 - a.y),
    other = Math.PI * (0.5 - b.y);
  const cosine =
    Math.sin(north) * Math.sin(other) + Math.cos(north) * Math.cos(other) * Math.cos(2 * Math.PI * (a.x - b.x));
  return EARTH_KM * Math.acos(Math.max(-1, Math.min(1, cosine)));
}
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
  /** People/km² that crops by rain, crops on flooded plains and herds would feed at their best. */
  farming?: { rain: number; flood: number; herd: number };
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
      const farming = { rain: 0, flood: 0, herd: 0 };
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
          if (terrain.farming) {
            farming.rain += terrain.farming.rain[j];
            farming.flood += terrain.farming.flood[j];
            farming.herd += terrain.farming.herd[j];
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
        farming: terrain.farming && {
          rain: farming.rain / usable,
          flood: farming.flood / usable,
          herd: farming.herd / usable,
        },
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

export function randomStream(seed: number) {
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
/** `within` keeps the cradle to part of the planet, without changing what is drawn for the rest. */
export function emergence(cells: Habitat[], seed: number, within: (cell: Habitat) => boolean = () => true): Emergence {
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
    if (score > best && within(cell)) {
      origin = i;
      best = score;
    }
  }
  return startAt(cells, seed, origin < 0 ? [] : [origin]);
}

export interface Emergence {
  origin: number;
  /** Homelands besides the first, each with a founder band and a tradition of its own. */
  others?: number[];
  seed: number;
  learning: number[];
}
/** The first people in regions already chosen. The first of them sets the pace of learning. */
export function startAt(cells: Habitat[], seed: number, [origin = -1, ...others]: number[]): Emergence {
  const learning = [0];
  if (origin >= 0) {
    const random = randomStream(seed);
    // The draws that weighed the habitats come first, so a homeland learns alike however it was chosen.
    for (let i = 0; i < cells.length; i++) random();
    const fit = Math.max(0.2, cells[origin].quality);
    while (learning.at(-1)! < 1)
      learning.push(Math.min(1, learning.at(-1)! + fit * (0.008 + 0.043 * random())));
  }
  return { origin, seed, learning, ...(others.length && { others }) };
}
export const homelands = (life: Emergence) => (life.origin < 0 ? [] : [life.origin, ...(life.others ?? [])]);
const FOUNDERS = 120;

export interface Culture {
  id: number;
  parent: number | null;
  year: number;
  region: number;
  founding: Float32Array;
  specialty: number;
  /** Where it first stood apart, what it lived by and how it did things. Absent from older censuses. */
  /** What its people call themselves, and the sounds they have for it. */
  name?: string;
  sounds?: string;
  country?: Country;
  emphasis?: number;
  customs?: Customs;
  /** What the people was like when it formed. Its communities drift around this. */
  character: number[];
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
  | 'custom'
  | 'gathering'
  | 'monument'
  | 'failed'
  | 'scout'
  | 'arrival'
  | 'management'
  | 'cultivation'
  | 'domestication'
  | 'farming'
  | 'adoption'
  | 'abandon'
  | 'raid'
  | 'moved'
  | 'ice';
/** The strongest reason a party had to leave. */
export type Motive = 'explore' | 'disaster' | 'climate' | 'depletion' | 'growth';
export interface Memory {
  year: number;
  region: number;
  kind: EventKind;
  culture: number;
  skill?: number;
  from?: number;
  migrants?: number;
  into?: number;
  custom?: Customs[keyof Customs];
  origin?: number; // index in Frame.origins
  route?: Route;
  sent?: number;
  returned?: number;
  deaths?: number;
  stops?: number;
  reason?: Journey['reason'];
  expedition?: boolean;
  founded?: boolean;
  why?: Motive;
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
  character: number[];
  farm?: Farm;
  /** Share of attention per skill last century. Absent when nothing limits it. */
  focus?: number[];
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
  /** Whether bands come together for a season. */
  gatherings?: boolean;
  // Perturb random draws independently of the homeland and climatic forcing.
  trial?: number;
  /** What a later age feeds beyond gathering in a region, in people. */
  grown?: (region: number) => number;
  /** Depth of the ice ages. Zero keeps the climate of the planet's own rasters. */
  iceAges?: number;
  /** False leaves plants, game and fish untouched by use. */
  depletion?: boolean;
  /** False makes every people neutral, for comparison. */
  character?: boolean;
  /** False lets every community master everything at once. */
  focus?: boolean;
  /** Speed of learning and discovery. */
  pace?: number;
}
export interface Frame {
  contacts: Contact[];
  stocks: Map<number, Stocks>;
  gatherings?: Gathering[];
  monuments?: Monument[];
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
  /** Glacial depth of the moment, from zero to one. */
  cold: number;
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
  character = ancestor?.character ?? neutral(),
  home?: Habitat,
  traits?: readonly number[],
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
  if (!home) return { id, parent, year, region, founding, specialty, character };
  return {
    id, parent, year, region, founding, specialty, character,
    ...selfName(id, year, region, ancestor?.sounds),
    country: countryOf(home),
    emphasis: traits ? leading(traits) : 0,
    customs: customsOf(home, founding, id, year, region, ancestor?.customs),
  };
}
export function found(life: Emergence, cells: Habitat[] = [], options: Options = {}): Frame {
  const homes = homelands(life);
  const frame: Frame = {
    contacts: [],
    stocks: new Map(),
    origins: [],
    ledger: {
      initial: homes.length * FOUNDERS,
      gains: 0,
      declines: 0,
      sent: 0,
      arrived: 0,
      returned: 0,
      deaths: 0,
      collapse: 0,
    },
    year: 0,
    cold: 0,
    bands: new Map(),
    cultures: [],
    events: [],
    lastLoss: new Map(),
  };
  homes.forEach((region, id) => {
    const skills = new Float32Array(SKILLS.length);
    skills.set([0.36, 0.22, 0.11]);
    // Peoples born apart are not alike. The first keeps the character it has when it is alone.
    const character = options.character === false ? neutral() : firstCharacter(life.seed + id * 7919);
    frame.bands.set(region, {
      character,
      people: FOUNDERS,
      mastered: 1,
      culture: id,
      minority: id,
      share: 0,
      isolated: 0,
      skills,
    });
    frame.cultures.push(culture(id, null, 0, region, skills.slice(), undefined, character, cells[region]));
    frame.events.push({ year: 0, region, culture: id, kind: 'origin' });
  });
  return frame;
}

export interface Arrival {
  people: number;
  skills: Float32Array;
  groups: Map<number, number>;
  character: number[];
  traits?: number[];
  teachers?: number;
}
// Accumulate knowledge and identities by headcount before any group learns.
// Keep the two largest traditions per region, with the smaller share measured
// against the full population. The remainder assimilates into the larger one.
export function arrive(destinations: Map<number, Arrival>, region: number, b: Band, n: number) {
  if (n <= 0) return;
  let a = destinations.get(region);
  if (!a) {
    a = { people: 0, skills: new Float32Array(SKILLS.length), groups: new Map(), character: CHARACTER.map(() => 0) };
    destinations.set(region, a);
  }
  a.people += n;
  if (b.traits) {
    a.traits ??= b.traits.map(() => 0);
    a.teachers = (a.teachers ?? 0) + n;
    for (let i = 0; i < b.traits.length; i++) a.traits[i] += b.traits[i] * n;
  }
  for (let i = 0; i < SKILLS.length; i++) a.skills[i] += b.skills[i] * n;
  for (let i = 0; i < CHARACTER.length; i++) a.character[i] += b.character[i] * n;
  a.groups.set(b.culture, (a.groups.get(b.culture) ?? 0) + n * (1 - b.share));
  if (b.share) a.groups.set(b.minority, (a.groups.get(b.minority) ?? 0) + n * b.share);
}

// Residents killed in a raid come evenly from everyone who would have stayed.
function lose(a: Arrival, n: number) {
  const kept = (a.people - n) / a.people;
  a.people -= n;
  for (let i = 0; i < SKILLS.length; i++) a.skills[i] *= kept;
  a.character = a.character.map((v) => v * kept);
  a.traits = a.traits?.map((v) => v * kept);
  if (a.teachers) a.teachers *= kept;
  for (const [id, size] of a.groups) a.groups.set(id, size * kept);
}

export function mixed(b: Band) {
  return b.share >= 0.1;
}
export function combine(a: Arrival, previous?: Band): Band {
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
    character: a.character.map((v) => v / a.people),
    traits: a.traits?.map((v) => v / a.teachers!),
    partner: previous?.culture === first ? previous.partner : undefined,
    remote: previous?.culture === first ? previous.remote : 0,
  };
}

// A tick closes its books before the next one starts. All decisions read the
// same pre-departure skills and stocks. Incoming groups cannot depart again.
export function century(land: Habitat[], frame: Frame, seed: number, options: Options = {}) {
  frame.year += 100;
  frame.cold = (options.iceAges ?? 1) * glacialDepth(glaciations(seed), frame.year);
  const cells = climate(land, frame.cold);
  const { year, bands, events, lastLoss, cultures, ledger } = frame;
  const tick = seed + year * 2654435761 + (options.trial ?? 0) * 1000003;
  const arrivals = new Map<number, Arrival>(),
    causes = new Map<number, Shock>();
  const moves: Contact[] = [];
  const active = new Map<number, number>();
  const incoming = new Map<number, number>();
  const raids: { region: number; dead: number }[] = [];
  const departed = new Set<number>();
  const hungry = new Set<number>();
  const stocks = new Map(frame.stocks);
  for (const [i, b] of bands) {
    active.set(b.culture, i);
    if (b.share) active.set(b.minority, i);
    const cell = cells[i];
    const random = randomStream(tick + 17 * i);
    const supply = foodSupply(cell, b.skills, year, seed, frame.stocks.get(i), b.farm);
    // Those whom fields and herds feed leave the wild alone.
    const total = supply.total + (options.grown?.(i) ?? 0);
    if (options.depletion !== false)
      stocks.set(i, harvest(cell, b, { ...supply, total }, year, frame.stocks.get(i)));
    const { people, cause, crowding } = survival(cell, b, total, random);
    if (cause) causes.set(i, cause);
    if (crowding > 1.1) hungry.add(i);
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
      (j) => {
        const local = bands.get(j);
        if (!local || local.culture === b.culture) return;
        return { people: local.people, aggression: local.character[0] };
      },
    );
    // Compare the food here with what an unspoiled region would offer today,
    // and what it would offer in a warm period. The larger loss is the reason.
    const motive = (): Motive => {
      if (trip!.expedition) return 'explore';
      if (cause) return 'disaster';
      if (crowding < 0.9) return 'growth';
      const fresh = foodSupply(cell, b.skills, year, seed, undefined, b.farm).total;
      const warm = foodSupply(land[i], b.skills, year, seed, undefined, b.farm).total;
      const use = Math.log(fresh / Math.max(1, supply.total)),
        weather = Math.log(warm / Math.max(1, fresh));
      if (Math.max(use, weather) < 0.15) return 'growth';
      return weather > use ? 'climate' : 'depletion';
    };
    if (trip) {
      const { sent, arrived, returned, deaths, route, expedition, stops, reason } = trip;
      if (sent > people || sent !== arrived + returned + deaths || Math.min(arrived, returned, deaths) < 0)
        throw new Error('Unbalanced journey');
      ledger.sent += sent;
      ledger.arrived += arrived;
      ledger.returned += returned;
      ledger.deaths += deaths;
      remaining -= sent - returned;
      if (!remaining) departed.add(i);
      const j = route.to;
      const founded = arrived >= MIN_BAND && !bands.has(j) && !incoming.has(j);
      if (arrived) {
        incoming.set(j, (incoming.get(j) ?? 0) + arrived);
        arrive(arrivals, j, b, arrived);
        if (trip.casualties) raids.push({ region: j, dead: trip.casualties });
        moves.push({ from: i, to: j, migrants: arrived, strength: 1 });
      }
      const kind = !arrived
        ? reason === 'scout'
          ? 'scout'
          : 'failed'
        : trip.casualties !== undefined
          ? 'raid'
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
        why: motive(),
      });
    }
    arrive(arrivals, i, b, remaining);
  }
  frame.stocks = stocks;
  for (const { region, dead } of raids) {
    const a = arrivals.get(region)!,
      n = Math.min(dead, a.people);
    ledger.declines += n;
    if (n) lose(a, n);
  }
  const next = new Map<number, Band>();
  for (const [i, old] of bands) {
    if ((arrivals.get(i)?.people ?? 0) >= MIN_BAND) continue;
    const frozen = cells[i].temperature < -6;
    const kind = departed.has(i) ? 'moved' : (causes.get(i) ?? (frozen ? 'ice' : 'scarcity'));
    const loss: Memory = { year, region: i, kind, culture: old.culture };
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
    const { specialty } = cultures[b.culture];
    if (options.focus !== false)
      b.focus = focus(cells[i], b.skills, breadth(b.people, old?.farm), specialty, stocks.get(i), old?.farm, b.character);
    practice(
      cells[i], b.skills, b.people, b.share * 2, specialty, random, b.character, options.pace ?? 1, b.focus, old?.farm,
      (k) => attention(b.traits, k),
    );
    next.set(i, b);
  }
  frame.bands = next;
  evolveCultures(
    cells, frame, moves, randomStream(tick + 2), options.exchange ?? 1, options.character !== false,
    options.gatherings !== false,
  );
  if (options.character !== false) {
    const visited = new Set(frame.contacts.flatMap((e) => [e.from, e.to]));
    const random = randomStream(tick + 4);
    for (const [i, b] of next) {
      if (!bands.has(i)) b.character = founders(b.character, random);
      const lived = {
        hungry: hungry.has(i),
        depleted: (stocks.get(i)?.game ?? 1) < 0.25,
        disaster: causes.has(i),
        visited: visited.has(i),
      };
      b.character = shape(b.character, cultures[b.culture].character, lived, random);
    }
  }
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

export function stoneAge(cells: Habitat[], life: Emergence, options: Options = {}) {
  const cache = [found(life, cells, options)];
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
