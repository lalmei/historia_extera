import assert from 'node:assert/strict';
import test from 'node:test';
import { quartersIn, roundOf, type HerdingCamp } from './features/nomads.ts';
import { translateIn } from './i18n/translations.ts';

const camp: HerdingCamp = {
  townId: 'set:0', winterId: 'reg:1', beast: 'Horses', fromYear: 10, settledYear: 90, reason: 'GoodLand',
  years: [{ fromYear: 10, quarters: ['reg:1', 'reg:2', 'reg:3', 'reg:1'] }, { fromYear: 40, quarters: ['reg:1', 'reg:1', 'reg:4', 'reg:1'] }],
};

test('a community is where its last entry says, for as long as it moves', () => {
  assert.equal(quartersIn(camp, 9), undefined);
  assert.equal(quartersIn(camp, 39)?.[2], 'reg:3');
  assert.equal(quartersIn(camp, 40)?.[2], 'reg:4');
  assert.equal(quartersIn(camp, 90), undefined);
});

test('the round comes back to where it began', () => {
  assert.deepEqual(roundOf(['reg:1', 'reg:2', 'reg:3', 'reg:1']), ['reg:1', 'reg:2', 'reg:3', 'reg:1']);
  assert.deepEqual(roundOf(['reg:3', 'reg:3', 'reg:1', 'reg:2']), ['reg:3', 'reg:1', 'reg:2', 'reg:3']);
  assert.deepEqual(roundOf(['reg:1', 'reg:1', 'reg:1', 'reg:1']), ['reg:1']);
});

test('every word is in both languages', () => {
  for (const key of ['title', 'comers', 'layer', 'quarter', 'inQuarter', 'years', 'beasts', 'herd', 'days', 'home', 'market', 'since', 'settled', 'comeHere', 'note',
    ...['Conquest', 'GoodLand', 'NoPasture', 'LostHerds'].map((one) => `reason.${one}`)]) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'nomads', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
