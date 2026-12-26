import assert from 'node:assert/strict';
import test from 'node:test';
import { readersOf } from './readers.ts';
import type { World } from './store.ts';
import type { Artifact } from './types.ts';

const curves: Record<string, Record<string, number[]>> = {
  'set:1': { population: [1000, 1000, 500], literacy: [0.1, 0.1, 0.05] },
  'set:2': { population: [3000, 3000, 3000], literacy: [0.2, 0.2, 0.2] },
};
const world = {
  seriesFor: (id: string) => Object.entries(curves[id] ?? {}).map(([metric, values]) => ({ entity: id, metric, fromYear: 10, values })),
} as unknown as World;
const book = {
  id: 'art:1', kind: 'Tome', createdYear: 10, lostYear: 12,
  provenance: [{ year: 10, settlementId: 'set:1', how: 'made' }, { year: 12, how: 'lost' }],
  tomeContents: { copies: [{ year: 11, settlementId: 'set:2', sourceSettlementId: 'set:1' }] },
} as unknown as Artifact;

test('readers are counted where the book was that year, most first', () => {
  assert.deepEqual(readersOf(world, book, 10), [{ settlementId: 'set:1', share: 0.1, readers: 100 }]);
  assert.deepEqual(readersOf(world, book, 11).map((one) => one.settlementId), ['set:2', 'set:1']);
  assert.deepEqual(readersOf(world, book, 12).map((one) => one.settlementId), ['set:2']);
  assert.deepEqual(readersOf(world, book, 9), []);
});

test('a world without the curve says nothing', () => {
  assert.deepEqual(readersOf({ seriesFor: () => [] }, book, 11), []);
});
