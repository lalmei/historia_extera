/**
 * Everything a new world can be given or spared, by category, and the ready-made choices of them.
 *
 * What each one says to the reader is in `generator.features.<name>` of the language files.
 */

import { ABOUT_YOURS, FEATURES, PART_OF, readFeatures } from '../rerun.mjs';

/** Not a feature of the engine's list, but chosen as one: journeys and marches follow the ground. */
export const REAL_WAYS = 'real-ways';

export const CATEGORIES = [
  ['land', ['land', 'mines', 'climate', 'herds', 'local-seasons', 'nomads', 'hordes', 'hard-seasons', 'nature']],
  ['society', ['markets', 'moved-goods', 'births-and-deaths', 'vassals', 'learning', 'heresies', 'fires', 'refugees', 'contact', 'raids', 'working-lives', 'common-trades', 'customs']],
  ['tales', ['legends', 'free-legends', 'rumours', 'secrets', 'plots', 'papers', 'omens', 'old-omens', 'free-peoples', 'first-peoples']],
  ['after', ['ruins', 'reclaim']],
  ['ways', [REAL_WAYS, 'travel']],
] as const satisfies readonly (readonly [string, readonly string[]])[];

/** These take part in the simulation: the same seed tells another history with them. */
const CHANGES: readonly string[] = [
  'land', 'mines', 'climate', 'herds', 'markets', 'vassals', 'learning', 'heresies', 'fires', 'plots', 'refugees', 'contact', 'raids', 'working-lives', 'common-trades', 'local-seasons', 'nomads', 'hard-seasons', 'moved-goods', 'births-and-deaths', 'hordes', REAL_WAYS,
];

export const changesHistory = (name: string): boolean => CHANGES.includes(name);

/** The option another one adds to, and does nothing without. */
export const needs = (name: string): string | undefined => PART_OF[name];

/** Whether it only matters to someone with peoples of their own. */
export const aboutYours = (name: string): boolean => ABOUT_YOURS.includes(name);

/** Whether it means nothing in a world whose end nobody wrote. */
export const needsEnding = (name: string): boolean => name === 'omens' || name === 'old-omens';

/** Every option chosen: the features, and the ways when they follow the ground. */
export interface Chosen {
  features: string[];
  realWays: boolean;
  /** How hard bad seasons are. Left alone by every choice made here. */
  harshness?: number;
  /** How fast villages grow by births alone. Left alone too. */
  growth?: number;
}

export const isChosen = (chosen: Chosen, name: string): boolean =>
  name === REAL_WAYS ? chosen.realWays : chosen.features.includes(name);

/** Turns options on or off. One that adds to another brings it along, and goes with it. */
export function choose(chosen: Chosen, names: readonly string[], on: boolean): Chosen {
  const features = names.filter((name) => name !== REAL_WAYS);
  return {
    realWays: names.includes(REAL_WAYS) ? on : chosen.realWays,
    features: readFeatures(
      on
        ? [...chosen.features, ...features]
        : chosen.features.filter((one) => !features.includes(one) && !features.includes(PART_OF[one] ?? '')),
    ),
  };
}

export const MODES = ['simple', 'rich', 'full'] as const;
export type Mode = (typeof MODES)[number];

/** What a ready-made choice turns on. None ever invents anything about the reader's own peoples. */
export function chosenBy(mode: Mode): Chosen {
  if (mode === 'simple') return { features: [], realWays: false };
  const wanted = FEATURES.filter((name) => !ABOUT_YOURS.includes(name) && (mode === 'full' || !changesHistory(name)));
  return { features: wanted, realWays: mode === 'full' };
}

/** Which ready-made choice this is, or undefined for one of the reader's own. */
export const modeOf = (chosen: Chosen): Mode | undefined =>
  MODES.find((mode) => {
    const made = chosenBy(mode);
    return made.realWays === chosen.realWays && made.features.join() === readFeatures(chosen.features).join();
  });

/** How many of a category's options are on. */
export const countIn = (chosen: Chosen, names: readonly string[]): number =>
  names.filter((name) => isChosen(chosen, name)).length;
