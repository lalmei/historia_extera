import assert from 'node:assert/strict';
import test from 'node:test';
import { translateIn } from './i18n/translations.ts';
import { dataText } from './narrate.ts';
import { questsFor, type World } from './store.ts';
import { COPY_LOSS_LABELS, FATE_FACETS, FATE_WORDS, LOSS_LABELS, lossOf } from './lost.ts';
import type { Artifact, LossFate } from './types.ts';

function lost(fate?: LossFate): Artifact {
  return {
    id: 'art:0', name: 'The Crown of Dunmere', kind: 'Regalia', originSettlementId: 'set:1', createdYear: 10,
    lostYear: 40,
    provenance: [
      { year: 10, settlementId: 'set:1', how: 'where it was made' },
      { year: 40, how: 'in the sack', fate },
    ],
  };
}

test('a loss says what became of the thing and where it was last kept', () => {
  assert.deepEqual(lossOf(lost('LeftBehind')), { fate: 'LeftBehind', placeId: 'set:1' });
  assert.equal(lossOf({ ...lost('Destroyed'), lostYear: undefined }), undefined);
});

test('an export before schema 71 says only that it was lost', () => {
  assert.equal(lossOf(lost())!.fate, undefined);
  assert.equal(translateIn('en', 'inline', LOSS_LABELS.Unknown, { year: 40 }), 'Lost in 40');
});

test('every fate is worded in both languages', () => {
  for (const labels of [LOSS_LABELS, COPY_LOSS_LABELS, FATE_WORDS, FATE_FACETS]) {
    for (const label of Object.values(labels)) {
      assert.equal(translateIn('en', 'inline', label), label);
      assert.notEqual(translateIn('fr', 'inline', label), label);
    }
  }
});

test('a thing lists everybody who looked for it, in order, and an older export lists nobody', () => {
  const quest = (startYear: number, targetId: string, kind = 'Quest') => ({ kind, targetId, startYear, steps: [] });
  const world = (figures: unknown[]) => ({ export: { figures } }) as unknown as World;
  const found = questsFor(
    world([
      { id: 'fig:1', undertakings: [quest(90, 'art:0'), quest(20, 'art:1')] },
      { id: 'fig:2', undertakings: [quest(50, 'art:0'), quest(10, 'art:0', 'Book')] },
      { id: 'fig:3' },
    ]),
    'art:0',
  );
  assert.deepEqual(found.map((item) => item.seeker.id), ['fig:2', 'fig:1']);
  assert.deepEqual(questsFor(world([{ id: 'fig:3' }]), 'art:0'), []);
});

test('everything the engine says of a search has a French wording', () => {
  for (const [key, phrases] of Object.entries({
    objective: ['regalia', 'a weapon', 'a relic', 'a book', 'an idol', 'a jewel', 'a garment', 'armour'].map((kind) =>
      `the search for ${kind.startsWith('a') && kind !== 'armour' ? kind.replace(/^an? /, 'a lost ') : `lost ${kind}`}`),
    outcome: [
      'what the family knew of it', 'what a friend had told them', 'what the faith remembered of it',
      'what a book at home said of it', 'what an earlier seeker had learned', 'heard where it had been kept',
      'read where it had been kept', 'learned there where it went next', 'found it', 'searched and found nothing',
      'Waylaid', 'Lost',
    ],
    cause: ['somebody else had found it', 'it was to stay lost', 'the trail went cold', 'nothing was found where the trail ended'],
  })) {
    for (const phrase of phrases) {
      assert.equal(dataText('en', key, phrase), phrase);
      assert.notEqual(dataText('fr', key, phrase), phrase, phrase);
    }
  }
});
