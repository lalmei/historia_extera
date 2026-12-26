import type { Habitat } from './stoneAgeModel.ts';
import type { Farm } from './stoneAgriculture.ts';
import type { Stocks } from './stoneEcology.ts';
import { lean, neutral } from './stoneCharacter.ts';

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
// Skills took tens of millennia to accumulate, not a few dozen generations.
// This slows both practice and gradual forgetting, so what a people can
// sustain stays the same and only the time to get there changes.
const PACE = 0.1;
// Chance per century that a well-sized community in ideal surroundings works a
// technique out for itself. Everyone else has to learn it from a visitor.
const DISCOVERY = 0.012;
const RARE: Partial<Record<Skill, number>> = { watercraft: 0.006, navigation: 0.004 };
// Competence anyone picks up by living in the group. It keeps prerequisites
// alive, but only a focus takes a skill beyond it.
export const BASIC = 0.35;
const RUST = 0.03;

/** How far crops support people who do not look for food, from zero to one. */
export const surplus = (farm?: Farm) =>
  farm?.origin === undefined ? 0 : Math.min(1, farm.effort / 0.25);
const FIELDWORK: Skill[] = ['foraging', 'toolmaking', 'preservation'];
// Reaping, grinding and storing are daily work for growers in any climate.
const usefulness = (key: Skill, c: Habitat, farm?: Farm) =>
  farm?.origin !== undefined && FIELDWORK.includes(key)
    ? Math.max(0.9, techniques[key].practice(c))
    : techniques[key].practice(c);

/** How many skills a community can excel at. Foragers manage two to four,
 * depending on numbers. Crops free specialists to add two more, once a quarter
 * of the work goes into fields. Waiting for full farming would be circular, as
 * fields themselves take several mastered crafts. */
export function breadth(people: number, farm?: Farm) {
  const numbers = Math.max(0, Math.min(1, Math.log(people / 60) / Math.log(40)));
  return 2 + 2 * numbers + 2 * surplus(farm);
}

/** Share of attention per skill, from zero to one. The land decides what is
 * worth doing well, and past mastery makes people reluctant to switch. */
export function focus(
  c: Habitat,
  skills: Float32Array,
  limit: number,
  heritage: number,
  stocks?: Stocks,
  farm?: Farm,
  character: ArrayLike<number> = neutral(),
) {
  // Hunters without herds turn to plants. Growers need plants, tools and storage.
  const { game = 1, fish = 1 } = stocks ?? {};
  const worth: Partial<Record<Skill, number>> = {
    toolmaking: 0.8,
    tracking: Math.min(1, 0.3 + 1.2 * game),
    hunting: Math.min(1, 0.3 + 1.2 * game),
    foraging: 1.4 - 0.4 * game,
    fishing: Math.min(1, 0.4 + fish),
    nets: Math.min(1, 0.4 + fish),
    // Boats and steering are one way of life, which draws wanderers most.
    navigation: 1 + 0.8 * lean(character, 'wanderlust') + 0.4 * skills[index.watercraft],
    watercraft: 1 + 0.8 * lean(character, 'wanderlust') + 0.8 * skills[index.navigation],
  };
  if (farm?.origin !== undefined) for (const key of FIELDWORK) worth[key] = 1.8;
  const scores = SKILLS.map((key, i) => {
    const use = canPractice(skills, i) && skills[i] > 0 ? usefulness(key, c, farm) : 0;
    return use < 0.2 ? 0 : use * (worth[key] ?? 1) * (0.6 + 0.8 * skills[i]) * (heritage === i ? 1.2 : 1);
  });
  const weights = SKILLS.map(() => 0);
  let left = limit;
  for (const i of scores.map((_, k) => k).sort((a, b) => scores[b] - scores[a])) {
    if (left <= 0 || !scores[i]) break;
    weights[i] = Math.min(1, left);
    left -= weights[i];
  }
  return weights;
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
  character: ArrayLike<number> = neutral(),
  speed = 1,
  attention: number[] = SKILLS.map(() => 1),
  farm?: Farm,
  /** How much a people's way of life favours each skill (traditions.ts). */
  favour: (skill: number) => number = () => 1,
) {
  const curious = lean(character, 'learning'),
    settled = lean(character, 'tradition');
  const before = skills.slice();
  const teachers = Math.min(1, people / 100);
  for (let i = 0; i < skills.length; i++) {
    const technique = techniques[SKILLS[i]];
    const use = canPractice(before, i) ? usefulness(SKILLS[i], c, farm) : 0;
    // Knowing the prerequisites makes an invention possible, never certain.
    if (use && before[i] === 0 && requirements[i].length) {
      const chance = (RARE[SKILLS[i]] ?? DISCOVERY) * speed * Math.exp(1.8 * curious - 1.4 * settled);
      if (random() > chance * use * (0.35 + 0.65 * teachers)) continue;
    }
    const gain =
      // Settled specialists teach full time, and learn up to four times faster.
      (PACE * speed * (1 + 3 * surplus(farm)) * (1 + 0.8 * curious - 0.4 * settled) * use * (0.022 + 0.046 * teachers + 0.034 * contact) * (heritage === i ? 1.28 : 1) * favour(i)) /
      (1 + 0.28 * requirements[i].length);
    const decay =
      (PACE * speed * (0.006 + 0.016 * (1 - teachers)) * (1 - use) +
        (use < 0.2 ? 0.04 * (1 - use / 0.2) : 0)) *
      (1 - 0.8 * settled);
    // Without a focus, a skill is learned only to a basic level, and rusts
    // back to it from any greater mastery.
    const ceiling = BASIC + (1 - BASIC) * attention[i];
    const value =
      before[i] +
      Math.min(Math.max(0, ceiling - before[i]), (1 - before[i]) * gain) -
      before[i] * decay -
      Math.max(0, before[i] - ceiling) * RUST * speed * (1 - settled);
    skills[i] = value < 0.015 && value < before[i] ? 0 : Math.min(1, value);
  }
}
