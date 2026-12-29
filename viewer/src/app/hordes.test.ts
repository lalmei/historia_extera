import assert from 'node:assert/strict';
import test from 'node:test';
import { chiefIn, hordesOf, ridesIn, type Horde } from './features/hordes.ts';
import { translateIn } from './i18n/translations.ts';
import { readFeatures } from './rerun.mjs';

const horde: Horde = {
  homeId: 'set:0', fromYear: 100, toYear: 130, end: 'Death', memberIds: ['set:0', 'set:4', 'set:5'],
  chiefs: [{ name: 'Ara', fromYear: 100, toYear: 110 }, { name: 'Bel', fromYear: 110, toYear: 130 }],
  strikes: [{ year: 104, townId: 'set:9', won: true, dead: 12 }], tributes: [{ realmId: 'civ:3', fromYear: 104, toYear: 115 }],
};

test('a horde belongs to those who rode, those it struck and those who paid', () => {
  for (const id of ['set:4', 'set:9', 'civ:3']) assert.equal(hordesOf([horde], id).length, 1, id);
  assert.equal(hordesOf([horde], 'set:8').length, 0);
  assert.equal(hordesOf([horde], 'civ:7', new Set(['set:9'])).length, 1);
  assert.equal(hordesOf([{ ...horde, strikes: undefined, tributes: undefined }], 'set:9').length, 0);
});

test('one chief at a time leads it, until it breaks up', () => {
  assert.equal(chiefIn(horde, 109), 'Ara');
  assert.equal(chiefIn(horde, 110), 'Bel');
  assert.deepEqual([99, 100, 129, 130].map((year) => ridesIn(horde, year)), [false, true, true, false]);
});

test('hordes bring the peoples they are made of', () => {
  assert.deepEqual(readFeatures(['hordes']), ['nomads', 'hordes']);
});

test('every word is in both languages', () => {
  for (const key of ['title', 'of', 'from', 'rode', 'joined', 'plundered', 'beatenOff', 'dead', 'paid', 'end.Death', 'end.Beaten', 'end.Scattered']) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'hordes', key));
    assert.ok(en !== fr && fr !== key && en.length > 0, key);
  }
});
