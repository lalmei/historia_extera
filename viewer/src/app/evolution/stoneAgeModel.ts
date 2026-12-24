import { SKILLS, index as skill, practice, PREREQUISITE } from './stoneSkills.ts';
import type { PlanetTerrain } from './terrain.ts';

// One sample per cell of an equirectangular grid. The coast and travel paths
// still use the finer source masks, so an arid neighbor isn't open water.
export const COLUMNS = 128;
export const ROWS = 64;
export const MILLENNIA = 100;
export const MIN_BAND = 15;
export const ISOLATION = 4;

export interface Habitat {
  x: number;
  y: number;
  quality: number;
  temperature: number;
  rain: number;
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
      const quality = Math.exp(
        -(((temperature - 17) / 17) ** 2) - (Math.log(rain / 1100) / 1.6) ** 2 - altitude / 2400,
      );
      grid[row * COLUMNS + col] = cells.length;
      cells.push({
        x: (col + 0.5) / COLUMNS,
        y: (row + 0.5) / ROWS,
        quality,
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
        let passable = true;
        for (let k = 1; k <= steps; k++) {
          const i = index(cx + (dx * k) / steps, cy + (dy * k) / steps);
          if (ocean[i]) cell.coast = true;
          if (lake[i]) cell.lakeside = true;
          if (ocean[i] || lake[i]) passable = false;
        }
        if (passable && other >= 0) cell.neighbors.push(other);
        // Only a single intervening sea cell, along a cardinal direction.
        const tx = cx + 2 * dx,
          ty = cy + 2 * dy;
        if (
          dx * dy ||
          ty < 0 ||
          ty >= ROWS ||
          (!eastWestPeriodic && (tx < 0 || tx >= COLUMNS)) ||
          !ocean[index(cx + dx, cy + dy)]
        )
          continue;
        const shore = grid[Math.floor(ty) * COLUMNS + ((Math.floor(tx) + COLUMNS) % COLUMNS)];
        if (shore >= 0) cell.straits.push(shore);
      }
    }
  }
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
    const score = cell.quality * (0.35 + 0.08 * cell.neighbors.length) * (0.65 + 0.35 * random());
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
  Shock | 'scarcity' | 'return' | 'crossing' | 'split' | 'lost' | 'learned' | 'contact' | 'origin';
export interface Memory {
  year: number;
  region: number;
  kind: EventKind;
  culture: number;
  skill?: number;
}
export interface Band {
  people: number;
  skills: Float32Array;
  culture: number;
  minority: number;
  share: number;
  isolated: number;
  mastered?: number;
}
export interface Frame {
  year: number;
  bands: Map<number, Band>;
  cultures: Culture[];
  events: Memory[];
  // Last occupation makes abandoned places inspectable and distinguishes resettlement.
  lastLoss: Map<number, Memory>;
}
function culture(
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
  const frame: Frame = { year: 0, bands: new Map(), cultures: [], events: [], lastLoss: new Map() };
  if (life.origin < 0) return frame;
  const skills = new Float32Array(SKILLS.length);
  skills.set([0.36, 0.22, 0.11]);
  frame.bands.set(life.origin, {
    people: 120,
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

export function capacity(c: Habitat, s: Float32Array) {
  const food =
    34 +
    155 * c.quality * (0.55 + 0.6 * s[skill.foraging]) +
    55 * s[skill.hunting] * (1 - 0.5 * c.quality) +
    22 * s[skill.toolmaking] +
    (c.coast || c.lakeside ? 48 * s[skill.fishing] + 29 * s[skill.nets] + 15 * s[skill.watercraft] : 0);
  const exposure = c.temperature < 8 ? 0.62 + 0.28 * s[skill.sewing] + 0.1 * s[skill.shelter] : 1;
  return food * Math.sin(c.y * Math.PI) * exposure;
}

// Lean periods move across the landscape, with additional local shocks.
// The constants are gameplay parameters, not estimates of real demographic rates.
function survival(c: Habitat, b: Band, year: number, seed: number, random: () => number) {
  const s = b.skills;
  const climate = Math.sin(year / 2350 + c.y * 9 + (seed % 67)) * Math.cos(2 * Math.PI * c.x + year / 5300);
  const room = capacity(c, s) * (0.87 + 0.36 * climate);
  const crowding = b.people / room;
  const change = 0.19 * (1 - Math.min(4, crowding)) + 0.22 * (random() - 0.5) - (b.people < 24 ? 0.064 : 0);
  let people = b.people * Math.exp(change);
  let cause: Shock | undefined;
  const risk = random();
  let protection = 0;
  if (risk < 0.014 * Math.min(2, 1000 / c.rain)) {
    cause = 'drought';
    protection = 0.3 * s[skill.preservation] + 0.23 * (c.coast || c.lakeside ? s[skill.fishing] : 0);
  } else if (risk > 0.98 && c.temperature < 13) {
    cause = 'cold';
    protection = 0.2 * s[skill.shelter] + 0.19 * s[skill.fire] + 0.17 * s[skill.sewing];
  } else if (risk > 0.48 && risk < 0.48 + 0.012 * Math.min(2, crowding)) {
    cause = 'illness';
    protection = 0.4 * s[skill.herbalism];
  } else if (risk > 0.19 && risk < 0.204) {
    cause = 'prey';
    protection = 0.3 * s[skill.preservation] + 0.23 * s[skill.foraging];
  }
  if (cause) people *= 1 - (0.45 + 0.55 * random()) * (1 - protection);
  return { people: Math.round(people), cause, crowding };
}

interface Arrival {
  people: number;
  skills: Float32Array;
  groups: Map<number, number>;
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
  const share = low / a.people;
  return {
    people: a.people,
    skills: a.skills,
    culture: first,
    minority: share > 0.005 ? second : first,
    share: share > 0.005 ? share : 0,
    isolated: previous?.culture === first ? previous.isolated : 0,
  };
}

// Connected occupied land transmits culture regardless of political identity.
// For each tradition, the largest surviving community continues its lineage.
// A smaller fragment must stay cut off for several consecutive centuries.
export function branchCultures(cells: Habitat[], frame: Frame) {
  const { bands, cultures, events, year } = frame;
  const seen = new Set<number>();
  const parts: { members: number[]; mass: number; parent: number }[] = [];
  const home = new Map<number, (typeof parts)[number]>();
  for (const i of bands.keys()) {
    if (seen.has(i)) continue;
    const queue = [i],
      byCulture = new Map<number, (typeof parts)[number]>();
    seen.add(i);
    for (let k = 0; k < queue.length; k++) {
      const region = queue[k],
        b = bands.get(region)!;
      let part = byCulture.get(b.culture);
      if (!part) {
        part = { members: [], mass: 0, parent: b.culture };
        parts.push(part);
        byCulture.set(b.culture, part);
      }
      part.members.push(region);
      part.mass += b.people;
      for (const j of cells[region].neighbors)
        if (!seen.has(j) && bands.has(j)) {
          seen.add(j);
          queue.push(j);
        }
    }
    for (const part of byCulture.values())
      if (part.mass > (home.get(part.parent)?.mass ?? 0)) home.set(part.parent, part);
  }
  for (const part of parts) {
    const { members, parent, mass } = part;
    let duration = 0;
    const detached = home.get(parent) !== part;
    for (const i of members) {
      const b = bands.get(i)!;
      b.isolated = detached ? b.isolated + 1 : 0;
      duration = Math.max(duration, b.isolated);
    }
    if (duration < ISOLATION) continue;
    const founding = new Float32Array(SKILLS.length);
    let region = members[0];
    for (const i of members) {
      const b = bands.get(i)!;
      if (b.people > bands.get(region)!.people) region = i;
      for (let j = 0; j < SKILLS.length; j++) founding[j] += (b.skills[j] * b.people) / mass;
      b.culture = cultures.length;
      b.isolated = 0;
    }
    const child = culture(cultures.length, parent, year, region, founding, cultures[parent]);
    cultures.push(child);
    events.push({ year, region, kind: 'split', culture: child.id, skill: child.specialty });
  }
}

// Advance a private working frame. Previously returned snapshots are read-only.
export function century(cells: Habitat[], frame: Frame, seed: number) {
  frame.year += 100;
  const year = frame.year;
  const random = randomStream(seed + year * 2654435761);
  const { bands, events, lastLoss, cultures } = frame;
  const arrivals = new Map<number, Arrival>(),
    causes = new Map<number, Shock>(),
    voyages = new Set<number>();
  for (const [i, b] of bands) {
    const cell = cells[i];
    const { people, cause, crowding } = survival(cell, b, year, seed, random);
    if (cause) causes.set(i, cause);
    let remaining = people;
    if (people >= MIN_BAND * 3) {
      const sea =
        b.skills[skill.navigation] >= PREREQUISITE &&
        b.skills[skill.watercraft] >= PREREQUISITE &&
        cell.straits.length > 0 &&
        random() < 0.04;
      const routes = sea ? cell.straits : cell.neighbors;
      if (routes.length && (sea || random() < 0.09 + 0.22 * crowding + 0.09 * b.skills[skill.tracking])) {
        const j = routes[Math.floor(random() * routes.length)];
        const target = bands.get(j);
        const count = target ? Math.round(people * 0.07) : Math.min(38, Math.floor(people * 0.35));
        if (target || random() < 0.2 + 0.8 * cells[j].quality) {
          arrive(arrivals, j, b, count);
          remaining -= count;
          if (sea && !target) voyages.add(j);
        }
      }
    }
    arrive(arrivals, i, b, remaining);
  }
  const next = new Map<number, Band>();
  for (const [i, old] of bands) {
    if ((arrivals.get(i)?.people ?? 0) >= MIN_BAND) continue;
    const loss = { year, region: i, kind: causes.get(i) ?? ('scarcity' as const), culture: old.culture };
    lastLoss.set(i, loss);
    events.push(loss);
  }
  for (const [i, a] of arrivals) {
    if (a.people < MIN_BAND) continue;
    const old = bands.get(i),
      b = combine(a, old);
    const log = (kind: EventKind, skill?: number) =>
      events.push({ year, region: i, kind, culture: b.culture, skill });
    if (voyages.has(i)) log('crossing');
    else if (!old && lastLoss.has(i)) log('return');
    if (mixed(b) && (!old || !mixed(old))) log('contact');
    practice(cells[i], b.skills, b.people, b.share * 2, cultures[b.culture].specialty);
    b.mastered = old?.mastered ?? 0;
    for (let k = 0; k < SKILLS.length; k++) {
      const mask = 1 << k;
      if (b.mastered & mask && !b.skills[k]) {
        log('lost', k);
        b.mastered &= ~mask;
      } else if (!(b.mastered & mask) && b.skills[k] >= PREREQUISITE) {
        if (old) log('learned', k);
        b.mastered |= mask;
      }
    }
    next.set(i, b);
  }
  frame.bands = next;
  branchCultures(cells, frame);
}

export function stoneAge(cells: Habitat[], life: ReturnType<typeof emergence>) {
  const cache = [found(life)];
  return (millennium: number) => {
    if (!Number.isInteger(millennium) || millennium < 0 || millennium > MILLENNIA)
      throw new RangeError('Invalid millennium');
    while (cache.length <= millennium) {
      const prev = cache.at(-1)!;
      const value: Frame = {
        ...prev,
        cultures: prev.cultures.slice(),
        lastLoss: new Map(prev.lastLoss),
        events: [],
      };
      for (let i = 0; i < 10; i++) century(cells, value, life.seed);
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
