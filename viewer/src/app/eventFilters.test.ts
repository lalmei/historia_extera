import assert from 'node:assert/strict';
import test from 'node:test';
import { eventChoices, eventRange } from './eventFilters.ts';
import type { HistoryEvent } from './types.ts';

const marriage: HistoryEvent = {
  id: 1, year: 8, day: 0, kind: 'FigureMarried', significance: 'Notable',
};
const birth: HistoryEvent = {
  id: 2, year: 8, day: 0, kind: 'FigureBorn', significance: 'Routine',
};

test('event type counts match the register setting without changing the ledger', () => {
  const events = [marriage, birth, { ...birth, id: 3 }];
  const notable = eventChoices(events, true, false);
  assert.deepEqual([...notable.counts], [['FigureMarried', 1]]);
  assert.deepEqual(notable.spine, [marriage]);
  assert.equal(notable.routine, 2);

  const all = eventChoices(events, true, true);
  assert.deepEqual([...all.counts], [['FigureMarried', 1], ['FigureBorn', 2]]);
  assert.equal(all.routine, 2);
  assert.equal(all.spine, events);
  assert.equal(eventChoices(events, false, false).spine, events);
});

test('a routine-only year is distinguishable from a year without records', () => {
  const hidden = eventChoices([birth], true, false);
  assert.equal(hidden.spine.length, 0);
  assert.equal(hidden.routine, 1);
  assert.equal(eventChoices([], true, false).routine, 0);
  assert.deepEqual(eventChoices([birth], true, true).spine, [birth]);
});

test('what an author wrote is never put away, and an origin narrows the list', () => {
  const written = { ...birth, id: 9 };
  const originOf = (event: HistoryEvent) => (event.id === 9 ? 'canon' as const : 'generated' as const);
  const all = eventChoices([marriage, birth, written], true, false, originOf);
  assert.deepEqual(all.spine, [marriage, written]);
  assert.equal(all.routine, 1);
  assert.equal(all.unhidden, 2);
  assert.deepEqual([...all.origins], [['generated', 1], ['canon', 1]]);
  const mine = eventChoices([marriage, birth, written], true, false, originOf, 'canon');
  assert.deepEqual(mine.spine, [written]);
  assert.deepEqual([...mine.counts], [['FigureBorn', 1]]);
});

test('year bounds can be cleared or coincide, and invalid drafts never silently produce an empty range', () => {
  const bounds = { startYear: 1, endYear: 400 };
  assert.deepEqual(eventRange('', '', bounds), { from: 1, to: 400 });
  assert.deepEqual(eventRange('8', '8', bounds), { from: 8, to: 8 });
  assert.deepEqual(eventRange('28', '', bounds), { from: 28, to: 400 });
  for (const [from, to] of [['28', '8'], ['0', '8'], ['8', '401'], ['1.5', '8']]) {
    assert.equal(eventRange(from, to, bounds), undefined);
  }
});
