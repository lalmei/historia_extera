import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { endedWithWorld, stoodAtTheEnd, tollOf } from './ending.ts';
import { pruned, readPack } from './pack.ts';
import type { World } from './store.ts';

const town = (abandonedYear?: number) => ({ abandonedYear });
const world = (ending?: { name: string; text: string; year: number }) => ({
  export: {
    authored: ending && { ending },
    settlements: [town(), town(120), town(300)],
    figures: [
      { deathYear: 300, deathCause: 'WorldEnded' }, { deathYear: 300, deathCause: 'OldAge' },
      { deathCause: 'Unknown', fate: 'AtSea' }, { deathCause: 'Unknown', fate: 'Unknown' },
      { deathCause: 'Unknown', fate: 'Survived' },
    ],
  },
}) as unknown as World;

test('the last day counts its towns and its people, and an old ruin is not one of them', () => {
  const ended = world({ name: 'The Long Quiet', text: 'The bells stopped.', year: 300 });
  assert.deepEqual(tollOf(ended), { towns: 1, died: 1, atSea: 1, unknown: 1, survived: 1 });
  const [, ruin, last] = ended.export.settlements;
  assert.equal(stoodAtTheEnd(ended, ruin!), false);
  assert.equal(stoodAtTheEnd(ended, last!), true);
});

test('without an ending, a town lost in the last year is simply lost', () => {
  const going = world();
  assert.equal(tollOf(going), undefined);
  assert.equal(endedWithWorld(going, going.export.settlements[2]!), false);
});

test('an empty list of holy places is kept, since it says there are none', () => {
  assert.deepEqual(pruned({ gods: [], places: [], name: 'x' }), { places: [], name: 'x' });
});

test('a pack keeps its written faith and the name of its last day', async () => {
  const text = JSON.stringify({
    format: 1, ending: { name: 'The Long Quiet', text: 'The bells stopped.' },
    peoples: [{ id: 'a', name: 'Aans', faith: { only: true, gods: [{ name: 'Tobbin' }], places: [] } }],
  });
  const pack = await readPack([{ path: 'pack.json', text: async () => text }]);
  assert.equal(pack.ending, 'The Long Quiet');
  assert.deepEqual(pack.peoples[0]!.sheet.faith, { only: true, gods: [{ name: 'Tobbin' }], places: [] });
});

test('every word of the last day and of a written faith has French', () => {
  const french = JSON.parse(readFileSync(new URL('./i18n/lang/fr.json', import.meta.url), 'utf8')) as { common: Record<string, string> };
  for (const file of ['components/LastDay.tsx', 'views/PeopleForm.tsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const [, words] of source.matchAll(/\bt\('([^']+)'/g)) {
      if (!words!.startsWith('never:')) assert.ok(french.common[words!], `${file}: ${words}`);
    }
  }
});
