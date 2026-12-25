import { ease, randomStream, STAGE_SECONDS, type DustSystem } from './dustScene.ts';
import type { FormationStageKind } from '../types.ts';

/**
 * The world once it is whole: magma under steam, rain, falling rock, land and air. Staged like the
 * dust, from the time alone. Directions are seen from the centre, with x right, y down and z towards us.
 */

export type Vec3 = readonly [number, number, number];

/** Seconds into the story at which each stage of the surface starts. */
export interface SurfaceTimes {
  magma: number;
  rain: number;
  rocks: number;
  land: number;
  life: number;
  air: number;
  gathered: number;
}

export function surfaceTimes({ stages }: DustSystem): SurfaceTimes {
  const at = (kind: FormationStageKind) => {
    const i = stages.indexOf(kind);
    return (i < 0 ? stages.length : i) * STAGE_SECONDS;
  };
  return {
    magma: at('MagmaOcean'), rain: at('FirstRain'), rocks: at('Bombardment'), land: at('Continents'),
    life: at('Life'), air: at('Oxygen'), gathered: at('Supercontinent'),
  };
}

/** How far each change has gone, 0 to 1. */
export interface Surface {
  /** Melt that has a crust over it, and the glow left in what has not. */
  crust: number;
  heat: number;
  /** Sky closed by steam, and the rain falling out of it. */
  steam: number;
  rain: number;
  /** How high the sea stands over the first crust. */
  sea: number;
  life: number;
  /** Iron rusting in the sea, then the clear sea and blue air after it. */
  rust: number;
  blue: number;
  /** Heat showing through the supercontinent. */
  rift: number;
}

export function surfaceAt(s: number, at: SurfaceTimes): Surface {
  const { magma, rain, rocks, land, life, air, gathered } = at;
  return {
    crust: ease(magma + 0.2, magma + 4.4, s),
    heat: 1 - ease(magma + 1.5, rain + 2.5, s),
    steam: ease(magma + 1.6, rain + 0.6, s) * (1 - ease(rain + 2, rocks + 0.4, s)),
    rain: ease(rain, rain + 1, s) * (1 - ease(rain + 3, rocks + 0.4, s)),
    sea: 0.75 * ease(rain + 1.2, rocks + 0.6, s) + 0.25 * ease(rocks + 2, land + 3, s),
    life: ease(life + 0.3, life + 3.6, s),
    rust: ease(air, air + 1.7, s) * (1 - ease(air + 2.1, gathered, s)),
    blue: ease(air + 1.8, gathered + 0.3, s),
    rift: ease(gathered + 2, gathered + 4.5, s),
  };
}

/** The pole, leaning as the disk does. */
export const POLE: Vec3 = [0.235, -0.94, 0.247];
const SPIN = 0.16;
/** Radians turned. It starts from rest, so that the melt left by the collision does not jump. */
export const spinAt = (s: number, { magma, gathered }: SurfaceTimes) => {
  // It slows once the supercontinent faces us, which may be on show for a while.
  const over = Math.max(0, s - gathered - 3);
  const u = Math.max(0, s - magma) - 0.9 * (over - (1 - Math.exp(-over)));
  return SPIN * (u < 2 ? (u * u) / 4 : u - 1);
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => {
  const long = Math.hypot(...v) || 1;
  return [v[0] / long, v[1] / long, v[2] / long];
};
export const angleBetween = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

/** `v` turned about the pole. */
export function turned(v: Vec3, angle: number): Vec3 {
  const [x, y, z] = v, [a, b, c] = unit(POLE), cos = Math.cos(angle), sin = Math.sin(angle);
  const along = dot(v, [a, b, c]) * (1 - cos);
  return [
    x * cos + (b * z - c * y) * sin + a * along,
    y * cos + (c * x - a * z) * sin + b * along,
    z * cos + (a * y - b * x) * sin + c * along,
  ];
}

/** From where a point is seen to where it is on the ground, as columns for a shader. */
export const groundFromSeen = (spin: number) =>
  [turned([1, 0, 0], -spin), turned([0, 1, 0], -spin), turned([0, 0, 1], -spin)].flat();

export const HITS = 16;
/** Seconds a falling rock is in sight. */
const FALL = 0.7;

export interface Hit {
  time: number;
  /** Where it lands, as seen then, and on the ground. */
  seen: Vec3;
  ground: Vec3;
  /** Radians across the glow it leaves. */
  size: number;
  /** Where it comes from, off to one side. */
  from: Vec3;
}

const seedOf = ({ home }: DustSystem) => Math.round(home.semiMajorAxisAu * 1e6 + home.massEarth * 1e3);

/** The falling rock, thinning out into the stage after it, all on the side we see. */
export function hitsOf(system: DustSystem, at: SurfaceTimes): Hit[] {
  const random = randomStream(0x2f6e2b1 ^ seedOf(system));
  return Array.from({ length: HITS }, (_, i) => {
    const time = at.rocks + 0.7 + 6 * (i / (HITS - 1)) ** 1.6;
    const out = 0.8 * Math.sqrt(random()), around = 2 * Math.PI * random();
    const seen: Vec3 = [out * Math.cos(around), out * Math.sin(around), Math.sqrt(1 - out * out)];
    const side = random() - 0.5;
    return {
      time, seen,
      ground: turned(seen, -spinAt(time, at)),
      size: 0.05 + 0.13 * random() ** 2,
      from: unit([seen[0] + 1.6 * side, seen[1] - 0.9, seen[2] + 0.5]),
    };
  });
}

/** Where a rock is on its way down, in radii of the world. Nothing before it is in sight or after it lands. */
export function fallAt(hit: Hit, s: number): Vec3 | undefined {
  const left = hit.time - s;
  if (left <= 0 || left > FALL) return undefined;
  return [0, 1, 2].map((i) => hit.seen[i] + 3.4 * left * hit.from[i]) as unknown as Vec3;
}

export const LANDS = 7;

export interface Land {
  /** Where it rises, and its place in the supercontinent. */
  from: Vec3;
  to: Vec3;
  radius: number;
  born: number;
}

/** Continents that rise apart and end as one, facing us while that is told. */
export function landsOf(system: DustSystem, at: SurfaceTimes): Land[] {
  const random = randomStream(0x6c8e9cf5 ^ seedOf(system));
  const middle = turned([-0.08, -0.06, 0.995], -spinAt(at.gathered + 3, at));
  const risen: Vec3[] = [];
  const phase = 2 * Math.PI * random();
  return Array.from({ length: LANDS }, (_, i) => {
    // The first few rise in sight. Each keeps as clear of the others as a few tries allow.
    let from: Vec3 = [0, 0, 1], best = -1;
    for (let tries = 0; tries < 12; tries++) {
      const z = i < 3 ? 0.55 + 0.4 * random() : 2 * random() - 1;
      const around = 2 * Math.PI * random(), out = Math.sqrt(1 - z * z);
      const ground = turned([out * Math.cos(around), out * Math.sin(around), z], -spinAt(at.land + 3, at));
      const clear = Math.min(Math.PI, ...risen.map((other) => angleBetween(other, ground)));
      if (clear > best) [from, best] = [ground, clear];
    }
    risen.push(from);
    const around = phase + (2 * Math.PI * i) / (LANDS - 1), out = i ? 0.42 + 0.14 * random() : 0;
    const side = unit([middle[2], 0, -middle[0]]);
    const up: Vec3 = [
      middle[1] * side[2] - middle[2] * side[1],
      middle[2] * side[0] - middle[0] * side[2],
      middle[0] * side[1] - middle[1] * side[0],
    ];
    const to = unit([0, 1, 2].map((k) =>
      middle[k] + Math.tan(out) * (Math.cos(around) * side[k] + Math.sin(around) * up[k])) as unknown as Vec3);
    return { from, to, radius: 0.3 + 0.12 * random(), born: at.land + 0.2 + 0.35 * i };
  });
}

/** Where a continent is on the ground, and how wide it has grown. */
export function landAt({ from, to, radius, born }: Land, s: number, at: SurfaceTimes): [...Vec3, number] {
  const gone = ease(at.life, at.gathered + 2.6, s), apart = angleBetween(from, to);
  const [a, b] = Math.sin(apart) < 1e-3
    ? [1 - gone, gone]
    : [Math.sin((1 - gone) * apart) / Math.sin(apart), Math.sin(gone * apart) / Math.sin(apart)];
  const [x, y, z] = unit([a * from[0] + b * to[0], a * from[1] + b * to[1], a * from[2] + b * to[2]]);
  return [x, y, z, radius * ease(born, born + 3.5, s)];
}
