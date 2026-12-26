import assert from 'node:assert/strict';
import test from 'node:test';
import { translationsIn } from './i18n/translations.ts';
import { NO_PATH, pathLegs } from './routePath.ts';
import type { Road, RouteWay } from './types.ts';

const road: Road = { grade: 'Track', builtYear: 120, length: 340, points: [0, 0, 300, 0] };
const kinds: RouteWay['kind'][] = ['Land', 'River', 'Coast', 'HighSea'];
const ways = kinds.map((kind, i): RouteWay => ({ kind, since: 40 + i, length: 300 + i }));

test('a road is shown in a world that records no ways', () => {
  assert.deepEqual(pathLegs({ road }), [{ text: 'By road, {length} units, from year {since}', length: 340, since: 120 }]);
});

test('the ways come before the road that replaced them', () => {
  assert.deepEqual(pathLegs({ ways, road }).map(({ since }) => since), [40, 41, 42, 43, 120]);
});

test('a route with neither has no path to tell', () => {
  assert.deepEqual(pathLegs({}), []);
});

test('every line of a path has French', () => {
  const french = translationsIn('fr', 'common');
  for (const text of [NO_PATH, ...pathLegs({ ways, road }).map((leg) => leg.text)]) assert.ok(Object.hasOwn(french, text), text);
});
