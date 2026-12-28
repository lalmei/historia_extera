/** Shared by the catalog and the loaded-world generator: filenames are never provenance. */
export const MISSING_RECIPE = 'This export has no supported generation recipe. Rerun the original CLI command or library invocation to create a new export.';
export const UNSAFE_SEED = 'This seed exceeds the viewer’s safe integer range (0–9007199254740991). Use the CLI with the original seed from the JSON file.';

/** The optional features, by the names the engine's `--with` takes and in its order (World/WorldFeatures.cs). */
export const FEATURES = [
  'land', 'mines', 'climate', 'herds', 'markets', 'vassals', 'learning', 'heresies', 'fires', 'omens', 'ruins', 'reclaim',
  'rumours', 'old-omens', 'legends', 'free-legends', 'secrets', 'plots', 'customs', 'nature', 'travel', 'papers', 'free-peoples',
  'refugees', 'first-peoples', 'contact', 'raids', 'working-lives', 'common-trades', 'local-seasons', 'nomads',
];

/** Features that only say more about another one, and nothing without it. @type {Record<string, string>} */
export const PART_OF = { 'old-omens': 'omens', 'free-legends': 'legends', plots: 'secrets', contact: 'first-peoples', raids: 'first-peoples' };

/** Leave to make things up about an author's own peoples. Never part of "all". */
export const ABOUT_YOURS = ['free-legends', 'free-peoples'];

/** The features among these names, each once and in the engine's order. @param {unknown} given @returns {string[]} */
export function readFeatures(given) {
  const names = Array.isArray(given) ? given : typeof given === 'string' ? given.split(',') : [];
  return FEATURES.filter((name) => names.includes(name) || Object.entries(PART_OF).some(([part, whole]) => whole === name && names.includes(part)));
}

/** The part of a file name that says which features a world has: their bits, in hexadecimal. @param {string[]} [features] */
export const featureTag = (features) =>
  features?.length ? '-f' + FEATURES.reduce((bits, name, i) => bits | (features.includes(name) ? 1 << i : 0), 0).toString(16) : '';

/** @param {string} bits What follows `-f` in a file name. */
export const featuresOfTag = (bits) => FEATURES.filter((_, i) => Number.parseInt(bits, 16) & (1 << i));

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
