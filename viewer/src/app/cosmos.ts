import { translateIn } from './i18n/translations.ts';
import type { ExportGalaxy, WorldBirth } from './types.ts';

/** What comes before a world's own formation: the universe, then the galaxy its star is born in. */
export type CosmicStageKind =
  | 'BigBang'
  | 'Inflation' | 'Quarks' | 'Nucleons' | 'Neutrinos' | 'Nuclei'
  | 'FirstLight' | 'FirstStars'
  | 'GalaxyForms' | 'GalaxyEvolves' | 'Homeward';

/** The steps of the first three minutes. */
export const FIRST_MINUTES: readonly CosmicStageKind[] = ['Inflation', 'Quarks', 'Nucleons', 'Neutrinos', 'Nuclei'];
/** The same for every world, so they can be told before anything is known of this one. */
export const SHARED_STAGES: readonly CosmicStageKind[] = ['BigBang', ...FIRST_MINUTES, 'FirstLight', 'FirstStars'];
export const COSMIC_STAGES: readonly CosmicStageKind[] = [...SHARED_STAGES, 'GalaxyForms', 'GalaxyEvolves', 'Homeward'];

/** How much of a second of the scene passes in one of the reader's. There is more to read here than in what follows. */
export const COSMOS_PACE = 0.5;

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
