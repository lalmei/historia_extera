// @ts-check
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Histories made from the reader's own files: peoples, histories, trades, a terrain, a planet.
 *
 * The files are read where they are and never written to. A page can only name them: what they hold
 * is found by the engine's `--inspect`, and by the run itself. Answered in the Windows app by
 * `HistoryEngine.LocalServer/OwnData.cs`; a change here belongs there too.
 */

/** Seeds tried at most. Each is a whole history, so this is hours already. */
export const MOST_TRIES = 100;

/**
 * @typedef {{ peoples?: string, terrain?: string, planet?: string, earlyCenturies?: boolean, tries?: number, astraSeed?: number }} OwnData
 * @typedef {{ path: string, name: string, error?: string, digest?: string, realms?: number, origins?: boolean, size?: number, eastWestPeriodic?: boolean }} Found
 * @typedef {{ packs: Found[], terrains: Found[], planets: Found[] }} Inspection
 */

/** What a request says of the reader's own files, or undefined when it names none. @param {unknown} given @returns {OwnData | undefined} */
export function readOwnData(given) {
  if (given === undefined || given === null) return undefined;
  if (typeof given !== 'object' || Array.isArray(given)) throw new Error('data must be an object');
  const from = /** @type {Record<string, unknown>} */ (given);
  /** @type {OwnData} */
  const data = {};
  for (const name of /** @type {const} */ (['peoples', 'terrain', 'planet'])) {
    const value = from[name];
    if (value === undefined || value === null || value === '') continue;
    data[name] = readPath(value);
  }
  if (from.earlyCenturies === true) data.earlyCenturies = true;
  if (from.tries !== undefined && from.tries !== null) {
    const tries = Number(from.tries);
    if (!Number.isInteger(tries) || tries < 1 || tries > MOST_TRIES) throw new Error(`tries must be between 1 and ${MOST_TRIES}`);
    if (tries > 1) data.tries = tries;
  }
  if (from.astraSeed !== undefined && from.astraSeed !== null && from.astraSeed !== '') {
    const seed = Number(from.astraSeed);
    if (!Number.isSafeInteger(seed)) throw new Error('the sky seed must be a whole number');
    data.astraSeed = seed;
  }
  if (data.planet && !data.terrain) throw new Error('a planet needs the terrain that was cut from it');
  if (data.planet && !/\.orogen$/i.test(data.planet)) throw new Error('a planet is an .orogen file');
  if (!data.peoples && (data.earlyCenturies || data.tries)) throw new Error('that needs peoples of your own');
  return Object.keys(data).length ? data : undefined;
}

/** @param {unknown} value */
export function readPath(value) {
  if (typeof value !== 'string' || value.includes('\0') || !path.isAbsolute(value.trim())) {
    throw new Error('expected the full path of a folder or file');
  }
  return path.resolve(value.trim());
}

/**
 * The settings of a run that its own files decide: how many realms a pack founds, how wide a
 * terrain is. `inspect` asks the engine.
 *
 * @template {{ civs: number, size: number, eastWestPeriodic: boolean }} P
 * @param {P} params
 * @param {OwnData} data
 * @param {(target: string) => Promise<Inspection>} inspect
 * @returns {Promise<P & { orogen?: boolean, ownData: { digest: string, peoples: boolean, terrain: boolean } }>}
 */
export async function settle(params, data, inspect) {
  const next = { ...params };
  const hash = createHash('sha256');
  if (data.peoples) {
    const pack = sound((await inspect(data.peoples)).packs[0], 'there are no peoples in that folder any more');
    if (data.earlyCenturies && !pack.origins) throw new Error('the early centuries need a pack with a prehistory');
    next.civs = Number(pack.realms);
    hash.update(`peoples:${pack.digest};`);
  }
  if (data.terrain) {
    const terrain = sound((await inspect(data.terrain)).terrains[0], 'that terrain is no longer there');
    next.size = Number(terrain.size);
    if (terrain.eastWestPeriodic !== undefined) next.eastWestPeriodic = terrain.eastWestPeriodic;
    hash.update(`terrain:${terrain.digest};`);
  }
  if (data.planet && !(await stat(data.planet).catch(() => undefined))?.isFile()) throw new Error('that planet is no longer there');
  if (data.earlyCenturies) hash.update('early;');
  if (data.astraSeed !== undefined) hash.update(`sky:${data.astraSeed};`);
  return {
    ...next,
    ...(data.planet ? { orogen: true } : {}),
    ownData: { digest: hash.digest('hex').slice(0, 8), peoples: Boolean(data.peoples), terrain: Boolean(data.terrain) },
  };
}

/** @param {Found | undefined} found @param {string} missing */
function sound(found, missing) {
  if (!found) throw new Error(missing);
  if (found.error) throw new Error(found.error);
  return found;
}

/** @param {OwnData} data */
export const ownArguments = (data) => [
  ...(data.peoples ? ['--peoples', data.peoples] : []),
  ...(data.terrain ? ['--terrain', data.terrain] : []),
  ...(data.earlyCenturies ? ['--early-centuries'] : []),
  ...(data.tries ? ['--tries', String(data.tries)] : []),
  ...(data.astraSeed !== undefined ? ['--astra-seed', String(data.astraSeed)] : []),
];

/**
 * The folders inside one, for choosing a folder in the page: a browser never tells a page where a
 * folder it was given lies.
 *
 * @param {string | null} asked
 */
export async function listFolders(asked) {
  const at = asked ? readPath(asked) : os.homedir();
  const entries = await readdir(at, { withFileTypes: true });
  const parent = path.dirname(at);
  return {
    path: at,
    parent: parent === at ? null : parent,
    folders: entries
      .filter((entry) => entry.isDirectory() && !/^[.$]/.test(entry.name))
      .map((entry) => ({ name: entry.name, path: path.join(at, entry.name) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    places: places(),
  };
}

function places() {
  const home = os.homedir();
  const drives = process.platform === 'win32'
    ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`).filter((drive) => existsSync(drive))
    : ['/'];
  return [...['Documents', 'Downloads', 'Desktop'].map((name) => path.join(home, name)).filter((one) => existsSync(one)), ...drives]
    .map((one) => ({ name: path.basename(one) || one, path: one }));
}

/**
 * Whether a request comes from a page this server sent, on this computer. Folder names are the
 * reader's own business, and any site open in a browser can send a request here.
 *
 * @param {import('node:http').IncomingMessage} req
 */
export function fromThisPage(req) {
  const address = req.socket.remoteAddress ?? '';
  const site = req.headers['sec-fetch-site'];
  return /^(::1|127\.|::ffff:127\.)/.test(address) && (site === undefined || site === 'same-origin');
}
