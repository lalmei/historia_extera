import assert from 'node:assert/strict';
import test from 'node:test';
import { undertakingAt } from './biography.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translateIn, translationsIn } from './i18n/translations.ts';
import { dataText, narrateText } from './narrate.ts';
import { booksAbout, buildWorld, worksMadeBy } from './store.ts';
import type { HistoryEvent, Undertaking, WorldExport } from './types.ts';

function world(artifacts: unknown[]) {
  return buildWorld({
    schemaVersion: 69,
    meta: { startYear: 1, endYear: 50, yearsSimulated: 50 },
    world: { raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    figures: [
      { id: 'fig:1', name: 'Alda', birthYear: 1 },
      { id: 'fig:2', name: 'Bero', birthYear: 1 },
    ],
    artifacts,
    events: [],
  } as unknown as WorldExport);
}

test('a person’s work includes the books they wrote, and a book points back at its subject', () => {
  const built = world([
    { id: 'art:0', kind: 'Jewel', creatorId: 'fig:1', createdYear: 20, provenance: [] },
    { id: 'art:1', kind: 'Tome', creatorId: 'fig:1', createdYear: 30, provenance: [],
      tomeContents: { kind: 'Biography', subjectId: 'fig:2', sections: [] } },
    // A book from before contents were recorded names no subject and must not break the list.
    { id: 'art:2', kind: 'Tome', createdYear: 40, provenance: [] },
  ]);
  assert.deepEqual(worksMadeBy(built, 'fig:1').map((work) => work.id), ['art:0', 'art:1']);
  assert.deepEqual(booksAbout(built, 'fig:2').map((book) => book.id), ['art:1']);
  assert.deepEqual(booksAbout(built, 'fig:1'), []);
});

test('a manual is its author’s work and not a book about them', () => {
  const built = world([
    { id: 'art:0', kind: 'Tome', creatorId: 'fig:1', createdYear: 30, provenance: [],
      tomeContents: { kind: 'CraftManual', subjectId: 'fig:1', teaches: { craft: 'Smith', grounds: ['set:1'] }, sections: [] } },
  ]);
  assert.deepEqual(worksMadeBy(built, 'fig:1').map((work) => work.id), ['art:0']);
  assert.deepEqual(booksAbout(built, 'fig:1'), []);
});

test('the new page labels exist in both languages', () => {
  for (const key of ['Written about them', 'Written by']) {
    assert.equal(translateIn('en', 'inline', key), key);
    assert.notEqual(translateIn('fr', 'inline', key), key);
  }
});

const commission: Undertaking = {
  id: 0,
  kind: 'Commission',
  state: 'Succeeded',
  startYear: 10,
  endYear: 14,
  outcome: 'achieved its objective',
  objective: 'a jewel for a marriage',
  targetId: 'fig:2',
  destinationId: 'set:1',
  progress: 2,
  requiredProgress: 2,
  motive: 'Marriage',
  motiveEntityId: 'fig:3',
  motiveSourceKind: 'FigureMarried',
  deadlineYear: 15,
  lastProgressYear: 14,
  sponsorId: 'fig:4',
  participantIds: [],
  steps: [
    { year: 11, sourceKind: 'UndertakingStarted', placeId: 'set:1', subjectId: 'fig:2', outcome: 'a year of work done' },
    { year: 13, sourceKind: 'FigureDied', placeId: 'set:1', subjectId: 'fig:4', outcome: 'the heir kept the order' },
    { year: 14, sourceKind: 'ArtifactCreated', placeId: 'set:1', subjectId: 'art:0', outcome: 'the work was finished' },
  ],
  productId: 'art:0',
};

test('an earlier year shows neither the finished work nor the heir who later held the order', () => {
  const before = undertakingAt(commission, 12)!;
  assert.equal(before.productId, undefined);
  assert.equal(before.sponsorId, 'fig:2');
  assert.equal(before.progress, 1);

  const inherited = undertakingAt(commission, 13)!;
  assert.equal(inherited.sponsorId, 'fig:4');
  assert.equal(inherited.progress, 1, 'an heir keeping the order is not a year of work');

  assert.equal(undertakingAt(commission, 14)!.productId, 'art:0');
});

test('a goal from an export before schema 70 opens without a finished work', () => {
  const { productId: _, ...older } = commission;
  const journey: Undertaking = { ...older, kind: 'Embassy', sponsorId: undefined, steps: [] };
  assert.equal(undertakingAt(journey, 14)!.productId, undefined);
  assert.equal(undertakingAt(journey, 12)!.sponsorId, undefined);
});

test('works are told in both languages and lead to the finished thing', () => {
  const english = translationsIn('en', 'narration');
  const french = getNarrationTemplates(english, 'fr');
  const name = (id: string) => `<${id}>`;
  const event = (kind: string, data: Record<string, string>, rest: object = {}) => ({
    id: 0, year: 14, kind, subject: 'fig:1', location: 'set:1', data, ...rest,
  }) as unknown as HistoryEvent;

  const done = event('UndertakingCompleted',
    { voice: 'work', objective: 'a jewel for a marriage', years: '4 years' }, { extra: ['art:0'] });
  assert.equal(narrateText(done, english, name),
    '<fig:1> finished a jewel for a marriage at <set:1>, after 4 years: <art:0>.');
  assert.equal(narrateText(done, french, name),
    '<fig:1> achève un bijou pour un mariage à <set:1>, après 4 ans : <art:0>.');

  const book = event('UndertakingStarted',
    { voice: 'book', objective: 'the life of a friend' }, { object: 'fig:2' });
  assert.equal(narrateText(book, english, name),
    '<fig:1> began to write the life of a friend, <fig:2>, at <set:1>.');
  assert.equal(narrateText(book, french, name),
    '<fig:1> commence à écrire la vie d’un ami (<fig:2>) à <set:1>.');

  const failed = event('UndertakingFailed',
    { voice: 'work', objective: 'a masterpiece for the company', cause: 'the company would not accept it' });
  assert.equal(narrateText(failed, french, name),
    '<fig:1> n’achève jamais un chef-d’œuvre pour la corporation à <set:1> : la corporation ne l’a pas accepté.');
});

test('a phrase the French catalogue does not hold stays as written', () => {
  assert.equal(dataText('fr', 'objective', 'the life of a friend'), 'la vie d’un ami');
  assert.equal(dataText('en', 'objective', 'the life of a friend'), 'the life of a friend');
  assert.equal(dataText('fr', 'objective', 'an unheard-of errand'), 'an unheard-of errand');
});
