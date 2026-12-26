// SPDX-License-Identifier: GPL-3.0-only
// Ported from TownGeneratorOS by Oleg Dolya (watabou), https://github.com/watabou/TownGeneratorOS,
// commit 7fbc87a, GPL-3.0: see LICENSE in this folder. Changed for Historia Extera in 2026:
// written in TypeScript, with the random stream passed in instead of shared by every caller.

export interface Random {
  float(): number;
  bool(chance?: number): boolean;
  int(min: number, max: number): number;
  /** Close to 0.5 most of the time. */
  normal(): number;
}

const factor = 48271;
const modulus = 2147483647;

export function randomFrom(seed: number): Random {
  let state = (Math.abs(Math.trunc(seed)) % (modulus - 1)) + 1;
  const float = () => {
    state = (state * factor) % modulus;
    return state / modulus;
  };
  // Neighbouring seeds begin with neighbouring numbers.
  for (let i = 0; i < 4; i++) float();
  return {
    float,
    bool: (chance = 0.5) => float() < chance,
    int: (min, max) => Math.trunc(min + float() * (max - min)),
    normal: () => (float() + float() + float()) / 3,
  };
}
