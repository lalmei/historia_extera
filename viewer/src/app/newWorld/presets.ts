/**
 * What this computer remembers of making worlds: named settings, the folder of the reader's own
 * data, and which of the two screens they like. Kept by the browser, so a page without storage still
 * works and only forgets.
 */

import { BOUNDS, alignSize, type RunParams } from '../generate.ts';
import { growthOf, harshOf, readFeatures } from '../rerun.mjs';
import { NO_DATA, TRIES, type OwnChoice } from './ownData.ts';

export interface Settings {
  params: RunParams;
  /** Whether the planet is grown first, rather than given a quick terrain. */
  evolve: boolean;
  data: OwnChoice;
}

export interface Preset extends Settings {
  name: string;
}

/** Marks a file of settings, and the version of its layout. */
export const FORMAT = 'historia-settings/1';

const PRESETS = 'historia:presets';
const HABITS = 'historia:new-world';

export interface Habits {
  layout: 'page' | 'steps';
  data: OwnChoice;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const storage = (): Store | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

function read(key: string, store = storage()): unknown {
  try {
    return JSON.parse(store?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Whether it was kept. */
function write(key: string, value: unknown, store = storage()): boolean {
  try {
    store?.setItem(key, JSON.stringify(value));
    return Boolean(store);
  } catch {
    return false;
  }
}

export function readPresets(store?: Store): Preset[] {
  const kept = read(PRESETS, store);
  return Array.isArray(kept) ? kept.map(readPreset).filter((one) => one !== null) : [];
}

export const writePresets = (presets: Preset[], store?: Store): boolean => write(PRESETS, presets, store);

/** Puts settings under a name, in place of any that had it. */
export const withPreset = (presets: Preset[], preset: Preset): Preset[] =>
  [...presets.filter((one) => one.name !== preset.name), preset].sort((a, b) => a.name.localeCompare(b.name));

export function readHabits(store?: Store): Habits {
  const kept = read(HABITS, store) as Partial<Habits> | null;
  return { layout: kept?.layout === 'steps' ? 'steps' : 'page', data: readChoice(kept?.data) };
}

export const writeHabits = (habits: Habits, store?: Store): boolean => write(HABITS, habits, store);

/**
 * Settings as a file to give someone. Where the reader's own files lie stays out of it, and so does
 * the seed of their sky: neither is any use on another computer, and both are theirs.
 */
export function presetFile(preset: Preset): string {
  const { name, evolve, params } = preset;
  const { seed, years, civs, size, eastWestPeriodic, realWays, features, harshness, growth } = params;
  return JSON.stringify({ format: FORMAT, name, evolve, params: { seed, years, civs, size, eastWestPeriodic, realWays, features, harshness, growth } }, null, 2) + '\n';
}

/** Settings from such a file, or null when it is not one. Any folder it names is left out. */
export function readPresetFile(text: string): Preset | null {
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch {
    return null;
  }
  if ((given as { format?: unknown } | null)?.format !== FORMAT) return null;
  const preset = readPreset(given);
  return preset && { ...preset, data: NO_DATA };
}

/** Whatever was kept or sent, held to the form's bounds. */
function readPreset(given: unknown): Preset | null {
  const from = given as Partial<Preset> | null;
  const params = from?.params as Partial<RunParams> | undefined;
  if (typeof from?.name !== 'string' || !from.name.trim() || !params) return null;
  const whole = (name: 'seed' | 'years' | 'civs') => {
    const value = params[name];
    const { min, max } = BOUNDS[name];
    return Number.isSafeInteger(value) && value! >= min && value! <= max ? value! : null;
  };
  const seed = whole('seed'), years = whole('years'), civs = whole('civs');
  if (seed === null || years === null || civs === null) return null;
  const features = readFeatures(params.features);
  return {
    name: from.name.trim().slice(0, 60),
    evolve: from.evolve === true,
    data: readChoice(from.data),
    params: {
      seed, years, civs,
      size: alignSize(Number(params.size)),
      eastWestPeriodic: params.eastWestPeriodic === true,
      ...(params.realWays === true ? { realWays: true } : {}),
      ...(features.length ? { features } : {}),
      ...harshOf(params.harshness, features),
      ...growthOf(params.growth, features),
    },
  };
}

function readChoice(given: unknown): OwnChoice {
  const from = given as Partial<OwnChoice> | null | undefined;
  if (typeof from?.folder !== 'string') return NO_DATA;
  const path = (name: 'peoples' | 'terrain' | 'planet') => (typeof from[name] === 'string' && from[name] ? { [name]: from[name] } : {});
  return {
    folder: from.folder,
    ...path('peoples'),
    ...path('terrain'),
    ...path('planet'),
    earlyCenturies: from.earlyCenturies === true,
    tries: TRIES.find((one) => one === from.tries) ?? 1,
    astraSeed: typeof from.astraSeed === 'string' ? from.astraSeed : '',
  };
}
