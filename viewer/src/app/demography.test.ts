import assert from 'node:assert/strict';
import test from 'node:test';
import { AGES, centuriesOf, changeOf, type TownPeople } from './features/demography.ts';
import { paramsFromSearch, generatorSearch } from './generate.ts';
import { translateIn } from './i18n/translations.ts';
import { growthOf, growthTag } from './rerun.mjs';

test('the rows of a century are one, and add up to its change', () => {
  const town = { townId: 'set:0', came: 9, born: 40, rows: [[95, 10, 5, 3, 1, 70], [100, 20, 8, 4, 2, -3], [110, 10, 9, 2, 0, 0]] } as unknown as TownPeople;
  const all = centuriesOf(town);
  assert.deepEqual(all, [[100, 30, 17, 6, 2, -3], [0, 10, 5, 3, 1, 70]]);
  assert.deepEqual(all.map(changeOf), [14, 77]);
});

test('the growth is kept only with its option, and when it is not the usual one', () => {
  assert.deepEqual(growthOf('10', ['births-and-deaths']), { growth: 10 });
  for (const given of [20, 1, 41, 2.5, '', null, undefined]) assert.deepEqual(growthOf(given, ['births-and-deaths']), {});
  assert.deepEqual(growthOf(10, ['land']), {});
  assert.equal(growthTag(20) + growthTag(), '-g20');
  const params = { seed: 1, years: 50, civs: 3, size: 4096, eastWestPeriodic: false, features: ['births-and-deaths'], growth: 5 };
  assert.equal(paramsFromSearch(generatorSearch(params))?.growth, 5);
});

test('every word is in both languages', () => {
  for (const key of ['title', 'percent', 'born', 'came', 'note', ...AGES.map((one) => `ages.${one}`),
    ...['from', 'births', 'deaths', 'arrivals', 'departures', 'other', 'change'].map((one) => `column.${one}`)]) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'demography', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
