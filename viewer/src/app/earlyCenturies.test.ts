import assert from 'node:assert/strict';
import test from 'node:test';
import { translationsIn } from './i18n/translations.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { narrateText } from './narrate.ts';
import type { HistoryEvent } from './types.ts';

const names: Record<string, string> = { 'region:1': 'Dunmere', 'region:2': 'Arlow' };
const told = (language: string, kind: string, data: Record<string, string>, object?: string) => narrateText(
  { id: 1, year: 40, day: 90, kind, significance: 'Routine', subject: 'region:1', object, data } as HistoryEvent,
  getNarrationTemplates(translationsIn('en', 'narration'), language),
  (id) => names[id] ?? id,
);

test('the events of the early centuries are told in both languages', () => {
  const cases: [string, Record<string, string>, string, string, string?][] = [
    ['EarlyMeetingBegan', { who: 'herders', every: 'autumn', spot: 'at a ford' },
      'The herders around Dunmere began to meet every autumn at a ford.',
      'Les éleveurs du pays de Dunmere prennent l’habitude de se retrouver chaque automne à un gué.'],
    ['EarlyMeetingEnded', { spot: 'at a spring', years: '40 years' },
      'Nobody came any more to the old meeting place of Dunmere, at a spring, after 40 years.',
      'Plus personne ne vient à l’ancien lieu de rencontre de Dunmere, à une source, après 40 ans.'],
    ['EarlyMonumentRaised', { spot: 'at a mountain pass', work: 'raised a ring of standing stones' },
      'Those who met at a mountain pass in Dunmere raised a ring of standing stones.',
      'Dans le pays de Dunmere, ceux qui se retrouvent à un col dressent un cercle de pierres.'],
    ['EarlyQuarrel', { who: 'people', over: 'water', dead: '3 people' },
      'Two groups of people fought over water in Dunmere, and 3 people died.',
      'Dans le pays de Dunmere, deux groupes d’habitants se battent pour l’eau : 3 morts.'],
    ['EarlyMigration', { who: 'gatherers', people: '38', cause: 'for want of room' },
      'A group of some 38 gatherers left Arlow for Dunmere for want of room.',
      'Un groupe d’environ 38 cueilleurs quitte Arlow pour Dunmere, faute de place.', 'region:2'],
    ['EarlyHardship', { cause: 'A hard winter', lost: '44' },
      'A hard winter killed some 44 people in Dunmere.',
      'Un hiver rude fait environ 44 morts dans le pays de Dunmere.'],
    ['EarlyPeopleLost', { who: 'farmers', voice: 'tradition' },
      'A small group of farmers died out in Dunmere, and an old tradition ended with it.',
      'Un petit groupe d’agriculteurs s’éteint dans le pays de Dunmere, et une vieille tradition disparaît avec lui.'],
  ];
  const labels = translationsIn('fr', 'eventLabels');
  for (const [kind, data, english, french, object] of cases) {
    assert.equal(told('en', kind, data, object), english);
    assert.equal(told('fr', kind, data, object), french);
    assert.ok(labels[kind], kind);
  }
});
