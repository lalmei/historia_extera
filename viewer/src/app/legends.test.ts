import assert from 'node:assert/strict';
import test from 'node:test';
import { proseHeading, proseText } from './i18n/prose.ts';
import { translateIn, translationTree } from './i18n/translations.ts';
import { frenchName } from './i18n/french.ts';
import { accountsOf } from './legends.ts';
import type { World } from './store.ts';
import type { Artifact, TomeContents } from './types.ts';

function book(id: string, createdYear: number, contents: Partial<TomeContents>, lostYear?: number): Artifact {
  const provenance = [{ year: createdYear, settlementId: 'set:1', how: 'made' }];
  return {
    id, kind: 'Tome', createdYear, lostYear, provenance,
    tomeContents: { subjectId: 'fig:1', sections: [], ...contents },
  } as unknown as Artifact;
}

function world(...artifacts: Artifact[]): World {
  return { export: { artifacts }, byId: new Map(artifacts.map((one) => [one.id, one])) } as unknown as World;
}

test('a person has later accounts only from the year of the first tale', () => {
  const life = book('art:1', 50, { kind: 'Biography', basis: 'Witness' });
  const tale = book('art:2', 120, { kind: 'Legend', sources: ['art:1'] });
  const built = world(tale, life, book('art:3', 130, { kind: 'Biography', subjectId: 'fig:2' }));
  assert.equal(accountsOf(built, 'fig:1', 119), undefined);
  assert.equal(accountsOf(built, 'fig:2', 140), undefined);
  assert.deepEqual(accountsOf(built, 'fig:1', 120)?.books.map((one) => one.id), ['art:1', 'art:2']);
  assert.equal(accountsOf(built, 'fig:1', 120)?.onlyRetellings, false);
});

test('only retellings remain once the last account they came from is gone, however far back', () => {
  const annals = book('art:1', 50, { kind: 'Annals', subjectId: 'set:1' }, 200);
  const built = world(
    annals,
    book('art:2', 120, { kind: 'Legend', sources: ['art:1'] }, 150),
    book('art:3', 180, { kind: 'Legend', sources: ['art:2'] }),
  );
  assert.equal(accountsOf(built, 'fig:1', 199)?.onlyRetellings, false);
  assert.equal(accountsOf(built, 'fig:1', 200)?.onlyRetellings, true);
});

test('a life that was itself hearsay is a retelling, and a copy keeps an account alive', () => {
  const tale = book('art:2', 120, { kind: 'Legend', sources: ['art:1'] });
  assert.equal(accountsOf(world(book('art:1', 50, { kind: 'Biography', basis: 'Hearsay' }), tale), 'fig:1', 130)?.onlyRetellings, true);
  const copies = [{ year: 60, settlementId: 'set:2', sourceSettlementId: 'set:1' }];
  assert.equal(accountsOf(world(book('art:1', 50, { kind: 'Biography', basis: 'Record', copies }, 100), tale), 'fig:1', 130)?.onlyRetellings, false);
});

test('a legend reads as French and says in both languages that it is one', () => {
  const read = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    read('This is a tale about Marrow, told 146 years after her death. It is said that she wanted to grow rich. '
      + 'As the tale goes, she founded Harrow. The tale sets Quell beside her.'),
    'Ceci est une légende sur Marrow, contée 146 ans après sa mort. On dit qu’elle veut s’enrichir. '
      + 'D’après la légende, elle fonde Harrow. La légende place Quell à ses côtés.');
  for (const he of ['he', 'she']) {
    const him = he === 'he' ? 'him' : 'her';
    for (const sentence of [
      `How ${he} died, the tale does not say.`,
      `It is told that ${he} never died, but walked out one night and was not seen again.`,
      `It is told that ${he} was buried in secret, and that nobody knows where.`,
      `It is told that ${he} was betrayed at the end by somebody ${he} trusted.`,
      `It is told that ${he} sleeps under a hill, and will wake when ${he} is needed.`,
      `It is told that ${he} died far from home, and asked to be carried back.`,
      `The writer, Pellam, found the story in a book kept at Dunmere: the Lay of Linnet.`,
      `The writer, Pellam, found the story in books kept at Dunmere: the Annals of Harrow and the Book of Linnet.`,
      `The writer, Pellam, found the story in books kept at Dunmere: the Book of Linnet, the Tale of Quell, and the Saga of Sorrel, among others.`,
      `Hardly anybody was left who knew ${him}.`,
      `Nobody was left who knew ${him}.`,
    ]) {
      const french = read(sentence);
      assert.doesNotMatch(french, /\b(?:the|was|were|and|that|who|he|she|her|him|tale)\b/i, french);
      assert.doesNotMatch(french, /[{}|]/, french);
    }
  }
  assert.equal(read('It is told that she sleeps under a hill, and will wake when she is needed.'),
    'On raconte qu’elle dort sous une colline et s’éveillera quand on aura besoin d’elle.');
  assert.equal(proseHeading('fr', 'What is told'), 'Ce que l’on raconte');
  assert.equal(frenchName('Second Legend of Corrin'), 'Deuxième légende de Corrin');

  const english = translationTree('en', 'legends');
  assert.deepEqual(Object.keys(english), Object.keys(translationTree('fr', 'legends')));
  assert.match(translateIn('en', 'legends', 'note'), /legend.*not what the chronicle records/);
  assert.match(translateIn('fr', 'legends', 'note'), /légende.*non ce que rapporte la chronique/);
});
