import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBynames } from './namesakes.ts';
import type { EntityId, Figure } from './types.ts';

const names: Record<string, string> = {
  'fig:90': 'Miroslav',
  'fig:91': 'Miroslav',
  'fig:92': 'Bogdan',
  'set:1': 'Gradets',
  'set:2': 'Vyshgorod',
};
const nameOf = (id: EntityId) => names[id] ?? id;

function person(id: string, extra: Partial<Figure> = {}): Figure {
  return {
    id,
    name: 'Jaroslav',
    sex: 'Male',
    cultureId: 'cul:0',
    civilizationId: 'civ:0',
    birthYear: 100,
    deathYear: 160,
    ...extra,
  } as Figure;
}

test('only contemporaries of one culture are told apart', () => {
  const bynames = buildBynames(
    [
      person('fig:1'),
      person('fig:2', { birthYear: 200, deathYear: 250 }),
      person('fig:3', { cultureId: 'cul:1', birthYear: 120 }),
    ],
    nameOf,
    400,
  );
  assert.equal(bynames.size, 0);
});

test('the living count as alive to the end of the record', () => {
  const bynames = buildBynames(
    [person('fig:1', { deathYear: undefined }), person('fig:2', { birthYear: 380, deathYear: undefined })],
    nameOf,
    400,
  );
  assert.equal(bynames.size, 2);
});

test('an epithet first, then a parent, then a birthplace, then a birth year', () => {
  const bynames = buildBynames(
    [
      person('fig:1', { epithet: 'the Bold', fatherId: 'fig:92' }),
      person('fig:2', { fatherId: 'fig:92', birthSettlementId: 'set:1' }),
      person('fig:3', { fatherId: 'fig:90', birthSettlementId: 'set:2' }),
    ],
    nameOf,
    400,
  );
  assert.deepEqual(bynames.get('fig:1'), { kind: 'epithet', epithet: 'the Bold' });
  // Shares a father with the first, so the father cannot tell them apart.
  assert.deepEqual(bynames.get('fig:2'), { kind: 'birthplace', settlementId: 'set:1' });
  assert.deepEqual(bynames.get('fig:3'), { kind: 'child', parentId: 'fig:90' });
});

test('two parents of one name tell nobody apart', () => {
  const bynames = buildBynames(
    [person('fig:1', { fatherId: 'fig:90' }), person('fig:2', { fatherId: 'fig:91' })],
    nameOf,
    400,
  );
  assert.deepEqual(bynames.get('fig:1'), { kind: 'born', year: 100 });
});

test('a trade comes before a birth year, and a guild member is named for the craft', () => {
  const bynames = buildBynames(
    [
      person('fig:1', { occupation: 'Guild', craft: 'Smith' }),
      person('fig:2', { occupation: 'Soldiery' }),
      person('fig:3', { occupation: 'Soldiery', birthYear: 101 }),
    ],
    nameOf,
    400,
  );
  assert.deepEqual(bynames.get('fig:1'), { kind: 'trade', trade: 'Smith' });
  // Two soldiers: the trade is shared, so the year decides.
  assert.deepEqual(bynames.get('fig:2'), { kind: 'born', year: 100 });
  assert.deepEqual(bynames.get('fig:3'), { kind: 'born', year: 101 });
});
