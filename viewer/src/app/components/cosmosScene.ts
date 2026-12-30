import { COSMIC_STAGES, type CosmicStageKind } from '../cosmos.ts';
import { armPitch, barOf } from '../galaxyShape.ts';
import type { ExportGalaxy } from '../types.ts';
import { ease, randomStream, STAGE_SECONDS } from './dustScene.ts';

/**
 * From the Big Bang to the star, as numbers for a shader. Like the dust that follows, it is staged and
 * not simulated: a point's place depends on the time alone.
 *
 * Lengths are in the scene's own unit, which the dust uses for the edge of its disk.
 */

/** When a stage begins, in seconds. */
export const beginsAt = (kind: CosmicStageKind) => COSMIC_STAGES.indexOf(kind) * STAGE_SECONDS;
/** The star is born, and the dust takes over. */
export const COSMOS_END = COSMIC_STAGES.length * STAGE_SECONDS;

const POINTS = 14400;
/** Drawn large enough to be told apart: quarks, in threes, in twelves that could each make a helium nucleus. */
const LARGE = 1200;
const HELIUM = 12;
/** One twelve in four becomes helium, as a quarter of matter did by weight. */
const HELIUM_EVERY = 4;
/** Numbers per point: four groups of four, in the order the shader takes them. */
export const POINT_STRIDE = 16;

type Vector = [number, number, number];

function inBall(random: () => number, radius: number): Vector {
  const up = random() * 2 - 1, around = random() * 2 * Math.PI, r = radius * Math.cbrt(random());
  const flat = r * Math.sqrt(1 - up * up);
  return [flat * Math.cos(around), flat * Math.sin(around), r * up];
}

/** The young universe, the same for every world. */
export function pointsOf(): Float32Array {
  const random = randomStream(1);
  // Threads of matter, and the knots where they cross. The first knot becomes the galaxy's middle.
  const knots: Vector[] = [[0, 0, 0], ...Array.from({ length: 25 }, () => inBall(random, 1.25))];
  const gap = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const threads = knots.flatMap((from, i) => knots
    .map((to, j) => ({ from, to, j, long: gap(from, to) }))
    .filter(({ j }) => j !== i).sort((a, b) => a.long - b.long).slice(0, 3));

  const out = new Float32Array(POINTS * POINT_STRIDE);
  let nucleon: Vector = [0, 0, 0], nucleus: Vector = [0, 0, 0];
  for (let i = 0; i < POINTS; i++) {
    const large = i < LARGE, twelve = Math.floor(i / HELIUM), helium = large && twelve % HELIUM_EVERY === 0;
    const third = Math.floor(i / 3) % 4;
    if (i % HELIUM === 0) nucleus = inBall(random, 1.5);
    if (i % 3 === 0 || !large) nucleon = helium ? add(nucleus, inBall(random, 0.35)) : inBall(random, large ? 1.5 : 2.2);
    // Where the three quarks end up. Four nucleons touch when they are a helium nucleus.
    const packed: Vector = helium
      ? add(nucleus, ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]][third] as Vector).map((c) => c * 0.014) as Vector)
      : nucleon;
    const thread = threads[Math.floor(random() * threads.length)];
    // Most of it has slid down to one end.
    const along = random() < 0.6 ? 0.25 * random() ** 2 : random(), loose = inBall(random, 0.02 + 0.05 * random() ** 3);
    const web = thread.from.map((c, k) => c + (thread.to[k] - c) * along + loose[k]) as Vector;
    out.set([
      ...nucleon, random(),
      ...packed, large ? (helium && third < 2 ? 2 : 1) : 0,
      ...web, random(),
      // Quarks come in three colours, a third of a turn apart. The rest are light and lighter things.
      large ? (i % 3) : random() * 3, random() * 2 * Math.PI, random(), Math.min(1, Math.hypot(...web) / 1.25),
    ], i * POINT_STRIDE);
  }
  return out;
}

const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export interface GalaxyScene {
  /** Radius, angle, height, and 0 for the old middle to 1 for the disk; one for each point. */
  stars: Float32Array;
  /** Arms, the tangent of their pitch, how long the bar is (0 for none), and scene lengths in a kiloparsec. */
  shape: [arms: number, pitch: number, bar: number, unit: number];
  smooth: boolean;
  home: { radius: number; angle: number; height: number; turn: number };
}

/** Radians a second. Stars all go about as fast, so the inner ones get round sooner. Trails the arms. */
export const galaxyTurn = (radius: number) => -0.15 / (radius + 0.12);

/** This world's galaxy, by the shape and size the engine gave it. */
export function galaxyOf(galaxy: ExportGalaxy): GalaxyScene {
  const { location, diskScaleLengthKpc: length } = galaxy, smooth = galaxy.morphology === 'Elliptical';
  const random = randomStream(Math.round(galaxy.stellarMassSolar / 1e4) ^ Math.round(location.azimuthRad * 1e6));
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const reach = Math.max((smooth ? 3.6 : 4.6) * length, 1.15 * location.galactocentricRadiusKpc), unit = 0.95 / reach;
  const bulge = smooth ? 1 : galaxy.bulgeToDiskMass / (1 + galaxy.bulgeToDiskMass);
  const stars = new Float32Array(POINTS * 4);
  for (let i = 0; i < POINTS; i++) {
    const old = random() < bulge;
    let radius: number, height: number;
    if (old) {
      // A few stars far out, most of them close in.
      const size = smooth ? 0.62 * length * unit : 0.055;
      const [x, y, z] = inBall(random, 1), long = Math.hypot(x, y, z) || 1;
      const r = Math.min(1.05, size * -Math.log(1 - random() * random()) * (smooth ? 2.6 : 1.8));
      radius = r * Math.hypot(x, y) / long;
      height = (r * z / long) * (smooth ? galaxy.axisRatio : 0.75);
    } else {
      do radius = -length * Math.log((1 - random()) * (1 - random())) * unit; while (radius > 1.05);
      height = normal() * (galaxy.thinDiskScaleHeightPc / 1000) * unit * 0.7;
    }
    stars.set([radius, random() * 2 * Math.PI, height, old ? 0 : 1], i * 4);
  }
  const radius = location.galactocentricRadiusKpc * unit;
  return {
    stars, smooth,
    shape: [
      smooth ? 0 : galaxy.spiralArmCount, armPitch(galaxy), (barOf(galaxy)?.halfKpc ?? 0) * unit, unit,
    ],
    home: { radius, angle: location.azimuthRad, height: (location.heightPc / 1000) * unit, turn: galaxyTurn(radius) },
  };
}

/** How far the galaxy's pattern has yet to turn. It keeps pace with our star, and both end where the export has them. */
export const patternAt = (s: number, home: GalaxyScene['home']) => home.turn * (Math.min(s, COSMOS_END) - COSMOS_END);

/** Where our star is, or the gas that will be. */
export function homeAt(s: number, home: GalaxyScene['home']): Vector {
  const angle = home.angle + patternAt(s, home);
  return [home.radius * Math.cos(angle), home.radius * Math.sin(angle), home.height];
}

const ZOOM = 600;

/** The camera: still until the galaxy is done, then in to our star. */
export function cosmosView(s: number, home?: GalaxyScene['home']): { look: Vector; zoom: number; near: number } {
  const near = home ? ease(beginsAt('Homeward') + 0.2, COSMOS_END - 0.6, s) : 0, zoom = ZOOM ** near;
  const share = near && 1 - (1 - near) / zoom;
  return { look: home ? homeAt(s, home).map((c) => c * share) as Vector : [0, 0, 0], zoom, near };
}

/** Where a place shows, right and down from the view's middle: from above and from the south, a little tilted. As `POINT` does it. */
export function onScreen([east, north, up]: readonly number[]): [number, number] {
  const down = -north * 0.42 - up * 0.907;
  return [0.97 * east + 0.242 * down, -0.242 * east + 0.97 * down];
}

/** How large the universe on screen is, against its size once it fills it. */
export function spaceAt(s: number): number {
  const born = 0.9, small = 0.2;
  if (s < born) return 0.004;
  const burst = 0.004 + (small - 0.004) * (1 - Math.exp((born - s) / 0.7));
  // Each second of inflation multiplies it.
  return burst * (1 / small) ** ease(beginsAt('Inflation'), beginsAt('Quarks'), s) * (1 + 0.012 * Math.max(0, s - beginsAt('Quarks')));
}

/** The glow of everything while it is hot: how strong, how far across, and its colour. */
export function glowAt(s: number): { strength: number; radius: number; colour: Vector } {
  const flash = s < 0.9 ? 0.7 * ease(0, 0.9, s) : 0.7 + 0.3 * Math.exp((0.9 - s) / 0.6);
  const clears = 1 - ease(beginsAt('FirstLight') + 0.6, beginsAt('FirstStars') - 0.3, s);
  const heats: [number, Vector][] = [
    [0, [0.86, 0.91, 1]], [beginsAt('Quarks'), [1, 0.94, 0.8]], [beginsAt('Neutrinos'), [1, 0.76, 0.42]],
    [beginsAt('FirstLight'), [1, 0.55, 0.24]], [beginsAt('FirstStars'), [0.75, 0.2, 0.08]],
  ];
  const next = heats.findIndex(([at]) => at > s), [to, hot] = heats[next < 0 ? heats.length - 1 : next];
  const [from, was] = heats[next < 0 ? heats.length - 1 : next - 1], share = to > from ? (s - from) / (to - from) : 1;
  return {
    strength: flash * clears * (1 - 0.3 * ease(beginsAt('Inflation'), beginsAt('Nucleons'), s)),
    // The flash runs ahead of what it lights.
    radius: 0.03 + 1.7 * spaceAt(s) + 0.35 * Math.max(0, s - 0.9) * Math.exp((0.9 - s) / 0.45),
    colour: was.map((c, i) => c + (hot[i] - c) * share) as Vector,
  };
}
