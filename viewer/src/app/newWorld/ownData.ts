/**
 * The reader's own files, as the page knows them: what lies in the folder they named, and which of it
 * the next world is made from. The files stay where they are, and nothing here writes to them.
 */

import { GeneratorError, type OwnDataRequest } from '../generate.ts';

export interface FoundPack {
  path: string;
  name: string;
  error?: string;
  line?: number;
  realms?: number;
  peoples?: { name: string; facts: number; eras: number; faith: boolean }[];
  schedule?: number;
  trades?: boolean;
  origins?: boolean;
  /** How many years before the end the first written thing is. */
  oldest?: number;
  ending?: string;
}

export interface FoundTerrain {
  path: string;
  name: string;
  error?: string;
  line?: number;
  size?: number;
  layers?: string[];
  eastWestPeriodic?: boolean;
}

export interface FoundPlanet {
  path: string;
  name: string;
  bytes: number;
}

export interface Findings {
  folder: string;
  packs: FoundPack[];
  terrains: FoundTerrain[];
  planets: FoundPlanet[];
  /** Whether the folder held more than was looked at. */
  cut: boolean;
}

export interface FolderList {
  path: string;
  parent: string | null;
  folders: { name: string; path: string }[];
  places: { name: string; path: string }[];
}

/** What is used of a folder, and the settings that only mean something with it. */
export interface OwnChoice {
  folder: string;
  peoples?: string;
  terrain?: string;
  planet?: string;
  earlyCenturies: boolean;
  tries: number;
  astraSeed: string;
}

export const NO_DATA: OwnChoice = { folder: '', earlyCenturies: false, tries: 1, astraSeed: '' };

/** Seeds to try when a world contradicts what is written. */
export const TRIES = [1, 5, 20, 50] as const;

export const inspectFolder = (path: string): Promise<Findings> => ask(`/api/worlds/data?path=${encodeURIComponent(path)}`);

export const listFolders = (path?: string): Promise<FolderList> =>
  ask(`/api/worlds/folders${path ? `?path=${encodeURIComponent(path)}` : ''}`);

async function ask<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new GeneratorError(String(body?.error ?? `the generator answered ${response.status}`));
  return body as T;
}

/**
 * The choice to show once a folder has been looked at: what was used of it before and is still
 * sound, or the only sound thing of its kind. Between two, the reader chooses.
 */
export function settleChoice(choice: OwnChoice, found: Findings, known: boolean): OwnChoice {
  const pick = <T extends { path: string; error?: string }>(from: T[], before?: string) => {
    const sound = from.filter((one) => !one.error);
    if (known) return sound.find((one) => one.path === before)?.path;
    return sound.length === 1 ? sound[0].path : undefined;
  };
  const terrain = pick(found.terrains, choice.terrain);
  return tidy({
    ...choice,
    folder: found.folder,
    peoples: pick(found.packs, choice.peoples),
    terrain,
    planet: terrain && pick(found.planets, choice.planet),
  }, found);
}

/** Drops what no longer has anything to go with. */
export function tidy(choice: OwnChoice, found: Findings | undefined): OwnChoice {
  const pack = found?.packs.find((one) => one.path === choice.peoples);
  return {
    ...choice,
    planet: choice.terrain ? choice.planet : undefined,
    earlyCenturies: Boolean(choice.earlyCenturies && pack?.origins),
    tries: choice.peoples ? choice.tries : 1,
  };
}

export const usesOwn = (choice: OwnChoice): boolean =>
  Boolean(choice.peoples || choice.terrain || skySeed(choice) !== undefined);

/** The seed of a sky, or undefined when none is given or it is not a whole number. */
export function skySeed(choice: OwnChoice): number | undefined {
  const text = choice.astraSeed.trim();
  return /^-?\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : undefined;
}

/** What the generator is asked for, or undefined when nothing here is used. */
export function requestOf(choice: OwnChoice): OwnDataRequest | undefined {
  if (!usesOwn(choice)) return undefined;
  const { peoples, terrain, planet, earlyCenturies, tries } = choice;
  const astraSeed = skySeed(choice);
  return {
    ...(peoples ? { peoples } : {}),
    ...(terrain ? { terrain } : {}),
    ...(planet ? { planet } : {}),
    ...(earlyCenturies ? { earlyCenturies } : {}),
    ...(peoples && tries > 1 ? { tries } : {}),
    ...(astraSeed === undefined ? {} : { astraSeed }),
  };
}

/** The lines in which the engine says what a refused world got wrong. */
export function contradictions(log: readonly string[]): { people: string; fact: string; why: string }[] {
  const said = new Map<string, { people: string; fact: string; why: string }>();
  for (const line of log) {
    const match = /^contradicted: (.+?), (\S+): (.+)$/.exec(line);
    if (match) said.set(`${match[1]}, ${match[2]}`, { people: match[1], fact: match[2], why: match[3] });
  }
  return [...said.values()];
}
