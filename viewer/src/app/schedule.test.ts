import assert from 'node:assert/strict';
import test from 'node:test';
import { entriesOf, faultsOf, freshId, scheduleFile, tidy, type Entry } from './schedule.ts';
import type { World } from './store.ts';
import type { Authored, AuthoredFact, Instruction } from './types.ts';

const rule = (values: Partial<AuthoredFact>): AuthoredFact =>
  ({ id: 'r', kind: 'Never', what: [], verdict: 'Kept', adopted: false, ...values });
const world = (facts: AuthoredFact[] = []) => ({
  export: {
    meta: { startYear: 1, endYear: 300 },
    civilizations: [{ id: 'civ:0', foundedYear: 1 }, { id: 'civ:1', foundedYear: 80 }],
    authored: {
      peoples: [
        { id: 'a', name: 'Tobbin', civilizationId: 'civ:0', facts },
        { id: 'b', name: 'Marrow', civilizationId: 'civ:1', facts: [] },
      ],
    },
  },
}) as unknown as World;
const entry = (values: Partial<Entry>): Entry =>
  ({ id: 'x', do: 'War', people: 'a', with: 'b', fromYear: 100, toYear: 120, ...values });
const said = (one: Entry, all: Entry[] = [], facts: AuthoredFact[] = []) =>
  faultsOf(world(facts), one, all).map((fault) => fault.text);

test('the file counts back from the end and keeps only what an entry reads', () => {
  const file = scheduleFile([
    entry({ id: 'w', over: 'Conquest', level: 0.4 }),
    entry({ id: 'c', do: 'Contact', fromYear: 90, toYear: 200, text: '  They met. ', over: 'Conquest' }),
    entry({ id: 'd', do: 'RulerDies', fromYear: 300, toYear: 300 }),
    entry({ id: 's', fromYear: 150, toYear: 150 }),
  ], 300);
  assert.deepEqual(file, [
    { id: 'c', do: 'Contact', people: 'a', with: 'b', at: -211, text: 'They met.' },
    { id: 'w', do: 'War', people: 'a', with: 'b', from: -201, to: -181, over: 'Conquest' },
    { id: 's', do: 'War', people: 'a', with: 'b', at: -151 },
    { id: 'd', do: 'RulerDies', people: 'a', at: 0 },
  ]);
});

test('an adopted entry stays out of the form', () => {
  const one = (id: string, adopted?: boolean) => ({
    id, do: 'Truce', people: 'a', with: 'b', fromYear: 100, toYear: 110, done: true, outcome: '', adopted,
  }) as Instruction;
  assert.deepEqual(entriesOf({ schedule: [one('mine'), one('taken', true)] } as unknown as Authored).map((kept) => kept.id), ['mine']);
});

test('ids say what they are and never repeat', () => {
  const first = freshId(entry({ id: '' }), []);
  assert.equal(first, 'war-a-b');
  assert.equal(freshId(entry({ id: '' }), [entry({ id: first })]), 'war-a-b-2');
  assert.equal(freshId(entry({ do: 'RulerDies' }), []), 'rulerdies-a');
});

test('mistakes are named before the engine meets them', () => {
  assert.deepEqual(said(entry({})), []);
  assert.deepEqual(said(entry({ with: 'a' })), ['Choose another people.']);
  assert.deepEqual(said(entry({ fromYear: Number.NaN })), ['Give a year.']);
  assert.deepEqual(said(entry({ toYear: 400 })), ['The years go from {from} to {to}.']);
  assert.deepEqual(said(entry({ fromYear: 60 })), ['{name} appears in {year}.']);
  assert.deepEqual(said(entry({ do: 'Truce', toYear: 100 })), ['The last year must come after the first.']);
  assert.deepEqual(said(entry({ do: 'Tension', level: 0 })), ['Give a level above 0 and up to 1.']);
  assert.deepEqual(said(tidy(entry({ do: 'Values', values: {} }))), ['Change at least one trait.']);
  assert.deepEqual(said(tidy(entry({ do: 'RulerDies' }))), []);
});

test('the written history wins over the schedule', () => {
  const barred = ['The written history of {name} rules it out (fact “{id}”).'];
  const apart = rule({ what: ['Contact'], with: 'b', fromYear: 110, toYear: 115 });
  assert.deepEqual(said(entry({}), [], [apart]), barred);
  assert.deepEqual(said(entry({}), [], [{ ...apart, with: 'c' }]), []);
  // A war may still find a year the rule leaves free. One that covers the whole window leaves none.
  const peaceful = rule({ what: ['DeclareWar'], fromYear: 90, toYear: 110 });
  assert.deepEqual(said(entry({}), [], [peaceful]), []);
  assert.deepEqual(said(entry({ toYear: 105 }), [], [peaceful]), barred);
  assert.deepEqual(said(entry({ people: 'b', with: 'a', toYear: 105 }), [], [peaceful]), []);
  const war = rule({ kind: 'War', with: 'b', fromYear: 105, toYear: 105 });
  assert.deepEqual(said(entry({ do: 'Alliance' }), [], [war]), barred);
});

test('friends cannot be asked to hate each other in the same years', () => {
  const clash = ['It contradicts another entry: {name}, {from} to {to}.'];
  const truce = entry({ id: 't', do: 'Truce', people: 'b', with: 'a', fromYear: 90, toYear: 130 });
  assert.deepEqual(said(entry({}), [truce]), clash);
  assert.deepEqual(said(entry({ toYear: 140 }), [truce]), []);
  assert.deepEqual(said(entry({ do: 'Tension', level: 0.5 }), [truce]), []);
  assert.deepEqual(said(entry({ do: 'Tension', level: 0.5 }), [{ ...truce, do: 'Alliance' }]), clash);
});
