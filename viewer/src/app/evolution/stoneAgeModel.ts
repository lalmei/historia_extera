import type { PlanetTerrain } from './terrain.ts';

// One sample per cell of an equirectangular grid. The coast and travel paths
// still use the finer source masks, so an arid neighbor isn't open water.
export const COLUMNS = 128;
export const ROWS = 64;
export const MILLENNIA = 100;
export const TRADITIONS = 5;
export const SKILLS = ['foraging', 'toolmaking', 'watercraft'] as const;

export interface Habitat {
  x: number;
  y: number;
  quality: number;
  temperature: number;
  rain: number;
  coast: boolean;
  neighbors: number[];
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
        const other = grid[Math.floor(cy + dy) * COLUMNS + ((Math.floor(cx + dx) + COLUMNS) % COLUMNS)];
        // Check every intervening pixel on the journey, including across the map seam.
        const steps = Math.ceil(Math.max(width / COLUMNS, height / ROWS));
        let passable = true;
        for (let k = 1; k <= steps; k++) {
          const i = index(cx + (dx * k) / steps, cy + (dy * k) / steps);
          if (ocean[i]) cell.coast = true;
          if (ocean[i] || lake[i]) passable = false;
        }
        if (passable && other >= 0 && (eastWestPeriodic || (cx + dx >= 0 && cx + dx < COLUMNS)))
          cell.neighbors.push(other);
      }
    }
  }
  return cells;
}

/** A seeded game rule for learning, separate from calendar years and the ages of planets. */
export function emergence(cells: Habitat[], seed: number) {
  let rng = (seed ^ Math.floor(seed / 2 ** 32)) >>> 0;
  function random() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng / 2 ** 32;
  }
  const candidates = cells.flatMap((cell, index) =>
    cell.neighbors.length >= 4 && cell.quality > 0.43
      ? [{ index, fit: cell.quality * (0.75 + 0.25 * random()) }]
      : [],
  );
  const origins: typeof candidates = [];
  for (const candidate of candidates.sort((a, b) => b.fit - a.fit)) {
    const a = cells[candidate.index];
    const distant = origins.every(({ index }) => {
      const b = cells[index],
        delta = Math.abs(a.x - b.x);
      return Math.hypot(Math.min(delta, 1 - delta) * COLUMNS, (a.y - b.y) * ROWS) > 15;
    });
    if (distant) origins.push(candidate);
    if (origins.length === TRADITIONS) break;
  }
  const learning = [origins.map(() => 0)];
  // A positive minimum gain for each viable site guarantees termination.
  while (origins.length && !learning.at(-1)!.some((v) => v >= 1)) {
    const previous = learning.at(-1)!;
    learning.push(origins.map(({ fit }, i) => Math.min(1, previous[i] + fit * (0.008 + 0.043 * random()))));
  }
  return { origins: origins.map((o) => o.index), learning };
}

// Every row contains population, five tradition shares and three skill levels.
// Keep the arrays contiguous for time scrubbing and up to 1,000 migration passes.
export const FIRST_SKILL = 1 + TRADITIONS;
export const STRIDE = FIRST_SKILL + SKILLS.length;

function found(size: number, life: ReturnType<typeof emergence>) {
  const start = new Float64Array(size * STRIDE);
  life.origins.forEach((index, k) => {
    const offset = index * STRIDE,
      progress = life.learning.at(-1)![k];
    start[offset] = Math.round(350 + 1000 * progress);
    start[offset + 1 + k] = 1;
    start[offset + FIRST_SKILL] = 0.07 + 0.18 * progress;
    start[offset + FIRST_SKILL + 1] = 0.07 + 0.18 * (k % 2);
    start[offset + FIRST_SKILL + 2] = 0.06 + 0.16 * Number(k === 2);
  });
  return start;
}

export function century(cells: Habitat[], current: Float64Array, next: Float64Array) {
  next.fill(0);
  function move(from: number, to: number, migrants: number) {
    next[to] += migrants;
    for (let k = 1; k < STRIDE; k++) next[to + k] += current[from + k] * migrants;
  }

  // Growth is limited by local food, skills and the cell's area on the sphere.
  // All moves use the same source snapshot, independent of traversal order.
  for (let i = 0; i < cells.length; i++) {
    const a = i * STRIDE,
      n = current[a],
      cell = cells[i];
    if (n < 1) continue;
    const foraging = current[a + FIRST_SKILL],
      tools = current[a + FIRST_SKILL + 1],
      boats = current[a + FIRST_SKILL + 2];
    const capacity =
      (200 + 4300 * cell.quality) *
      (0.55 + 0.75 * foraging + 0.38 * tools + 0.26 * boats) *
      Math.sin(cell.y * Math.PI);
    const grown = n * Math.exp(0.14 * Math.max(-3, 1 - n / capacity));
    const rate = Math.min(0.26, 0.085 + (0.09 * n) / capacity + 0.026 * boats);
    let moved = 0;
    if (n > 55) {
      for (const j of cell.neighbors) {
        const q = cells[j].quality,
          b = j * STRIDE;
        const travelers = (grown * rate * (0.3 + q) * (0.3 + 0.7 / (1 + current[b] / (200 + 4200 * q)))) / 8;
        if (current[b] < 1 && travelers < 1.2) continue;
        move(a, b, travelers);
        moved += travelers;
      }
    }
    move(a, a, grown - moved);
  }

  for (let i = 0; i < cells.length; i++) {
    const a = i * STRIDE,
      n = next[a],
      cell = cells[i];
    if (n < 1) {
      next.fill(0, a, a + STRIDE);
      continue;
    }
    // Knowledge travels with people. After averaging, practice and contact
    // teach a fraction of what remains to learn. Diversity is the probability
    // that two independently sampled traditions differ.
    for (let k = 1; k < STRIDE; k++) next[a + k] /= n;
    let diversity = 1;
    for (let k = 1; k <= TRADITIONS; k++) diversity -= next[a + k] ** 2;
    const size = Math.min(1, n / 350);
    for (let k = 0; k < SKILLS.length; k++) {
      const opportunity =
        k === 0
          ? cell.quality
          : k === 1
            ? 0.33 + Math.abs(cell.temperature - 16) / 28
            : cell.coast
              ? 1
              : 0.13;
      const slot = a + FIRST_SKILL + k;
      next[slot] = Math.min(
        1,
        next[slot] + (1 - next[slot]) * (0.001 + 0.009 * opportunity + 0.026 * diversity) * size,
      );
    }
  }
}

export function stoneAge(cells: Habitat[], life: ReturnType<typeof emergence>) {
  const cache = [found(cells.length, life)];
  const scratch = new Float64Array(cache[0].length);
  return (millennium: number) => {
    if (!Number.isInteger(millennium) || millennium < 0 || millennium > MILLENNIA)
      throw new RangeError('Invalid millennium');
    while (cache.length <= millennium) {
      const value = cache.at(-1)!.slice();
      for (let i = 0; i < 5; i++) {
        century(cells, value, scratch);
        century(cells, scratch, value);
      }
      cache.push(value);
    }
    return cache[millennium];
  };
}

export function mixed(state: Float64Array, offset: number) {
  let count = 0;
  for (let k = 1; k <= TRADITIONS; k++) if (state[offset + k] >= 0.1) count++;
  return count >= 2;
}

export function describe(state: Float64Array) {
  let people = 0,
    shared = 0,
    occupied = 0;
  const skills = SKILLS.map(() => 0);
  for (let a = 0; a < state.length; a += STRIDE) {
    const n = state[a];
    if (n < 1) continue;
    people += n;
    occupied++;
    if (mixed(state, a)) shared++;
    for (let k = 0; k < skills.length; k++) skills[k] += n * state[a + FIRST_SKILL + k];
  }
  return { people, shared, occupied, skills: skills.map((x) => (people ? x / people : 0)) };
}
