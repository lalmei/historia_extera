import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeExport } from './compat.ts';
import { getNarrationCoverage, getNarrationTemplates } from './i18n/narration.ts';
import { translationsIn, translationTree } from './i18n/translations.ts';
import { localizeWorld } from './i18n/world.ts';
import { beforeHouse, highestPost, lettersAt, lettersTitle } from './letters.ts';
import { dataText, narrateText } from './narrate.ts';
import { buildWorld } from './store.ts';
import type { Figure, HistoryEvent, WorldExport } from './types.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../src/HistoryEngine/${path}`, import.meta.url)), 'utf8');

const career = [
  { rung: 'Copyist', title: 'Copyist', fromYear: 20, toYear: 28 },
  { rung: 'Secretary', title: 'Secretary', fromYear: 28, toYear: 40 },
  { rung: 'Keeper', title: 'Keeper', houseId: 'lib:0', fromYear: 40, toYear: 55, cause: 'when it was destroyed' },
  { rung: 'Secretary', title: 'Secretary', fromYear: 55 },
];

function world(letters: object[] | undefined = career) {
  return buildWorld(normalizeExport({
    schemaVersion: 74,
    meta: { startYear: 1, endYear: 100, yearsSimulated: 100 },
    world: { sizeX: 100, sizeZ: 100, raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    figures: [{ id: 'fig:0', name: 'Linnet', sex: 'Female', birthYear: 4, letters }],
    houses: [
      { id: 'lib:0', name: 'Library of Dunmere', kind: 'Library' },
      { id: 'lib:1', name: 'University of Harrow', kind: 'University' },
    ],
  } as unknown as WorldExport));
}

const linnet = (built = world()) => built.byId.get('fig:0') as Figure;

test('a career is read at the year on screen, and a loss still to come is not told', () => {
  assert.deepEqual(lettersAt(linnet(), 19), []);
  const held = lettersAt(linnet(), 50);
  assert.deepEqual(held.map((step) => [step.rung, step.toYear, step.cause]), [
    ['Copyist', 28, undefined], ['Secretary', 40, undefined], ['Keeper', undefined, undefined],
  ]);
  assert.equal(lettersAt(linnet(), 60)[2].cause, 'when it was destroyed');
  assert.equal(highestPost(linnet())?.fromYear, 40);
});

test('an export before schema 74 opens with no careers', () => {
  const built = buildWorld(normalizeExport({ ...world().export, schemaVersion: 73, figures: [{ id: 'fig:0', name: 'Linnet' }] } as unknown as WorldExport));
  assert.deepEqual(lettersAt(linnet(built), 50), []);
  assert.equal(highestPost(linnet(built)), undefined);
});

test('a post and its house are joined as each language joins them', () => {
  const english = world();
  const french = localizeWorld(english, 'fr');
  assert.equal(beforeHouse(english, 'en', 'Keeper', 'lib:0', 'Female') + english.nameOf('lib:0'), 'Keeper of the Library of Dunmere');
  assert.equal(beforeHouse(french, 'fr', 'Keeper', 'lib:0', 'Female') + french.nameOf('lib:0'), 'Conservatrice de la Bibliothèque de Dunmere');
  assert.equal(beforeHouse(french, 'fr', 'Rector', 'lib:1', 'Male') + french.nameOf('lib:1'), 'Recteur de l’Université de Harrow');
  assert.equal(lettersTitle('fr', 'Ink-warden'), 'Ink-warden');
});

test('every title and every way to lose a post has French words', () => {
  const source = read('Entities/Culture.cs');
  const titles = [...source.slice(source.indexOf('public string LettersTitle')).matchAll(/LettersRung\.\w+ => "([^"]+)"/g)].map((match) => match[1]);
  assert.equal(titles.length, 26);
  const known = translationTree('fr', 'narrationData').post as Record<string, string>;
  for (const title of titles) assert.ok(title in known, title);

  const causes = [...read('World/Letters.cs').matchAll(/"((?:on|when) [^"]+)"/g)].map((match) => match[1]);
  assert.equal(causes.length, 5);
  for (const cause of causes) assert.notEqual(dataText('fr', 'cause', cause), cause, cause);
});

test('a post given and a post lost are told in both languages', () => {
  const english = translationsIn('en', 'narration');
  const french = getNarrationTemplates(english, 'fr');
  for (const kind of ['LettersPostGranted', 'LettersPostLost']) {
    assert.ok(!getNarrationCoverage(english, 'fr').originalKinds.includes(kind));
    assert.ok(kind in translationsIn('fr', 'eventLabels'));
  }

  const event = (kind: string, data: Record<string, string>) =>
    ({ id: 0, year: 60, kind, subject: 'fig:0', object: 'lib:0', location: 'set:0', data }) as unknown as HistoryEvent;
  const built = world();
  const local = localizeWorld(built, 'fr');
  const sex = () => 'Female' as const;
  const granted = event('LettersPostGranted', { post: 'Curator' });
  assert.equal(narrateText(granted, english, built.nameOf), 'Linnet became Curator of the Library of Dunmere.');
  assert.equal(narrateText(granted, french, local.nameOf, undefined, sex), 'Linnet devient curatrice de la Bibliothèque de Dunmere.');
  const lost = event('LettersPostLost', { post: 'Curator', cause: 'on moving away' });
  assert.equal(narrateText(lost, english, built.nameOf), 'Linnet ceased to be Curator of the Library of Dunmere on moving away.');
  assert.equal(narrateText(lost, french, local.nameOf, undefined, sex),
    'Linnet n’est plus curatrice de la Bibliothèque de Dunmere ; cause : déménagement.');
});
