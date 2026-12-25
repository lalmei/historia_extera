import { colourOf, heatOf, type Colour } from '../components/skyScene.ts';
import { sampleStars, SKY_HEIGHT, SKY_WIDTH } from '../nightSky.ts';
import type { BirthStar, ExportGalaxy } from '../types.ts';

/** What is behind a world's globe: the stars seen from it, and the one it circles. */
export interface SystemSky {
  /** Directions, with the galaxy's centre at -z. Size in pixels. */
  stars: { x: number; y: number; z: number; size: number; colour: Colour }[];
  /** The angle is from its middle to its edge, in radians. */
  sun: { angle: number; colour: Colour };
}

const SUN_RADIUS_AU = 0.00465;
/** The galaxy's disk crosses the view from the lower left to the upper right, clear of the star. */
const TILT = 0.5;

/** The same stars, from the same seed, as the night sky on the world's cosmology page. */
export function systemSky(galaxy: ExportGalaxy, seed: number, star: BirthStar, orbitAu: number): SystemSky {
  return {
    sun: { angle: Math.asin(Math.min(1, (star.radiusSolar * SUN_RADIUS_AU) / orbitAu)), colour: colourOf(heatOf(star)) },
    stars: sampleStars(galaxy, seed).map(({ x, y, mag, bv }) => {
      const lon = (x / SKY_WIDTH - 0.5) * 2 * Math.PI, lat = (0.5 - y / SKY_HEIGHT) * Math.PI;
      const across = Math.cos(lat) * Math.sin(lon), up = Math.sin(lat);
      const bright = Math.min(1, Math.max(0.45, (8 - mag) / 6));
      // Ballesteros' formula, from colour index to kelvin.
      const kelvin = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
      return {
        x: across * Math.cos(TILT) - up * Math.sin(TILT),
        y: across * Math.sin(TILT) + up * Math.cos(TILT),
        z: -Math.cos(lat) * Math.cos(lon),
        size: 1.8 + 2.4 * bright ** 2,
        colour: colourOf(kelvin).map(c => c * bright) as unknown as Colour,
      };
    }),
  };
}
