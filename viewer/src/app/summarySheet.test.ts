import assert from 'node:assert/strict';
import test from 'node:test';
import { retainedWorlds } from '../../test-fixtures/worlds.ts';
import { localizeWorld } from './i18n/world.ts';
import { translationsIn, translationTree } from './i18n/translations.ts';
import { buildWorld, type World } from './store.ts';
import { hasSummary, summaryMarkdown, summarySheet, type SectionKey } from './summarySheet.ts';
import { headerTruth, truthOfEntity, truthOfEvent, truthOfPassage, TRUTH_HINTS, TRUTH_LABELS, TRUTHS } from './truth.ts';
import type { Artifact, Authored, EntityId, Figure, HistoryEvent, Settlement, WorldExport } from './types.ts';

const [retained] = retainedWorlds(52);
const fresh = (): WorldExport => structuredClone(source);
const source = retained.read();
const base = buildWorld(fresh());
const { endYear } = source.meta;
const textOf = (world: World, id: EntityId, key: SectionKey, language = 'en') => {
  const shown = localizeWorld(world, language);
  return (summarySheet(shown, id, language)!.sections.find((section) => section.key === key)?.lines ?? [])
    .map(({ parts }) => parts.map((part) => part.type === 'text' ? part.text : shown.nameOf(part.id)).join(''));
};

const realms = base.export.civilizations.filter(({ endedYear }) => endedYear === undefined);
const [one, other] = realms;
const towns = base.export.settlements.filter((town) => town.abandonedYear === undefined && town.civilizationId === one.id);
const living = base.export.figures.filter((figure) => figure.deathYear === undefined);

test('every realm, town and person has a sheet that holds, in both languages', () => {
  for (const language of ['en', 'fr']) {
    const world = localizeWorld(base, language);
    for (const { id } of [...source.civilizations, ...source.settlements, ...source.figures]) {
      const sheet = summarySheet(world, id, language)!;
      assert.ok(sheet.lead.length > 0, id);
      for (const { key, lines } of sheet.sections) {
        assert.ok(lines.length > 0, `${id} ${key} has a heading over nothing`);
        assert.ok(lines.every(({ parts }) => parts.length > 0), `${id} ${key}`);
        if (key === 'hooks') {
          assert.ok(lines.length <= 5);
          assert.ok(lines.every(({ parts }) => parts.some((part) => part.type === 'entity' && world.byId.has(part.id))), id);
        }
        if (key === 'dates') {
          assert.ok(lines.length <= 7);
          assert.ok(lines.every(({ year, truth }) => year !== undefined && truth !== undefined));
          assert.deepEqual(lines.map(({ year }) => year), lines.map(({ year }) => year!).sort((a, b) => a - b));
        }
      }
      assert.doesNotMatch(summaryMarkdown(world, sheet, language), /undefined|NaN|[{}]/, `${id} ${language}`);
    }
  }
  assert.equal(summarySheet(base, 'war:0', 'en'), undefined);
  assert.equal(hasSummary('fig:12/disaster/4'), false);
});

test('the truth of a thing is what the file proves', () => {
  const event = source.events[3];
  assert.equal(truthOfEvent(base, event), 'generated');
  assert.equal(headerTruth(base, one.id), undefined, 'no badge where nobody wrote anything');

  const data = fresh();
  const book = { ...data.artifacts[0], id: 'art:9999', kind: 'Tome', tomeContents: { kind: 'Legend', subjectId: living[0].id, sections: [] } } as unknown as Artifact;
  data.artifacts.push(book);
  data.authored = {
    peoples: [], schedule: [], canon: [one.id], canonEvents: [event.id], scheduled: [other.id], scheduledEvents: [source.events[4].id],
  } as Authored;
  const world = buildWorld(data);
  assert.deepEqual([one.id, other.id, living[0].id, book.id].map((id) => headerTruth(world, id)), ['written', 'scheduled', 'generated', 'legend']);
  assert.equal(truthOfEvent(world, event), 'written');
  assert.equal(truthOfEvent(world, source.events[4]), 'scheduled');
  assert.equal(truthOfEvent(world, { ...event, kind: 'RumourGrown' }), 'rumour');
  assert.equal(truthOfPassage(world, { book }), 'legend');
  assert.equal(truthOfPassage(world, { book: source.artifacts[0] }), 'generated');
  assert.equal(truthOfEntity(base, one.id), 'generated');
});

/** A world with one thing changed, so that each situation is there for certain. */
function changed(change: (data: WorldExport) => void): World {
  const data = structuredClone(base.export);
  change(data);
  return buildWorld(data);
}

let nextId = 1_000_000;
const event = (kind: string, year: number, slots: Partial<HistoryEvent>): HistoryEvent =>
  ({ id: nextId++, year, day: 0, kind, significance: 'Notable', ...slots });

test('what is open between realms is a hook, and what is settled is not', () => {
  const world = changed((data) => {
    const mine = data.civilizations.find(({ id }) => id === one.id)!;
    mine.relations = [{ civilizationId: other.id, opinion: -0.7, truceUntilYear: endYear + 2 }];
    data.civilizations.find(({ id }) => id === other.id)!.relations = [];
    data.wars.push({ ...data.wars[0], id: 'war:9999', name: 'War of Tallalo', endYear: undefined, outcome: 'Ongoing',
      aggressorId: one.id, defenderId: other.id, attackers: [one.id], defenders: [other.id], startYear: endYear - 2 });
    data.features = {
      vassals: {
        homages: [
          { vassalId: other.id, overlordId: one.id, since: endYear - 9, cause: 'Beaten' },
          { vassalId: one.id, overlordId: other.id, since: 1, until: 5, cause: 'Afraid', end: 'Freed' },
        ],
      },
    };
  });
  const english = textOf(world, one.id, 'hooks');
  assert.ok(english.includes(`The War of Tallalo is still being fought, ${one.name} against ${other.name}, since ${endYear - 2}.`), english.join('\n'));
  assert.ok(english.includes(`A truce forbids war between ${one.name} and ${other.name} until ${endYear + 2}. Nothing holds them after it.`));
  assert.equal(english.filter((line) => line.includes('homage')).length, 1);
  assert.ok(english.some((line) => line.startsWith(`${other.name} has owed homage`) && line.endsWith('after a defeat.')));
  assert.ok(!english.some((line) => line.includes('ill will')), 'a truce or a war says it already');
  assert.ok(textOf(world, one.id, 'hooks', 'fr').some((line) => line.startsWith('La Guerre de Tallalo dure toujours')));

  const quiet = changed((data) => {
    for (const civ of data.civilizations) civ.relations = [{ civilizationId: one.id, opinion: -0.7, truceUntilYear: endYear - 1 }];
  });
  assert.ok(textOf(quiet, one.id, 'hooks').some((line) => line.includes('ill will')), 'the truce has run out');
});

test('a sickness is open until the chronicle ends it', () => {
  const [town] = towns;
  const began = event('PlagueBegan', endYear - 2, { subject: town.id, data: { name: 'Bitter Sickness' } });
  const sick = changed((data) => { data.events.push(began); });
  assert.ok(textOf(sick, town.id, 'hooks').includes(`The Bitter Sickness broke out in ${town.name} in ${endYear - 2}, and no end of it is recorded.`));
  assert.ok(textOf(sick, one.id, 'hooks').some((line) => line.includes('Bitter Sickness')));
  assert.ok(textOf(sick, town.id, 'hooks', 'fr').some((line) => line.includes(`éclate à ${town.name} en ${endYear - 2}`)));
  const over = changed((data) => {
    data.events.push(began, event('PlagueEnded', endYear - 1, { subject: town.id, data: { name: 'Bitter Sickness' } }));
  });
  assert.ok(!textOf(over, town.id, 'hooks').some((line) => line.includes('Bitter Sickness')));
});

test('a throne is contested only while the one who lost it lives', () => {
  const rival = living.find(({ id }) => id !== one.currentRulerId)!;
  const make = (dead: boolean) => changed((data) => {
    const realm = data.civilizations.find(({ id }) => id === one.id)!;
    data.events.push(event('SuccessionDisputed', realm.rulerSinceYear, { subject: realm.currentRulerId, object: rival.id }));
    if (dead) data.figures.find(({ id }) => id === rival.id)!.deathYear = endYear;
  });
  const line = `${base.nameOf(one.currentRulerId!)} holds the throne of ${one.name} after a disputed succession. ${rival.name}, who lost it in ${one.rulerSinceYear}, is still alive.`;
  assert.ok(textOf(make(false), one.id, 'hooks').includes(line));
  assert.ok(textOf(make(false), rival.id, 'hooks').includes(line));
  assert.ok(!textOf(make(true), one.id, 'hooks').includes(line));
});

test('a lost thing and whoever seeks it are on the sheets of both', () => {
  const [place] = towns;
  const seeker = living.find(({ id }) => id !== one.currentRulerId)!;
  const world = changed((data) => {
    data.artifacts.push({
      ...data.artifacts[0], id: 'art:9999', name: 'Crown of Tallalo', holderId: undefined, ownerId: undefined, lostYear: endYear - 5,
      creatorId: seeker.id, patronId: undefined, originSettlementId: place.id, tomeContents: undefined,
      provenance: [{ year: 1, settlementId: place.id, how: 'made' }, { year: endYear - 5, how: 'lost', fate: 'LeftBehind' }],
    } as Artifact);
    (data.figures.find(({ id }) => id === seeker.id) as Figure).undertakings = [{
      id: 0, kind: 'Quest', state: 'Active', startYear: endYear - 1, objective: 'the search for lost regalia', targetId: 'art:9999',
      destinationId: place.id, progress: 0, requiredProgress: 1, motive: 'Ambition', motiveSourceKind: 'ArtifactLost',
      deadlineYear: endYear + 5, lastProgressYear: endYear - 1, participantIds: [], steps: [],
    }];
  });
  const lost = `Crown of Tallalo was left behind at ${place.name} in ${endYear - 5}, and nobody has brought it back.`;
  const sought = `${seeker.name} is looking for Crown of Tallalo, last known to be at ${place.name}.`;
  for (const id of [place.id, seeker.id]) {
    const hooks = textOf(world, id, 'hooks');
    assert.ok(hooks.includes(lost) && hooks.includes(sought), hooks.join('\n'));
  }
  assert.ok(textOf(world, seeker.id, 'hooks', 'fr').some((line) => line.includes('cherche la Couronne de Tallalo')));
});

test('what is told stays apart from the dates, and says what it is', () => {
  const [town] = towns as Settlement[];
  const about = event('SettlementSacked', endYear - 9, { subject: town.id, object: other.id, data: { lost: '12' } });
  const world = changed((data) => {
    data.events.push(about);
    Object.assign(data.narration, { RumourDenied: translationsIn('en', 'narration').RumourDenied });
    data.features = { rumours: { all: [{ about: about.id, kind: 'RumourDenied', subject: other.id, year: endYear - 8, location: town.id }] } };
  });
  const sheet = summarySheet(world, town.id, 'en')!;
  const told = sheet.sections.find(({ key }) => key === 'told')!;
  assert.deepEqual(told.lines.map(({ truth }) => truth), ['rumour']);
  assert.match(textOf(world, town.id, 'told')[0], /nobody will say what was done at .+ was sacked by/);
  assert.ok(sheet.sections.find(({ key }) => key === 'dates')!.lines.some(({ year }) => year === endYear - 9));
  assert.match(summaryMarkdown(world, sheet, 'en'), /## What is told, and may not be true\n\n- .+ \*\(Rumour\)\*/);
});

test('what the author wrote comes before what the engine made up', () => {
  const words = ['One.', 'Two.', 'Three.'];
  const written = words.map((text, index) => event('HistoryWritten', 10 + index, { subject: one.id, data: { text } }));
  const world = changed((data) => {
    Object.assign(data.narration, { HistoryWritten: '{data:text}' });
    data.events.push(...written);
    data.events.sort((a, b) => a.year - b.year);
    data.authored = {
      peoples: [], schedule: [], canon: [one.id], canonEvents: written.map(({ id }) => id), scheduled: [], scheduledEvents: [],
    } as Authored;
  });
  const sheet = summarySheet(world, one.id, 'en')!;
  assert.equal(sheet.truth, 'written');
  assert.equal(sheet.sections.find(({ key }) => key === 'dates')!.lines.filter(({ truth }) => truth === 'written').length, 3);
  assert.match(summaryMarkdown(world, sheet, 'en').split('\n')[2], /\*\(Canon\)\*$/);
});

test('both catalogues have every word and every slot', () => {
  const slots = (text: string) => [...text.matchAll(/\{(?:fr)?(data:\w+|subject|object|location)\}/g)].map((found) => found[1]).sort();
  const english = translationsIn('en', 'sheetText');
  const french = translationsIn('fr', 'sheetText');
  assert.deepEqual(Object.keys(french), Object.keys(english));
  for (const key of Object.keys(english)) assert.deepEqual([...new Set(slots(french[key]))], [...new Set(slots(english[key]))], key);

  const shape = (tree: unknown): unknown => typeof tree === 'string' ? 1 : Object.fromEntries(Object.entries(tree as object).map(([key, value]) => [key, shape(value)]));
  assert.deepEqual(shape(translationTree('fr', 'sheet')), shape(translationTree('en', 'sheet')));
  for (const truth of TRUTHS) {
    for (const text of [TRUTH_LABELS[truth], TRUTH_HINTS[truth]]) assert.ok(Object.hasOwn(translationsIn('fr', 'common'), text), text);
  }
  for (const text of Object.values(english)) assert.doesNotMatch(text, /—/);
});
