import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { translateIn } from './i18n/translations.ts';
import { TRADE_NAMES } from './trades.ts';
import { MOST_WORKS, SEASONS, townYear, UNDER_A_ROOF, WORKS, YEAR_KINDS, yearKind } from './townYear.ts';

const NORTH = ['Winter', 'Spring', 'Summer', 'Autumn'];
const SOUTH = ['Summer', 'Autumn', 'Winter', 'Spring'];
const farm = ['ploughman', 'gardener', 'woodcutter', 'shepherd'].map((trade, index) => ({ trade, count: 40 - (index * 10) }));
const worksIn = (warmth: number[], seasons: string[] | undefined, name?: string, here = farm) =>
  townYear({ year: { warmth, seasons } }, here)!.seasons.find((season) => season.name === name)!.works.map(({ id }) => id);

test('a cold, a cool, a mild and a tropical town have four different years', () => {
  assert.equal(yearKind([-8, 2, 12, 2], NORTH), 'Cold');
  assert.equal(yearKind([4, 10, 16, 10], NORTH), 'Cool');
  assert.equal(yearKind([12, 16, 21, 16], NORTH), 'Mild');
  assert.equal(yearKind([24, 25, 26, 25], undefined), 'Even');
  // High ground near the equator is cold all year, and still has no winter to name.
  assert.equal(yearKind([-1, 0, 1, 0], undefined), 'Even');

  const years = [[-8, 2, 12, 2], [4, 10, 16, 10], [12, 16, 21, 16]].map((warmth) => JSON.stringify(townYear({ year: { warmth, seasons: NORTH } }, farm)!.seasons.map(({ works }) => works)));
  years.push(JSON.stringify(townYear({ year: { warmth: [24, 25, 26, 25] } }, farm)!.seasons.map(({ works }) => works)));
  assert.equal(new Set(years).size, 4);
});

test('the fields rest in a cold winter, and the seasons follow the ground', () => {
  const cold = [-8, 2, 12, 2];
  assert.ok(worksIn(cold, NORTH, 'Winter').includes('thresh'));
  assert.ok(!worksIn(cold, NORTH, 'Winter').some((id) => ['sowSpring', 'sowWinter', 'harvest'].includes(id)));
  assert.ok(worksIn(cold, NORTH, 'Summer').includes('harvest'));

  // The same work in the same season, half a year later.
  const south = townYear({ year: { warmth: [12, 2, -8, 2], seasons: SOUTH } }, farm)!;
  assert.deepEqual(south.seasons.map(({ name }) => name), SOUTH);
  for (const season of NORTH) assert.deepEqual(worksIn([12, 2, -8, 2], SOUTH, season), worksIn(cold, NORTH, season));
});

test('a town only does the work of the trades it has', () => {
  const year = townYear({ year: { warmth: [4, 10, 16, 10], seasons: NORTH } }, [{ trade: 'miner', count: 60 }, { trade: 'smith', count: 2 }])!;
  assert.deepEqual(year.seasons.map(({ works }) => works), NORTH.map(() => [{ id: 'mine', trades: ['miner'] }]));
  assert.deepEqual(year.crafts, ['smith']);
});

test('nothing is said where nothing is known', () => {
  assert.equal(townYear({}, farm), null);
  assert.equal(townYear({ year: { warmth: [4, 10, 16, 10], seasons: NORTH } }, []), null);
  assert.equal(townYear({ year: { warmth: [4, 8, 16, 12, 6] } }, farm), null);
});

test('a season stays a glance, with the biggest trades first', () => {
  const all = Object.keys(TRADE_NAMES).map((trade, index) => ({ trade, count: 200 - index }));
  for (const { works } of townYear({ year: { warmth: [4, 10, 16, 10], seasons: NORTH } }, all)!.seasons) {
    assert.equal(works.length, MOST_WORKS);
    const counts = works.map(({ trades }) => all.find(({ trade }) => trade === trades[0])!.count);
    assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  }
});

test('every work names trades of the engine and has its words in both languages', () => {
  assert.equal(new Set(WORKS.map(({ id }) => id)).size, WORKS.length);
  assert.deepEqual([...WORKS.flatMap(({ of }) => of), ...UNDER_A_ROOF].filter((trade) => !TRADE_NAMES[trade]), []);

  const wanted = [
    ...WORKS.map(({ id }) => `work.${id}`), ...YEAR_KINDS.map((kind) => `kind.${kind}`), ...SEASONS.map((season) => `season.${season}`),
    'season.All',
  ];
  for (const language of ['en', 'fr'] as const) {
    const words = JSON.parse(readFileSync(new URL(`./i18n/lang/${language}.json`, import.meta.url), 'utf8')).townYear;
    assert.deepEqual(Object.keys(words.work).sort(), WORKS.map(({ id }) => id).sort());
    for (const key of wanted) assert.notEqual(translateIn(language, 'townYear', key), key);
  }
});
