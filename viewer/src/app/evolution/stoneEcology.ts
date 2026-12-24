import { areaKm2, camps, type Band, type Habitat, type Shock } from './stoneAgeModel.ts';
import { canoeFishing, hasFish, index as skill } from './stoneSkills.ts';
import { cropYield, type Farm } from './stoneAgriculture.ts';

// Fractions of the accessible resource base left after the last century of use.
// Stocks belong to the place, even when the last residents leave.
export interface Stocks {
  year: number;
  plants: number;
  game: number;
  fish: number;
}

const unit = (x: number) => Math.max(0, Math.min(1, x));

export function foodPotential(c: Habitat) {
  return { wild: c.wild ?? 0.26 * c.quality, fish: c.fish ?? (hasFish(c) ? 0.06 : 0) };
}

// Recover a fraction of the deficit each century, even across a long vacancy.
// This models the return of productive habitat, not individual animal lifespans.
function recover(c: Habitat, year: number, stocks?: Stocks) {
  if (!stocks) return { plants: 1, game: 1, fish: 1 };
  const elapsed = Math.max(0, year - stocks.year) / 100;
  const moisture = unit(c.rain / 1100);
  return {
    plants: 1 - (1 - stocks.plants) * (0.48 - 0.32 * moisture) ** elapsed,
    game: 1 - (1 - stocks.game) * (0.79 - 0.17 * moisture) ** elapsed,
    fish: 1 - (1 - stocks.fish) * (c.coast ? 0.35 : 0.55) ** elapsed,
  };
}

// Orogen estimates people/km². Split wild yield into plants and game without
// counting pasture twice. Older surfaces have only combined potential, so
// approximate a larger game share in cold or dry landscapes.
export function foodSupply(
  c: Habitat,
  s: Float32Array,
  year: number,
  seed: number,
  stocks?: Stocks,
  farm?: Farm,
) {
  const area = areaKm2(c);
  const { wild, fish } = foodPotential(c);
  const cold = unit((15 - c.temperature) / 21);
  const dry = unit(1 - c.rain / 750);
  const prey = Math.min(wild, c.game ?? wild * (0.16 + 0.42 * Math.max(cold, dry)));
  const available = recover(c, year, stocks);
  // Coherent regional climate anomalies. Annual climate means can only proxy
  // the recurring lean season, whose effects storage and insulation buffer.
  const cycle = Math.sin(year / 2350 + c.y * 9 + (seed % 67)) * Math.cos(2 * Math.PI * c.x + year / 5300);
  const storage = s[skill.preservation];
  const winter = 1 - cold * (0.42 - 0.2 * s[skill.sewing] - 0.15 * s[skill.shelter]);
  const lean = 1 - (0.16 + 0.35 * Math.max(cold, dry)) * (1 - 0.65 * storage);
  const wet = Math.max(0, 1 + 0.32 * cycle + dry * Math.min(0, cycle));
  const gathering = 0.10 + 0.07 * s[skill.foraging] + 0.02 * s[skill.toolmaking];
  const hunting = 0.04 + 0.08 * s[skill.hunting] + 0.03 * s[skill.tracking] + 0.02 * s[skill.toolmaking];
  const catchRate =
    0.012 + 0.044 * s[skill.fishing] + 0.02 * s[skill.nets] + (canoeFishing(c, s) ? 0.055 : 0);
  const crops = farm ? cropYield(c, farm, year, seed) : 0;
  const plants = area * (wild - prey) * gathering * winter * lean * wet * available.plants;
  const game = area * prey * hunting * winter * (0.84 + 0.1 * storage + 0.13 * cycle) * available.game;
  const water = area * fish * catchRate * (0.91 + 0.06 * storage - 0.1 * cycle) * available.fish;
  const land = plants + game;
  return { plants, game, land, water, crops, total: land + water + crops };
}

// Pressure measures demand per accessible ration. Saturating take keeps refuges
// intact when a group greatly overshoots local capacity. Game recovers slowly.
export function harvest(
  c: Habitat,
  b: Band,
  supply: ReturnType<typeof foodSupply>,
  year: number,
  stocks?: Stocks,
): Stocks {
  const base = recover(c, year, stocks);
  const pressure = b.people / Math.max(1, supply.total);
  return {
    year,
    plants: base.plants * (supply.plants ? 1 / (1 + 0.15 * pressure) : 1),
    game: base.game * (supply.game ? 1 / (1 + 0.32 * pressure) : 1),
    fish: base.fish * (supply.water ? 1 / (1 + 0.22 * pressure) : 1),
  };
}

// Beverton–Holt density dependence gives a smooth transition from low-density
// expansion to net decline when food falls short. Net century rates summarize
// many generations. Small, isolated residential groups face higher variance.
export function survival(c: Habitat, b: Band, room: number, random: () => number) {
  const s = b.skills;
  const crowding = b.people / Math.max(1, room);
  const volatility = 1 / Math.sqrt(Math.max(1, camps(b.people)));
  const growth = 0.12;
  const noise = 0.2 * (random() - 0.5) * volatility - (b.people < 24 ? 0.047 : 0);
  let people = room > 0 ? b.people * (1 + growth) * Math.exp(noise) / (1 + growth * crowding) : 0;
  let cause: Shock | undefined;
  const risk = random();
  let protection = 0;
  if (risk < 0.014 * Math.min(2, 1000 / c.rain)) {
    cause = 'drought';
    protection = 0.3 * s[skill.preservation] + 0.23 * (hasFish(c) ? s[skill.fishing] : 0);
  } else if (risk > 0.98 && c.temperature < 13) {
    cause = 'cold';
    protection = 0.2 * s[skill.shelter] + 0.19 * s[skill.fire] + 0.17 * s[skill.sewing];
  } else if (risk > 0.48 && risk < 0.48 + 0.012 * Math.min(2, crowding)) {
    cause = 'illness';
    protection = 0.4 * s[skill.herbalism];
  } else if (risk > 0.19 && risk < 0.204 && (c.game ?? foodPotential(c).wild) > 0) {
    cause = 'prey';
    protection = 0.3 * s[skill.preservation] + 0.23 * s[skill.foraging];
  }
  if (cause) people *= 1 - (0.45 + 0.55 * random()) * (1 - protection) * (0.3 + 0.7 * volatility);
  return { people: Math.round(people), cause, crowding };
}
