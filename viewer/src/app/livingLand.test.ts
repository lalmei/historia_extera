import assert from 'node:assert/strict';
import test from 'node:test';
import { landAt, landMarks, soilWord, woodsWord, type ExportCountry } from './features/land.ts';
import { halfGone } from './features/mines.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translateIn, translationsIn, translationTree } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import type { HistoryEvent } from './types.ts';

const country: ExportCountry = {
  regionId: 'reg:1', sinceYear: 10, soil: 0.4, woods: 0.05,
  years: [10, 50, 90], soils: [100, 70, 40], woodlands: [100, 40, 5],
};

test('a country keeps its last reading until the next one', () => {
  assert.equal(landAt(country, 9), undefined);
  assert.deepEqual(landAt(country, 10), { soil: 100, woods: 100 });
  assert.deepEqual(landAt(country, 89), { soil: 70, woods: 40 });
  assert.deepEqual(landAt(country, 900), { soil: 40, woods: 5 });
});

test('the map marks only country in a bad state in that year', () => {
  const at = (one: ExportCountry, year: number) => landMarks({ countries: [one] }, year).get('reg:1');
  assert.equal(at(country, 20), undefined);
  assert.equal(at(country, 60), 'bare');
  assert.equal(at(country, 100), 'both');
  assert.equal(at({ ...country, woodlands: undefined }, 100), 'wornOut');
  assert.equal(at({ ...country, woodlands: undefined, soils: [100, 60, 40] }, 60), 'tired');
});

test('every state has its word in both languages', () => {
  for (const language of ['en', 'fr']) {
    for (const share of [0, 9, 44, 60, 79, 85, 100]) {
      for (const key of [`soilState.${soilWord(share)}`, `woodState.${woodsWord(share)}`]) {
        assert.notEqual(translateIn(language, 'land', key), key);
      }
    }
  }
  const keys = (tree: unknown): string[] => (tree && typeof tree === 'object'
    ? Object.entries(tree).flatMap(([key, value]) => [key, ...keys(value).map(inner => `${key}.${inner}`)]) : []);
  for (const section of ['land', 'mines']) {
    assert.deepEqual(keys(translationTree('fr', section)), keys(translationTree('en', section)));
  }
});

test('a seam says when half of it was gone, once it was', () => {
  const seam = { metal: 'Tin', grade: 'Fair', left: 0.6, foundYear: 1, foundBy: 'set:1', quarterYears: [40] } as const;
  assert.equal(halfGone({ ...seam, quarterYears: [40] }), undefined);
  assert.equal(halfGone({ ...seam, quarterYears: [40, 80] }), 80);
});

test('land and mines are told in both languages', () => {
  const names: Record<string, string> = { 'reg:1': 'Arlow', 'set:1': 'Dunmere' };
  const told = (language: string, kind: string, subject: string, location: string, data: Record<string, string>) => narrateText(
    { id: 1, year: 40, day: 0, kind, significance: 'Notable', subject, location, data } as HistoryEvent,
    getNarrationTemplates(translationsIn('en', 'narration'), language), (id) => names[id] ?? id);
  const cases: [string, string, string, Record<string, string>, string, string][] = [
    ['FieldsWornOut', 'set:1', 'reg:1', { years: '210 years' },
      'After 210 years under the plough, the fields around Dunmere were worn out.',
      'Après 210 ans de labours, les champs autour de Dunmere sont épuisés.'],
    ['LastWoodFelled', 'reg:1', 'set:1', { use: 'ships' },
      'The last great wood of Arlow was felled for ships at Dunmere.',
      'La dernière grande forêt du pays d’Arlow est abattue pour les navires à Dunmere.'],
    ['CountryGrownOver', 'reg:1', '', { over: 'forest', years: '80 years' },
      'The country of Arlow had gone back to forest, 80 years after its people left.',
      'Le pays d’Arlow est retourné à la forêt, 80 ans après le départ de ses habitants.'],
    ['SeamGaveOut', 'set:1', 'reg:1', { metal: 'silver', years: '80 years' },
      'A seam of silver gave out at Dunmere.', 'Un filon d’argent s’épuise à Dunmere.'],
    ['MineWorkedOut', 'set:1', 'reg:1', { metal: 'iron', years: '300 years' },
      'The last iron came out of the mines of Dunmere, after 300 years of digging.',
      'Le dernier minerai de fer sort des mines de Dunmere, après 300 ans d’extraction.'],
    ['SeamFound', 'set:1', 'reg:1', { metal: 'tin', deep: 'deeper down' },
      'The miners of Dunmere struck a new seam of tin deeper down.',
      'Les mineurs de Dunmere découvrent un nouveau filon d’étain plus en profondeur.'],
    ['OreFoundAfar', 'reg:1', 'set:1', { metal: 'gold' },
      'Prospectors from Dunmere found gold in Arlow, where nobody mined.',
      'Des prospecteurs de Dunmere trouvent du minerai d’or dans le pays d’Arlow, où personne n’exploitait de mine.'],
    ['MiningRush', 'set:1', 'reg:1', { metal: 'copper', people: '340' },
      'Word of the copper at Dunmere spread, and some 340 people came for it.',
      'Le bruit d’un riche filon de cuivre à Dunmere se répand, et environ 340 personnes accourent.'],
  ];
  const labels = translationsIn('fr', 'eventLabels');
  for (const [kind, subject, location, data, english, french] of cases) {
    assert.equal(told('en', kind, subject, location, data), english);
    assert.equal(told('fr', kind, subject, location, data), french);
    assert.ok(labels[kind], kind);
  }
});
