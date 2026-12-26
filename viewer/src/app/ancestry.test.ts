import assert from 'node:assert/strict';
import test from 'node:test';
import { century, descentName, descentOf, lineage, relatives } from './ancestry.ts';
import { frenchPhrase } from './i18n/french.ts';
import type { World } from './store.ts';
import type { Origins } from './types.ts';

const culture = (id: number, parent: number | undefined, before: number) =>
  ({ id, parent, before, x: 0.5, z: 0.5, skill: 'fire' });
const descent = (people: string | undefined, civilizationId: string, line: number[]) =>
  ({ people, civilizationId, came: false, life: 'Farming' as const, since: 900, line });
const origins: Origins = {
  eras: [], cellX: 0.1, cellZ: 0.1, places: [], hearths: [], absorbed: [],
  cultures: [culture(0, undefined, 108_000), culture(2, 0, 60_000), culture(5, 2, 9_000)],
  descents: [descent('a', 'civ:0', [5, 2, 0]), descent('b', '', [2, 0]), descent(undefined, 'civ:4', [0])],
  kin: [{ one: 0, other: 1, before: 9_000 }, { one: 0, other: 2 }, { one: 1, other: 2, before: 60_000 }],
};
const world = {
  nameOf: (id: string) => ({ 'civ:4': 'Pellam' })[id] ?? id,
  export: { authored: { origins, peoples: [{ id: 'a', name: 'Tobbin' }, { id: 'b', name: 'Marrow' }] } },
} as unknown as World;

test('a line of descent is told from the first people on', () => {
  assert.deepEqual(lineage(origins, descentOf(origins, 'a')!).map((one) => one.id), [0, 2, 5]);
  assert.equal(descentOf(origins, 'c'), undefined);
});

test('the nearest kin come first, and those without a common ancestor last', () => {
  assert.deepEqual(
    relatives(origins, origins.descents[2]).map((one) => [descentName(world, one.descent), one.before]),
    [['Marrow', 60_000], ['Tobbin', undefined]],
  );
  assert.equal(descentName(world, origins.descents[2]), 'Pellam');
});

test('ancient dates are given to the century', () => assert.equal(century(97_849), 97_800));

test('the sentence about an absorbed population is read in French', () => {
  assert.equal(
    frenchPhrase('text', 'The herders of this country, lived in for some 87,900 years, became part of Marrow.'),
    'Les éleveurs de ce pays, habité depuis environ 87\u202f900 ans, rejoignent Marrow.',
  );
  assert.equal(frenchPhrase('text', 'Trois récoltes ont manqué.'), undefined);
});
