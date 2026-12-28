import assert from 'node:assert/strict';
import test from 'node:test';
import { complexLifeMyr, lifeStory, tellLife, type PlateEvent } from './evolution/lifeStory.ts';
import { translationTree } from './i18n/translations.ts';

/** A busy plate history: something large every few million years, as real ones have. */
const events: PlateEvent[] = Array.from({ length: 240 }, (_, i) => {
  const time = i * 5, of = i % 4;
  if (i === 130) return { time, kind: 'supercontinent', data: { share: 0.75 } };
  if (i === 180) return { time, kind: 'dispersed', data: { share: 0.4 } };
  if (of === 0) return { time, kind: 'rift', data: { lengthKm: 2500 + i * 10 } };
  if (of === 1) return { time, kind: 'suture', data: { frontKm: 1500 + i * 5 } };
  if (of === 2) return { time, kind: 'lip', data: { areaMkm2: i / 60, onLand: i % 3 > 0 } };
  return { time, kind: 'dock', data: { areaMkm2: 9 } };
});
const plates = { events, endMyr: 1200 };

test('complex life is dated as the engine dates it', () => {
  // Pinned in WorldFormationTests.cs too.
  assert.deepEqual([7, 42, 4000000000].map(complexLifeMyr), [470.68251509447936, 363.7464959707694, 577.7712571692082]);
});

test('every world has ten to fifteen moments, in order, from its first animals to its people', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const story = lifeStory(seed, plates);
    assert.ok(story.length >= 10 && story.length <= 15, `seed ${seed}: ${story.length}`);
    assert.equal(story[0].key, 'animals');
    assert.equal(story[0].atMyr, 1200 - complexLifeMyr(seed));
    assert.equal(story.at(-1)!.key, 'people');
    assert.equal(story.at(-1)!.atMyr, 1200);
    const steps = story.filter((entry) => !entry.plates).map(({ key }) => key.split('.')[0]);
    assert.deepEqual(steps, ['animals', 'hunters', 'plants', 'walkers', 'forests', 'grazers', 'ancestors', 'people']);
    story.forEach((entry, i) => assert.ok(!i || entry.atMyr >= story[i - 1].atMyr));
    for (const entry of story.filter((e) => e.plates)) assert.ok(events.some(({ time }) => time === entry.atMyr));
    // Nothing on land parts or meets before anything has come ashore.
    const ashore = story.findIndex(({ key }) => key.startsWith('walkers'));
    story.forEach(({ key, plates: cause }, i) => cause && !key.endsWith('.again') && assert.equal(key.endsWith('.land'), i > ashore, key));
    assert.equal(new Set(story.map(({ key }) => key)).size, story.length, 'nothing is told twice in the same words');
  }
});

test('the same planet tells the same story, and another seed another', () => {
  assert.deepEqual(lifeStory(7, plates), lifeStory(7, plates));
  assert.notDeepEqual(lifeStory(7, plates), lifeStory(8, plates));
});

test('plates that moved for less time than life took tell nothing, and quiet ones still tell life', () => {
  assert.deepEqual(lifeStory(7, { events, endMyr: 40 }), []);
  assert.equal(lifeStory(7, { events: [], endMyr: 1200 }).length, 8);
});

test('every moment has words in both languages', () => {
  const keys = (tree: Readonly<Record<string, unknown>>, path = ''): string[] => Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'object' && value && !('title' in value) ? keys(value as Record<string, unknown>, `${path}${key}.`) : [path + key]);
  const entries = (language: string) => keys(translationTree(language, 'life').entry as Record<string, unknown>);
  assert.deepEqual(entries('fr'), entries('en'));
  assert.equal(entries('en').length, 2 + 6 * 3 + 5 * 3);
  for (const key of entries('en')) {
    const [en, fr] = ['en', 'fr'].map((language) => tellLife({ key, atMyr: 812, plates: true, size: 3140 }, 1200, language));
    for (const { title, text, at, ago } of [en, fr]) assert.doesNotMatch(title + text + at + ago, /[{}]|entry\.|area\./);
    assert.notEqual(en.text, fr.text);
  }
  const lava = (size: number) => tellLife({ key: 'lava.land', atMyr: 900, plates: true, size }, 1200, 'fr').text;
  assert.match(lava(1.44), /1,4 million de km²/);
  assert.match(lava(3.5), /3,5 millions de km²/);
});
