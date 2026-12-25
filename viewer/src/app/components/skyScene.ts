import type { DustSystem, Planet } from './dustScene.ts';

/** The rest of the system behind the finished world: its star, and the planets shining by it. */

const SUN_RADIUS_AU = 0.00465;
const EARTH_RADIUS_AU = 4.26e-5;
/** Height of the view, in radians. The star is as large in it as it is in the world's own sky. */
const VIEW = 0.61;

export type Colour = readonly [number, number, number];

/** Kelvin, from how much light comes off how much surface. */
export const heatOf = ({ radiusSolar, luminositySolar }: DustSystem['star']) =>
  5772 * (luminositySolar / radiusSolar ** 2) ** 0.25;

const HEATS: readonly (readonly [number, Colour])[] = [
  [2600, [1, 0.56, 0.27]], [3500, [1, 0.71, 0.44]], [4500, [1, 0.83, 0.65]],
  [5800, [1, 0.95, 0.89]], [6600, [0.98, 0.97, 1]], [7600, [0.85, 0.9, 1]],
];

/** The colour a star of this heat looks. */
export function colourOf(kelvin: number): Colour {
  const i = HEATS.findIndex(([heat]) => heat >= kelvin);
  if (i === 0) return HEATS[0][1];
  if (i < 0) return HEATS[HEATS.length - 1][1];
  const [low, from] = HEATS[i - 1], [high, to] = HEATS[i], share = (kelvin - low) / (high - low);
  return [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * share) as unknown as Colour;
}

/** Pixels from the middle of the star to its edge, seen from the world, in a view this high. */
export const starSize = ({ star, home }: DustSystem, height: number) =>
  (Math.asin(Math.min(1, (star.radiusSolar * SUN_RADIUS_AU) / home.semiMajorAxisAu)) / VIEW) * height;

export interface Wanderer {
  /** Angle from the star, 0 to pi. */
  apart: number;
  /** 0 to 1. The steps are of equal ratio, as they are to the eye. */
  bright: number;
  massEarth: number;
}

/** The other planets as the world sees them, on the orbits the dust left them on. Ours is first in `planets`. */
export function wanderersAt(s: number, { home, neighbours }: DustSystem, planets: Planet[]): Wanderer[] {
  const angleOf = (p: Planet) => p.angle + p.turn * s;
  return neighbours.map((body, i) => {
    const angle = angleOf(planets[i + 1]) - angleOf(planets[0]), far = body.semiMajorAxisAu, ours = home.semiMajorAxisAu;
    // The world is at (ours, 0) and the star at the origin.
    const x = far * Math.cos(angle) - ours, y = far * Math.sin(angle), away = Math.hypot(x, y);
    const apart = Math.acos(Math.min(1, Math.max(-1, -x / away)));
    // Light caught, against what the star itself sends us. A half-lit face on average.
    const wide = (body.radiusEarth ?? Math.cbrt(body.massEarth)) * EARTH_RADIUS_AU;
    const light = (wide * wide * ours * ours) / (4 * far * far * away * away);
    return { apart, bright: Math.min(1, Math.max(0, (Math.log10(light) + 14.5) / 7)), massEarth: body.massEarth };
  });
}
