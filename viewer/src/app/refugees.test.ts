import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translateIn, translationsIn, translationTree } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import { campFrom, campsIn, exodusOf, FLIGHT_LABELS, takenInBy } from './refugees.ts';
import type { World } from './store.ts';
import type { HistoryEvent } from './types.ts';

const names: Record<string, string> = { 'set:1': 'Dunmere', 'set:2': 'Arlow', 'civ:2': 'Sorrel', 'reg:1': 'Harrow Hills' };
const told = (language: string, event: Partial<HistoryEvent>) => narrateText(
  { id: 1, year: 40, day: 90, significance: 'Notable', ...event } as HistoryEvent,
  getNarrationTemplates(translationsIn('en', 'narration'), language),
  (id) => names[id] ?? id,
);

test('the ways out of a dead town are told in both languages', () => {
  const crossed = {
    kind: 'RefugeesCrossed', subject: 'set:1', object: 'civ:2', location: 'set:2', data: { people: '340', why: 'looking for bread' },
  };
  assert.equal(told('en', crossed), '340 people of Dunmere went over to Sorrel and settled at Arlow, looking for bread.');
  assert.equal(told('fr', crossed), '340 personnes de Dunmere passent chez Sorrel et s’installent à Arlow, en quête de pain.');
  const refused = { kind: 'RefugeesRefused', subject: 'set:1', object: 'civ:2' };
  assert.equal(told('en', refused), 'Sorrel turned away the people of Dunmere.');
  assert.equal(told('fr', refused), 'Sorrel refuse l’entrée aux habitants de Dunmere.');
  const wild = { kind: 'RefugeesInTheWild', subject: 'set:1', location: 'reg:1', data: { people: '120' } };
  assert.equal(told('en', wild), '120 people of Dunmere took to the wild in Harrow Hills.');
  assert.equal(told('fr', wild), '120 personnes de Dunmere partent vivre hors de tout royaume. Lieu : Harrow Hills.');

  const labels = translationsIn('fr', 'eventLabels');
  for (const kind of ['RefugeesCrossed', 'RefugeesRefused', 'RefugeesInTheWild']) assert.ok(labels[kind], kind);
});

test('every reason the engine can give has its French', () => {
  const engine = readFileSync(new URL('../../../src/HistoryEngine/World/Refugees.cs', import.meta.url), 'utf8');
  const reasons = engine.slice(engine.indexOf('string WhyCrossed'), engine.indexOf('// Where they can go'));
  const words = (translationTree('fr', 'narrationData') as Record<string, Record<string, string>>).flight;
  const found = [...reasons.matchAll(/=> "([^"]+)"/g)].map((match) => match[1]);
  assert.equal(found.length, 7);
  for (const phrase of [...found, 'no town of their own realm being near enough']) assert.ok(words[phrase], phrase);
  for (const label of Object.values(FLIGHT_LABELS)) assert.notEqual(translateIn('fr', 'common', label), label);
});

test('a dead town, those who took its people in and the wild find each other', () => {
  const world = { export: { features: { refugees: {
    towns: [{
      townId: 'set:1', realmId: 'civ:1', year: 40, reason: 'Hunger', people: 500, stayed: 0, crossed: 340, wild: 120, died: 40,
      hadHome: true, arrivals: [{ townId: 'set:2', realmId: 'civ:2', people: 340 }],
    }],
    groups: [{ number: 0, townId: 'set:1', year: 40, regionId: 'reg:1', x: 1, z: 2, people: 120 }],
  } } } } as unknown as World;
  assert.equal(exodusOf(world, 'set:1')?.crossed, 340);
  assert.equal(campFrom(world, 'set:1')?.people, 120);
  assert.deepEqual(campsIn(world, 'reg:1').map((one) => one.townId), ['set:1']);
  assert.deepEqual(takenInBy(world, 'set:2').map((one) => [one.from.townId, one.people]), [['set:1', 340]]);
  assert.equal(exodusOf({ export: {} } as World, 'set:1'), undefined);
});
