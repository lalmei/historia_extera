import type { ExportWorld, WorldBirth } from './types.ts';

/**
 * Whether what the engine says today about a seed is still the world an export holds.
 *
 * An export from before the formation account can have it told from its seed, but only if the engine
 * has not since come to make another world of that seed.
 */
export function sameWorld(birth: WorldBirth, world: ExportWorld): boolean {
  const c = world.cosmology;
  return Boolean(c)
    && birth.name === world.name
    && birth.kind === world.kind
    && birth.star.class === c.starClass
    && birth.star.radiusSolar === c.starRadiusSolar
    && birth.home.semiMajorAxisAu === c.orbitalDistanceAu
    && birth.home.massEarth === (c.parentGiantMassEarth ?? c.worldMassEarth);
}
