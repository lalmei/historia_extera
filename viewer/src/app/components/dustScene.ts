import type { BirthMoon, BirthStar, FormationStageKind, Orbit, WorldBirth } from '../types.ts';

/**
 * The dust that becomes a world, as numbers for a shader: a disk that breaks into knots, knots that
 * fall to the planets the system really has, and a camera that ends on ours.
 *
 * Staged, not simulated. A grain's place is a function of the time alone, so a slow frame cannot
 * change where anything goes.
 */

export const STAGE_SECONDS = 4.5;

/** The scene's next moment. It follows the words by running a little fast or slow, and goes straight
 * to them when the reader has turned to another stage. */
export function follow(s: number, told: number, dt: number): number {
  const behind = told - s;
  if (behind < -1 || behind > STAGE_SECONDS / 2) return told;
  return s + dt * Math.min(2, Math.max(0.25, 1 + 0.6 * behind));
}

export interface DustSystem {
  star: BirthStar;
  home: Orbit;
  neighbours: Orbit[];
  moon: boolean;
  /** Which stage the collision is, and the masses of the two bodies. */
  impact: { stage: number; massEarth: number; worldMassEarth: number };
  moons: BirthMoon[];
  /** Every stage of the story, in order. */
  stages: FormationStageKind[];
}

export function dustSystem({ kind, formation, star, home, neighbours = [], moons = [] }: Omit<WorldBirth, 'galaxy'>): DustSystem {
  const mass = (stage: FormationStageKind) => formation.find((f) => f.kind === stage)?.massEarth;
  const moon = kind === 'Moon';
  const worldMassEarth = (moon ? mass('MoonCloud') : undefined) ?? home.massEarth;
  return {
    star, home, neighbours, moon, moons,
    stages: formation.map((f) => f.kind),
    impact: {
      stage: formation.findIndex((f) => f.kind === 'GiantImpact'),
      massEarth: mass('GiantImpact') ?? 0.1 * worldMassEarth,
      worldMassEarth,
    },
  };
}

export interface Planet {
  /** Distance from the star, with the edge of the disk at 1. */
  radius: number;
  angle: number;
  /** Radians a second. */
  turn: number;
  massEarth: number;
}

const GRAINS = 11000;
const KNOTS = 180;
/** Numbers per grain: five groups of four, in the order the shader takes them. */
export const STRIDE = 20;
const NEVER = 1e6;
/** Where the moon gathers, from the giant. */
export const MOON_RADIUS = 0.042;
export const MOON_TURN = 0.35;
/** Has the moon cross in front of the giant, then leaves the giant above and to its right, clear of the words. */
export const MOON_ANGLE = 2.6 - MOON_TURN * 16.5;

const turnAt = (radius: number) => 0.07 * radius ** -1.5;
export const wrap = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
export const ease = (from: number, to: number, at: number) => {
  const x = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

export function randomStream(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let n = Math.imul(value ^ (value >>> 15), 1 | value);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The system on a scale where near and far orbits both show. Ours is the first. */
export function layOut({ home, neighbours }: DustSystem): Planet[] {
  const bodies = [home, ...neighbours];
  const logs = bodies.map((b) => Math.log(b.semiMajorAxisAu));
  const low = Math.min(...logs), high = Math.max(...logs);
  // Alone, or nearly: sit in the middle of the disk.
  const span = Math.max(high - low, 0.5);
  const random = randomStream(Math.round(home.semiMajorAxisAu * 1e6 + home.massEarth * 1e3));
  return bodies.map((body, i) => {
    const radius = 0.24 + 0.64 * ((logs[i] - low + (span - (high - low)) / 2) / span);
    return { radius, angle: random() * 2 * Math.PI, turn: turnAt(radius), massEarth: body.massEarth };
  });
}

export function grainsOf(system: DustSystem, planets: Planet[]): Float32Array {
  const random = randomStream(0x9e3779b9 ^ Math.round(system.home.semiMajorAxisAu * 1e6));
  const nearest = (radius: number) =>
    planets.reduce((best, p, i) => (Math.abs(p.radius - radius) < Math.abs(planets[best].radius - radius) ? i : best), 0);

  const knots = Array.from({ length: KNOTS }, (_, i) => {
    // A third start near our own orbit, so there is something to see once the camera is there.
    const radius = i % 3
      ? 0.13 + 0.87 * random() ** 0.8
      : Math.max(0.13, planets[0].radius + (random() - 0.5) * 0.22);
    const target = i % 3 ? nearest(radius) : 0;
    const angle = random() * 2 * Math.PI, turn = turnAt(radius);
    return { radius, angle, turn, target, caught: 7 + 3 * random() };
  });

  const out = new Float32Array(GRAINS * STRIDE);
  for (let i = 0; i < GRAINS; i++) {
    const knot = knots[i % KNOTS], planet = planets[knot.target], ours = knot.target === 0;
    // Dust between the planets that never falls to one.
    const stray = random() < 0.28;
    const swirl = ours ? 0.012 + 0.05 * random() ** 1.3 : 0.004 + 0.012 * random();
    const around = random() * 2 * Math.PI, spin = 0.012 * swirl ** -1;
    const toMoon = system.moon && ours && random() < 0.6;
    const caught = knot.caught + 0.6 * random();
    // How far round from the planet it is when caught. It closes from there, so nothing jumps.
    const behind = wrap(knot.angle - planet.angle + (knot.turn - planet.turn) * caught);
    const joins = 12.6 + 2.6 * random();
    out.set([
      knot.radius, knot.angle, knot.turn, stray ? NEVER : caught,
      (random() + random() - 1) * 0.11, (random() * 2 - 1) * Math.PI, (random() + random() - 1) * 0.022, random(),
      planet.radius, planet.angle, planet.turn, behind,
      swirl, around, spin, ours ? 1 : 0,
      toMoon ? joins : NEVER, wrap(around - MOON_ANGLE + (spin - MOON_TURN) * joins), random(), stray ? 1 : 0,
    ], i * STRIDE);
  }
  return out;
}

/** Where the moon is about its giant. It all but stops for the collision, with the giant out of the way. */
export const moonAngleAt = (s: number) =>
  MOON_ANGLE + MOON_TURN * (s < 17 ? s : 17 + 0.9 * (1 - Math.exp((17 - s) / 0.9)));

export interface View {
  /** What the camera looks at, in the plane of the disk. */
  x: number;
  y: number;
  zoom: number;
  /** 0 to 1: how far our planet, then our moon, has gathered. */
  planet: number;
  moon: number;
}

/** Where the camera is, and how grown the bodies are, `s` seconds in. */
export function viewAt(s: number, home: Planet, moon: boolean): View {
  const near = ease(8, 13, s), closer = moon ? ease(13.2, 17, s) : 0;
  const angle = home.angle + home.turn * s;
  const at = { x: home.radius * Math.cos(angle), y: home.radius * Math.sin(angle) };
  // The way in is even to the eye when each second multiplies the zoom by the same amount.
  const zoom = 13 ** near * 1.8 ** closer;
  // The planet closes on the middle of the screen at an even pace, whatever the zoom.
  const share = 1 - (1 - near) / zoom;
  return {
    x: at.x * share + closer * MOON_RADIUS * Math.cos(moonAngleAt(s)),
    y: at.y * share + closer * MOON_RADIUS * Math.sin(moonAngleAt(s)),
    zoom,
    planet: ease(8, 13.2, s),
    moon: moon ? ease(13.4, 17.4, s) : 0,
  };
}
