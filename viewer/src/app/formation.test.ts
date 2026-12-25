import assert from 'node:assert/strict';
import test from 'node:test';
import { deepTime, tellFormation } from './formation.ts';
import type { FormationStageKind } from './types.ts';

test('deep time is told in the unit that suits it', () => {
  assert.equal(deepTime(0.00161, 'en'), '1,600 years');
  assert.equal(deepTime(4.046, 'en'), '4 million years');
  assert.equal(deepTime(999.9, 'en'), '1 billion years');
  assert.equal(deepTime(1.04, 'fr'), '1 million d’années');
  assert.equal(deepTime(3795, 'fr'), '3,8 milliards d’années');
});

test('every formation stage is told in both languages, with nothing left to fill in', () => {
  const kinds: FormationStageKind[] = [
    'Disk', 'Planetesimals', 'Embryos', 'HostGiant', 'MoonCloud', 'GiantImpact', 'HomeMoons',
    'MagmaOcean', 'FirstRain', 'Bombardment', 'Continents', 'Life', 'Oxygen', 'Supercontinent',
  ];
  for (const language of ['en', 'fr']) {
    for (const count of [1, 2]) {
      const formation = kinds.map((kind, i) => ({ kind, startMyr: i, durationMyr: i, massEarth: 0.0751, count }));
      const told = tellFormation({ name: 'Ithil', parentName: 'Endor', formation }, language);
      for (const stage of told) {
        assert.doesNotMatch(stage.title + stage.text + stage.when + stage.lasting, /[{}]|stage\./);
      }
      assert.match(told[5].text, language === 'en' ? /7\.5%/ : /7,5 %/);
      assert.equal(told[0].lasting, undefined);
    }
  }
  const texts = (language: string) =>
    tellFormation({ name: 'A', formation: kinds.map((kind) => ({ kind, startMyr: 1, durationMyr: 1 })) }, language)
      .map(({ text }) => text);
  texts('fr').forEach((text, i) => assert.notEqual(text, texts('en')[i]));
});
