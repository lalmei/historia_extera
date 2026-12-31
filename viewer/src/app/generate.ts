/**
 * Talking to the generator behind the page.
 *
 * It exists under `astro dev` (see `viewer/dev/world-generator.mjs`) and inside the Windows
 * app (see `src/HistoryEngine.LocalServer`), so everything here is gated on `CAN_GENERATE`.
 * Vite replaces both parts of that constant with literals at build time — the generator UI is
 * therefore not merely hidden in an ordinary production build, it is removed from the bundle
 * along with this module. A built viewer remains a static file that opens off disk.
 */

import type { HistoryEvent, WorldExport } from './types.ts';
import { featureTag, growthOf, growthTag, harshOf, harshTag, readFeatures, rerunSettings } from './rerun.mjs';
import { isWorldFileName } from './worldBody.ts';

export const CAN_GENERATE: boolean = (import.meta.env?.DEV || import.meta.env?.HISTORIA_APP) ?? false;

const RUNS = '/api/worlds/runs';

/** How often a run in flight is asked how it is doing. */
export const POLL_MS = 500;

/** What the form can set. Everything else stays at the CLI's defaults. */
export interface RunParams {
  seed: number;
  years: number;
  civs: number;
  size: number;
  eastWestPeriodic: boolean;
  /** Journeys and marches follow the ground. Absent is off. */
  realWays?: boolean;
  /** Optional features, by the names the engine's `--with` takes. */
  features?: string[];
  /** How hard bad seasons are, in a world with `hard-seasons`. Absent is the usual 100. */
  harshness?: number;
  /** How fast villages grow by births alone, in a world with `births-and-deaths`. Absent is the usual 20. */
  growth?: number;
  /** Set by the generator when the reader's own files were used: that they were, never where they are. */
  ownData?: { digest: string; peoples: boolean; terrain: boolean };
}

/** The reader's own files a world is made from, by their full paths. See `dev/own-data.mjs`. */
export interface OwnDataRequest {
  peoples?: string;
  terrain?: string;
  planet?: string;
  earlyCenturies?: boolean;
  tries?: number;
  astraSeed?: number;
}

export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled';

/** Something notable that happened while the reader was watching. */
export interface RunHeadline {
  /** The engine's own sentence, in English. */
  text: string;
  event: HistoryEvent;
  names: Record<string, string>;
}

export interface Run {
  id: string;
  params: RunParams;
  status: RunStatus;
  /** The CLI's own output, tail-first-in, as far as it has got. */
  log: string[];
  /** Viewer-relative path to the finished export. Present once `status` is `done`. */
  world?: string;
  bytes?: number;
  error?: string;
  elapsedMs: number;
  /** Latest simulated year the CLI has reported. 0 during worldgen. */
  year?: number;
  /** End year the progress line named, usually `params.years` when StartYear is 1. */
  endYear?: number;
  /** The year this run began simulating from; above 0 when it carries on a saved history. */
  fromYear?: number;
  phase?: 'starting' | 'terrain' | 'restoring' | 'history' | 'saving' | 'saved';
  /** The world as it stands in `year`. */
  census?: {
    realms: number;
    settlements: number;
    population: number | null;
    wars: number;
    events: number;
  };
  /** Every standing town: place as fractions from the northwest, people, realm, and 1 for a seat. */
  towns?: [x: number, y: number, population: number, realm: number, capital: number][];
  /** Whether `readLand` has the ground to put them on. */
  hasLand?: boolean;
  /** Year and population, evenly thinned however long the history. */
  samples?: [year: number, population: number][];
  /** The last few, oldest first. */
  headlines?: RunHeadline[];
  /** JSON written so far, while saving. */
  savingBytes?: number;
  /** Asked to end early, and finishing the year it is on. */
  stopping?: boolean;
  remainingMs?: number;
  /** Which seed of how many is being tried, once one was turned down. */
  attempt?: { at: number; of: number };
  /** The world being carried on, as it was. */
  continues?: { name: string; years: number };
}

export const DEFAULT_PARAMS: RunParams = {
  seed: 42,
  years: 300,
  civs: 8,
  size: 4096,
  eastWestPeriodic: false,
};

/** World size presets on the Initialize Engine form. Exact engine sizes, not labels. */
export const SIZE_TIERS = {
  small: 2048,
  medium: 4096,
  large: 8192,
} as const;

export type SizeTier = keyof typeof SIZE_TIERS;

export function sizeTierOf(size: number): SizeTier | null {
  for (const [tier, value] of Object.entries(SIZE_TIERS) as [SizeTier, number][]) {
    if (value === size) return tier;
  }
  return null;
}

/** The bounds the endpoint enforces, mirrored here so the form can say so before asking. */
export const BOUNDS = {
  seed: { min: 0, max: Number.MAX_SAFE_INTEGER },
  years: { min: 1, max: 5000 },
  civs: { min: 1, max: 64 },
  size: { min: 512, max: 8192 },
} as const;

/** World size is aligned to the engine's terrain lattice so a periodic seam can close. */
export const SIZE_STEP = 256;

export function alignSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_PARAMS.size;
  const snapped = Math.round(size / SIZE_STEP) * SIZE_STEP;
  return Math.min(BOUNDS.size.max, Math.max(BOUNDS.size.min, snapped));
}

/**
 * The engine's siting floor, mirrored: a world below it seats fewer civilizations than asked
 * for, and far below it seats none at all and still reports a successful run.
 */
const REGION_SIZE = 128;
const REGIONS_PER_CIV = 16;

/** Smallest world size on the form's 256-unit step that can seat this many civilizations. */
export function minimumSizeFor(civs: number): number {
  let size = BOUNDS.size.min;
  while (Math.floor(size / REGION_SIZE) ** 2 < REGIONS_PER_CIV * civs) size += SIZE_STEP;
  return size;
}

export async function startRun(params: RunParams, data?: OwnDataRequest): Promise<Run> {
  return request(RUNS, { method: 'POST', body: JSON.stringify(data ? { ...params, data } : params) });
}

/** What continuing a world may delete, which the reader is asked about first. */
export type ContinuationCost = 'exists' | 'forms';

/**
 * Carries a saved world on to a longer history.
 *
 * The longer world takes the shorter one's place unless `keep` is set. Answers null if `confirm`
 * declined what that would cost: some other world that `exists` under the new name, or the same
 * world in its other `forms`.
 */
export async function continueRun(
  name: string,
  { years, keep }: { years: number; keep: boolean },
  confirm: (cost: ContinuationCost) => boolean,
): Promise<Run | null> {
  const agreed = { replace: false, dropForms: false };
  while (true) {
    try {
      return await request<Run>(RUNS, { method: 'POST', body: JSON.stringify({ continue: name, years, keep, ...agreed }) });
    } catch (cause) {
      const cost = cause instanceof GeneratorError ? cause.code : undefined;
      if (cost !== 'exists' && cost !== 'forms') throw cause;
      const flag = cost === 'exists' ? 'replace' : 'dropForms';
      // Agreed to and refused all the same: asking again would never end.
      if (agreed[flag]) throw cause;
      if (!confirm(cost)) return null;
      agreed[flag] = true;
    }
  }
}

/** Asks a run to stop at the year it has reached and save that. */
export async function finishRun(id: string): Promise<Run> {
  return request(`${RUNS}/${encodeURIComponent(id)}/finish`, { method: 'POST' });
}

/** What the endpoint refused, and its short name for the reason when it has one. */
export class GeneratorError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'GeneratorError';
    this.code = code;
  }
}

/** The ground of a run, as the export will write it. */
export interface RunLand {
  resolution: number;
  minHeight: number;
  maxHeight: number;
  height: string;
  biome: string;
}

export async function readLand(id: string): Promise<RunLand> {
  return request(`${RUNS}/${encodeURIComponent(id)}/land`);
}

export async function readRun(id: string): Promise<Run> {
  return request(`${RUNS}/${encodeURIComponent(id)}`);
}

/** The run in flight, if there is one, whoever started it. */
export async function runningRun(): Promise<Run | null> {
  const response = await fetch(RUNS);
  if (!response.ok) return null;
  return ((await response.json()) as { running: Run | null }).running;
}

export async function cancelRun(id: string): Promise<Run> {
  return request(`${RUNS}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

async function request<T = Run>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json' },
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    // The endpoint names what it refused; a bare status code would leave the form
    // guessing which of three numbers it got wrong.
    const reason =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `the generator answered ${response.status}`;

    const code = body && typeof body === 'object' && 'code' in body ? String(body.code) : undefined;
    throw new GeneratorError(reason, code);
  }

  return body as T;
}

/** A fresh seed worth trying. 32 bits, so it stays short enough to read out loud. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32);
}

/**
 * The filename the generator writes for these settings.
 *
 * Kept in one place so the form, the catalog and the overwrite warning all agree on
 * whether a run will replace an export already on disk.
 */
export function worldFileName(params: RunParams): string {
  const boundary = params.eastWestPeriodic ? '-ewp' : '';
  const ways = (params.realWays ? '-ways' : '') + featureTag(params.features) + harshTag(params.harshness) + growthTag(params.growth);
  return `world-s${params.seed}-y${params.years}-c${params.civs}-z${params.size}${boundary}${ways}.hxw`;
}

/** Whether two files are the same world, perhaps in two forms: the server keeps one world to a name. */
export function sameWorldFile(a: string, b: string): boolean {
  const stem = (name: string) => name.replace(/(?:\.hxw|\.json(?:\.gz)?)$/, '');
  return stem(a) === stem(b);
}

/** Only a recorded, supported recipe can populate a rerun. Filenames are labels. */
export function paramsFromExport(data: WorldExport, _fileName?: string): RunParams | null {
  return rerunSettings(data.meta, data.world).params;
}

/**
 * Query string used to hand a previous world's settings to `/new`.
 *
 * `from` is the filename being reused, so the form can say which export it took
 * the numbers from and warn when Generate would overwrite it.
 */
export function generatorSearch(params: RunParams, from?: string): string {
  const query = new URLSearchParams();
  query.set('seed', String(params.seed));
  query.set('years', String(params.years));
  query.set('civs', String(params.civs));
  query.set('size', String(params.size));
  if (params.eastWestPeriodic) query.set('ewp', '1');
  if (params.realWays) query.set('ways', '1');
  if (params.features?.length) query.set('with', params.features.join(','));
  if (params.harshness !== undefined) query.set('harshness', String(params.harshness));
  if (params.growth !== undefined) query.set('growth', String(params.growth));
  if (from) query.set('from', from);
  return query.toString();
}

export function generatorUrl(params: RunParams, from?: string): string {
  return `${import.meta.env.BASE_URL}new/?${generatorSearch(params, from)}#simulate`;
}

export function paramsFromSearch(search: string | URLSearchParams): RunParams | null {
  const query = typeof search === 'string' ? new URLSearchParams(search) : search;
  if (!query.has('seed') && !query.has('years') && !query.has('from')) return null;

  // A source filename is only a label. Old links without explicit settings must
  // fail form validation rather than silently reconstructing a different world.
  const fallback = query.has('from') ? Number.NaN : undefined;

  return {
    seed: readSearchNumber(query, 'seed', fallback ?? DEFAULT_PARAMS.seed),
    years: readSearchNumber(query, 'years', fallback ?? DEFAULT_PARAMS.years),
    civs: readSearchNumber(query, 'civs', fallback ?? DEFAULT_PARAMS.civs),
    size: readSearchNumber(query, 'size', fallback ?? DEFAULT_PARAMS.size),
    eastWestPeriodic: query.has('ewp')
      ? query.get('ewp') !== '0'
      : DEFAULT_PARAMS.eastWestPeriodic,
    ...(query.get('ways') === '1' ? { realWays: true } : {}),
    ...(query.get('with') ? { features: readFeatures(query.get('with')) } : {}),
    ...harshOf(query.get('harshness'), readFeatures(query.get('with'))),
    ...growthOf(query.get('growth'), readFeatures(query.get('with'))),
  };
}

function readSearchNumber(query: URLSearchParams, name: string, fallback: number): number {
  const raw = query.get(name);
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : Number.NaN;
}

/**
 * A plausible next end year: +100, then +200, then +500, never past the form's ceiling.
 */
export function suggestedContinueYears(years: number): number {
  const extra = years >= 1000 ? 500 : years >= 400 ? 200 : 100;
  return Math.min(BOUNDS.years.max, years + extra);
}

export function worldFileFromLocation(search = window.location.search): string | undefined {
  const requested = new URLSearchParams(search).get('world')?.trim();
  if (!requested) return undefined;
  const file = requested.split('/').pop();
  return file && isWorldFileName(file) ? file : undefined;
}

