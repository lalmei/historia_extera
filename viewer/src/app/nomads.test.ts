import assert from 'node:assert/strict';
import test from 'node:test';
import { quartersIn, roadIn, roundOf, type HerdingCamp } from './features/nomads.ts';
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

test('a caravan goes until the year it ended', () => {
  const led = { ...camp, caravans: [{ fromId: 'set:1', toId: 'set:2', fromYear: 20, toYear: 30 }, { fromId: 'set:1', toId: 'set:3', fromYear: 40 }] };
  assert.equal(roadIn(led, 19), undefined);
  assert.equal(roadIn(led, 29)?.toId, 'set:2');
  assert.equal(roadIn(led, 30), undefined);
  assert.equal(roadIn(led, 41)?.toId, 'set:3');
  assert.equal(roadIn(camp, 41), undefined);
});

test('every word is in both languages', () => {
  for (const key of ['title', 'comers', 'layer', 'quarter', 'inQuarter', 'years', 'beasts', 'herd', 'days', 'home', 'market', 'since', 'settled', 'comeHere', 'note',
    'way', 'game', 'catch', 'caravan', 'goodsFrom', 'ledBy', 'kind.Steppe', 'kind.Desert', 'kind.Reindeer', 'kind.Coast',
    ...['Conquest', 'GoodLand', 'NoPasture', 'LostHerds', 'Climate'].map((one) => `reason.${one}`)]) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'nomads', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
