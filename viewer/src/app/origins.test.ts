import assert from 'node:assert/strict';
import test from 'node:test';
import {
  factsByEra, instructionsOf, isInEra, originOfEntity, originOfEvent, outcomeText, warsOfInstruction,
} from './origins.ts';
import { frenchPhrase } from './i18n/french.ts';
import { translationsIn } from './i18n/translations.ts';
import type { World } from './store.ts';
import type { Authored, AuthoredEra, AuthoredFact, HistoryEvent, Instruction } from './types.ts';

const era = (id: string, fromYear: number, toYear: number): AuthoredEra =>
  ({ id, title: id, fromYear, toYear, invent: 'Free' });
const fact = (id: string, fromYear?: number): AuthoredFact =>
  ({ id, kind: 'Text', fromYear, what: [], verdict: 'Shown', adopted: false });
const asked = (values: Partial<Instruction>): Instruction => ({
  id: 'one', do: 'Tension', people: 'a', with: 'b', fromYear: 10, toYear: 20, done: true, outcome: '', ...values,
});

const authored: Authored = {
  peoples: [
    { id: 'a', name: 'Tobbin', civilizationId: 'civ:0', provisional: false, eras: [], facts: [] },
    { id: 'b', name: 'Marrow', civilizationId: 'civ:1', provisional: false, eras: [], facts: [] },
  ],
  schedule: [],
  canon: ['civ:0'], canonEvents: [4], scheduled: ['war:0'], scheduledEvents: [5],
};
const war = (id: string, startYear: number, aggressorId: string, defenderId: string) =>
  ({ id, startYear, aggressorId, defenderId });
const world = (with_?: Authored) => ({
  export: {
    authored: with_,
    wars: [
      war('war:0', 12, 'civ:1', 'civ:0'), war('war:1', 21, 'civ:0', 'civ:1'), war('war:2', 15, 'civ:0', 'civ:2'),
    ],
  },
}) as unknown as World;
const event = (id: number) => ({ id }) as HistoryEvent;

test('everything unmarked in an authored world is the engine’s', () => {
  const made = world(authored);
  assert.deepEqual(['civ:0', 'war:0', 'civ:1'].map((id) => originOfEntity(made, id)), ['canon', 'scheduled', 'generated']);
  assert.deepEqual([4, 5, 6].map((id) => originOfEvent(made, event(id))), ['canon', 'scheduled', 'generated']);
});

test('a world without an author has no origins to tell apart', () => {
  assert.equal(originOfEntity(world(), 'civ:0'), undefined);
  assert.equal(originOfEvent(world(), event(4)), undefined);
});

test('the year an era ends belongs to the next, and the last era keeps its own', () => {
  const eras = [era('first', -50, 10), era('second', 10, 40)];
  assert.deepEqual([9, 10, 40].map((year) => eras.filter((one) => isInEra(eras, one, year)).map(({ id }) => id)),
    [['first'], ['second'], ['second']]);
});

test('no fact is lost when they are put under their eras', () => {
  const people = {
    ...authored.peoples[0],
    eras: [era('second', 10, 40), era('first', -50, 10)],
    facts: [fact('late', 30), fact('always'), fact('edge', 10), fact('early', -20), fact('stray', 90)],
  };
  assert.deepEqual(
    factsByEra(people).map((section) => [section.era?.id, section.facts.map(({ id }) => id)]),
    [[undefined, ['always', 'stray']], ['first', ['early']], ['second', ['edge', 'late']]],
  );
});

test('a tension leads to the wars the two fought while it ran, and a war to itself', () => {
  const made = world(authored);
  assert.deepEqual(warsOfInstruction(made, asked({})).map(({ id }) => id), ['war:0']);
  assert.deepEqual(warsOfInstruction(made, asked({ do: 'War', warId: 'war:1' })).map(({ id }) => id), ['war:1']);
  assert.deepEqual(warsOfInstruction(made, asked({ do: 'Truce' })), []);
});

test('a people sees what was asked of it on either side, by date', () => {
  const schedule = [asked({ id: 'late', fromYear: 30 }), asked({ id: 'early', people: 'b', with: 'a' }), asked({ id: 'other', people: 'b', with: 'c' })];
  assert.deepEqual(instructionsOf({ ...authored, schedule }, 'a').map(({ id }) => id), ['early', 'late']);
});

test('an outcome is told in French, and its wars are left to their links', () => {
  const tension = 'opinions were +0.10 and -0.25 when it began; The Reed War, from 12 to 19, battles: 3, won by the aggressor (Marrow attacked)';
  assert.equal(outcomeText('fr', tension), 'au début, les opinions étaient de +0,10 et -0,25');
  assert.equal(outcomeText('en', tension), 'opinions were +0.10 and -0.25 when it began');
  assert.equal(outcomeText('fr', 'The Reed War, from 12 to the end, battles: 0, still being fought (Marrow attacked)'), '');
  assert.equal(outcomeText('fr', 'something new'), 'something new');
});

test('every outcome the engine writes has its French', () => {
  const written = [
    'they lived 42 units apart', 'they were within reach of each other already', 'it was -0.40 before', 'applied',
    "'a' had no realm", 'they had been fighting since 12', 'one side was fighting a written war, The Reed War',
    'the other side held no land', 'a written fact allowed no war between them', 'a written fact keeps the two apart',
    'a scheduled truce or alliance was still running', 'a written war was still running, The Reed War',
    'it ended The Reed War', 'no war was running', 'sworn', 'nobody reigned',
    'the written history keeps Quell Tobbin alive', 'Quell Tobbin, aged 61',
    'dated before the first year of the run', 'it did not happen', 'no war came of it', 'done',
  ];
  for (const outcome of written) assert.notEqual(outcomeText('fr', outcome), outcome, outcome);
  assert.equal(Object.keys(translationsIn('fr', 'authoredOutcomes')).length, written.length + 1);
});

test('a title the author invented keeps its word and takes a French preposition', () => {
  assert.equal(frenchPhrase('office', 'Lampwarden of Dunmere'), 'Lampwarden de Dunmere');
  assert.equal(frenchPhrase('office', 'Hierarch of Heraanes'), 'hiérarque de Heraanes');
  assert.equal(frenchPhrase('claim', "by the lampwarden's mandate"), 'par mandat souverain (lampwarden)');
  assert.equal(frenchPhrase('claim', 'as the adopted heir', 'Female'), 'en héritière adoptive');
});
