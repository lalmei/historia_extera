import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { comparedBooks, countKinds, recordOf, warOf } from './annalsCompared.ts';
import { proseText } from './i18n/prose.ts';
import { buildWorld, type World } from './store.ts';
import type { Artifact, TomeEntry, WorldExport } from './types.ts';

const told = (year: number, from = 0, length = 5) => ({ year, from, length });
const war = (id = 'war:0', year = 20, said?: TomeEntry['told']): TomeEntry => ({ kind: 'War', aboutId: id, year, told: said });
const reign = (year: number, said?: TomeEntry['told']): TomeEntry => ({ kind: 'Reign', aboutId: 'fig:0', year, told: said });

function book(id: string, subjectId: string, createdYear: number, sections: [number, TomeEntry[]][], after?: TomeEntry[], extra = {}) {
  return { id, name: id, kind: 'Tome', originSettlementId: 'set:0', createdYear, provenance: [], tomeContents: {
    kind: 'RealmChronicle', subjectId, after,
    sections: [{ heading: 'The realm', text: 'Founded.', year: createdYear, references: [] },
      ...sections.map(([year, entries]) => ({ heading: 'Selected entries', text: 'Words.', year, references: [], entries }))],
  }, ...extra } as unknown as Artifact;
}

const world = (artifacts: Artifact[]) => buildWorld({
  schemaVersion: 94, meta: { startYear: 1, endYear: 100 },
  world: { raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
  artifacts, battles: [],
  wars: [{ id: 'war:0', startYear: 20, endYear: 24, aggressorId: 'civ:1', defenderId: 'civ:0', attackers: ['civ:1'], defenders: ['civ:0'], outcome: 'AggressorVictory', battleIds: [] }],
  events: [
    { id: 0, year: 10, kind: 'RulerCrowned', subject: 'fig:0', object: 'civ:0' },
    { id: 1, year: 20, kind: 'WarDeclared', subject: 'civ:1', object: 'civ:0', location: 'war:0' },
    { id: 2, year: 21, kind: 'SettlementSacked', subject: 'set:0', object: 'civ:1', extra: ['war:0'] },
    { id: 3, year: 30, kind: 'RevoltBroke', subject: 'set:0', object: 'civ:0' },
    { id: 4, year: 31, kind: 'RevoltCrushed', subject: 'set:0', object: 'civ:0' },
    { id: 5, year: 60, kind: 'RevoltBroke', subject: 'set:0', object: 'civ:0' },
  ],
} as unknown as WorldExport);

test('a book says what each passage tells, what it leaves out and what came after', () => {
  const made = world([book('art:0', 'civ:0', 25, [[25, [reign(10, told(10)), war()]], [40, [war('war:9', 33, told(34))]]], [reign(70)])]);
  const before = JSON.stringify(made.export);
  const [one] = comparedBooks(made);
  assert.deepEqual(one.passages.map(({ year, from, continuation }) => [year, from, continuation]), [[25, 10, false], [40, 26, true]]);
  assert.deepEqual([one.told, one.left.map((entry) => entry.aboutId), one.after.length, one.lastYear], [2, ['war:0'], 1, 40]);
  assert.equal(JSON.stringify(made.export), before);
  assert.equal(comparedBooks(made), comparedBooks(made));
});

test('a book of an older world is not compared', () => {
  const old = book('art:0', 'civ:0', 25, []);
  assert.deepEqual(comparedBooks(world([old])), []);
});

test('another book on the realm and the chronicle of the enemy are named, and a lost one is not', () => {
  const books = comparedBooks(world([
    book('art:0', 'civ:0', 25, [[25, [reign(10), war('war:0', 20, told(20))]]], [reign(70)]),
    book('art:1', 'civ:0', 80, [[80, [reign(10, told(10)), reign(70, told(70))]]]),
    book('art:2', 'civ:1', 30, [[30, [war('war:0', 20, told(20))]]]),
    book('art:3', 'civ:0', 80, [[80, [reign(10, told(10))]]], undefined, { lostYear: 90 }),
  ]));
  assert.deepEqual(books[0].fuller.map(({ artifact, adds }) => [artifact.id, adds]), [['art:1', 2]]);
  assert.deepEqual(books[0].otherSide.map(({ artifact, wars }) => [artifact.id, wars]), [['art:2', ['war:0']]]);
  assert.deepEqual(books[1].otherSide, []);
});

test('the record of an entry is the event itself, a rising with its end, a war with its winner and its sacks', () => {
  const made = world([]);
  const ids = (entry: TomeEntry) => recordOf(made, 'civ:0', entry).map((event) => event.id);
  assert.deepEqual(ids(reign(10)), [0]);
  assert.deepEqual(ids({ kind: 'Revolt', aboutId: 'set:0', year: 30 }), [3, 4]);
  assert.deepEqual(ids({ kind: 'Revolt', aboutId: 'set:0', year: 60 }), [5]);
  assert.deepEqual(ids(war()), [2]);
  assert.deepEqual(recordOf(made, 'civ:0', war(), [{ kind: 'Sack', aboutId: 'set:0', year: 21 }]), []);
  assert.equal(warOf(made, war())!.winner, 'civ:1');
  assert.equal(warOf(made, reign(10)), undefined);
  assert.deepEqual(countKinds([war(), reign(1), reign(2)]), [['Reign', 2], ['War', 1]]);
});

test('every kind the engine writes has its words in both languages', () => {
  const source = readFileSync(new URL('../../../src/HistoryEngine/Entities/TomeEntry.cs', import.meta.url), 'utf8');
  const kinds = [...source.matchAll(/^ {4}([A-Z][a-z]+) = \d+,/gm)].map(([, name]) => name);
  assert.equal(kinds.length, 25);
  for (const language of ['en', 'fr']) {
    const words = JSON.parse(readFileSync(new URL(`./i18n/lang/${language}.json`, import.meta.url), 'utf8')).historiography.annals;
    assert.deepEqual(Object.keys(words.kinds).sort(), [...kinds].sort());
  }
});

test('the end of a town and of a realm read as French', () => {
  const read = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    read('90: Harrow was abandoned. Those who were left went to Dunmere. 95: Sorrel fell to Ada. Corrin came to its end.'),
    '90 : On abandonne Harrow. Celles et ceux qui restent partent vers Dunmere. 95 : Sorrel tombe aux mains d’Ada. C’est la fin de Corrin.');
  assert.equal(
    read('The town was abandoned. Harrow was abandoned, and those who were left came here. Sorrel, which had held the town, was no more.'),
    'La ville est abandonnée. Harrow est à l’abandon, et celles et ceux qui restent viennent ici. Sorrel, qui a tenu la ville, n’existe plus.');
});
