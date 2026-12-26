import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { frenchName, withArticle } from './i18n/french.ts';
import { fileURLToPath } from 'node:url';
import {
  HOUSE_END_LABELS, HOUSE_KIND_LABELS, housesIn, isStanding, shelfOf, successorOf, worksLostIn,
} from './houseOfLetters.ts';
import { getNarrationCoverage, getNarrationTemplates } from './i18n/narration.ts';
import { translateIn, translationsIn } from './i18n/translations.ts';
import { libraryMarks } from './mapLayers.ts';
import { dataText, narrateText } from './narrate.ts';
import { buildWorld } from './store.ts';
import { normalizeExport } from './compat.ts';
import type { HistoryEvent, WorldExport } from './types.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../src/HistoryEngine/${path}`, import.meta.url)), 'utf8');

const house = (id: string, rest: object) => ({
  id, name: `House ${id}`, kind: 'Library', settlementId: 'set:0', regionId: 'reg:0', patronId: 'fig:0',
  foundedYear: 10, description: { tradition: 'Forest', building: '', shelves: '', atmosphere: '' }, ...rest,
});

function world(rest: object = {}) {
  return buildWorld(normalizeExport({
    schemaVersion: 73,
    meta: { startYear: 1, endYear: 100, yearsSimulated: 100 },
    world: { sizeX: 100, sizeZ: 100, raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    settlements: [{ id: 'set:0', name: 'Dunmere', x: 50, z: 50 }],
    houses: [
      house('lib:0', { endYear: 40, ending: 'Raised', endCause: 'taken into the university' }),
      house('lib:1', { kind: 'University', foundedYear: 40, formerId: 'lib:0' }),
      house('lib:2', { settlementId: 'set:9', endYear: 60, ending: 'Destroyed', endCause: 'wildfire' }),
    ],
    ...rest,
  } as unknown as WorldExport));
}

test('a town lists its houses and has one of them at a time', () => {
  const built = world();
  const [first, second] = housesIn(built, 'set:0');
  assert.deepEqual([first.id, second.id], ['lib:0', 'lib:1']);
  assert.equal(successorOf(built, first)?.id, 'lib:1');
  assert.equal(built.nameOf('lib:1'), 'House lib:1');
  for (const [year, standing] of [[9, []], [10, ['lib:0']], [39, ['lib:0']], [40, ['lib:1']], [100, ['lib:1']]] as const) {
    assert.deepEqual([first, second].filter((one) => isStanding(one, year)).map((one) => one.id), standing);
    assert.deepEqual(libraryMarks(built, year).map((mark) => mark.house.id), standing);
  }
});

test('a shelf counts a work once, and what was lost with a house is not on it', () => {
  const copy = (rest: object) => ({ year: 20, settlementId: 'set:0', sourceSettlementId: 'set:1', ...rest });
  const built = world({
    artifacts: [
      { id: 'art:0', kind: 'Tome', createdYear: 5, houseId: 'lib:1', tomeContents: { copies: [copy({ houseId: 'lib:1' })] } },
      { id: 'art:1', kind: 'Tome', createdYear: 6, tomeContents: { copies: [copy({ houseId: 'lib:1' }), copy({})] } },
      { id: 'art:2', kind: 'Tome', createdYear: 7, lostYear: 60,
        provenance: [{ year: 60, how: 'wildfire', fate: 'Destroyed', houseId: 'lib:2' }],
        tomeContents: { copies: [copy({ lostYear: 60, lostFate: 'Destroyed', houseId: 'lib:2' })] } },
      { id: 'art:3', kind: 'Tome', createdYear: 8,
        tomeContents: { copies: [copy({ lostYear: 60, lostFate: 'LeftBehind', houseId: 'lib:2' })] } },
    ],
  });
  assert.deepEqual(shelfOf(built, 'lib:1').kept.map(({ work, original }) => [work.id, original]), [['art:0', true], ['art:1', false]]);
  assert.deepEqual(
    shelfOf(built, 'lib:2').lost.map(({ work, original, fate }) => [work.id, original, fate]),
    [['art:2', true, 'Destroyed'], ['art:3', false, 'LeftBehind']],
  );
  assert.deepEqual(shelfOf(built, 'lib:0'), { kept: [], lost: [] });
});

test('an export before schema 73 opens with no houses', () => {
  const built = world({ schemaVersion: 71, houses: undefined });
  assert.deepEqual(housesIn(built, 'set:0'), []);
  assert.deepEqual(libraryMarks(built, 50), []);
});

test('the pages, the lines and every phrase of the engine have a French wording', () => {
  const words = translationsIn('en', 'housesOfLetters');
  assert.deepEqual(Object.keys(words), Object.keys(translationsIn('fr', 'housesOfLetters')));
  const fates = ['original', 'copy'].flatMap((one) => ['destroyed', 'left behind'].map((fate) => `${one}, ${fate}`));
  for (const label of [...Object.values(HOUSE_KIND_LABELS), ...Object.values(HOUSE_END_LABELS), ...fates]) {
    assert.ok(label in words, label);
    assert.notEqual(translateIn('fr', 'housesOfLetters', label), label);
  }

  // Read from the engine, so a sentence added there fails here until it is translated.
  const sentences = [...read('World/HouseOfLettersProse.cs').matchAll(/^\s+"([^"]+)",$/gm)].map((match) => match[1]);
  assert.ok(sentences.length > 30);
  for (const sentence of sentences) assert.notEqual(translateIn('fr', 'housePassages', sentence), sentence, sentence);

  for (const [key, phrases] of Object.entries({
    objective: ['a library for the monastery', 'a library for the town', 'a university for the town'],
    outcome: ['the house was opened', 'carried on what a dead founder had begun'],
    cause: [
      'the town could no longer keep such a house', 'its founder had moved away',
      'the books it was meant for were gone', 'taken into the university', 'taken into the library',
    ],
  })) {
    for (const phrase of phrases) {
      assert.ok(read('World/HousesOfLetters.cs').includes(phrase), phrase);
      assert.notEqual(dataText('fr', key, phrase), phrase, phrase);
    }
  }
});

test('a house has its name in French', () => {
  assert.equal(frenchName('Library of Dunmere'), 'Bibliothèque de Dunmere');
  assert.equal(frenchName('New Library of Dunmere'), 'Nouvelle bibliothèque de Dunmere');
  assert.equal(withArticle('de', 'Nouvelle bibliothèque de Dunmere'), 'de la Nouvelle bibliothèque de Dunmere');
  assert.equal(frenchName('Library of the Monastery of Dunmere'), 'Bibliothèque du Monastère de Dunmere');
});

test('a lost house is told in both languages, and its line leads to every work', () => {
  const english = translationsIn('en', 'narration');
  const french = getNarrationTemplates(english, 'fr');
  assert.ok(!getNarrationCoverage(english, 'fr').originalKinds.includes('HouseOfLettersLost'));
  const name = (id: string) => ({ 'lib:0': 'Library of Dunmere', 'set:0': 'Dunmere', 'fig:0': 'Tobbin' })[id] ?? `<${id}>`;
  const event = (kind: string, data: Record<string, string>, rest: object = {}) =>
    ({ id: 0, year: 60, kind, subject: 'lib:0', location: 'set:0', data, ...rest }) as unknown as HistoryEvent;

  const lost = event('HouseOfLettersLost', { cause: 'in the sack', lost: '2', saved: '7' }, { extra: ['art:3', 'art:5'] });
  assert.equal(narrateText(lost, english, name),
    'The Library of Dunmere was destroyed at Dunmere, in the sack, with 2 of its works, <art:3> among them. Works saved: 7.');
  assert.equal(narrateText(lost, french, name),
    'Destruction de Library of Dunmere à Dunmere ; cause : pendant le sac de la localité ; ouvrages perdus : 2, dont <art:3> ; ouvrages sauvés : 7.');
  assert.deepEqual(worksLostIn(lost), ['art:3', 'art:5']);
  assert.deepEqual(worksLostIn({ ...lost, kind: 'HouseOfLettersFounded' }), []);

  const begun = event('UndertakingStarted', { voice: 'house', objective: 'a library for the town' }, { subject: 'fig:0' });
  assert.equal(narrateText(begun, english, name), 'Tobbin undertook to found a library for the town of Dunmere.');
  assert.equal(narrateText(begun, french, name), 'Tobbin entreprend de fonder une bibliothèque pour la ville de Dunmere.');
});
