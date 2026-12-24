/**
 * What a run's progress amounts to, apart from how it is drawn.
 */

import type { PlanetMarker } from './evolution/PlanetGlobe.tsx';
import type { PlanetTerrain } from './evolution/terrain.ts';
import type { Run, RunLand } from './generate.ts';
import { base64ToBytes, realmColour } from './store.ts';
import { BIOME_ORDER } from './types.ts';

export const RUN_STAGES = ['prepare', 'history', 'save', 'open'] as const;
export type RunStage = (typeof RUN_STAGES)[number];

/** Which of the four things a run does it is doing now. */
export function stageOf(run: Pick<Run, 'phase' | 'status'>, opening = false): RunStage {
  if (opening || run.status === 'done') return 'open';
  if (run.phase === 'saving' || run.phase === 'saved') return 'save';
  return run.phase === 'history' ? 'history' : 'prepare';
}

/**
 * How much of the simulating is done, from 0 to 1.
 *
 * Measured from where this run began, not from year one: a history carried from 1,000 years to
 * 1,100 that showed itself as nine tenths done from the start would tell the reader nothing.
 */
export function historyFraction(run: Pick<Run, 'year' | 'endYear' | 'fromYear' | 'params'>): number {
  const from = run.fromYear ?? 0;
  const span = (run.endYear ?? run.params.years) - from;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, ((run.year ?? 0) - from) / span));
}

/** Whether the engine had to tell a continued history again from its first year. */
export function startedOver(run: Pick<Run, 'continues' | 'fromYear' | 'phase'>): boolean {
  return Boolean(run.continues && run.phase === 'history' && (run.fromYear ?? 0) < run.continues.years);
}

export type TimeLeft = { unit: 'moments' } | { unit: 'seconds' | 'minutes'; count: number };

/** An estimate rounded to what it is worth, so that it does not flicker from poll to poll. */
export function timeLeft(ms: number | undefined): TimeLeft | null {
  if (ms === undefined) return null;
  if (ms < 10_000) return { unit: 'moments' };
  if (ms < 55_000) return { unit: 'seconds', count: Math.ceil(ms / 10_000) * 10 };
  return { unit: 'minutes', count: Math.max(1, Math.round(ms / 60_000)) };
}

export interface Curve {
  line: string;
  area: string;
  peak: number;
  points: { year: number; population: number; x: number; y: number }[];
}

/**
 * The population so far as SVG paths in a `width` × `height` box.
 *
 * The box spans the whole run, so the curve grows rightwards into the years still to come.
 */
export function populationCurve(
  samples: readonly (readonly [number, number])[],
  from: number,
  to: number,
  width: number,
  height: number,
): Curve | null {
  if (samples.length < 2 || to <= from) return null;
  const peak = Math.max(...samples.map(([, population]) => population), 1);
  const points = samples.map(([year, population]) => ({
    year,
    population,
    x: ((year - from) / (to - from)) * width,
    // A little headroom, so the peak's stroke is not cut in half by the edge.
    y: height - (population / peak) * (height - 4) - 1,
  }));
  const line = points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const area = `${line}L${points.at(-1)!.x.toFixed(1)},${height}L${points[0].x.toFixed(1)},${height}Z`;
  return { line, area, peak, points };
}

/** Towns as the yearly replay draws them: sized by people, coloured by realm, ringed for a seat. */
export function townMarkers(towns: NonNullable<Run['towns']>): PlanetMarker[] {
  return towns.map(([x, y, population, realm, capital]) => ({
    x,
    y,
    color: realmColour(realm),
    radius: 3 + Math.min(5, Math.sqrt(population) / 20),
    ring: capital === 1,
  }));
}

/** The export's square raster, stretched to the two columns per row of latitude a globe expects. */
export function landTerrain(land: RunLand): PlanetTerrain {
  const height = land.resolution;
  const width = height * 2;
  const cells = width * height;
  const heights = base64ToBytes(land.height);
  const biomes = base64ToBytes(land.biome);
  const heightM = new Int16Array(cells);
  const ocean = new Uint8Array(cells);
  const lake = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    const from = i >> 1;
    const biome = BIOME_ORDER[biomes[from]];
    heightM[i] = land.minHeight + ((land.maxHeight - land.minHeight) * heights[from]) / 255;
    ocean[i] = Number(biome === 'Ocean');
    lake[i] = Number(biome === 'Lake');
  }
  return {
    width, height, heightM, ocean, lake,
    temperatureC: new Float32Array(cells),
    rainfallMm: new Float32Array(cells),
  };
}
