import assert from 'node:assert/strict';
import test from 'node:test';
import { proseText } from './i18n/prose.ts';
import { toldReadings } from './skyBooks.ts';
import { buildWorld, type World } from './store.ts';
import type { Artifact, WorldExport } from './types.ts';

const book = (claim?: { claimantId: string; claimId: number }) => ({
  id: 'art:0', name: 'Book', kind: 'Tome', originSettlementId: 'set:0', createdYear: 50, provenance: [],
  tomeContents: { kind: 'Cosmology', subjectId: 'civ:0', sections: [
    { heading: 'The register', text: 'x', year: 50, references: [] },
    { heading: 'What was seen', text: 'y', year: 50, references: [], claim },
  ] },
}) as unknown as Artifact;

const world = (artifact: Artifact) => buildWorld({
  schemaVersion: 95, meta: { startYear: 1, endYear: 100 },
  world: { raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
  artifacts: [artifact],
  figures: [{ id: 'fig:0', name: 'Ada', birthYear: 1, claims: [{ id: 0, cometIndex: 1, year: 40, reading: 'that it returns every 20 years', restsOnYears: [20, 40], verdict: 'Refuted', settledYear: 50 }] }],
  events: [[20, '1'], [40, '1'], [50, '1'], [60, '2'], [60, '1'], [60, '1']].map(([year, comet], id) => ({ id, year, kind: 'ApparitionRecorded', subject: 'fig:0', data: { comet } })),
} as unknown as WorldExport);

test('a reading in a book is set beside its claim and the later sightings of the same comet', () => {
  const artifact = book({ claimantId: 'fig:0', claimId: 0 });
  const [one, ...others] = toldReadings(world(artifact), artifact);
  assert.equal(others.length, 0);
  assert.deepEqual([one.claim.verdict, one.again], ['Refuted', [50, 60]]);
});

test('a book of an older world, or with a reading nobody has, shows none', () => {
  for (const artifact of [book(), book({ claimantId: 'fig:9', claimId: 0 }), book({ claimantId: 'fig:0', claimId: 4 })]) {
    assert.deepEqual(toldReadings(world(artifact), artifact), []);
  }
});

test('the readings of a book on the sky read as French', () => {
  const read = (text: string) => proseText({ byId: new Map() } as unknown as World, 'fr', text);
  assert.equal(
    read('A comet was seen in 15, 26, 30, and 45. Yaromire held that it returns every 15 years, and looked for it in 60. It came back in 49, too soon for that.'),
    'On voit une comète en 15, 26, 30 et 45. Yaromire soutient que la comète revient tous les 15 ans, et l’attend pour 60. Elle revient en 49, plus tôt que prévu.');
  assert.equal(
    read('The same comet was seen 7 times between 15 and 90. Ada held that the light has a spirit, as woods and rivers do.'),
    'On voit la même comète 7 fois entre 15 et 90. Ada soutient que cette lumière a un esprit, comme les bois et les rivières.');
  assert.equal(
    read('The register of Entinumites begins in 31, and a comet is entered in it once. Another comet was seen in 4 and 9. That year it did not come. It came back as foretold.'),
    'Le registre d’Entinumites commence en 31. Une comète y est notée une fois. On voit une autre comète en 4 et 9. Cette année-là, elle ne vient pas. Elle revient comme annoncé.');
});
