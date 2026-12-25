import { ease, randomStream, wrap, type DustSystem } from './dustScene.ts';

/**
 * The last great collision and what comes of it, for the same kind of shader as the dust. Lengths
 * are in radii of the world that is hit, and times in seconds from the start of the stage.
 */

export const HIT = 1.5;
/** How fast debris climbs and spreads, in seconds. */
export const RISE = 0.9;
export const SPREAD = 0.6;
/** Where the world is hit, in the plane its moons will keep to: on the right, turned towards us. */
export const CONTACT = 0.6;

const DEBRIS_COUNT = 9000;
export const DEBRIS_STRIDE = 16;
const NEVER = 1e6;
/** Where each moon stands when the scene ends: clear of the world and the words. */
const LAST = 8.3;
const PLACES = [-0.55, -2.7, 0.35];

/** A shader's float needs its point. */
export const glsl = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const turnAt = (radius: number) => 1.3 * radius ** -1.5;

export interface HomeMoon {
  /** Distance and size, in radii of the world. */
  radius: number;
  size: number;
  /** Angle at the start of the stage, and radians a second. */
  angle: number;
  turn: number;
  massEarth: number;
}

/** Width of a body beside the world's, both being rock. */
export const widthOf = (massEarth: number, worldMassEarth: number) => Math.cbrt(massEarth / worldMassEarth);

/** The world's moons, brought close enough to see together but kept in order. */
export function placeMoons({ moons, impact }: DustSystem): HomeMoon[] {
  const logs = moons.map((m) => Math.log(m.orbitalDistanceEarthRadii));
  const low = Math.min(...logs), high = Math.max(...logs);
  return moons.map((m, i) => {
    const radius = high > low ? 2 + 1.1 * ((logs[i] - low) / (high - low)) : 2.5;
    const turn = turnAt(radius);
    return {
      radius, turn,
      angle: PLACES[i % PLACES.length] - turn * LAST,
      size: Math.max(0.07, widthOf(m.massEarth, impact.worldMassEarth)),
      massEarth: m.massEarth,
    };
  });
}

/** Whether each piece falls back, escapes or, where there are moons to make, stays up to make one. */
export function debrisOf(system: DustSystem, moons: HomeMoon[]): Float32Array {
  const random = randomStream(0x51ed270b ^ Math.round(system.impact.massEarth * 1e6));
  // By width, so that a small moon still has a cloud to be seen in.
  const shares = moons.map((m) => m.size), whole = shares.reduce((a, b) => a + b, 0);
  const pick = () => {
    let at = random() * whole;
    return moons.find((_, i) => (at -= shares[i]) <= 0) ?? moons[moons.length - 1];
  };
  const out = new Float32Array(DEBRIS_COUNT * DEBRIS_STRIDE);
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    const roll = random(), fate = moons.length ? (roll < 0.3 ? 0 : roll < 0.94 ? 1 : 2) : roll < 0.8 ? 0 : 2;
    const delay = 0.35 * random() ** 2;
    const spread = (random() + random() - 1) * (fate === 1 ? 2.8 : 1.6) + 0.7;
    const height = (random() + random() - 1) * 1.5;
    const radius = fate === 0 ? 1.15 + 1.5 * random() ** 1.6 : fate === 1 ? 1.35 + 1.85 * random() : 0.7 + 1.6 * random();
    const turn = fate === 1 ? turnAt(radius) : 0.35;
    const aloft = 1.1 + 1.9 * Math.sqrt((radius - 1) / 1.7) * (0.8 + 0.4 * random());

    // Some of what stays up belongs to no moon and thins away.
    const moon = fate === 1 && random() < 0.85 ? pick() : undefined;
    const caught = moon ? 4.7 + 1.9 * random() : NEVER;
    let behind = 0;
    if (moon) {
      const s = caught - HIT - delay;
      behind = wrap(CONTACT + spread * (1 - Math.exp(-s / SPREAD)) + turn * s - moon.angle - moon.turn * caught);
    }
    const swirl = moon ? moon.size * (0.4 + 1.8 * random() ** 1.5) : 0;
    out.set([
      delay, radius, spread, height,
      fate, aloft, random(), turn,
      moon?.radius ?? 0, moon?.angle ?? 0, moon?.turn ?? 0, caught,
      behind, swirl, random() * 2 * Math.PI, 1.5 + 1.5 * random(),
    ], i * DEBRIS_STRIDE);
  }
  return out;
}

/** The body on its way in: a place, and how much of it is left. Gone soon after it lands. */
export function impactorAt(t: number, size: number) {
  const left = HIT - t, sunk = ease(0, 0.4, -left);
  const along = Math.max(left, -0.15), aside = -2.6 * Math.max(0, left), out = 1 + size + 3.2 * along;
  const [c, s] = [Math.cos(CONTACT), Math.sin(CONTACT)];
  return { x: out * c - aside * s, y: out * s + aside * c, up: 0.7 * Math.max(0, left), size: size * (1 - sunk) };
}

/** How far the melt has run from where the world was hit, in radians. Past half a turn, all of it. */
export const meltAt = (t: number) => (t <= HIT ? 0 : 5.5 * (1 - Math.exp(-(t - HIT) / 1.1)));
/** How far the view backs away so that the moons fit. It is back in time for the magma ocean. */
export const backAt = (t: number) => ease(4, 5.8, t) * (1 - ease(8.4, 9.1, t));
export const grownAt = (t: number) => ease(5, 8.2, t);
/** The moons drift out of the picture while the melt cools, as real ones do more slowly. */
export const driftAt = (t: number) => 1 + 5 * ease(8.4, 12.4, t);
/** Seconds of orbiting a moon has done. It slows to a stop as it leaves. */
export const orbitedAt = (t: number) => (t < 8.4 ? t : 8.4 + 0.8 * (1 - Math.exp((8.4 - t) / 0.8)));
