// Apart from their words, which the scene's worker has no use for and the film of it cannot load.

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
