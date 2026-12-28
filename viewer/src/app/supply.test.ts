import assert from 'node:assert/strict';
import test from 'node:test';
import { GOODS, loadsOf, type Shipment } from './features/supply.ts';
import { translateIn } from './i18n/translations.ts';
import { featureTag, featuresOfTag } from './rerun.mjs';

const load = (fromId: string, toId: string, sent: number, good: Shipment['good'] = 'Grain'): Shipment =>
  ({ fromId, toId, good, sent, arrived: sent - 1 }) as Shipment;

test('a town has what came to it and what it sent, the largest first', () => {
  const supply = { moved: [load('set:1', 'set:0', 5), load('set:2', 'set:0', 50), load('set:0', 'set:3', 7), load('set:2', 'set:0', 9, 'Salt')] };
  const food = loadsOf(supply, 'set:0', 'Grain');
  assert.deepEqual(food.from.map((one) => one.fromId), ['set:2', 'set:1']);
  assert.deepEqual(food.to.map((one) => one.toId), ['set:3']);
  assert.equal(loadsOf(supply, 'set:0', 'Salt').from.length, 1);
  assert.deepEqual(loadsOf({}, 'set:0', 'Grain'), { from: [], to: [] });
});

test('the option has a bit beyond the thirty-second in a file name', () => {
  assert.equal(featureTag(['moved-goods']), '-f100000000');
  assert.deepEqual(featuresOfTag('180000000'), ['hard-seasons', 'moved-goods']);
});

test('every word is in both languages', () => {
  for (const key of ['title', 'grown', 'eaten', 'feeds', 'from', 'to', 'levied', 'more', 'effort', 'percent', 'fedByRoads', 'note',
    ...['good', 'made', 'used', 'in', 'out'].map((one) => `column.${one}`), ...GOODS.map((one) => `goods.${one}`)]) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'supply', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
