import { hasFish, index, SKILLS, type Skill } from './stoneSkills.ts';
import type { Band, Culture, Habitat } from './stoneAgeModel.ts';

// What tells one Stone Age tradition from another: the work it leans towards, and customs it was
// taught. Leanings follow the land. Customs only lean on it: most are kept because the parents
// had them, which is how archaeologists come to recognise a people by its beads and graves.

/** The first four are the order of older censuses. */
export const EMPHASES = [
  'gathering', 'hunting', 'fishing', 'coldcraft', 'building', 'stonework', 'seafaring', 'healing',
] as const;
export type Emphasis = (typeof EMPHASES)[number];

export const COUNTRIES = [
  'highlands', 'icyCoast', 'coast', 'lakes', 'cold', 'dry', 'rainforest', 'plains',
] as const;
export type Country = (typeof COUNTRIES)[number];

export const CUSTOMS = {
  dwelling: ['windbreak', 'rockShelter', 'hideTent', 'reedHut', 'pitHouse', 'boneHut', 'timberHouse'],
  burial: ['openAir', 'grave', 'ochreGrave', 'cairn', 'hearthGrave', 'waterBurial'],
  ornament: ['shells', 'teeth', 'ochre', 'feathers', 'stoneBeads', 'cords'],
  tools: ['flakes', 'blades', 'microliths', 'boneHarpoons', 'polishedAxes', 'fibreAndWood'],
} as const;
export type CustomKind = keyof typeof CUSTOMS;
export type Customs = { [K in CustomKind]: (typeof CUSTOMS)[K][number] };
export const CUSTOM_KINDS = Object.keys(CUSTOMS) as CustomKind[];

const unit = (x: number) => Math.max(0, Math.min(1, x));
const coldness = (c: Habitat) => unit((18 - c.temperature) / 20);
const stony = (c: Habitat) => unit((c.altitude ?? 0) / 1200);

/** How much a life here, with these skills, leans towards each kind of work. */
export function leanings(c: Habitat, b: Band): number[] {
  const s = b.skills;
  const fish = c.fish ?? (hasFish(c) ? 0.12 : 0);
  const wild = c.wild ?? 0.26 * c.quality;
  const water = fish / Math.max(0.001, fish + wild);
  const wet = Math.min(1, c.rain / 1100);
  // People who need not follow their food build to last: by rich waters, and beside fields.
  const settled = b.farm?.stage === 'farming' ? 1 : unit(1.5 * water);
  return [
    (1 - water) * wet * s[index.foraging],
    (1 - water) * (1 - 0.6 * wet) * s[index.hunting],
    water * s[index.fishing],
    coldness(c) * s[index.sewing],
    s[index.shelter] * (0.1 + 0.5 * settled + 0.3 * coldness(c)),
    s[index.toolmaking] * (0.12 + 0.75 * stony(c)),
    Number(c.coast) * (0.35 * s[index.watercraft] + 0.55 * s[index.navigation]),
    s[index.herbalism] * c.quality * wet * 0.7,
  ];
}

const taught: Record<Emphasis, Skill[]> = {
  gathering: ['foraging', 'cordage'],
  hunting: ['tracking', 'hunting'],
  fishing: ['fishing', 'nets'],
  coldcraft: ['hides', 'sewing', 'fire'],
  building: ['shelter', 'preservation'],
  stonework: ['toolmaking'],
  seafaring: ['watercraft', 'navigation'],
  healing: ['herbalism'],
};
// By name, not by index: these modules import each other, and the skills may not have been numbered yet.
const teacher = {} as Record<Skill, number>;
EMPHASES.forEach((emphasis, k) => taught[emphasis].forEach((skill) => { teacher[skill] = k; }));

/** The young learn first what their elders do most. The time comes from everything else, so the mean stays 1. */
export function attention(traits: readonly number[] | undefined, skill: number) {
  if (!traits || traits.length !== EMPHASES.length) return 1;
  const mean = traits.reduce((sum, x) => sum + x, 0) / traits.length;
  return Math.max(0.75, Math.min(1.35, 1 + 0.6 * (traits[teacher[SKILLS[skill]]] - mean)));
}

/** Neighbours who live unalike marry and winter together less. 0 for the same life, 1 for the most unlike. */
export function unlike(a: readonly number[], b: readonly number[]) {
  let most = 0;
  for (let k = 0; k < a.length; k++) most = Math.max(most, Math.abs(a[k] - b[k]));
  return most;
}

export function countryOf(c: Habitat): Country {
  if ((c.altitude ?? 0) > 1200) return 'highlands';
  if (c.coast) return c.temperature < 3 ? 'icyCoast' : 'coast';
  if (c.lakeside) return 'lakes';
  if (c.temperature < 4) return 'cold';
  if (c.rain < 450) return 'dry';
  if (c.temperature > 20 && c.rain > 1500) return 'rainforest';
  return 'plains';
}

type Weigh = { [K in CustomKind]: Record<Customs[K], (c: Habitat, s: ArrayLike<number>) => number> };
const forest = (c: Habitat) => unit((c.rain - 500) / 900) * unit((c.temperature + 4) / 10);
// How well a custom suits a place and what its people can make: 0 where it cannot be had.
const suits: Weigh = {
  dwelling: {
    windbreak: (c) => unit((c.temperature - 12) / 12),
    rockShelter: (c) => 0.15 + 0.85 * stony(c),
    hideTent: (c, s) => s[index.hides] * (0.35 + 0.65 * coldness(c)),
    reedHut: (c, s) => (hasFish(c) || c.lakeside ? 1 : 0) * unit(c.temperature / 12) * s[index.cordage],
    pitHouse: (c, s) => s[index.shelter] * (0.2 + 0.8 * coldness(c)) * (1 - 0.6 * stony(c)),
    boneHut: (c, s) => s[index.hunting] * unit((4 - c.temperature) / 8) * (1 - forest(c)),
    timberHouse: (c, s) => s[index.shelter] * s[index.toolmaking] * forest(c),
  },
  burial: {
    openAir: (c) => 0.35 + 0.4 * coldness(c),
    grave: () => 0.7,
    ochreGrave: (c) => 0.4 + 0.3 * stony(c),
    cairn: (c) => 0.1 + 0.9 * stony(c),
    hearthGrave: (_, s) => 0.6 * s[index.shelter],
    waterBurial: (c, s) => Number(c.coast) * s[index.watercraft],
  },
  ornament: {
    shells: (c) => (c.coast ? 1 : c.lakeside ? 0.4 : 0),
    teeth: (_, s) => 0.8 * s[index.hunting],
    ochre: () => 0.6,
    feathers: (c) => 0.3 + 0.4 * forest(c),
    stoneBeads: (c, s) => s[index.toolmaking] * (0.15 + 0.8 * stony(c)),
    cords: (_, s) => 0.7 * s[index.cordage],
  },
  tools: {
    // Everybody starts with flakes. Finer work needs practised hands.
    flakes: (_, s) => 0.9 - 0.7 * s[index.toolmaking],
    blades: (c, s) => s[index.toolmaking] * (0.35 + 0.4 * coldness(c)),
    microliths: (c, s) => s[index.toolmaking] * s[index.hunting] * (0.3 + 0.4 * unit(1 - c.rain / 1400)),
    boneHarpoons: (c, s) => (hasFish(c) ? 0.65 : 0) * s[index.fishing],
    polishedAxes: (c, s) => s[index.toolmaking] * s[index.shelter] * 0.8 * forest(c),
    fibreAndWood: (c, s) => 0.8 * s[index.cordage] * forest(c) * unit(c.temperature / 22),
  },
};

function chance(...parts: number[]) {
  let h = 2166136261;
  for (const part of parts) {
    h = Math.imul(h ^ part, 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

const weighing = (kind: CustomKind) =>
  suits[kind] as Record<string, (c: Habitat, s: ArrayLike<number>) => number>;

function choose(kind: CustomKind, c: Habitat, skills: ArrayLike<number>, draw: (option: number) => number) {
  let best = -1, chosen = '';
  CUSTOMS[kind].forEach((option, j) => {
    const score = weighing(kind)[option](c, skills) * (0.4 + 0.6 * draw(j));
    if (score > best) {
      best = score;
      chosen = option;
    }
  });
  return chosen;
}

/** Customs of a new tradition: three in four are its parents', if the new country allows them. */
export function customsOf(
  c: Habitat, skills: ArrayLike<number>, id: number, year: number, region: number, parent?: Customs,
): Customs {
  const chosen: Record<string, string> = {};
  CUSTOM_KINDS.forEach((kind, k) => {
    const kept = parent?.[kind];
    chosen[kind] = kept && weighing(kind)[kept](c, skills) > 0.2 && chance(id, year, region, k) < 0.75
      ? kept
      : choose(kind, c, skills, (j) => chance(id, year, region, k, j + 1));
  });
  return chosen as Customs;
}

/** A living tradition takes up something new every six thousand years or so, as often as not from its neighbours. */
export function renew(
  c: Habitat, skills: ArrayLike<number>, id: number, year: number, customs: Customs, neighbours: Customs[],
): Customs | undefined {
  if (chance(id, year, 101) > 1 / 60) return;
  const k = Math.floor(chance(id, year, 102) * CUSTOM_KINDS.length), kind = CUSTOM_KINDS[k];
  let next: string;
  const seen = neighbours.map((one) => one[kind]).filter((one) => one !== customs[kind] && weighing(kind)[one](c, skills) > 0.2);
  if (seen.length && chance(id, year, 103) < 0.5) next = seen[Math.floor(chance(id, year, 104) * seen.length)];
  else next = choose(kind, c, skills, (j) => chance(id, year, 105, j));
  return next === customs[kind] ? undefined : { ...customs, [kind]: next };
}

const CONSONANTS = ['p', 't', 'k', 'm', 'n', 's', 'h', 'l', 'r', 'w', 'y', 'b', 'd', 'g', 'sh', 'v', 'z', 'ch'];
const VOWELS = ['a', 'i', 'u', 'e', 'o'];

/** What a people calls itself, in the sounds of its language. A daughter keeps her mother's sounds but for one. */
export function selfName(id: number, year: number, region: number, parentSounds?: string) {
  let consonants: string[], vowels: string[];
  const draw = (salt: number, n: number) => Math.floor(chance(id, year, region, 200 + salt) * n);
  if (parentSounds) {
    const [c, v] = parentSounds.split('|');
    consonants = c.split(' ');
    vowels = v.split(' ');
    const fresh = CONSONANTS.filter((one) => !consonants.includes(one));
    consonants[draw(1, consonants.length)] = fresh[draw(2, fresh.length)];
  } else {
    const rank = (list: string[], salt: number) =>
      list.map((one, i) => ({ one, at: chance(id, year, region, salt, i) })).sort((a, b) => a.at - b.at).map(({ one }) => one);
    consonants = rank(CONSONANTS, 301).slice(0, 7);
    vowels = rank(VOWELS, 302).slice(0, 3 + draw(3, 2));
  }
  const syllables = 2 + Number(chance(id, year, region, 303) < 0.45);
  let name = '';
  for (let i = 0; i < syllables; i++) {
    if (i || chance(id, year, region, 304) < 0.8) name += consonants[draw(10 + i, consonants.length)];
    name += vowels[draw(20 + i, vowels.length)];
  }
  if (chance(id, year, region, 305) < 0.35) name += consonants[draw(30, consonants.length)];
  return { name: name[0].toUpperCase() + name.slice(1), sounds: consonants.join(' ') + '|' + vowels.join(' ') };
}

export type Settling = 'mobile' | 'seasonal' | 'villages';
/** Whether people move with the herds, come back to the same camps, or stay. */
export function settling(b: Band): Settling {
  if (b.farm?.stage === 'farming') return 'villages';
  const [gathering, hunting, fishing, , building] = b.traits ?? [];
  if (fishing > 0.55 && building > 0.45) return 'villages';
  return hunting > Math.max(gathering, fishing) ? 'mobile' : 'seasonal';
}

export const leading = (traits: ArrayLike<number>) => {
  let k = 0;
  for (let i = 1; i < traits.length; i++) if (traits[i] > traits[k]) k = i;
  return k;
};

export interface Kin { id: number; since: number; language: 'close' | 'related' | 'distant' }
// Two languages each lose about a seventh of their basic words in a thousand years. Past some eight
// thousand years nothing certain is left to compare.
const languageAfter = (years: number): Kin['language'] => {
  const shared = 0.86 ** ((2 * years) / 1000);
  return shared > 0.5 ? 'close' : shared > 0.09 ? 'related' : 'distant';
};

/** The living traditions nearest to one of them, by how long ago their ancestors parted. */
export function kinOf(cultures: readonly Pick<Culture, 'id' | 'parent' | 'year'>[], id: number, living: Iterable<number>, now: number): Kin[] {
  // When the line of `id` left each of its ancestors.
  const left = new Map<number, number>([[id, now]]);
  for (let at = cultures[id]; at.parent !== null; at = cultures[at.parent]) left.set(at.parent, at.year);
  const kin: Kin[] = [];
  for (const other of living) {
    if (other === id) continue;
    let at: number | null = other, parted = now;
    while (at !== null && !left.has(at)) {
      parted = cultures[at].year;
      at = cultures[at].parent;
    }
    if (at === null) continue;
    const since = Math.min(parted, left.get(at)!);
    kin.push({ id: other, since, language: languageAfter(now - since) });
  }
  return kin.sort((a, b) => b.since - a.since || a.id - b.id);
}

type Words<K extends string> = Record<K, [en: string, fr: string]>;
export const emphasisText: Words<Emphasis> = {
  gathering: ['Gathering', 'Cueillette'],
  hunting: ['Hunting', 'Chasse'],
  fishing: ['Fishing', 'Pêche'],
  coldcraft: ['Hides and warm clothing', 'Peaux et vêtements chauds'],
  building: ['Building', 'Construction'],
  stonework: ['Stoneworking', 'Taille de la pierre'],
  seafaring: ['Seafaring', 'Navigation'],
  healing: ['Healing plants', 'Plantes médicinales'],
};
const peopleText: Words<Emphasis> = {
  gathering: ['Gatherers', 'Cueilleurs'],
  hunting: ['Hunters', 'Chasseurs'],
  fishing: ['Fishers', 'Pêcheurs'],
  coldcraft: ['Hideworkers', 'Tanneurs'],
  building: ['Builders', 'Bâtisseurs'],
  stonework: ['Stoneworkers', 'Tailleurs de pierre'],
  seafaring: ['Seafarers', 'Navigateurs'],
  healing: ['Healers', 'Guérisseurs'],
};
export const countryText: Words<Country> = {
  highlands: ['of the highlands', 'des hautes terres'],
  icyCoast: ['of the icy coast', 'des côtes glacées'],
  coast: ['of the coast', 'des côtes'],
  lakes: ['of the lakes', 'des lacs'],
  cold: ['of the cold lands', 'des terres froides'],
  dry: ['of the dry lands', 'des terres sèches'],
  rainforest: ['of the rainforest', 'des forêts chaudes'],
  plains: ['of the plains', 'des plaines'],
};
export const customKindText: Words<CustomKind> = {
  dwelling: ['Dwelling', 'Habitat'],
  burial: ['The dead', 'Morts'],
  ornament: ['Ornament', 'Parure'],
  tools: ['Tools', 'Outillage'],
};
export const customText: Words<Customs[CustomKind]> = {
  windbreak: ['Windbreaks of branches', 'Abris de branchages'],
  rockShelter: ['Rock shelters', 'Abris sous roche'],
  hideTent: ['Hide tents', 'Tentes de peaux'],
  reedHut: ['Reed huts', 'Huttes de roseaux'],
  pitHouse: ['Houses dug into the ground', 'Maisons creusées dans le sol'],
  boneHut: ['Huts of bone and hide', 'Huttes d’os et de peaux'],
  timberHouse: ['Timber houses', 'Maisons de bois'],
  openAir: ['Left under the open sky', 'Laissés à ciel ouvert'],
  grave: ['Buried in the ground', 'Enterrés'],
  ochreGrave: ['Buried under red ochre', 'Enterrés sous l’ocre rouge'],
  cairn: ['Laid under a heap of stones', 'Couchés sous un tas de pierres'],
  hearthGrave: ['Buried beside the hearth', 'Enterrés près du foyer'],
  waterBurial: ['Given to the sea', 'Confiés à la mer'],
  shells: ['Shell beads', 'Perles de coquillage'],
  teeth: ['Pendants of teeth and bone', 'Pendentifs de dents et d’os'],
  ochre: ['Ochre on the skin', 'Ocre sur la peau'],
  feathers: ['Feathers', 'Plumes'],
  stoneBeads: ['Stone beads', 'Perles de pierre'],
  cords: ['Knotted cords', 'Cordelettes nouées'],
  flakes: ['Struck flakes', 'Éclats de pierre'],
  blades: ['Long blades', 'Longues lames'],
  microliths: ['Tiny points set in wood', 'Petites pointes montées sur bois'],
  boneHarpoons: ['Bone harpoons', 'Harpons en os'],
  polishedAxes: ['Ground stone axes', 'Haches polies'],
  fibreAndWood: ['Wood and plant fibre', 'Bois et fibres végétales'],
};
export const settlingText: Words<Settling> = {
  mobile: ['Always on the move', 'Toujours en route'],
  seasonal: ['Back to the same camps each season', 'Mêmes camps à chaque saison'],
  villages: ['Lasting villages', 'Villages durables'],
};
export const languageText: Words<Kin['language']> = {
  close: ['close language', 'langue proche'],
  related: ['related language', 'langue parente'],
  distant: ['no likeness left between their languages', 'langues devenues étrangères'],
};

type Named = { id: number; parent: number | null; name?: string; country?: string; emphasis?: number };

/** What a people lives by and where, as archaeologists would put it, from when it first stood apart. */
export function describeTradition({ parent, country, emphasis }: Named, fr: boolean) {
  const lang = fr ? 1 : 0, place = countryText[country as Country]?.[lang];
  if (!place) return '';
  return (parent === null ? ['First people', 'Premiers habitants'] : peopleText[EMPHASES[emphasis ?? 0]])[lang] + ' ' + place;
}

/** Every tradition by the name of its people. Older censuses have none, so theirs are numbered. */
export function traditionNames(cultures: readonly Named[]): string[] {
  const seen = new Map<string, number>();
  return cultures.map(({ id, name }) => {
    if (!name) return 'Tradition ' + (id + 1);
    const times = (seen.get(name) ?? 0) + 1;
    seen.set(name, times);
    return times === 1 ? name : name + ' ' + times;
  });
}
