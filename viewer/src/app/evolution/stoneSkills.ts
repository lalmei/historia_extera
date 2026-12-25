import type { Habitat } from './stoneAgeModel.ts';

// Each tick is a century. The same thresholds drive the simulation and the inspector.
export const PREREQUISITE = 0.28;
export const SKILLS = [
  'foraging',
  'toolmaking',
  'fire',
  'tracking',
  'cordage',
  'hunting',
  'shelter',
  'hides',
  'fishing',
  'herbalism',
  'preservation',
  'sewing',
  'nets',
  'watercraft',
  'navigation',
] as const;
export type Skill = (typeof SKILLS)[number];
export const index = Object.fromEntries(SKILLS.map((key, i) => [key, i])) as Record<Skill, number>;
type Technique = {
  requires: Skill[];
  en: string;
  fr: string;
  effect: [string, string];
  practice: (c: Habitat) => number;
};
const wet = (c: Habitat) => Math.min(1, c.rain / 1200);
const cold = (c: Habitat) => Math.max(0, Math.min(1, (20 - c.temperature) / 17));
export const hasFish = (c: Habitat) => (c.fish === undefined ? c.coast || c.lakeside : c.fish > 0.04);
const water = (c: Habitat) => (hasFish(c) ? 1 : 0);
export function canoeFishing(c: Habitat, s: Float32Array) {
  return hasFish(c) && s[index.fishing] >= PREREQUISITE && s[index.watercraft] >= PREREQUISITE;
}
export const techniques: Record<Skill, Technique> = {
  foraging: {
    requires: [],
    en: 'Foraging',
    fr: 'Cueillette',
    effect: [
      'Plants feed larger bands on fertile land.',
      'Les plantes nourrissent davantage de personnes en terre fertile.',
    ],
    practice: (c) => 0.3 + 0.7 * c.quality,
  },
  toolmaking: {
    requires: [],
    en: 'Stone tools',
    fr: 'Taille de la pierre',
    effect: [
      'Cutting tools improve food yield everywhere.',
      'Les outils augmentent les ressources alimentaires.',
    ],
    practice: () => 0.86,
  },
  fire: {
    requires: [],
    en: 'Fire tending',
    fr: 'Maîtrise du feu',
    effect: ['Fire protects against cold snaps.', 'Le feu protège des vagues de froid.'],
    practice: (c) => 0.46 + 0.54 * cold(c),
  },
  tracking: {
    requires: ['foraging'],
    en: 'Tracking',
    fr: 'Pistage',
    effect: ['Following game helps bands find new ground.', 'Suivre le gibier facilite les migrations.'],
    practice: (c) => 1 - 0.5 * wet(c),
  },
  cordage: {
    requires: ['foraging', 'toolmaking'],
    en: 'Cordage',
    fr: 'Cordages',
    effect: [
      'Plant fibres enable nets and sewing.',
      'Les fibres permettent de fabriquer filets et vêtements.',
    ],
    practice: (c) => wet(c),
  },
  hunting: {
    requires: ['tracking', 'toolmaking'],
    en: 'Hunting',
    fr: 'Chasse',
    effect: [
      'Game feeds bands where plants are scarce.',
      'Le gibier nourrit les groupes quand les plantes manquent.',
    ],
    practice: (c) => 0.5 + 0.5 * (1 - c.quality),
  },
  shelter: {
    requires: ['toolmaking', 'fire'],
    en: 'Shelter building',
    fr: 'Construction d’abris',
    effect: ['Shelters soften cold snaps.', 'Les abris atténuent le froid.'],
    practice: (c) => 0.28 + 0.5 * cold(c) + 0.22 * wet(c),
  },
  hides: {
    requires: ['hunting'],
    en: 'Hide working',
    fr: 'Travail des peaux',
    effect: [
      'Prepared skins enable fitted clothing.',
      'Les peaux préparées permettent de confectionner des vêtements.',
    ],
    practice: (c) => 0.16 + 0.84 * cold(c),
  },
  fishing: {
    requires: ['toolmaking'],
    en: 'Fishing',
    fr: 'Pêche',
    effect: [
      'Rivers, coasts and lakes provide a second food source.',
      'Les rivières, les côtes et les lacs fournissent du poisson.',
    ],
    practice: water,
  },
  herbalism: {
    requires: ['foraging'],
    en: 'Herbal remedies',
    fr: 'Plantes médicinales',
    effect: [
      'Local plants help people survive illness.',
      'Les plantes locales réduisent les pertes dues aux maladies.',
    ],
    practice: (c) => c.quality * wet(c),
  },
  preservation: {
    requires: ['fire', 'hunting'],
    en: 'Food preservation',
    fr: 'Conservation',
    effect: [
      'Stored food buffers drought and prey shortages.',
      'Les réserves atténuent les sécheresses et le manque de gibier.',
    ],
    practice: (c) => 0.3 + 0.4 * cold(c) + 0.3 * (1 - wet(c)),
  },
  sewing: {
    requires: ['hides', 'cordage'],
    en: 'Sewing',
    fr: 'Couture',
    effect: [
      'Clothing sustains larger bands in cold regions.',
      'Les vêtements permettent de vivre dans les régions froides.',
    ],
    practice: cold,
  },
  nets: {
    requires: ['cordage', 'fishing'],
    en: 'Net making',
    fr: 'Fabrication de filets',
    effect: [
      'Nets increase catches by coasts and lakes.',
      'Les filets améliorent les prises sur les côtes et les lacs.',
    ],
    practice: water,
  },
  watercraft: {
    requires: ['fire', 'fishing', 'toolmaking'],
    en: 'Fishing canoes',
    fr: 'Pirogues de pêche',
    effect: [
      'Dugouts reach fish on rivers, lakes and coasts. Crossings also require navigation.',
      'Les pirogues améliorent la pêche en eau douce et en mer. Les traversées exigent aussi la navigation.',
    ],
    practice: (c) => water(c) * Math.min(1, c.rain / 850),
  },
  navigation: {
    requires: ['watercraft', 'tracking'],
    en: 'Navigation',
    fr: 'Navigation',
    effect: [
      'With boats, navigators cross straits, then open sea as both skills grow.',
      'Avec des embarcations, les navigateurs traversent des détroits, puis la haute mer à mesure que ces savoirs progressent.',
    ],
    practice: (c) => Number(c.coast),
  },
};
const requirements = SKILLS.map((key) => techniques[key].requires.map((req) => index[req]));
export function canPractice(skills: ArrayLike<number>, i: number) {
  return requirements[i].every((r) => skills[r] >= PREREQUISITE);
}
// Read every prerequisite from the same snapshot. A technique learned this
// century cannot unlock another until the next generation of teachers.
export function practice(
  c: Habitat,
  skills: Float32Array,
  people: number,
  contact: number,
  heritage: number,
  random: () => number,
) {
  const before = skills.slice();
  const teachers = Math.min(1, people / 100);
  for (let i = 0; i < skills.length; i++) {
    const technique = techniques[SKILLS[i]];
    const use = canPractice(before, i) ? technique.practice(c) : 0;
    // Complex water skills can arrive with migrants. Independent invention
    // is sporadic, even where people already know the prerequisite techniques.
    if (use && before[i] === 0 && (i === index.watercraft || i === index.navigation)) {
      const chance = i === index.watercraft ? 0.024 : 0.009;
      if (random() > chance * use * (0.35 + 0.65 * teachers)) continue;
    }
    const gain =
      (use * (0.022 + 0.046 * teachers + 0.034 * contact) * (heritage === i ? 1.28 : 1)) /
      (1 + 0.28 * requirements[i].length);
    const decay = (0.006 + 0.016 * (1 - teachers)) * (1 - use) + (use < 0.2 ? 0.16 * (1 - use / 0.2) : 0);
    const value = before[i] + (1 - before[i]) * gain - before[i] * decay;
    skills[i] = value < 0.015 && value < before[i] ? 0 : Math.min(1, value);
  }
}
