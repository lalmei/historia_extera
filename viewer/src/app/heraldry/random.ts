/**
 * A stream of choices that belongs to one bearer in one world.
 *
 * It starts from the world's seed and the entity's id, and from nothing else: a name changes with
 * the language, and an order of drawing changes with the reader. The generator is mulberry32 over
 * an FNV-1a hash, both in the public domain and both short enough to keep here.
 */
export interface Stream {
  /** A whole number from 0 up to and excluding `count`. */
  below: (count: number) => number;
  pick: <T>(items: readonly T[]) => T;
  /** True `times` in a hundred. */
  chance: (times: number) => boolean;
}

export function streamFor(seed: number, id: string): Stream {
  let state = 0x811c9dc5;
  for (const char of `${seed}|${id}`) {
    state = Math.imul(state ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const below = (count: number) => Math.floor(next() * count);
  return {
    below,
    pick: (items) => items[below(items.length)],
    chance: (times) => below(100) < times,
  };
}
