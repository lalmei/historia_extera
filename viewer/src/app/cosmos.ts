import { COSMIC_STAGES, SHARED_STAGES, type CosmicStageKind } from './cosmicStages.ts';
import { translateIn } from './i18n/translations.ts';
import type { ExportGalaxy, WorldBirth } from './types.ts';

export interface ToldCosmos {
  kind: CosmicStageKind;
  title: string;
  text: string;
  /** What is still there to show it, or how sure anyone is. */
  clue: string;
  when: string;
}

const LIGHT_YEARS_PER_KPC = 3261.6;

/** The opening in words, as far as it can be told. Without a world it stops at the first stars. */
export function tellCosmos(world: { name: string; galaxy: ExportGalaxy } | undefined, language: string): ToldCosmos[] {
  const rough = (value: number) => Number(value.toPrecision(2)).toLocaleString(language);
  const galaxy = world?.galaxy;
  const values: Record<string, string | number> = world && galaxy ? {
    name: world.name,
    mass: rough(galaxy.stellarMassSolar / 1e9),
    arms: galaxy.spiralArmCount,
    distance: rough(galaxy.location.galactocentricRadiusKpc * LIGHT_YEARS_PER_KPC),
  } : {};
  return (galaxy ? COSMIC_STAGES : SHARED_STAGES).map((kind) => {
    const tr = (key: string) => translateIn(language, 'cosmos', `${kind}.${key}`, values);
    const own = (key: string) => tr(kind === 'GalaxyEvolves' ? `${key}.${galaxy!.morphology}` : key);
    return {
      kind,
      title: tr('title'),
      text: own('text'),
      clue: own('clue'),
      when: tr('when'),
    };
  });
}

export type Cosmic = Pick<WorldBirth, 'galaxy' | 'star'>;
