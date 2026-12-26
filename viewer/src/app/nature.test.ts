import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lackText, lifeLine, livingIn, realmLife, regionsOf, remedyLines, type ExportNature, type LifeSlot, type RemedySet, type TownLife } from './features/nature.ts';
import { fill, plain, variant } from './features/placeText.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };

const names: Record<string, string> = { 'set:1': 'Ambry', 'hol:1': 'Temple de Marrow', 'civ:1': 'Orla', 'art:1': 'Livre des herbes' };
const nameOf = (id: string) => names[id] ?? id;
const LANGUAGES = ['en', 'fr'] as const;
const UNFILLED = /[{}]|undefined|^\w+\.\w+/;

const keys = (value: unknown, at = ''): string[] => (typeof value === 'object' && value
  ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at]);

test('both languages have the same lines', () => {
  assert.deepEqual(keys(fr.nature).sort(), keys(en.nature).sort());
  assert.deepEqual(keys(fr.travel).sort(), keys(en.travel).sort());
  assert.doesNotMatch(JSON.stringify([en.nature, fr.nature, en.travel, fr.travel]), /—/);
});

test('a French noun takes the article its line asks for', () => {
  const say = (line: string, noun: string) => plain(fill('fr', line, { x: { noun } }, nameOf), nameOf);
  assert.equal(say('{x}, {de:x}, {du:x}, {au:x}, {le:x}', 'les loups'), 'loups, de loups, des loups, aux loups, les loups');
  assert.equal(say('{x}, {de:x}, {du:x}, {au:x}', 'l’orge'), 'orge, d’orge, de l’orge, à l’orge');
  assert.equal(say('{de:x}, {cap:du:x}', 'le hêtre'), 'de hêtre, Du hêtre');
  assert.equal(say('{de:x}', 'les huîtres'), 'd’huîtres');
  const place = (line: string, id: string, language: 'en' | 'fr' = 'fr') => plain(fill(language, line, { x: { id } }, nameOf), nameOf);
  assert.equal(place('{au:x}, {de:x}', 'hol:1'), 'au Temple de Marrow, du Temple de Marrow');
  assert.equal(place('{de:x}', 'set:1'), 'd’Ambry');
  assert.equal(place('{cap:the:x}', 'hol:1', 'en'), 'The Temple de Marrow');
  assert.equal(place('{the:x}', 'civ:1', 'en'), 'Orla');
});

test('every remedy can be told in full, and nobody sells what is only done', () => {
  for (const language of LANGUAGES) {
    const words = (language === 'en' ? en : fr).nature;
    for (const [ail, ways] of Object.entries(words.remedy)) {
      for (const way of Object.keys(ways)) {
        for (const keeper of Object.keys(words.keeper)) {
          const set: RemedySet = { realmId: 'civ:1', regions: ['reg:1'], cures: [] };
          const lines = remedyLines(language, set, { ail, way, of: 'nettles', effect: 'Nothing', keeper, keeperId: 'set:1' }, nameOf);
          for (const line of lines) assert.doesNotMatch(plain(line, nameOf), UNFILLED, `${ail} ${way} ${keeper}`);
        }
      }
    }
    for (let i = 0; i < 30; i++) {
      const set: RemedySet = { realmId: 'civ:1', regions: [`reg:${i}`], cures: [] };
      const told = plain(remedyLines(language, set, { ail: 'Beasts', way: 'Round', effect: 'Nothing', keeper: 'Herbalist', keeperId: 'set:1' }, nameOf)[1], nameOf);
      assert.doesNotMatch(told, /red thread|fil rouge|tongue|la langue/);
    }
  }
});

const town: TownLife = {
  id: 'set:1', crop: 'Barley', herd: 'Sheep', wealth: 'Middling', why: 'Village', lacks: [{ what: 'Grain', price: 150 }], drink: 'Ale', fabric: 'Wool',
  stoneSince: 80, fish: 'eels', game: 'deer', greens: 'nettles', fruit: 'hazels', fur: 'otters', dye: 'woad', spice: 'pepper',
};

test('every line on the life of a town can be told in full', () => {
  for (const language of LANGUAGES) {
    const words = (language === 'en' ? en : fr).nature;
    for (const slot of ['poor', 'rich', 'dress', 'finery', 'house', 'day'] as const) {
      for (const name of Object.keys(words[slot])) {
        if (name === 'since') continue;
        assert.doesNotMatch(plain(lifeLine(language, { ...town, [slot]: name }, slot, nameOf), nameOf), UNFILLED, `${slot} ${name}`);
      }
    }
    for (const drink of Object.keys(words.drink)) assert.doesNotMatch(plain(lifeLine(language, { ...town, drink }, 'drink', nameOf), nameOf), UNFILLED);
    for (const wealth of ['Poor', 'Middling', 'Rich'] as const) {
      for (const why of Object.keys(words.wealth[wealth])) {
        assert.doesNotMatch(plain(lifeLine(language, { ...town, wealth, why }, 'wealth', nameOf), nameOf), UNFILLED);
      }
    }
  }
  assert.equal(plain(lifeLine('fr', { ...town, poor: 'Snare' }, 'poor', nameOf), nameOf),
    'La viande, c’est ce que donnent les pièges, du cerf le plus souvent, et personne ne dit où ils sont posés.');
});

test('a written people has the facts of its towns and no invented line', () => {
  const written: TownLife = { id: 'set:1', crop: 'Rye', herd: 'Goats', wealth: 'Rich', why: 'Roads' };
  for (const slot of ['poor', 'rich', 'drink', 'dress', 'finery', 'house', 'since', 'day'] as LifeSlot[]) {
    assert.deepEqual(lifeLine('en', written, slot, nameOf), []);
  }
  assert.notEqual(lifeLine('en', written, 'wealth', nameOf).length, 0);
});

test('a price speaks of a lack only when it is high', () => {
  assert.equal(lackText('en', { what: 'Grain', price: 150 }), 'Grain: it sells at 150% of the usual price');
  assert.equal(lackText('fr', { what: 'Timber', price: 88, since: 321 }), 'Le bois : la dernière forêt a été abattue en 321');
  assert.equal(lackText('fr', { what: 'Salt' }), 'Le sel');
});

test('a region is read from the lists of its grounds, and back', () => {
  const nature: ExportNature = {
    species: [{ name: 'wolves', kind: 'Beast', season: 'Winter' }, { name: 'eels', kind: 'Fish', season: 'Year' }],
    countries: [{ kind: 'Land', species: [0], regions: [2, 1] }, { kind: 'River', species: [1, 0], regions: [2, 5] }, { kind: 'Heights', regions: [2, 7] }],
  };
  assert.deepEqual(livingIn(nature, 2).map((one) => [one.ground, one.species.map(({ name }) => name)]), [['Land', ['wolves']], ['River', ['eels', 'wolves']]]);
  assert.deepEqual(livingIn(nature, 7), [], 'nothing lives on the ice, and the file then has no list at all');
  assert.deepEqual(regionsOf(nature, 0), [1, 2, 5]);
  assert.deepEqual(realmLife([town, { ...town, crop: 'Rye', lacks: [] }, town]).crop, [{ name: 'Barley', towns: 2 }, { name: 'Rye', towns: 1 }]);
});

test('a line is not said again while others are left', () => {
  const said = new Map<string, number>();
  const told = Array.from({ length: 4 }, () => variant('en', 'travel', 'met.Border', 'same', undefined, said));
  assert.equal(new Set(told).size, 4);
  assert.equal(variant('en', 'travel', 'met.Border', 'same'), variant('en', 'travel', 'met.Border', 'same'));
});
