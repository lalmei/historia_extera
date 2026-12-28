import assert from 'node:assert/strict';
import test from 'node:test';
import { worstOf } from './features/hardSeasons.ts';
import { archiveParams } from './evolution/planet.ts';
import { generatorSearch, paramsFromSearch, worldFileName, type RunParams } from './generate.ts';
import { translateIn } from './i18n/translations.ts';
import { FEATURES, featureTag, featuresOfTag, readHarshness } from './rerun.mjs';

const params: RunParams = { seed: 7, years: 300, civs: 8, size: 4096, eastWestPeriodic: false, features: ['hard-seasons'], harshness: 150 };

test('the thirty-second option has a bit of its own in a file name', () => {
  assert.equal(featureTag(['hard-seasons']), '-f80000000');
  assert.deepEqual(featuresOfTag('80000000'), ['hard-seasons']);
  assert.deepEqual(featuresOfTag(featureTag(FEATURES).slice(2)), FEATURES);
});

test('a harshness is kept only where it says something', () => {
  assert.equal(readHarshness('150', ['hard-seasons']), 150);
  assert.equal(readHarshness(0, ['hard-seasons']), 0);
  for (const given of [100, '', undefined, 301, -1, 'x', 1.5]) assert.equal(readHarshness(given, ['hard-seasons']), undefined);
  assert.equal(readHarshness(150, ['land']), undefined);
});

test('it follows a world through its link and its name', () => {
  assert.equal(worldFileName(params), 'world-s7-y300-c8-z4096-f80000000-h150.json.gz');
  assert.equal(worldFileName({ ...params, harshness: undefined }), 'world-s7-y300-c8-z4096-f80000000.json.gz');
  assert.equal(paramsFromSearch(generatorSearch(params))?.harshness, 150);
  assert.equal(archiveParams('world-s7-y300-c8-z4096-f80000000-h150-orogen.json.gz')?.harshness, 150);
});

test('the worst seasons of a realm come first', () => {
  const bad = [[3, 5], [9, 80], [12, 5]].map(([year, dead]) => ({ year, dead, towns: 1, realmId: 'civ:0' as const }));
  assert.deepEqual(worstOf({ bad }, 'civ:0', 2).map((one) => one.year), [9, 3]);
  assert.deepEqual(worstOf({}, 'civ:0'), []);
});

test('every word is in both languages', () => {
  for (const key of ['town', 'realm', 'harvest', 'hungry', 'winter', 'noWinter', 'days', 'stores', 'months', 'room', 'hungerDead', 'winterDead',
    'saved', 'readiness', 'percent', 'hardYears', 'reached.0', 'reached.1', 'worst', 'cause.Frost', 'cause.Rain', 'cause.Drought', 'cause.Winter',
    'dead', 'deadOne', 'note']) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'hardSeasons', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
