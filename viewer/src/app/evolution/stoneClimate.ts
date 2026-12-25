import { randomStream, type Habitat } from './stoneAgeModel.ts';

export interface Glaciation {
  start: number;
  peak: number;
  end: number;
  depth: number;
}

// Three ice ages in 100,000 years, as on Earth since its last warm period.
// Ice builds slowly and melts fast. The last one always ends by year 95,000,
// because the planet's own rasters describe the climate history opens in.
export function glaciations(seed: number): Glaciation[] {
  const random = randomStream(seed ^ 0x1ce);
  return [26000, 54000, 82000].map((middle) => {
    const peak = middle + 8000 * (random() - 0.5);
    return {
      start: peak - 13000 - 5000 * random(),
      peak,
      end: peak + 4000 + 4000 * random(),
      depth: 0.55 + 0.45 * random(),
    };
  });
}

const smooth = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

/** Zero in a warm period like the present, one at a full glacial maximum. */
export function glacialDepth(ages: Glaciation[], year: number) {
  let depth = 0;
  for (const g of ages) {
    const phase =
      year < g.peak ? (year - g.start) / (g.peak - g.start) : (g.end - year) / (g.end - g.peak);
    depth = Math.max(depth, g.depth * smooth(phase));
  }
  return depth;
}

// Six degrees colder on average at full depth: three at the equator, twelve
// at the poles.
export const cooling = (y: number, depth: number) => depth * (3 + 9 * Math.cos(Math.PI * y) ** 2);

// Food people can gather falls away steeply below about 12 °C, and extreme
// heat costs a little of it too.
const warmth = (t: number) => Math.exp(-(Math.max(0, t - 24) ** 2) / 300) / (1 + Math.exp((9 - t) / 3.5));
// Ice and polar desert close in between −4 and −10 °C.
const open = (t: number) => Math.max(0, Math.min(1, (t + 10) / 6));

/** The same regions under the ice age of the moment. Routes and water stay as they are. */
export function climate(cells: Habitat[], depth: number): Habitat[] {
  if (!depth) return cells;
  return cells.map((c) => {
    const temperature = c.temperature - cooling(c.y, depth);
    const rain = c.rain * (1 - 0.3 * depth);
    const ice = open(temperature) / Math.max(0.01, open(c.temperature));
    // Hot lowlands gain from the cooling that ruins high latitudes.
    const growth = Math.min(1.4, warmth(temperature) / warmth(c.temperature)) * Math.sqrt(1 - 0.3 * depth);
    // Open steppe keeps its herds long after the plants people eat are gone.
    const steppe = temperature > -6 && temperature < 8 ? 1 + 0.35 * depth : 1;
    const game = c.game === undefined ? undefined : c.game * (0.25 + 0.75 * growth) * steppe * ice;
    const plants = c.wild === undefined ? undefined : Math.max(0, c.wild - (c.game ?? 0)) * growth * ice;
    return {
      ...c,
      temperature,
      rain,
      quality: c.quality * Math.min(1.4, growth) * ice,
      wild: plants === undefined ? undefined : plants + (game ?? 0),
      game,
      fish: c.fish === undefined ? undefined : c.fish * ice,
      // Cold, dry and unsettled seasons, with less carbon dioxide in the air.
      rainfed: c.rainfed === undefined ? undefined : c.rainfed * growth * ice * (1 - 0.55 * depth),
    };
  });
}
