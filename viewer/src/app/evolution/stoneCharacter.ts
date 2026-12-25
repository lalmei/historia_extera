import { randomStream } from './stoneAgeModel.ts';

// What a people is like, as opposed to what it knows (skills) or lives on
// (emphases). The first six are the dispositions recorded history already
// uses. Each helps in some circumstances and costs something in others, so no
// single character wins everywhere. One half is neutral.
export const CHARACTER = [
  'aggression',
  'wanderlust',
  'piety',
  'tradition',
  'trade',
  'learning',
  'stewardship',
  'sharing',
] as const;
export type Trait = (typeof CHARACTER)[number];
export const trait = Object.fromEntries(CHARACTER.map((key, i) => [key, i])) as Record<Trait, number>;
export const neutral = () => CHARACTER.map(() => 0.5);

type Label = { name: [string, string]; effect: [string, string] };
export const characters: Record<Trait, Label> = {
  aggression: {
    name: ['Aggression', 'Agressivité'],
    effect: [
      'Takes land from other peoples and holds its own, but has fewer visitors to learn from.',
      'Prend des terres aux autres peuples et défend les siennes, mais reçoit moins de visiteurs.',
    ],
  },
  wanderlust: {
    name: ['Wanderlust', 'Goût du voyage'],
    effect: [
      'Leaves sooner and sails further, but loses more people on the way.',
      'Part plus tôt et navigue plus loin, mais perd plus de monde en route.',
    ],
  },
  piety: {
    name: ['Piety', 'Piété'],
    effect: [
      'Shared rites keep distant groups one people, but sacred ground is hard to leave.',
      'Des rites communs unissent les groupes éloignés, mais on quitte mal une terre sacrée.',
    ],
  },
  tradition: {
    name: ['Tradition', 'Tradition'],
    effect: [
      'Forgets little and resists absorption, but discovers little.',
      'Oublie peu et résiste à l’assimilation, mais découvre peu.',
    ],
  },
  trade: {
    name: ['Trade', 'Échange'],
    effect: [
      'Visits often and finds help in a drought, but illness travels too.',
      'Visite souvent et trouve de l’aide en cas de sécheresse, mais les maladies circulent aussi.',
    ],
  },
  learning: {
    name: ['Learning', 'Apprentissage'],
    effect: [
      'Discovers and masters skills sooner, at some cost in food.',
      'Découvre et maîtrise plus vite les savoirs, au prix d’un peu de nourriture.',
    ],
  },
  stewardship: {
    name: ['Stewardship', 'Préservation'],
    effect: [
      'Spares herds and plants so they last, but feeds fewer people today.',
      'Ménage le gibier et les plantes, mais nourrit moins de monde aujourd’hui.',
    ],
  },
  sharing: {
    name: ['Sharing', 'Partage'],
    effect: [
      'Pools food, so disasters kill fewer, but gathers a little less.',
      'Met la nourriture en commun, ce qui limite les morts, mais en récolte un peu moins.',
    ],
  },
};

const unit = (x: number) => Math.max(0.02, Math.min(0.98, x));

/** How far a people leans from neutral, from −0.5 to 0.5. */
export const lean = (character: ArrayLike<number>, key: Trait) => character[trait[key]] - 0.5;

export function firstCharacter(seed: number) {
  const random = randomStream(seed ^ 0xd4a);
  return CHARACTER.map(() => 0.3 + 0.4 * random());
}

/** A daughter people keeps most of its parents' character and exaggerates some of it. */
export const mutate = (character: number[], random: () => number) =>
  character.map((x) => unit(x + 0.5 * (random() - 0.5)));

/** Founders are few, so a new community starts as an unusual sample of its people. */
export const founders = (character: number[], random: () => number) =>
  character.map((x) => unit(x + 0.24 * (random() - 0.5)));

export interface Experience {
  hungry: boolean;
  depleted: boolean;
  disaster: boolean;
  visited: boolean;
}

// The founding character is an anchor. Chance and hard experience pull a
// community away from it over tens of generations, and quiet times let it
// return.
export function shape(character: number[], founding: number[], lived: Experience, random: () => number) {
  const push = CHARACTER.map(() => 0);
  // Every lesson fades in its absence at about the rate it is usually taught.
  // Otherwise all peoples would drift toward one character.
  push[trait.aggression] = lived.hungry ? 0.002 : -0.0002;
  push[trait.stewardship] = lived.depleted ? 0.001 : -0.001;
  push[trait.piety] = lived.disaster ? 0.03 : -0.0018;
  push[trait.sharing] = lived.disaster ? 0.02 : -0.0012;
  push[trait.trade] = lived.visited ? 0.0003 : -0.002;
  return character.map((x, k) => unit(x + 0.012 * (founding[k] - x) + push[k] + 0.03 * (random() - 0.5)));
}
