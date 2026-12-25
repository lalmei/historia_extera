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

/** The land the plates start from: a map from the north-west, 128 at the shore and 20 m a step. */
export interface StartLand {
  width: number;
  height: number;
  level: Uint8Array;
}

export const LANDS = 7;

export interface Land {
  /** Where it rises, and its place in the supercontinent. */
  from: Vec3;
  to: Vec3;
  born: number;
}

export interface Lands {
  lands: Land[];
  /** The map's own axes (0° east, 90° east, north) as they lie on the ground. */
  axes: readonly [Vec3, Vec3, Vec3];
}

const sum = (parts: readonly (readonly [number, Vec3])[]): Vec3 =>
  [0, 1, 2].map((k) => parts.reduce((all, [much, v]) => all + much * v[k], 0)) as unknown as Vec3;

/** Points spread evenly over the dry land, on the map's own axes. */
function dryPoints({ width, height, level }: StartLand): Vec3[] {
  const points: Vec3[] = [], rows = 64;
  for (let j = 0; j < rows; j++) {
    const lat = Math.PI * (0.5 - (j + 0.5) / rows), columns = Math.max(1, Math.round(2 * rows * Math.cos(lat)));
    for (let i = 0; i < columns; i++) {
      const along = (i + 0.5) / columns, lon = 2 * Math.PI * (along - 0.5);
      const at = Math.floor(((j + 0.5) / rows) * height) * width + Math.floor(along * width);
      if (level[at] > 128) points.push([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]);
    }
  }
  return points;
}

/** Middles of `LANDS` pieces of about the same size. */
function piecesOf(points: Vec3[]): Vec3[] {
  const far = (p: Vec3, middles: Vec3[]) => Math.min(...middles.map((m) => angleBetween(p, m)));
  let middles = [unit(sum(points.map((p) => [1, p] as const)))];
  while (middles.length < LANDS) {
    middles.push(points.reduce((best, p) => (far(p, middles) > far(best, middles) ? p : best)));
  }
  for (let round = 0; round < 12; round++) {
    const own: Vec3[][] = middles.map(() => []);
    for (const p of points) {
      own[middles.reduce((best, m, i) => (dot(p, m) > dot(p, middles[best]) ? i : best), 0)].push(p);
    }
    middles = middles.map((m, i) => (own[i].length ? unit(sum(own[i].map((p) => [1, p] as const))) : m));
  }
  return middles;
}

/** Pieces of the first supercontinent that rise apart and end in their places, on the side facing us while that is told. */
export function landsOf(system: DustSystem, at: SurfaceTimes, start: StartLand): Lands {
  const points = dryPoints(start);
  if (!points.length) throw new Error('no land to start from');
  const north = unit(POLE), seen = turned([0, 0, 1], -spinAt(at.gathered + 3, at));
  const facing = unit(sum([[1, seen], [-dot(seen, north), north]]));
  // The screen's y runs down, so the third axis is this way round.
  const east: Vec3 = [
    facing[1] * north[2] - facing[2] * north[1],
    facing[2] * north[0] - facing[0] * north[2],
    facing[0] * north[1] - facing[1] * north[0],
  ];
  const middle = sum(points.map((p) => [1, p] as const)), lon = Math.atan2(middle[1], middle[0]);
  const axes = [
    sum([[Math.cos(lon), facing], [-Math.sin(lon), east]]),
    sum([[Math.sin(lon), facing], [Math.cos(lon), east]]),
    north,
  ] as const;

  const random = randomStream(0x6c8e9cf5 ^ seedOf(system));
  const risen: Vec3[] = [];
  const lands = piecesOf(points).map((place, i) => {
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
    const to = unit(sum([[place[0], axes[0]], [place[1], axes[1]], [place[2], axes[2]]]));
    return { from, to, born: at.land + 0.2 + 0.35 * i };
  });
  return { lands, axes };
}

/** Where a piece is on the ground, and how much of it has risen. */
export function landAt({ from, to, born }: Land, s: number, at: SurfaceTimes): [...Vec3, number] {
  const gone = ease(at.life, at.gathered + 2.6, s), apart = angleBetween(from, to);
  const [a, b] = Math.sin(apart) < 1e-3
    ? [1 - gone, gone]
    : [Math.sin((1 - gone) * apart) / Math.sin(apart), Math.sin(gone * apart) / Math.sin(apart)];
  const [x, y, z] = unit([a * from[0] + b * to[0], a * from[1] + b * to[1], a * from[2] + b * to[2]]);
  return [x, y, z, ease(born, born + 3.5, s)];
}

/** How far the seams between the pieces have closed. */
export const joinedAt = (s: number, at: SurfaceTimes) => ease(at.gathered + 1.8, at.gathered + 3, s);
