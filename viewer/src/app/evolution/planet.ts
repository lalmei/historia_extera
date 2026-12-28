import type { SteeredGlobe } from '../components/globeSession.tsx';
import { CAN_GENERATE, type Run, type RunParams } from '../generate.ts';
import { featuresOfTag } from '../rerun.mjs';
import type { StoneInheritance } from './stoneInheritance.ts';
import type { SystemSky } from './systemSky.ts';
import type { PlanetTerrain } from './terrain.ts';
import type { PlateHistory } from './lifeStory.ts';
import type { WorldBirth } from '../types.ts';

/** The bridge lives in our same-origin Orogen document. Keep the full planet in
 * that realm until the user wants a saved history, not in React or local storage. */
export interface PlanetBridge {
  ready: Promise<PlanetTerrain>;
  globe: SteeredGlobe;
  /** Put the world's own sky behind the globe. */
  sky(seen: SystemSky): void;
  /** Whether it shows the flat map. */
  flat: boolean;
  /** `href` is where the file itself can be downloaded. */
  load(file: Blob, href?: string): Promise<void>;
  save(): Promise<Blob>;
  /** When a new planet's first moment is on screen. */
  drawn: Promise<void>;
  /** When its plates have been played to the end, or stopped. */
  played: Promise<void>;
  /** Keep playback at its start while something else is on screen. The plates go on being simulated. */
  hold(on: boolean): void;
  /** Every plate event, once the plates have been simulated or read. The detail of the final moment comes later. */
  plates: Promise<PlateHistory>;
  /** Stops playback at a moment, in millions of years from the start of the plates. */
  show(atMyr: number): void;
  /** Hears the moment on screen, now and whenever it changes, until the returned function is called. */
  watch(heard: (atMyr: number) => void): () => void;
  /** Puts one mark on the time bar. */
  mark(atMyr: number, label: string): void;
}

export function bridgeFor(frame: HTMLIFrameElement): PlanetBridge {
  const child = frame.contentWindow as
    | (Window & {
        historiaPlanet?: PlanetBridge;
        historiaPlanetError?: string;
      })
    | null;
  if (!child?.historiaPlanet) {
    throw new Error(
      child?.historiaPlanetError ||
        frame.contentDocument?.querySelector('#cantRun p')?.textContent ||
        'The planet could not start. Check that WebGL is available.',
    );
  }
  return child.historiaPlanet;
}

// Undefined outside the viewer's own build, where the address is the root.
const BASE = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');

/** The planet beside a history. A published site has no server to ask, only the two files. */
export const planetURL = (name: string, server = CAN_GENERATE || !import.meta.env) => (server
  ? '/api/worlds/planet/' + encodeURIComponent(name)
  : BASE + 'worlds/' + encodeURIComponent(name.replace(/(-orogen)?\.json(\.gz)?$/, '.orogen')));

/** The planet's file, and where it can be downloaded. Hosts that refuse files over a hundred
 * megabytes hold it cut into `.orogen.1`, `.orogen.2` and so on, which are joined here. */
export async function planetFile(name: string, signal: AbortSignal, server = CAN_GENERATE || !import.meta.env) {
  const href = planetURL(name, server);
  const whole = await fetch(href, { signal, cache: server ? 'no-store' : 'default' });
  if (whole.ok) return { file: await whole.blob(), href };
  const parts: Blob[] = [];
  while (!server) {
    const part = await fetch(`${href}.${parts.length + 1}`, { signal });
    if (!part.ok) break;
    parts.push(await part.blob());
  }
  if (!parts.length) throw new Error('Planet · HTTP ' + whole.status);
  return { file: new Blob(parts), href: undefined };
}

/** The settings a saved planet's history was run with, which its file name records. */
export function archiveParams(name: string): RunParams | undefined {
  const saved = /^world-s(\d+)-y(\d+)-c(\d+)-z(\d+)(-ewp)?(-ways)?(?:-f([0-9a-f]+))?(?:-h(\d+))?(?:-g(\d+))?(?:-d[0-9a-f]{8})?(?:-p\d+)?-orogen\.json\.gz$/.exec(name);
  if (!saved) return;
  const [seed, years, civs, size] = saved.slice(1, 5).map(Number);
  return { seed, years, civs, size, eastWestPeriodic: Boolean(saved[5]), ...(saved[6] ? { realWays: true } : {}),
    ...(saved[7] ? { features: featuresOfTag(saved[7]) } : {}),
    ...(saved[8] ? { harshness: Number(saved[8]) } : {}),
    ...(saved[9] ? { growth: Number(saved[9]) } : {}) };
}

/** What every planet's plates start from, besides its seed. The formation story shows the same land. */
export const PLATE_START = { continentPercent: 30, simCells: 40000, terrainCells: 160000 };

export function evolutionURL(seed?: number) {
  const path = BASE + 'orogen/evolution.html?historia=';
  if (seed === undefined) return path + 'load';
  // The length matches `WorldFormation.PlateHistoryMyr` in the engine, which dates the supercontinent.
  const { continentPercent, simCells, terrainCells } = PLATE_START;
  return path + `1&seed=${seed}&cont=${continentPercent}&len=1200&end=none&sim=${simCells}&terrain=${terrainCells}`;
}

/** The world this seed will make, or undefined when the generator cannot say. */
export async function readBirth(seed: number, signal: AbortSignal): Promise<WorldBirth | undefined> {
  const res = await fetch('/api/worlds/birth?seed=' + seed, { signal });
  return res.ok ? res.json() : undefined;
}

export async function openPlanet(bridge: PlanetBridge, name: string, signal: AbortSignal) {
  const { file, href } = await planetFile(name, signal);
  await bridge.load(file, href);
  return bridge.ready;
}

// Plain ASCII, so its length is the same in characters and in bytes.
const riverBytes = (lines: number[][]) => JSON.stringify({ lines });

/** The optional layers this planet has, as the upload's address announces them. */
export const planetLayers = (terrain: PlanetTerrain): Record<string, string> => ({
  ...(terrain.ore ? { ore: 'true' } : {}),
  ...(terrain.rivers ? { rivers: String(riverBytes(terrain.rivers).length) } : {}),
});

// The binary envelope is fixed-size except for the optional layers that planetLayers
// announces and the trailing original .orogen file.
// Typed arrays may come from an iframe, so avoid cross-realm instanceof checks.
export function planetBody(terrain: PlanetTerrain, archive: Blob) {
  const { width, height, heightM, temperatureC, rainfallMm, lake, ore, rivers } = terrain;
  if (width !== 1024 || height !== 512 || !archive.size) throw new Error('Incomplete planet');
  const layers = [heightM, temperatureC, rainfallMm, lake, ...(ore ? [ore] : [])];
  const sizes = [2, 4, 4, 1, 1];
  const parts = layers.map((layer, i) => {
    if (layer.byteLength !== width * height * sizes[i] || layer.length !== width * height)
      throw new Error('Incomplete terrain layer');
    const bytes = new Uint8Array(layer.buffer, layer.byteOffset, layer.byteLength);
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] === 1)
      return bytes as Uint8Array<ArrayBuffer>;
    const le = bytes.slice();
    for (let j = 0; j < le.length; j += sizes[i]) le.subarray(j, j + sizes[i]).reverse();
    return le;
  });
  return new Blob([...parts, ...(rivers ? [riverBytes(rivers)] : []), archive], { type: 'application/octet-stream' });
}

export async function startPlanetRun(
  params: RunParams,
  body: Blob,
  signal: AbortSignal,
  confirmReplace: () => boolean,
  snapshot?: StoneInheritance,
  layers: Record<string, string> = {},
): Promise<Run | null> {
  const query = new URLSearchParams();
  for (const key of ['seed', 'years', 'civs', 'size', 'eastWestPeriodic'] as const)
    query.set(key, String(params[key]));
  if (params.realWays) query.set('realWays', 'true');
  if (params.features?.length) query.set('features', params.features.join(','));
  if (params.harshness !== undefined) query.set('harshness', String(params.harshness));
  if (params.growth !== undefined) query.set('growth', String(params.growth));
  for (const [key, value] of Object.entries(layers)) query.set(key, value);
  if (snapshot) {
    const census = new Blob([JSON.stringify(snapshot)]);
    query.set('civs', String(new Set(snapshot.communities.map(c => c.culture)).size));
    query.set('prehistoryBytes', String(census.size));
    query.set('prehistoryYear', String(snapshot.year));
    body = new Blob([census, body], { type: 'application/octet-stream' });
  }
  const send = () => fetch('/api/worlds/runs/orogen?' + query, { method: 'POST', body, signal });
  let res = await send();
  if (res.status === 409 && (await res.clone().json()).code === 'exists') {
    if (!confirmReplace()) return null;
    query.set('replace', 'true');
    res = await send();
  }
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'HTTP ' + res.status);
  return result;
}
