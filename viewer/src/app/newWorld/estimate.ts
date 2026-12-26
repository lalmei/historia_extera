/**
 * How long a world will take and how large it will be, before it is made.
 *
 * The shape comes from measured worlds; how fast this computer is comes from the worlds it has made.
 */

import type { Run, RunParams } from '../generate.ts';

/** What an option adds to the time a world takes. */
export type Cost = 'none' | 'light' | 'heavy';

const COSTS: Readonly<Record<string, Cost>> = {};

export const costOf = (name: string): Cost => COSTS[name] ?? 'none';

type Shape = Pick<RunParams, 'years' | 'civs' | 'size'>;

/** A world made on this computer: what it was, and what it took. */
export interface Pace extends Shape {
  seconds: number;
  megabytes: number;
}

export interface Estimate {
  seconds: number;
  megabytes: number;
  /** How many worlds made here it leans on. */
  worlds: number;
  heaviest: 'years' | 'peoples' | 'size';
}

/** Towns at the end: they fill the land they are given, and most of the work is theirs. */
function towns({ years, civs, size }: Shape): number {
  const room = 200 * (size / 4096) ** 2;
  return room * (1 - Math.exp(-(civs * years) / (30 * room)));
}

function typical(shape: Shape): { seconds: number; megabytes: number } {
  const lived = towns(shape) * shape.years;
  return {
    seconds: 4 * (shape.size / 4096) ** 2 + 4 + lived / 1500,
    megabytes: 0.2 + lived / 7500,
  };
}

export function estimate(shape: Shape, past: readonly Pace[] = []): Estimate {
  const usual = typical(shape);
  const { seconds, megabytes } = usual;
  const factor = (part: 'seconds' | 'megabytes') => {
    // The middle one, so a world made while the computer was busy does not count for all.
    const ratios = past.map((one) => one[part] / typical(one)[part]).sort((a, b) => a - b);
    return ratios.length ? ratios[Math.floor((ratios.length - 1) / 2)] : 1;
  };
  const without = {
    years: typical({ ...shape, years: shape.years / 2 }).seconds,
    peoples: typical({ ...shape, civs: shape.civs / 2 }).seconds,
    size: typical({ ...shape, size: shape.size / Math.SQRT2 }).seconds,
  };
  const heaviest = (Object.keys(without) as (keyof typeof without)[]).reduce((a, b) => (without[b] < without[a] ? b : a));
  return { seconds: seconds * factor('seconds'), megabytes: megabytes * factor('megabytes'), worlds: past.length, heaviest };
}

const KEY = 'historia:pace';
const KEPT = 12;

export function readPace(): Pace[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept)
      ? kept.filter((one) => ['years', 'civs', 'size', 'seconds', 'megabytes'].every((name) => Number.isFinite(one?.[name]) && one[name] > 0))
      : [];
  } catch {
    return [];
  }
}

/** Keeps what a finished world took, unless it says nothing of the next: carried on, cut short or tried twice. */
export function rememberPace(run: Run): void {
  if (run.continues || run.stopping || run.attempt || !run.bytes) return;
  const { years, civs, size } = run.params;
  const made: Pace = { years, civs, size, seconds: run.elapsedMs / 1000, megabytes: run.bytes / 1e6 };
  try {
    localStorage.setItem(KEY, JSON.stringify([...readPace(), made].slice(-KEPT)));
  } catch {
    // Forgetting costs an estimate its precision and nothing else.
  }
}
