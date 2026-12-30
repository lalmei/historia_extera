import assert from 'node:assert/strict';
import test from 'node:test';
import { translateIn } from './i18n/translations.ts';
import type { World } from './store.ts';
import type { HistoryEvent } from './types.ts';
import { dayOf, seasonOn, townOf, yearBySeason } from './yearBySeason.ts';

const parts = (...list: [number, string][]) => list.map(([from, season]) => ({ from, season }));
const north = { id: 'set:0', regionId: 'reg:0', year: { warmth: [0, 10, 20, 10], seasons: ['Winter', 'Spring', 'Summer', 'Autumn'], parts: parts([50, 'Spring'], [140, 'Summer'], [220, 'Autumn'], [310, 'Winter']) } };
const south = { id: 'set:1', regionId: 'reg:1', year: { warmth: [20, 10, 0, 10], seasons: ['Summer', 'Autumn', 'Winter', 'Spring'], parts: parts([40, 'Autumn'], [130, 'Winter'], [230, 'Spring'], [320, 'Summer']) } };
const figure = { id: 'fig:0', residences: [{ settlementId: 'set:0', fromYear: 1 }, { settlementId: 'set:1', fromYear: 8 }] };
const realm = { id: 'civ:0', capitalId: 'set:1' };
const world = {
  byId: new Map([north, south, figure, realm].map((one) => [one.id, one])),
  export: { settlements: [north, south] },
} as unknown as World;
const event = (id: number, kind: string, more: Partial<HistoryEvent> = {}): HistoryEvent => ({ id, year: 5, day: 0, kind, significance: 'Notable', ...more });

test('a day is known, estimated or not given', () => {
  assert.deepEqual(dayOf(event(0, 'FigureDied', { day: 45 })), { day: 45, likely: false });
  assert.deepEqual(dayOf(event(0, 'FigureDied', { likelyDay: 45 })), { day: 45, likely: true });
  assert.equal(dayOf(event(0, 'OfficeGranted')), null);
  assert.deepEqual(dayOf(event(0, 'BattleFought')), { day: 0, likely: false }, 'wars go by quarters, and the first begins on day 0');
  assert.deepEqual(dayOf(event(0, 'HerdersAway')), { day: 0, likely: false });
  assert.deepEqual(dayOf(event(0, 'HarvestLeftStanding')), { day: 0, likely: false });
  assert.deepEqual(dayOf(event(0, 'PlagueAttended', { data: { season: 'winter' } })), { day: 0, likely: false });
});

test('the days before the first season belong to the last one', () => {
  assert.equal(seasonOn(north.year as never, 10), 'Winter');
  assert.equal(seasonOn(north.year as never, 50), 'Spring');
  assert.equal(seasonOn(south.year as never, 359), 'Summer');
  assert.equal(seasonOn({ warmth: [], parts: [{ from: 0, season: 'Rains' }] }, 100), undefined);
  assert.equal(seasonOn(undefined, 100), undefined);
});

test('an event has the seasons of its town, or of where the person lived that year', () => {
  assert.equal(townOf(world, event(0, 'FigureDied', { subject: 'fig:0' }))?.id, 'set:0');
  assert.equal(townOf(world, event(0, 'FigureDied', { subject: 'fig:0', year: 9 }))?.id, 'set:1');
  assert.equal(townOf(world, event(0, 'RegionClaimed', { subject: 'reg:1' }))?.id, 'set:1');
  assert.equal(townOf(world, event(0, 'RulerCrowned', { object: 'civ:0' }))?.id, 'set:1');
  assert.equal(townOf(world, event(0, 'RulerCrowned')), undefined);
});

test('a quarter is winter in the north and summer in the south, in order of days', () => {
  const { quarters, undated } = yearBySeason(world, [
    event(1, 'FigureBorn', { location: 'set:0', likelyDay: 20 }),
    event(2, 'OfficeGranted'),
    event(3, 'BattleFought', { location: 'set:1', day: 180 }),
    event(4, 'FigureBorn', { location: 'set:1', likelyDay: 5 }),
    event(5, 'FigureBorn', { location: 'set:1', likelyDay: 359 }),
  ]);
  assert.deepEqual(quarters.map(({ names }) => names), [['Summer', 'Winter'], ['Autumn', 'Spring'], ['Summer', 'Winter'], ['Autumn', 'Spring']]);
  assert.deepEqual(quarters.map(({ events }) => events.map((one) => [one.event.id, one.season, one.likely])), [
    [[4, 'Summer', true], [1, 'Winter', true]], [], [[3, 'Winter', false]], [[5, 'Summer', true]],
  ]);
  assert.deepEqual([quarters[3].from, quarters[3].to], [271, 360]);
  assert.deepEqual(undated.map(({ id }) => id), [2]);
});

test('every word of the view is in both languages', () => {
  const keys = [
    'open', 'close', 'weather', 'days', 'nothing', 'estimate', 'undated', 'note',
    ...['Winter', 'Spring', 'Summer', 'Autumn'].map((one) => `quarter.${one}`),
    ...['Winter', 'Spring', 'Summer', 'Autumn', 'Thaw', 'Rains', 'Dry'].map((one) => `here.${one}`),
    ...[1, 2, 3, 4].flatMap((one) => [`quarter.both.${one}`, `number.${one}`]),
  ];
  for (const key of keys) {
    const [en, fr] = (['en', 'fr'] as const).map((language) => translateIn(language, 'yearBySeason', key));
    assert.notEqual(en, key);
    assert.notEqual(fr, key);
    assert.notEqual(en, fr, key);
  }
});
