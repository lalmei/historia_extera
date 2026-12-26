import assert from 'node:assert/strict';
import test from 'node:test';
import { translationsIn, translationTree } from './i18n/translations.ts';
import { buildWorld, type World } from './store.ts';
import { MOST_PER_CENTURY } from './textExport/context.ts';
import { exportName, findRealm, textExport, type TextFile } from './textExport/index.ts';
import { folderNames, headingAnchor, MOST_BYTES, slug, written, type Folder, type Page } from './textExport/markdown.ts';
import { crc32, zipOf } from './textExport/zip.ts';
import type { WorldExport } from './types.ts';

const realm = (id: string, name: string, more: object = {}) => ({
  id, name, cultureId: 'cul:0', foundedYear: 1, population: 900, peakPopulation: 1200, settlementIds: [], territoryRegionIds: [], relations: [],
  effectiveValues: {}, fortunes: {}, ...more,
});
const town = (id: string, name: string, civilizationId: string, more: object = {}) => ({
  id, name, civilizationId, regionId: 'reg:0', x: 0, z: 0, tier: 'Town', site: 'Riverside', specialization: 'Farming', population: 450, peakPopulation: 600,
  foundedYear: 1, history: [], ...more,
});
let next = 0;
const event = (year: number, kind: string, subject: string, more: object = {}) =>
  ({ year, day: 1, kind, significance: 'Notable', subject, ...more, id: next++ });

/** Two realms, one of which fell, a town in ruins, a legend and a rumour. */
function sample(): World {
  next = 0;
  const events = [
    event(1, 'CivilizationFounded', 'civ:0', { object: 'set:0', location: 'set:0' }),
    event(1, 'CivilizationFounded', 'civ:1', { object: 'set:2', location: 'set:2' }),
    event(40, 'FigureMarried', 'fig:0', { object: 'fig:1', significance: 'Routine' }),
    // More floods than one century keeps.
    ...Array.from({ length: MOST_PER_CENTURY + 10 }, (_, index) => event(41 + index, 'DisasterStruck', 'set:1', { object: 'civ:0', data: { kind: 'a great flood', lost: String(10 + index) } })),
    event(120, 'SettlementAbandoned', 'set:2', { object: 'civ:1' }),
    event(120, 'CivilizationFell', 'civ:1', { data: { years: '119 years' } }),
  ];
  const flood = events.find(({ kind }) => kind === 'DisasterStruck')!;
  return buildWorld({
    schemaVersion: 69,
    meta: { startYear: 1, endYear: 150, yearsSimulated: 150, seed: 5, engineVersion: '1.0' },
    world: { width: 100, height: 100, raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    narration: translationsIn('en', 'narration'),
    civilizations: [
      realm('civ:0', 'Lantern: Coast?', { capitalId: 'set:0', settlementIds: ['set:0', 'set:1'] }),
      realm('civ:1', 'Con', { settlementIds: ['set:2'], endedYear: 120, population: 0 }),
    ],
    cultures: [{ id: 'cul:0', name: 'Reedfolk', government: 'Monarchy', successionLaw: 'Elective', rulerTitle: 'King', termYears: 0 }],
    settlements: [
      town('set:0', 'Alder', 'civ:0', { isCapital: true }), town('set:1', 'Birch *Hill*', 'civ:0'),
      town('set:2', 'Cedar', 'civ:1', { population: 0, abandonedYear: 120 }),
    ],
    regions: [{ id: 'reg:0', name: 'Low Fen', biome: 'Grassland', isLand: true, owner: 'civ:0', neighbors: [] }],
    figures: [{ id: 'fig:0', name: 'Ada', birthYear: 20, sex: 'Female', civilizationId: 'civ:0', residenceSettlementId: 'set:0', titles: [], childIds: [], relationships: [] }],
    artifacts: [{
      id: 'art:0', name: 'Legend of Ada', kind: 'Tome', createdYear: 140, originSettlementId: 'set:0', holderId: 'set:0', provenance: [],
      tomeContents: { kind: 'Legend', subjectId: 'fig:0', sections: [{ heading: 'The end', text: 'She sleeps under a hill.' }] },
    }],
    features: { rumours: { all: [{ kind: 'RumourGrown', about: flood.id, year: 42, subject: 'civ:0', location: 'set:1', data: { said: '300', true: '10' } }] } },
    events,
  } as unknown as WorldExport);
}

const world = sample();
const made = { en: textExport(world, { language: 'en' }), fr: textExport(world, { language: 'fr' }) };
const file = (files: readonly TextFile[], path: string) => {
  const found = files.find((one) => one.path === path);
  assert.ok(found, `${path} is missing among ${files.map((one) => one.path).join(', ')}`);
  return found.text;
};

/** Where every link of an export leads, checked the way a Markdown reader does it. */
function deadLinks(files: readonly TextFile[]): string[] {
  const anchors = new Map(files.map(({ path, text }) => [path, new Set([...text.matchAll(/^#+ (.*)$/gm)].map(([, title]) => headingAnchor(title.replace(/\\(.)/g, '$1'))))]));
  return files.flatMap(({ path, text }) => [...text.matchAll(/\]\(([^)]+)\)/g)].flatMap(([, target]) => {
    const [to, anchor] = target.split('#');
    const parts = path.split('/').slice(0, -1);
    for (const step of to.split('/')) if (step === '..') parts.pop(); else parts.push(step);
    const known = anchors.get(to ? parts.join('/') : path);
    return known && (!anchor || known.has(anchor)) ? [] : [`${path} -> ${target}`];
  }));
}

test('every path is safe on Windows, unique, and stays the same', () => {
  for (const files of Object.values(made)) {
    const paths = files.map(({ path }) => path);
    assert.equal(new Set(paths.map((path) => path.toLowerCase())).size, paths.length);
    for (const path of paths) assert.match(path, /^(?:README|[a-z0-9-]+\/[a-z0-9-]+)\.md$/);
    assert.ok(!paths.some((path) => /^(?:con|nul|aux|prn)\//.test(path)), 'a name Windows keeps for itself');
  }
  assert.deepEqual(textExport(sample(), { language: 'en' }), made.en);
});

test('two realms of one name get folders their ids tell apart', () => {
  const names = folderNames([{ id: 'civ:0', name: 'Élan' }, { id: 'civ:1', name: 'Elan' }, { id: 'civ:2', name: '???' }, { id: 'civ:3', name: 'World' }], ['world']);
  assert.equal(new Set(names.values()).size, 4);
  assert.ok(![...names.values()].includes('world'));
  assert.equal(slug('Élan d’Or'), 'elan-d-or');
});

test('every link leads to a file and a heading that exist', () => {
  for (const files of Object.values(made)) assert.deepEqual(deadLinks(files), []);
});

test('every dated line carries a level of truth and an id', () => {
  for (const [language, truths] of [['en', 'written|scheduled|generated|rumour|legend'], ['fr', 'écrit|programmé|généré|rumeur|légende']] as const) {
    const lines = made[language].flatMap(({ text }) => text.split('\n')).filter((line) => /^- \*\*\d/.test(line));
    assert.ok(lines.length > 20);
    for (const line of lines) assert.match(line, new RegExp(`\\*\\((?:${truths}), .*[a-z]+:\\d+.*\\)\\*$`));
  }
});

test('rumours and legends are told apart from the facts', () => {
  // A folder with little to say has all its themes on one page, each under its title.
  const themes = made.en.filter(({ path }) => path !== 'README.md').flatMap(({ text }) => text.split(/^(?=## )/m));
  const [told] = themes.filter((theme) => theme.startsWith('## Legends and rumours'));
  for (const theme of themes) if (theme !== told) assert.doesNotMatch(theme, /\*\((?:rumour|legend)/);
  assert.match(told, /She sleeps under a hill/);
  assert.match(told, /they say that 300 people died at Birch[^\n]*\*\(rumour, [^\n]*\n {2}- What the chronicle says: \*\*41\*\*/);
});

test('a chronology leaves routine events out and says when a century is cut', () => {
  const chronology = file(made.en, 'lantern-coast/summary.md').split(/^(?=## )/m).find((theme) => theme.startsWith('## Chronology'))!;
  assert.doesNotMatch(chronology, /marri(?:ed|age of)/);
  assert.match(chronology, new RegExp(`${MOST_PER_CENTURY} of the \\d+ notable events of this century`));
  const first = chronology.split(/^### /m)[1];
  assert.equal(first.match(/^- \*\*/gm)?.length, MOST_PER_CENTURY);
});

test('the readme says that the world is an example, and the text of a name is not read as Markdown', () => {
  assert.match(file(made.en, 'README.md'), /## Example/);
  assert.match(file(made.fr, 'README.md'), /## Exemple/);
  assert.match(file(made.en, 'lantern-coast/summary.md'), /Birch \\\*Hill\\\*/);
});

test('one realm comes with the world’s folder and no link to a folder that is not there', () => {
  const found = findRealm(world, 'lantern: coast?');
  assert.equal(found?.id, 'civ:0');
  assert.equal(findRealm(world, 'civ:1')?.name, 'Con');
  assert.equal(findRealm(world, 'Reedfolk')?.id, 'civ:0');
  assert.equal(findRealm(world, 'nobody'), undefined);
  const one = textExport(world, { language: 'en', realm: 'civ:0' });
  assert.deepEqual([...new Set(one.map(({ path }) => path.split('/')[0]))], ['README.md', 'lantern-coast', 'world']);
  assert.deepEqual(deadLinks(one), []);
  assert.equal(exportName(world, { language: 'en', realm: 'civ:0' }), 'world-seed-5-lantern-coast-en');
});

test('no page shows the name of a text that is missing, or a long dash', () => {
  const groups = Object.keys(translationsIn('en', 'textExport')).join('|');
  for (const files of Object.values(made)) {
    for (const { path, text } of files) {
      assert.doesNotMatch(text, new RegExp(`(?<![\\w/.-])(?:${groups})\\.[a-z]\\w*|\\{\\w+\\}|undefined|NaN|—`), path);
    }
  }
});

test('both languages have the same texts with the same slots', () => {
  const flat = (tree: unknown, at = ''): [string, string][] => (typeof tree === 'string'
    ? [[at, [...new Set(tree.match(/\{\w+\}/g))].sort().join()]] : Object.entries(tree as object).flatMap(([key, one]) => flat(one, `${at}/${key}`)));
  const en = new Map(flat(translationsIn('en', 'textExport'))), fr = new Map(flat(translationsIn('fr', 'textExport')));
  assert.deepEqual([...en.keys()].sort(), [...fr.keys()].sort());
  // A single thing may be written out in words.
  for (const [key, slots] of en) if (!key.endsWith('/one')) assert.equal(fr.get(key), slots, key);
});

test('a long page is cut into files that lead to each other', () => {
  const long = 'word '.repeat(400).trim();
  const page: Page = { name: 'people', title: 'People', sections: [{ title: 'All', blocks: Array.from({ length: 40 }, (_, index) => [
    { text: `Person ${index}`, heading: 1, id: `fig:${index}` as const }, { text: long },
  ]).flat() }] };
  const folder: Folder = { path: 'lantern', pages: [page] };
  const files = [...written([folder], { part: (title, index, count) => `${title} ${index}/${count}`, partYears: (title) => title, other: (links) => links })].flat();
  assert.ok(files.length > 2);
  assert.deepEqual(files.slice(0, 2).map(({ path }) => path), ['lantern/people.md', 'lantern/people-2.md']);
  for (const { text } of files) assert.ok(Buffer.byteLength(text) < MOST_BYTES * 1.15);
  assert.equal(files.map(({ text }) => text).join('').match(/^### /gm)?.length, 40);
  assert.deepEqual(deadLinks(files), []);
});

test('the ZIP holds each file as it is, with its checksum', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [{ path: 'README.md', text: '# Été' }, { path: 'lantern/people.md', text: 'x'.repeat(1000) }];
  const zip = zipOf(files), view = new DataView(zip.buffer), text = new TextDecoder();
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  let at = view.getUint32(end + 16, true);
  for (const file of files) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const size = view.getUint32(at + 24, true), length = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
    assert.equal(text.decode(zip.subarray(at + 46, at + 46 + length)), file.path);
    const data = zip.subarray(start + 30 + length, start + 30 + length + size);
    assert.equal(text.decode(data), file.text);
    assert.equal(view.getUint32(at + 16, true), crc32(data));
    at += 46 + length;
  }
  assert.equal(at, end);
});

test('the truth of a secret is in a file of its own, even for a small realm', () => {
  const data = sample().export;
  data.features!.secrets = {
    groups: [{ kind: 'Brotherhood', key: 'LeftGlove', name: 'the Left Glove', townId: 'set:0', aim: 0, year: 50, endedYear: 90, end: 'DiedOut', members: [{ figureId: 'fig:0', role: 'Founder', year: 50 }] }],
    all: [{ kind: 'Murder', year: 60, placeId: 'set:0', subjectId: 'fig:0', truth: 'Warned', whoId: 'fig:0', liarId: 'fig:0', cover: 0, clues: [{ kind: 'Tell', line: 0, atId: 'set:0', year: 60 }] }],
  };
  data.features!.papers = { all: [] };
  const shown = buildWorld(data);
  for (const [language, folder, secret, truth] of [['en', 'lantern-coast', 'secrets', 'secrets-the-truth'], ['fr', 'lantern-coast', 'secrets', 'secrets-la-verite']] as const) {
    const files = textExport(shown, { language });
    const answer = file(files, `${folder}/${truth}.md`);
    const told = translationTree(language, 'secrets') as unknown as { truth: { Murder: { Warned: string } } };
    const [piece] = told.truth.Murder.Warned.split(/\{[^}]*\}/).filter((text) => text.length > 12);
    assert.ok(answer.includes(piece.trim()), `${language}: ${piece}`);
    for (const one of files) if (one.path !== `${folder}/${truth}.md`) assert.ok(!one.text.includes(piece.trim()), `${one.path} gives it away`);
    assert.ok(files.some(({ path, text }) => path !== `${folder}/${truth}.md` && text.includes(`${truth}.md#`)), `nothing leads to the truth (${secret})`);
    assert.deepEqual(deadLinks(files), []);
  }
});
