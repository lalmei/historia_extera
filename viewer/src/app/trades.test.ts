import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { layoutOf } from './town/layout.ts';
import { shopMarks, shopsOf } from './town/shops.ts';
import { stateAt } from './town/state.ts';
import type { TownFacts } from './town/facts.ts';
import { byFamily, FAMILIES, SPECIALTIES, specialtyName, TRADE_NAMES, tradeName, tradesAt } from './trades.ts';
import type { Settlement, TownTradeSpan } from './types.ts';

const span = (trade: string, family: TownTradeSpan['family'], steps: number[]): TownTradeSpan => ({ trade, family, onTheLand: false, steps });
const town = (over: Partial<Settlement> = {}) => ({
  foundedYear: 10, trades: [
    span('smith', 'Metal', [20, 2, 60, 5]), span('tanner', 'Leather', [30, 1, 80, 0, 120, 3]), span('miller', 'Table', [40, 1]),
  ], ...over,
}) as Settlement;

test('the list is the one of the year asked for', () => {
  assert.deepEqual(tradesAt(town(), 15).here, []);
  assert.deepEqual(tradesAt(town(), 35).here.map(({ trade, count }) => [trade, count]), [['smith', 2], ['tanner', 1]]);

  const later = tradesAt(town(), 100);
  assert.deepEqual(later.here.map(({ trade, count, since }) => [trade, count, since]), [['smith', 5, 20], ['miller', 1, 40]]);
  assert.deepEqual(later.gone, [{ trade: 'tanner', from: 30, to: 80 }]);

  const back = tradesAt(town(), 130);
  assert.equal(back.here.find(({ trade }) => trade === 'tanner')!.since, 120);
  assert.deepEqual(back.gone, []);
  assert.deepEqual(tradesAt(town({ abandonedYear: 100 }), 100), { here: [], gone: [] });
  assert.deepEqual(tradesAt(town({ trades: undefined }), 100), { here: [], gone: [] });
  assert.deepEqual(byFamily(later.here).map(({ family }) => family), ['Metal', 'Table']);
});

test('every trade of the engine has a name in both languages, and every family is listed', () => {
  const table = readFileSync(new URL('../../../src/HistoryEngine/World/TownTrades.cs', import.meta.url), 'utf8');
  const ids = [...table.matchAll(/(?:Land|Shop)\("(\w+)"/g)].map((found) => found[1])
    .concat([...table.matchAll(/Of\(Craft\.(\w+)/g)].map((found) => found[1].toLowerCase()));
  assert.ok(ids.length > 100);
  assert.deepEqual(ids.filter((id) => !TRADE_NAMES[id]), []);
  assert.deepEqual(Object.keys(TRADE_NAMES).filter((id) => !ids.includes(id)), []);
  for (const language of [0, 1]) assert.equal(new Set(ids.map((id) => TRADE_NAMES[id][language])).size, ids.length);

  const within = table.slice(table.indexOf('Within { get; }'), table.indexOf('SpecialtyOf(WorldState'));
  const narrow = [...within.matchAll(/"(\w+)"/g)].map((found) => found[1]).sort();
  assert.deepEqual(Object.keys(SPECIALTIES).sort(), narrow);

  const families = new Set([...table.matchAll(/TradeFamily\.(\w+)/g)].map((found) => found[1]));
  assert.deepEqual([...families].sort(), [...FAMILIES].sort());
  assert.equal(tradeName('a trade of the author', 'fr'), 'a trade of the author');
});

test('an author’s word comes first, in the language of the page', () => {
  const own = {
    smith: { en: 'Emberwrights', fr: 'Braisiers' }, potter: { fr: 'Tourneurs d’argile' }, locksmith: { en: 'Keywrights' },
    bellwright: { fr: 'Campaniers' },
  };
  assert.deepEqual(['en', 'fr'].map((language) => tradeName('smith', language, own)), ['Emberwrights', 'Braisiers']);
  // Renamed in one language alone: the other keeps the usual word.
  assert.deepEqual(['en', 'fr'].map((language) => tradeName('potter', language, own)), ['Potters', 'Tourneurs d’argile']);
  assert.deepEqual(['en', 'fr'].map((language) => specialtyName('locksmith', language, own)), ['Keywrights', 'serrurerie']);
  // A trade of the author's own has no usual word to keep.
  assert.deepEqual(['en', 'fr'].map((language) => tradeName('bellwright', language, own)), ['Campaniers', 'Campaniers']);
  assert.equal(specialtyName('bellwright', 'en', own), 'Campaniers');
  assert.equal(tradeName('smith', 'en', undefined), 'Smiths');
});

test('a workshop stands in a house with people in it, one to a house, and stays there', () => {
  const facts: TownFacts = {
    id: 'set:1', seed: 42, founded: 1, lastYear: 300, peak: 2500, yearly: true, trade: 'Crafts', tradeYear: 40,
    population: (year) => Math.min(2500, year * 25), walls: [], temples: [], marketYear: 60, ways: [], water: { sea: 1 },
    land: { climate: 'temperate', arable: 0.8, woods: [0, 0, 0, 0, 0, 0, 0, 0] },
  };
  const layout = layoutOf(facts);
  const before = JSON.stringify(layout.houses);
  const here = ['smith', 'miller', 'tanner', 'baker', 'innkeeper', 'clerk']
    .map((trade) => ({ trade, family: 'Metal' as const, count: 1, since: 30 }));

  const at = (year: number) => shopsOf(layout, stateAt(layout, year), here);
  assert.deepEqual(at(200).map(({ trade }) => trade).sort(), ['baker', 'innkeeper', 'miller', 'smith', 'tanner']);
  for (const year of [60, 150, 300]) {
    const shops = at(year);
    assert.equal(new Set(shops.map(({ house }) => house)).size, shops.length);
    assert.ok(shops.every(({ house }) => house < stateAt(layout, year).homes));
  }
  assert.deepEqual(at(150), at(300));

  // A trade the author forbade leaves its number to the next, and one the author added has none.
  const own = here.filter(({ trade }) => trade !== 'tanner').concat({ trade: 'bellwright', family: 'Metal', count: 9, since: 30 });
  assert.deepEqual(shopsOf(layout, stateAt(layout, 200), own).map(({ trade }) => trade).sort(), ['baker', 'innkeeper', 'miller', 'smith']);
  assert.equal(JSON.stringify(layout.houses), before);

  const marks = shopMarks(layout, at(300), 'painted', 'page');
  assert.equal(marks.match(/<circle/g)?.length, at(300).length);
  assert.ok(!marks.includes('NaN'));
  assert.equal(shopMarks(layout, [], 'painted', 'page'), '');
});
