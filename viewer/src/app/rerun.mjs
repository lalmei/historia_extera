/** Shared by the catalog and the loaded-world generator: filenames are never provenance. */
export const MISSING_RECIPE = 'This export has no supported generation recipe. Rerun the original CLI command or library invocation to create a new export.';
export const UNSAFE_SEED = 'This seed exceeds the viewer’s safe integer range (0–9007199254740991). Use the CLI with the original seed from the JSON file.';

/** The optional features, by the names the engine's `--with` takes and in its order (World/WorldFeatures.cs). */
export const FEATURES = [
  'land', 'mines', 'climate', 'herds', 'markets', 'vassals', 'learning', 'heresies', 'fires', 'omens', 'ruins', 'reclaim',
  'rumours', 'old-omens', 'legends', 'free-legends', 'secrets', 'plots', 'customs', 'nature', 'travel', 'papers', 'free-peoples',
  'refugees', 'first-peoples', 'contact', 'raids', 'working-lives', 'common-trades', 'local-seasons', 'nomads', 'hard-seasons', 'moved-goods',
  'births-and-deaths', 'hordes',
];

/** Features that only say more about another one, and nothing without it. @type {Record<string, string>} */
export const PART_OF = { 'old-omens': 'omens', 'free-legends': 'legends', plots: 'secrets', contact: 'first-peoples', raids: 'first-peoples', hordes: 'nomads' };

/** Leave to make things up about an author's own peoples. Never part of "all". */
export const ABOUT_YOURS = ['free-legends', 'free-peoples'];

/** The features among these names, each once and in the engine's order. @param {unknown} given @returns {string[]} */
export function readFeatures(given) {
  const names = Array.isArray(given) ? given : typeof given === 'string' ? given.split(',') : [];
  return FEATURES.filter((name) => names.includes(name) || Object.entries(PART_OF).some(([part, whole]) => whole === name && names.includes(part)));
}

/** The part of a file name that says which features a world has: their bits, in hexadecimal. @param {string[]} [features] */
export const featureTag = (features) =>
  features?.length ? '-f' + FEATURES.reduce((bits, name, i) => bits + (features.includes(name) ? 2 ** i : 0), 0).toString(16) : '';

/** @param {string} bits What follows `-f` in a file name. */
export const featuresOfTag = (bits) => FEATURES.filter((_, i) => Math.floor(Number.parseInt(bits, 16) / 2 ** i) % 2 === 1);

/** How hard bad seasons are when nobody says, and the most the engine's `--harshness` takes. */
export const USUAL_HARSHNESS = 100, MOST_HARSHNESS = 300;

/**
 * A harshness worth keeping: one the engine takes, that is not the usual one, of a world with hard seasons.
 * @param {unknown} given @param {string[]} [features] @returns {number | undefined}
 */
export function readHarshness(given, features) {
  if (!features?.includes('hard-seasons') || given === undefined || given === null || given === '') return undefined;
  const value = Number(given);
  return Number.isSafeInteger(value) && value >= 0 && value <= MOST_HARSHNESS && value !== USUAL_HARSHNESS ? value : undefined;
}

/** The part of a file name that says so. @param {number} [harshness] */
export const harshTag = (harshness) => (harshness === undefined ? '' : `-h${harshness}`);

/** How fast villages grow by births alone when nobody says, in thousandths a year, and what the engine's `--growth` takes. */
export const USUAL_GROWTH = 20, LEAST_GROWTH = 2, MOST_GROWTH = 40;

/** The growth as a setting, or nothing: only of a world with births and deaths. @param {unknown} given @param {string[]} [features] @returns {{ growth?: number }} */
export function growthOf(given, features) {
  if (!features?.includes('births-and-deaths') || given === undefined || given === null || given === '') return {};
  const growth = Number(given);
  return Number.isSafeInteger(growth) && growth >= LEAST_GROWTH && growth <= MOST_GROWTH && growth !== USUAL_GROWTH ? { growth } : {};
}

/** The part of a file name that says so. @param {number} [growth] */
export const growthTag = (growth) => (growth === undefined ? '' : `-g${growth}`);

/** The harshness as a setting, or nothing. @param {unknown} given @param {string[]} [features] @returns {{ harshness?: number }} */
export function harshOf(given, features) {
  const harshness = readHarshness(given, features);
  return harshness === undefined ? {} : { harshness };
}

/** @param {any} meta @param {any} world */
export function rerunSettings(meta, world) {
  const refuse = (reason) => ({ params: null, reason });
  if (!Number.isSafeInteger(meta?.seed) || meta.seed < 0) return refuse(UNSAFE_SEED);
  const recipe = meta.generation;
  if (recipe?.version !== 1) return refuse(MISSING_RECIPE);
  if (recipe.unsupportedReason) return refuse(String(recipe.unsupportedReason));
  if (recipe.terrainSource !== '') return refuse('External terrain is required. Use the original CLI command and terrain files.');
  const params = {
    seed: meta.seed,
    years: meta.yearsSimulated,
    civs: recipe.initialCivilizations,
    size: world?.width,
    eastWestPeriodic: world?.eastWestPeriodic,
    ...(recipe.realWays === true ? { realWays: true } : {}),
    ...(recipe.features?.length ? { features: readFeatures(recipe.features) } : {}),
    ...harshOf(recipe.seasonHarshness, recipe.features),
    ...growthOf(recipe.naturalGrowth, recipe.features),
  };
  for (const [name, min, max] of [['years', 1, 5000], ['civs', 1, 64], ['size', 512, 8192]]) {
    if (!Number.isSafeInteger(params[name]) || params[name] < min || params[name] > max) {
      return refuse(`The recorded ${name} is outside the generator's supported range. Use the original CLI command or library invocation.`);
    }
  }
  if (meta.startYear !== 1 || world.height !== params.size || params.size % 256 !== 0 ||
      Math.floor(params.size / 128) ** 2 < 16 * params.civs || typeof params.eastWestPeriodic !== 'boolean') {
    return refuse('The recorded world settings are not supported by the generator. Use the original CLI command or library invocation.');
  }
  return { params, reason: null };
}
