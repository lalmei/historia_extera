import assert from 'node:assert/strict';
import test from 'node:test';
import { fillLine } from './features/legends.ts';
import { paperText, plainParts, type Paper, type PaperWorld } from './features/papers.ts';
import { elide, errorMessage, frenchName, namePeople, phrase, withArticle } from './i18n/french.ts';
import { loreLabel, terrainFields } from './i18n/lore.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { proseHeading, proseText } from './i18n/prose.ts';
import { translateIn, translationsIn, translationTree } from './i18n/translations.ts';
import { localizeWorld, writtenWorld } from './i18n/world.ts';
import { narrateText } from './narrate.ts';
import type { World } from './store.ts';
import * as types from './types.ts';
import type { HistoryEvent } from './types.ts';

/** English function words that no French sentence built from the samples below contains. */
const english = /\b(?:the|of|and|was|were|by|with|from|his|her|their|for|who|into|after|years?)\b/i;

const names: Record<string, string> = {
  'fig:1': 'Ada', 'fig:2': 'Ilmart', 'civ:1': 'Heraanes', 'civ:2': 'Isafjordvik', 'set:1': 'Sonka',
  'set:2': 'Przeg', 'hol:1': 'Temple of Vojisa', 'rel:1': 'Skionenes', 'war:1': 'War of Tallalo',
  'bat:1': 'Second Siege of Przeg', 'art:1': 'Crown of Ada', 'dyn:1': 'Melitrini', 'rte:1': 'Route Sonka–Przeg',
};
const nameOf = (id: string) => frenchName(names[id] ?? id);

// One event for each way the engine puts English into `event.data`, as real exports carry them.
const samples: Partial<HistoryEvent>[] = [
  { kind: 'FigureDied', subject: 'fig:1', object: 'civ:1', data: { age: '33', aged: 'at the age of 33', cause: 'the marsh ague', familyVerb: 'died', office: 'Hierarch of Heraanes' } },
  { kind: 'EpithetEarned', subject: 'fig:1', object: 'civ:1', data: { epithet: 'the Brief', reason: 'for a reign of months', styled: 'Ada the Brief' } },
  { kind: 'JourneyMade', subject: 'fig:1', location: 'set:1', extra: ['set:2', 'rte:1'], data: { kind: 'Trade', purpose: 'on trade', voice: 'tradeopen' } },
  { kind: 'DisasterStruck', subject: 'set:1', object: 'civ:1', data: { kind: 'a storm off the sea', lost: '23' } },
  { kind: 'WarDeclared', subject: 'civ:1', object: 'civ:2', location: 'war:1', extra: ['fig:1', 'fig:2'], data: { cause: 'over the frontier', ruler: 'Ada' } },
  { kind: 'BattleFought', subject: 'bat:1', object: 'civ:1', location: 'set:2', extra: ['war:1', 'civ:1', 'civ:2'], data: { loser: 'Isafjordvik', losses: '28', odds: 'though outnumbered', region: 'Tallalo' } },
  { kind: 'ArtifactLost', subject: 'art:1', location: 'set:1', data: { cause: 'in the sack' } },
  { kind: 'UndertakingCompleted', subject: 'fig:1', object: 'civ:1', location: 'set:1', data: { kind: 'Revenge', objective: 'revenge against Ilmart', voice: 'revenge', years: '2 years' } },
  { kind: 'PlagueBegan', subject: 'set:1', object: 'civ:1', data: { lost: '131', name: 'Winter Pestilence', season: 'summer' } },
  { kind: 'HolySiteFounded', subject: 'hol:1', object: 'rel:1', location: 'set:1' },
];

test('sample events leave no English in a French chronicle', () => {
  const templates = getNarrationTemplates(translationsIn('en', 'narration'), 'fr');
  for (const [index, sample] of samples.entries()) {
    const event = { id: index, year: 80, day: 0, significance: 'Notable', ...sample } as HistoryEvent;
    for (const viewpoint of [undefined, event.subject]) {
      const told = narrateText(event, templates, nameOf, viewpoint, () => 'Female');
      assert.doesNotMatch(told, english, `${event.kind}: ${told}`);
      assert.doesNotMatch(told, /[{}]/, `${event.kind}: ${told}`);
    }
  }
});

test('names built on English nouns are translated and take their article', () => {
  assert.equal(frenchName('Second Siege of Przeg'), 'Deuxième siège de Przeg');
  assert.equal(frenchName('War of Isafjordvik'), 'Guerre d’Isafjordvik');
  assert.equal(frenchName('Ada of Przeg'), 'Ada of Przeg', 'an invented name is left alone');
  assert.equal(withArticle('de', 'le croup'), 'du croup');
  assert.equal(withArticle('de', 'Bataille de Sonka'), 'de la Bataille de Sonka');
});

test('a localized world renames for display and keeps the written one', () => {
  const war = { id: 'war:1', name: 'War of Tallalo' };
  const world = {
    export: { world: {}, cultures: [], civilizations: [], wars: [war], battles: [], holySites: [], artifacts: [] },
    byId: new Map([[war.id, war]]),
    nameOf: (id: string) => id,
  } as unknown as World;

  const french = localizeWorld(world, 'fr');
  assert.equal(french.nameOf('war:1'), 'Guerre de Tallalo');
  assert.equal(french.export.wars[0].name, 'Guerre de Tallalo');
  assert.equal(war.name, 'War of Tallalo');
  assert.equal(writtenWorld(french), world);
  assert.equal(localizeWorld(world, 'fr'), french, 'built once');
  assert.equal(localizeWorld(world, 'en'), world);
});

test('every label table has French for each of its entries', () => {
  for (const [table, labels] of Object.entries(types)) {
    if (!table.endsWith('_LABELS')) continue;
    for (const label of Object.values(labels as Record<string, string>)) {
      if (!/[a-z]{2}/i.test(label)) continue;
      const known = translateIn('fr', 'common', label) !== label ||
        Object.hasOwn(translationsIn('fr', 'common'), label);
      assert.ok(known, `${table}: ${label}`);
    }
  }
  for (const biome of types.BIOME_ORDER) assert.ok(Object.hasOwn(translationsIn('fr', 'common'), biome), biome);
});

test('titles, acts and errors standing alone read as French', () => {
  assert.equal(loreLabel('fr', 'Elder of the Masons'), 'Doyen des maçons');
  assert.equal(loreLabel('en', 'Elder of the Masons'), 'Elder of the Masons');
  assert.equal(phrase('fr', 'act', 'spoke up for'), 'prend la défense');
  assert.equal(phrase('fr', 'reason', 'for plotting against Ada'), 'pour avoir comploté contre Ada');
  assert.equal(phrase('fr', 'reason', 'on the accusation of Ada'), 'sur l’accusation d’Ada');
  assert.equal(phrase('fr', 'cause', 'on the accusation of Ilmart'), 'sur l’accusation d’Ilmart');
  assert.equal(phrase('fr', 'act', 'fell in love with', 'Female'), 'tombe amoureuse');
  assert.equal(errorMessage('fr', 'world has no Orogen planet'), 'ce monde n’a pas de planète Orogen');
  assert.equal(errorMessage('fr', 'EACCES: permission denied'), 'EACCES: permission denied');
});

test('the terrain fields of a planet world read as French one by one', () => {
  const fields = 'Height, Temperature, Rainfall, Lakes';
  assert.equal(terrainFields('fr', fields), 'Relief, Température, Pluie, Lacs');
  assert.equal(terrainFields('en', fields), fields);
  assert.equal(terrainFields('fr', 'Lakes, Rivers, Ore'), 'Lacs, Rivières, Minerai');
});

test('cosmology checks and storm names read as French', () => {
  assert.equal(
    phrase('fr', 'check', '308 M⊕ at 0.12 AU (snow line 0.08 AU)'),
    '308 M⊕ à 0.12 UA (ligne des glaces à 0.08 UA)',
  );
  assert.equal(phrase('fr', 'check', 'iron yes, ores no'), 'fer oui, minerais non');
  assert.equal(phrase('fr', 'storm', 'the Pale Oval'), 'l’Ovale pâle');
  assert.equal(phrase('en', 'storm', 'the Pale Oval'), 'the Pale Oval');
});

test('holy places and books read as French, and unknown sentences stay as written', () => {
  const event = {
    id: 1, year: 70, day: 0, kind: 'FigureDied', significance: 'Notable', subject: 'fig:1', object: 'civ:1',
    data: { aged: 'at the age of 33', cause: 'the marsh ague', familyVerb: 'died' },
  } as unknown as HistoryEvent;
  const written = (id: string) => names[id] ?? id;
  const world = {
    export: { narration: { FigureDied: translationsIn('en', 'narration').FigureDied }, events: [event] },
    byId: new Map([['fig:1', { id: 'fig:1', name: 'Ada', sex: 'Female' }]]),
    nameOf: written,
    eventsFor: () => [event],
  } as unknown as World;
  const french = (text: string, about = {}) => proseText(world, 'fr', text, about);

  assert.equal(
    french('Small. A niche and a step, not a hall.'),
    'Petit. Une niche et une marche, pas une salle.',
  );
  assert.equal(
    french('Built to honour King Ada, who became King of Heraanes in 40.', { figure: 'fig:1' }),
    'Élevé en l’honneur du roi Ada, qui devint roi de Heraanes en 40.',
  );
  assert.equal(
    french('Ada was born in -12 at Sonka. She married Ilmart. She died in 70, of the croup.', { subject: 'fig:1' }),
    'Ada naît en -12 à Sonka. Elle épouse Ilmart. Elle meurt en 70, du croup.',
  );
  // The second event is not in the chronicle, so the sentence is kept.
  assert.match(
    french('70: Ada died at the age of 33, of the marsh ague. A dragon came.', { subject: 'civ:1', until: 80 }),
    /^70 : Ada .*fièvre des marais\. A dragon came\.$/,
  );
  assert.equal(proseHeading('fr', 'Continuation, 96'), 'Suite, 96');
  assert.equal(proseHeading('fr', 'Vigil of Lamps'), 'Veillée des Lampes');
  assert.equal(proseText(world, 'en', 'Small.'), 'Small.');

  for (const [group, entries] of Object.entries(translationTree('fr', 'prose'))) {
    for (const [source, target] of Object.entries(entries as Record<string, string>)) {
      const slots = new Set(source.match(/\{\w+\}/g)?.map((slot) => slot.slice(1, -1)));
      for (const token of target.match(/\{[^}]+\}/g) ?? []) {
        if (token.includes('|')) continue;
        assert.ok(slots.has(token.slice(1, -1).split(':').at(-1)!), `${group}: ${source}`);
      }
    }
  }
});

test('a title an author made up does not leave the sentence in English', () => {
  assert.equal(
    proseText({ byId: new Map() } as unknown as World, 'fr', 'She held Lampwarden of Dunmere (321–330) and King of Harrow (330–368).'),
    'Elle exerce les charges suivantes : Lampwarden de Dunmere (321–330) et roi de Harrow (330–368).');
});

test('annals and a realm chronicle read as French', () => {
  const book = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    book('139: War broke out with Dunmere, over the frontier. It was Dunmere that began it. It ended in 148, and little need be said of how. Ada ruled then.'),
    '139 : La guerre éclate avec Dunmere, à propos de la frontière. L’initiative en revient à Dunmere. Elle s’achève en 148, et il n’y a pas lieu d’en dire davantage. Le pouvoir est alors aux mains d’Ada.');
  // What is said of "the town" must not be read as the name of a place.
  assert.equal(
    book('205: Harrow sacked the town. About 200 people died. Harrow sacked Dunmere.'),
    '205 : Harrow met la ville à sac. Nombre de morts : environ 200. Harrow met Dunmere à sac.');
  assert.equal(
    book('The older years come from books kept at Dunmere: the Book of Ada.'),
    'Les années plus anciennes viennent de livres conservés à Dunmere : le Livre d’Ada.');
});

test('a book of journeys reads as French, whoever tells it', () => {
  const book = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    book('This is a book of the roads I, Ada, took. Between 68 and 71 I went from Dunmere to Harrow twice, on trade. In 71 I came to grief on the way to Harrow, set upon on the road.'),
    'Moi, Ada, je raconte dans ce livre les routes que j’ai prises. Entre 68 et 71, je vais deux fois de Dunmere à Harrow, pour affaires. En 71, il m’arrive malheur en route vers Harrow, attaqué en chemin.');
  assert.equal(
    book('In 69 she went from Dunmere to Harrow 13 times, looking for work. In 70 she made a home at Harrow.'),
    'En 69, elle va 13 fois de Dunmere à Harrow, à la recherche de travail. En 70, elle s’installe à Harrow.');
});

test('a written life reads as French whatever its writer had to go on', () => {
  const life = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    life('It is said that she wanted to serve Dunmere well. It is said that in 12 she lost her father, Tobbin.'),
    'On dit qu’elle veut bien servir Dunmere. On dit qu’en 12, elle perd son père, Tobbin.');
  assert.equal(
    life('He was Marshal of Dunmere (from 64 to 84; from 85 until this was written), and Archon of Sorrel (in 60).'),
    'Il est maréchal de Dunmere (de 64 à 84 et depuis 85, et encore quand ce récit est écrit) et archonte de Sorrel (en 60).');
  assert.equal(
    life('Whoever wrote this did not know her, and worked from books kept at Corrin: the Codex of Quell, and the Book of Linnet, among others.'),
    'L’auteur de ce récit ne l’a pas connue et travaille d’après des livres conservés à Corrin, dont le Codex de Quell et le Livre de Linnet.');
  assert.equal(
    life('He was the son of La dernière gardienne (nom perdu), and Le premier gardien.'),
    'Il est le fils de la dernière gardienne (nom perdu) et du premier gardien.');
  // The other person's sex is in the sentence, and is not the sex of whoever the book is about.
  assert.equal(life('In 40 he fought Marrow and killed her.'), 'En 40, il affronte Marrow en duel et la tue.');
});

test('a life written by its own subject says "je" in French', () => {
  const person = (sex: string) => ({
    byId: new Map([['fig:1', { id: 'fig:1', name: 'Quell', sex }]]), eventsFor: () => [], export: { narration: {} },
  }) as unknown as World;
  const own = (text: string, sex = 'Female') => proseText(person(sex), 'fr', text, { subject: 'fig:1' });
  assert.equal(
    own('I, Quell, was born in 12 at Corrin. I wanted to live out my days at Corrin.'),
    'Moi, Quell, je suis née en 12 à Corrin. Je veux finir mes jours à Corrin.');
  assert.equal(
    own('In 30 I lost my mother, Linnet. In 31 my friend Marrow turned on me.', 'Male'),
    'En 30, je perds ma mère, Linnet. En 31, Marrow, qui avait mon amitié, me trahit.');

  // Whatever the engine can say of somebody, it can say of itself.
  const tables = translationTree('fr', 'prose') as Record<string, Record<string, string>>;
  assert.equal(Object.keys(tables.myClause).length, Object.keys(tables.clause).length);
  assert.equal(Object.keys(tables.myMotive).length, Object.keys(tables.motive).length);
  assert.deepEqual(Object.keys(tables.myKin), Object.keys(tables.kin));
});

test('an account of a war reads as French from either side', () => {
  const war = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    war('It was Sorrel that began it. She commanded 1 engagement in 40: 1 victory and 0 defeats. About 1,600 soldiers under her command were lost.'),
    'L’initiative en revient à Sorrel. En 40, elle mène 1 combat : 1 victoire et 0 défaite. Pertes sous son commandement : environ 1\u202f600 soldats.');
  assert.equal(
    war('At the Battle of Corrin in 40, I led about 310 against 90 of Sorrel. I prevailed, and lost none of my own.'),
    'Lors de la Bataille de Corrin, en 40, je mène environ 310 soldats contre 90 du côté de Sorrel. Je l’emporte sans perdre personne.');
});

test('a realm named after its people is written in the plural', () => {
  assert.equal(withArticle('de', 'Tobbins'), 'de Tobbins');
  namePeople('Tobbins');
  namePeople('Quell');
  assert.equal(withArticle('de', 'Tobbins'), 'des Tobbins');
  assert.equal(withArticle('au', 'Tobbins'), 'aux Tobbins');
  assert.equal(withArticle('de', 'Tobbins, avec son siège à Quell'), 'des Tobbins, avec son siège à Quell');
  assert.equal(withArticle('de', 'Tobbinsk'), 'de Tobbinsk');
  assert.equal(withArticle('de', 'Quell'), 'de Quell');
});

test('"que" and "de" are cut short before a vowel, and only they are', () => {
  assert.equal(elide('Ce que ', 'Aurel'), 'Ce qu’');
  assert.equal(elide('lorsque ', 'Irjatta'), 'lorsqu’');
  assert.equal(elide('le conseil de ', 'Ostberg'), 'le conseil d’');
  assert.equal(elide('Ce que ', 'Sonka'), 'Ce que ');
  assert.equal(elide('Le roi revendique ', 'Aurel'), 'Le roi revendique ');
});

test('no French line of a legend, a secret or a custom stumbles on the name put into it', () => {
  const lines: [string, string][] = [];
  const collect = (at: unknown, key: string) => {
    if (typeof at === 'string') lines.push([key, at]);
    else for (const [name, below] of Object.entries(at ?? {})) collect(below, `${key}.${name}`);
  };
  collect(translationTree('fr', 'folklore'), 'folklore');
  collect(translationTree('fr', 'secrets'), 'secrets');
  collect(translationTree('fr', 'customs'), 'customs');
  assert.ok(lines.length > 500, `${lines.length} lines`);

  for (const name of ['Aurel', 'Irjatta', 'Sonka']) {
    for (const [key, line] of lines) {
      const slots = [...line.matchAll(/\{(?:cap:)?(?:(?:le|de|a|the):)?(\w+)\}/g)].map(([, slot]) => slot);
      // Endings and pronouns are words of their own. Every other slot can hold a name.
      const ids = Object.fromEntries(slots.filter((slot) => !/^(?:il|Il|le|lb|lui|e|ea|se)$/.test(slot)).map((slot) => [slot, 'fig:1']));
      const told = fillLine('fr', line, () => name, ids, {}).map((part) => (part.type === 'text' ? part.text : name)).join('');
      assert.doesNotMatch(told, /(?<!\p{L})(?:(?:lors|puis|quoi|jus)?que|de) (?:Aurel|Irjatta)/iu, `${key}: ${told}`);
    }
  }
});

test('no French line of a paper stumbles on the name put into it', () => {
  const lines: [string, string][] = [];
  const collect = (at: unknown, key: string) => {
    if (typeof at === 'string') lines.push([key, at]);
    else for (const [name, below] of Object.entries(at ?? {})) collect(below, key ? `${key}.${name}` : name);
  };
  collect(translationTree('fr', 'papers').lines, '');
  assert.ok(lines.length > 500, `${lines.length} lines`);

  for (const name of ['Aurel', 'Irjatta', 'Sonka']) {
    const readers: PaperWorld = { nameOf: () => name, sexOf: () => 'Female' };
    for (const [key, line] of lines) {
      const slots = [...line.matchAll(/\{(?:cap:)?(?:(?:le|de|a):)?(\w+?)(?:Full|Call)?[}:|]/g)].map(([, slot]) => slot);
      const paper: Paper = {
        kind: 'Letter', case: 'Letter.Love', year: 212, day: 3, dating: 'Reign', datingCount: 1, authorId: 'fig:1', placeId: 'set:1',
        lines: [key], names: Object.fromEntries(['author', 'to', 'by', ...slots].map((slot) => [slot, 'fig:1'])),
        eventIds: [], bend: 'None', keeper: 'Town', keptAt: 'set:1',
      };
      const told = plainParts(paperText('fr', readers, paper).lines[0].parts, readers);
      assert.ok(!/[{}]/.test(told), `${key}: ${told}`);
      assert.doesNotMatch(told, /(?<!\p{L})(?:(?:lors|puis|quoi|jus)?que|de) (?:Aurel|Irjatta)/iu, `${key}: ${told}`);
    }
  }
});

test('a dedication reads on from the kind of place it was raised as', () => {
  const world = { eventsFor: () => [], export: { narration: {} }, nameOf } as unknown as World;
  const told = (text: string) => proseText(world, 'fr', text);
  assert.equal(
    told('It is a church, raised for Built for a God. Dedicated to Otavi, who first preached the Skionenes at Sonka in 179..'),
    'C’est une église, élevée pour un dieu et dédiée à Otavi, qui prêcha en premier la foi Skionenes à Sonka en 179.',
  );
  assert.equal(
    told('It is a shrine, raised for Built for a Nature Spirit..'),
    'C’est un petit sanctuaire, élevé pour un esprit de la nature.',
  );
  assert.equal(told('The record preserved 0 changes of hands.'), 'Le registre ne signale aucun changement de mains.');
  assert.equal(told('The record preserved 2 changes of hands.'), 'Le registre conserve 2 changements de mains.');
});
