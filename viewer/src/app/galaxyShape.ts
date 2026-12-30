import type { ExportGalaxy } from './types.ts';

/**
 * Where the arms and the bar of a galaxy lie. The night sky, the map in the cosmology panel and the opening of a
 * world's birth all draw the same galaxy, so they all ask here. The arms are those of `HostGalaxy` in the engine.
 */
export const SOLAR_NEIGHBORHOOD_KPC = 8;
/** How far from the middle of an arm counts as inside it, in radians around the galaxy. */
export const ARM_HALF_WIDTH = 0.22;
/** The spread of an arm's light around its middle, in radians. */
export const ARM_SPREAD = ARM_HALF_WIDTH / 1.5;
/** The arms wind on inwards from here without end, so they stop. */
export const ARM_INNER_KPC = 0.5;

export const armPitch = (galaxy: ExportGalaxy) => Math.tan(Math.max(0.05, (galaxy.spiralPitchDeg * Math.PI) / 180));

/** The angle of an arm at a distance from the middle, counted against the clock from east. */
export function spiralArmAngle(galaxy: ExportGalaxy, arm: number, radiusKpc: number): number {
  if (galaxy.spiralArmCount <= 0) return 0;
  const phase = Math.log(Math.max(ARM_INNER_KPC, radiusKpc) / SOLAR_NEIGHBORHOOD_KPC) / armPitch(galaxy);
  return (2 * Math.PI * arm) / galaxy.spiralArmCount + phase;
}

/** The bar, from the middle to either end. The engine gives none of this: it is as long as its cleared inner disk allows, and arms start at its ends. */
export function barOf(galaxy: ExportGalaxy): { halfKpc: number; angle: number } | undefined {
  if (galaxy.morphology !== 'BarredSpiral') return undefined;
  const halfKpc = 0.55 * galaxy.innerHabitableRadiusKpc;
  return { halfKpc, angle: spiralArmAngle(galaxy, 0, halfKpc) };
}
