import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAbout, isForgotten, plainLine, presentTelling, taleLine, type Legend, type TaleWorld } from './features/legends.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };
import { featuresOfTag, featureTag, readFeatures } from './rerun.mjs';

const names: Record<string, string> = {
  'fig:1': 'Orla', 'set:1': 'Marrow', 'set:2': 'Ambry', 'art:1': 'Livre de Tobbin', 'fig:2': 'Le premier gardien',
};
const world: TaleWorld = {
  nameOf: (id) => names[id] ?? id, sexOf: (id) => (id === 'fig:1' ? 'Female' : 'Male'), isEmpty: (town) => town === 'set:2',
};
const legend: Legend = {
  kind: 'Person', fact: 'Executed', subjectId: 'fig:1', placeId: 'set:1', aboutYear: 100, eventIds: [3],
  tellings: [
    { tellerId: 'set:1', year: 160, reason: 'Name', marvel: 'Hill', custom: 'Cup' },
    { tellerId: 'set:2', year: 250, reason: 'Name', marvel: 'Shadow', custom: 'Cup', foeId: 'civ:9' },
  ],
};
const say = (language: 'en' | 'fr', of: Legend, slot: Parameters<typeof taleLine>[4], index = 0) =>
  plainLine(taleLine(language, world, of, of.tellings[index], slot), world);

test('a legend speaks of a woman as one, and joins the French article to a name', () => {
  assert.equal(say('fr', legend, 'marvel'), 'Elle n’est pas morte, mais dort sous une colline, et se réveillera quand cela en vaudra la peine.');
  assert.equal(say('fr', legend, 'title', 1), 'L’ombre d’Orla');
  assert.match(say('en', legend, 'core'), /she asked/);
  assert.equal(say('fr', { ...legend, subjectId: 'fig:2' }, 'title', 1), 'L’ombre du premier gardien');
  const lost: Legend = { ...legend, kind: 'LostThing', fact: 'Taken', subjectId: 'art:1' };
  assert.match(say('fr', lost, 'core'), /^Le Livre de Tobbin sortit de Marrow/);
  assert.equal(say('fr', { ...legend, fact: 'Reign' }, 'core'), say('fr', { ...legend, fact: 'Reign' }, 'core', 1));
});

test('it is read as a living town tells it, and is forgotten when none does', () => {
  assert.equal(presentTelling(legend, world).tellerId, 'set:1');
  assert.equal(isForgotten(legend, world), false);
  const only = { ...legend, tellings: [legend.tellings[1]] };
  assert.equal(isForgotten(only, world), true);
  assert.equal(presentTelling(only, world).tellerId, 'set:2');
  assert.deepEqual(['fig:1', 'set:1', 'civ:9', 'set:2'].map((id) => isAbout(legend, id)), [true, true, true, false]);
});

test('both languages have the same lines, and leave no slot unfilled', () => {
  const keys = (value: unknown, at = ''): string[] => (typeof value === 'object' && value
    ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at]);
  assert.deepEqual(keys(fr.folklore).sort(), keys(en.folklore).sort());
  for (const language of ['en', 'fr'] as const) {
    const words = (language === 'en' ? en : fr).folklore as unknown as Record<string, Record<string, Record<string, string>>>;
    const every = { ...legend, whoId: 'set:2', beast: 'Wolf' };
    for (const kind of Object.keys(words.marvel) as Legend['kind'][]) {
      const reasons = Object.keys(words.reason[kind === 'Ruin' || kind === 'Disaster' ? 'Town' : kind]);
      const customs = Object.keys(words.custom[kind]);
      Object.keys(words.marvel[kind]).forEach((marvel, i) => {
        const telling = { ...legend.tellings[1], marvel, reason: reasons[i % reasons.length], custom: customs[i % customs.length], said: 1200 };
        for (const fact of Object.keys(words.core[kind])) {
          const of: Legend = { ...every, kind, fact, aboutYear: 100 + i, tellings: [telling] };
          for (const slot of ['title', 'opening', 'core', 'reason', 'said', 'marvel', 'custom'] as const) {
            assert.doesNotMatch(say(language, of, slot), /[{}]|^\w+\.\w+/, `${language} ${kind} ${slot} ${marvel} ${fact}`);
          }
        }
      });
    }
  }
});

test('legends about written peoples come with the legends, and have their own bit in a file name', () => {
  assert.deepEqual(readFeatures(['free-legends']), ['legends', 'free-legends']);
  assert.deepEqual(readFeatures(['old-omens']), ['omens', 'old-omens']);
  assert.deepEqual(featuresOfTag(featureTag(['legends', 'free-legends']).slice(2)), ['legends', 'free-legends']);
});
