import { areaKm2, camps, type Band, type Habitat, type Shock } from './stoneAgeModel.ts';
import { canoeFishing, hasFish, index as skill } from './stoneSkills.ts';
import { lean } from './stoneCharacter.ts';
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

// Herds and plants grow back from what is left, so a ruined resource recovers
// slowest. A few always survive in places nobody hunts, and restock the rest.
const REFUGE = 0.04;
const regrow = (left: number, rate: number) => {
  const growth = Math.exp(rate);
  return (left * growth) / (1 + left * (growth - 1));
};
/** Shares of each resource left today, counting the years since anyone used it. */
export function recover(c: Habitat, year: number, stocks?: Stocks) {
  if (!stocks) return { plants: 1, game: 1, fish: 1 };
  const elapsed = Math.max(0, year - stocks.year) / 100;
  const moisture = unit(c.rain / 1100);
  return {
    plants: regrow(stocks.plants, (0.6 + 0.5 * moisture) * elapsed),
    game: regrow(stocks.game, (0.22 + 0.16 * moisture) * elapsed),
    fish: regrow(stocks.fish, (c.coast ? 1 : 0.6) * elapsed),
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
  // Nobody forages through a deep frost without fire, a roof and warm clothes.
  const dressed = (s[skill.fire] + s[skill.shelter] + s[skill.sewing]) / 3;
  const frost = 1 - 0.9 * unit(-c.temperature / 8) * (1 - dressed);
  const winter = frost * (1 - cold * (0.6 - 0.32 * s[skill.sewing] - 0.21 * s[skill.shelter]));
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

// Pressure measures demand per accessible ration. Better hunters and fishers
// can take more of a herd or shoal than it can replace.
export function harvest(
  c: Habitat,
  b: Band,
  supply: ReturnType<typeof foodSupply>,
  year: number,
  stocks?: Stocks,
): Stocks {
  const base = recover(c, year, stocks);
  const s = b.skills;
  const pressure = (b.people / Math.max(1, supply.total)) * (1 - 0.8 * lean(b.character, 'stewardship'));
  const take = (left: number, used: number, rate: number) =>
    used ? Math.max(Math.min(left, REFUGE), left / (1 + rate * pressure)) : left;
  return {
    year,
    plants: take(base.plants, supply.plants, 0.2),
    game: take(base.game, supply.game, 0.18 + 0.2 * s[skill.hunting] + 0.06 * s[skill.tracking]),
    fish: take(base.fish, supply.water, 0.16 + 0.12 * s[skill.fishing] + 0.1 * s[skill.nets]),
  };
}

// Beverton–Holt density dependence gives a smooth transition from low-density
// expansion to net decline when food falls short. Net century rates summarize
// many generations. Small, isolated residential groups face higher variance.
export function survival(c: Habitat, b: Band, supply: number, random: () => number) {
  const s = b.skills;
  // Restraint, teaching and pooling all take food or time from today's meals.
  const room =
    supply *
    (1 -
      0.16 * lean(b.character, 'stewardship') -
      0.08 * lean(b.character, 'learning') -
      0.06 * lean(b.character, 'sharing'));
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
    protection = 0.3 * s[skill.preservation] + 0.23 * (hasFish(c) ? s[skill.fishing] : 0) + 0.3 * lean(b.character, 'trade');
  } else if (risk > 0.98 && c.temperature < 13) {
    cause = 'cold';
    protection = 0.2 * s[skill.shelter] + 0.19 * s[skill.fire] + 0.17 * s[skill.sewing];
  } else if (risk > 0.48 && risk < 0.48 + 0.012 * Math.min(2, crowding) * (1 + lean(b.character, 'trade'))) {
    cause = 'illness';
    protection = 0.4 * s[skill.herbalism];
  } else if (risk > 0.19 && risk < 0.204 && (c.game ?? foodPotential(c).wild) > 0) {
    cause = 'prey';
    protection = 0.3 * s[skill.preservation] + 0.23 * s[skill.foraging];
  }
  protection += 0.4 * lean(b.character, 'sharing');
  // A careless people can lose everyone, but never more than everyone.
  const toll = (0.45 + 0.55 * random()) * (1 - protection) * (0.3 + 0.7 * volatility);
  if (cause) people *= Math.max(0, 1 - toll);
  return { people: Math.round(people), cause, crowding };
}
