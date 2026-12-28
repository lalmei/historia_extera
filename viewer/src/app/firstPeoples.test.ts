import assert from 'node:assert/strict';
import test from 'node:test';
import { groupsAt } from './early.ts';
import { chiefIn, fatesOf, lifeIn, raidsOn, refugeFor, tiesOf, tradesIn, tribesAt } from './firstPeoples.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translationsIn } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import type { EarlyGroup, EarlyTribe, HistoryEvent } from './types.ts';

const group = (id: number, x: number, more: Partial<EarlyGroup> = {}): EarlyGroup =>
  ({ id, culture: 0, life: 'Gathering', fromYear: 1, temper: 'Open', stays: [{ year: 1, x, z: 0.5, people: 40 }], ...more });
const tribe: EarlyTribe = {
  id: 0, name: 'Orvan', culture: 0, realm: 'civ:0', fromYear: 10, toYear: 90, end: 'Parted',
  chiefs: [{ name: 'Asta', fromYear: 10, toYear: 30 }, { name: 'Bero', fromYear: 30, toYear: 90 }],
  members: [{ group: 0, fromYear: 10, toYear: 90 }, { group: 1, fromYear: 10, toYear: 50 }, { group: 2, fromYear: 10, toYear: 90 }],
};
const lessons: EarlyGroup['lessons'] = [{ year: 20, skill: 'Remedies', lost: false, town: 'set:1' }, { year: 40, skill: 'Crops', lost: false, group: 1 }, { year: 60, skill: 'Crops', lost: true }];

test('a group lives as it last learned to', () => {
  const one = group(0, 0.1, { life: 'Herding', lessons });
  assert.deepEqual([1, 20, 40, 60].map((year) => lifeIn(one, year)), ['Herding', 'Herding', 'Farming', 'Gathering']);
});

test('a tribe has its members, its chief and its place for each year', () => {
  const early = { groups: [group(0, 0.98), group(1, 0.5), group(2, 0.02)], meetings: [], tribes: [tribe] };
  assert.deepEqual(tribesAt(groupsAt(early, 9)), []);
  assert.deepEqual(tribesAt(groupsAt(early, 90)), []);
  const [late] = tribesAt(groupsAt(early, 60));
  assert.equal(late.groups, 2);
  assert.equal(late.people, 80);
  assert.ok(late.x === 98 || late.x === 2, 'across the seam, not in the middle of the map');
  assert.deepEqual([10, 30, 90].map((year) => chiefIn(tribe, year)), ['Asta', 'Bero', undefined]);
});

test('everybody has one fate', () => {
  const standing: EarlyTribe = { ...tribe, toYear: undefined, end: undefined, members: [{ group: 2, fromYear: 10 }] };
  const groups = [group(0, 0, { toYear: 5, end: 'Left' }), group(1, 0, { lessons }), group(2, 0, { lessons }), group(3, 0), group(4, 0, { toYear: 9, end: 'Died' })];
  const { all, ...rest } = fatesOf({ groups, meetings: [], tribes: [standing] });
  assert.deepEqual(rest, { joined: 0, merged: 0, split: 0, died: 1, left: 1, settled: 0, tribe: 1, learned: 1, same: 1 });
  assert.equal(Object.values(rest).reduce((a, b) => a + b), all);
});

test('towns and refugees find the groups they dealt with', () => {
  const groups = [group(0, 0, { guests: [{ year: 1, town: 'set:1', people: 70 }] }), group(1, 0, { guests: [{ year: 9, town: 'set:2', people: 12 }] })];
  const tie = { intoTown: 2, intoGroup: 0 };
  const early = { groups, meetings: [], ties: [{ group: 0, town: 'set:3', fromYear: 5, toYear: 9, ...tie }, { group: 1, town: 'set:3', fromYear: 6, ...tie }] };
  assert.deepEqual(tiesOf(early, 'set:3', 50).map((one) => one.group), [1, 0]);
  assert.deepEqual([4, 5, 9].map((year) => tradesIn(early, 0, year)), [undefined, 'set:3', undefined]);
  assert.deepEqual(refugeFor(early, 'set:1'), { joined: false, people: 70, groups: 1 });
  assert.equal(refugeFor(early, 'set:2')?.joined, true);
  assert.equal(refugeFor(early, 'set:9'), undefined);
});

test('a town finds the raids on it, each with its answer', () => {
  const raid = { tribe: 0, realm: 'civ:0', townLost: 3, tribeLost: 1, walled: false, garrison: false, givenUp: false } as const;
  const raids = [{ ...raid, year: 10, town: 'set:1', took: 'grain' }, { ...raid, year: 14, town: 'set:1' }, { ...raid, year: 15, town: 'set:2' }] as const;
  const early = { groups: [], meetings: [], raids: [...raids], answers: [{ year: 14, tribe: 0, realm: 'civ:0', town: 'set:1', reply: 'Hunt', tribeLost: 9 }] } as Parameters<typeof raidsOn>[0];
  assert.deepEqual(raidsOn(early, 'set:1').map(({ raid: { year }, answer }) => [year, answer?.reply]), [[10, undefined], [14, 'Hunt']]);
  assert.deepEqual(raidsOn(early, 'set:3'), []);
});

test('their events are told in both languages', () => {
  const names: Record<string, string> = { 'region:1': 'Dunmere', 'civ:0': 'Tallar', 'set:1': 'Arlow' };
  const told = (language: string, kind: string, data: Record<string, string>, object?: string) => narrateText(
    { id: 1, year: 40, day: 90, kind, significance: 'Routine', subject: 'region:1', object, data } as HistoryEvent,
    getNarrationTemplates(translationsIn('en', 'narration'), language), (id) => names[id] ?? id);
  const cases: [string, Record<string, string>, string | undefined, string, string][] = [
    ['EarlyWayLearned', { who: 'gatherers', what: 'to sow fields' }, 'set:1',
      'Some gatherers in Dunmere learned to sow fields from the people of Arlow.',
      'Dans le pays de Dunmere, des cueilleurs apprennent à cultiver la terre auprès des habitants d’Arlow.'],
    ['EarlyWayLearned', { who: 'farmers', what: 'which herbs heal' }, undefined,
      'Some farmers in Dunmere learned which herbs heal.',
      'Dans le pays de Dunmere, des agriculteurs apprennent à soigner par les plantes.'],
    ['EarlyWayLost', {}, undefined, 'After a hard year, some farmers in Dunmere no longer sowed, and lived by gathering.',
      'Dans le pays de Dunmere, après une année dure, des agriculteurs cessent de semer et vivent de cueillette.'],
    ['EarlyPeopleLeft', { people: '38', who: 'herders' }, 'civ:0',
      'Some 38 herders left Dunmere as Tallar drew nearer, and nothing more is known of them.',
      'Environ 38 éleveurs quittent Dunmere à l’approche de Tallar. On ne sait rien de la suite.'],
    ['EarlyTribeFormed', { groups: '4', who: 'people', tribe: 'Orvan', chief: 'Asta' }, 'civ:0',
      'As Tallar drew nearer, 4 groups of people in Dunmere joined under one name, Orvan, and chose Asta as their chief.',
      'À l’approche de Tallar, 4 groupes d’habitants du pays de Dunmere s’unissent sous un seul nom, Orvan. Asta est à leur tête.'],
    ['EarlyTribeEnded', { tribe: 'Orvan', years: '80 years' }, undefined, 'The tribe called Orvan broke up in Dunmere, after 80 years.',
      'La tribu Orvan se défait dans le pays de Dunmere, après 80 ans.'],
    ['EarlyTribeEnded', { tribe: 'Orvan', years: '80 years', voice: 'joined' }, 'civ:0',
      'The last of the tribe called Orvan, in Dunmere, became part of Tallar, after 80 years.',
      'Les derniers de la tribu Orvan, dans le pays de Dunmere, rejoignent Tallar après 80 ans.'],
    ['EarlyTribeEnded', { tribe: 'Orvan', years: '80 years', voice: 'left' }, undefined,
      'The last of the tribe called Orvan left Dunmere, after 80 years, and nothing more is known of them.',
      'Les derniers de la tribu Orvan quittent Dunmere après 80 ans. On ne sait rien de la suite.'],
    ['EarlyTribeEnded', { tribe: 'Orvan', years: '80 years', voice: 'died' }, undefined, 'The tribe called Orvan died out in Dunmere, after 80 years.',
      'La tribu Orvan s’éteint dans le pays de Dunmere, après 80 ans.'],
    ['EarlyRefugeesJoined', { people: '12', who: 'herders' }, 'set:1', '12 people who had left Arlow went to live with the herders of Dunmere.',
      '12 personnes parties d’Arlow vont vivre avec les éleveurs du pays de Dunmere.'],
    ['EarlyRefugeesSettled', { people: '70' }, 'set:1', '70 people who had left Arlow made a home in Dunmere, outside every realm.',
      '70 personnes parties d’Arlow s’établissent dans le pays de Dunmere, hors de tout royaume.'],
    ['EarlyTradeBegan', { who: 'herders', goods: 'wool and hides for grain and tools' }, 'set:1',
      'The herders of Dunmere began to trade with Arlow: wool and hides for grain and tools.',
      'Les éleveurs du pays de Dunmere commencent à commercer avec Arlow : laine et peaux contre grain et outils.'],
    ['EarlyTradeEnded', { who: 'farmers', years: '30 years' }, 'set:1',
      'With Arlow given up, the farmers of Dunmere lost the town they had traded with for 30 years.',
      'Arlow est à l’abandon : les agriculteurs du pays de Dunmere perdent la ville avec laquelle ils commerçaient depuis 30 ans.'],
    ['EarlyMarriage', { who: 'herders' }, 'set:1', 'There was a wedding between the herders of Dunmere and the people of Arlow.',
      'Un mariage unit les éleveurs du pays de Dunmere et les habitants d’Arlow.'],
    ['EarlyPeopleSettled', { who: 'herders', people: '44', years: '60 years' }, 'set:1',
      'After 60 years of trade, some 44 herders of Dunmere went to live in Arlow.',
      'Après 60 ans de commerce, environ 44 éleveurs du pays de Dunmere vont vivre à Arlow.'],
    ['TownRaided', { tribe: 'Orvan', took: 'cattle and sheep', dead: '3' }, 'civ:0',
      'The tribe called Orvan raided Dunmere and took cattle and sheep. Dead in the town: 3.',
      'La tribu Orvan pille Dunmere et emporte des vaches et des moutons. Morts dans la localité : 3.'],
    ['TribePaid', { tribe: 'Orvan', raids: '3' }, 'set:1',
      'After 3 raids, Dunmere began to pay the tribe called Orvan to leave Arlow alone.',
      'Après 3 raids, la tribu Orvan reçoit un tribut de Dunmere pour laisser Arlow en paix.'],
    ['TribePeace', { tribe: 'Orvan', raids: '4' }, undefined,
      'After 4 raids, Dunmere and the tribe called Orvan made peace.',
      'Après 4 raids, la paix est conclue entre Dunmere et la tribu Orvan.'],
  ];
  for (const [kind, data, object, english, french] of cases) {
    assert.equal(told('en', kind, data, object), english);
    assert.equal(told('fr', kind, data, object), french);
    assert.ok(translationsIn('fr', 'eventLabels')[kind], kind);
  }
});
