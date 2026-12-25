import assert from 'node:assert/strict';
import test from 'node:test';
import { climateWords, perRun, periodAt, type ExportClimate } from './features/climate.ts';
import { livingOf, waterWord, type ExportHerds } from './features/herds.ts';
import { frenchName } from './i18n/french.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translationsIn, translationTree } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import type { HistoryEvent } from './types.ts';

const names: Record<string, string> = { 'set:1': 'Dunmere' };
const told = (language: string, kind: string, data: Record<string, string>, subject?: string) => narrateText(
  { id: 1, year: 40, day: 0, kind, significance: 'Notable', subject, data } as HistoryEvent,
  getNarrationTemplates(translationsIn('en', 'narration'), language),
  (id) => names[id] ?? id,
);

test('the events of the climate and of the herds are told in both languages', () => {
  const cases: [string, Record<string, string>, string, string, string?][] = [
    ['ClimatePeriodBegan', { name: 'Grey Frost', voice: 'cold' },
      'The summers had grown short and the winters long, and people began to speak of the Grey Frost.',
      'Les étés raccourcissent et les hivers s’allongent : on commence à parler de la Gelée grise.'],
    ['ClimatePeriodBegan', { name: 'Golden Bounty', voice: 'warm' },
      'Winter after winter had been mild, and people began to speak of the Golden Bounty.',
      'Les hivers se suivent et restent doux : on commence à parler de l’Abondance dorée.'],
    ['ClimatePeriodEnded', { name: 'Red Drought', years: '61 years' },
      'The Red Drought was over after 61 years.',
      'La Sécheresse rouge prend fin après 61 ans.'],
    ['AshDimmedSun', {},
      'The ash of the eruption at Dunmere dimmed the sun, and the next summers were cold everywhere.',
      'Les cendres de l’éruption de Dunmere voilent le soleil, et les étés suivants sont froids partout.', 'set:1'],
    ['MurrainBegan', { name: 'Black Murrain', beasts: 'cattle' },
      'The Black Murrain broke out among the cattle of Dunmere.',
      'L’Épizootie noire se déclare parmi les bovins de Dunmere.', 'set:1'],
    ['MurrainEnded', { name: 'Lame Rot', years: '3 years', reached: '7' },
      'The Lame Rot was over after 3 years, having reached the herds of 7 towns.',
      'La Pourriture boiteuse prend fin après 3 ans et a touché les troupeaux de 7 localités.', 'set:1'],
    ['FisheryFailed', {},
      'The nets of Dunmere came up empty: its waters had been fished out.',
      'À Dunmere, les filets remontent vides : trop de pêche a vidé les eaux.', 'set:1'],
    ['FisheryReturned', { years: '30 years' },
      'The fish came back to the waters of Dunmere after 30 years.',
      'Le poisson revient dans les eaux de Dunmere après 30 ans.', 'set:1'],
  ];
  const labels = translationsIn('fr', 'eventLabels');
  for (const [kind, data, english, french, subject] of cases) {
    assert.equal(told('en', kind, data, subject), english);
    assert.equal(told('fr', kind, data, subject), french);
    assert.ok(labels[kind], kind);
  }
});

test('both catalogues say the same things of them', () => {
  const keys = (tree: unknown): unknown => typeof tree === 'string' ? '' :
    Object.fromEntries(Object.entries(tree as object).map(([key, value]) => [key, keys(value)]));
  for (const group of ['climate', 'herds']) {
    assert.deepEqual(keys(translationTree('fr', group)), keys(translationTree('en', group)));
  }
  assert.equal(frenchName('Endless Rain'), 'Pluie sans fin');
});

test('a year is read from the climate of its world', () => {
  const climate: ExportClimate = {
    from: 0, warmth: [0, -0.7, 1.2], rain: [0, 0, -9], periods: [{ name: 'Grey Frost', kind: 'Cold', startYear: 1, endYear: 2 }],
  };
  assert.deepEqual([0, 1, 2].map((year) => climateWords(climate, year)), [[], ['colder'], ['warmer', 'drier']]);
  assert.deepEqual([0, 1, 2].map((year) => periodAt(climate, year)?.name), [undefined, 'Grey Frost', undefined]);
  assert.deepEqual(perRun([0, 9, 10, 25, 99], 0, 29, 10), [2, 1, 1]);
});

test('a town finds its herd, its water and what befell them', () => {
  const herds: ExportHerds = {
    sampleYears: 10,
    towns: [
      { settlementId: 'set:1', beast: 'Sheep', from: 0, ground: 5 },
      { settlementId: 'set:2', beast: 'Cattle', from: 0, ground: 5 },
      { settlementId: 'set:3', beast: 'Cattle', from: 0 },
    ] as ExportHerds['towns'],
    grounds: [{ id: 5, from: 0, stocks: [100, 40] }],
    murrains: [{ name: 'Lame Rot', beast: 'Sheep', originId: 'set:1', startYear: 4, towns: [{ settlementId: 'set:1', year: 4, lost: 40 }] }] as ExportHerds['murrains'],
  };
  const living = livingOf(herds, 'set:1' as never)!;
  assert.deepEqual(living.sharedWith, ['set:2']);
  assert.equal(living.sickness[0].visit.lost, 40);
  assert.equal(livingOf(herds, 'set:3' as never)!.sharedWith.length, 0);
  assert.equal(livingOf(herds, 'set:9' as never), undefined);
  assert.deepEqual([5, 20, 60, 90].map(waterWord), ['empty', 'poor', 'fair', 'full']);
});
