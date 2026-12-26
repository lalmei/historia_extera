import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ownArguments, readOwnData, settle } from '../../dev/own-data.mjs';
import { readAttempt } from '../../dev/world-generator.mjs';
import { DEFAULT_PARAMS } from './generate.ts';
import { faultMessage } from './i18n/french.ts';
import { translateIn } from './i18n/translations.ts';
import { estimate } from './newWorld/estimate.ts';
import { CATEGORIES, REAL_WAYS, changesHistory, choose, chosenBy, modeOf } from './newWorld/options.ts';
import { NO_DATA, contradictions, requestOf, settleChoice, type Findings } from './newWorld/ownData.ts';
import { presetFile, readPresetFile, readPresets, withPreset, writePresets, type Preset } from './newWorld/presets.ts';
import { FEATURES } from './rerun.mjs';

test('every feature is offered once, and says what it does in both languages', () => {
  const offered = CATEGORIES.flatMap(([, names]) => [...names] as string[]);
  assert.deepEqual([...offered].sort(), [...FEATURES, REAL_WAYS].sort());
  for (const language of ['en', 'fr'] as const) {
    for (const name of offered) {
      for (const part of ['label', 'description', 'example', 'where']) {
        const key = `features.${name}.${part}`;
        assert.notEqual(translateIn(language, 'generator', key), key, `${language} ${key}`);
      }
    }
  }
});

test('the ready-made choices do what they promise', () => {
  assert.ok(chosenBy('rich').features.every((name) => !changesHistory(name)));
  for (const mode of ['simple', 'rich', 'full'] as const) {
    const chosen = chosenBy(mode);
    assert.equal(modeOf(chosen), mode);
    assert.ok(!chosen.features.includes('free-legends') && !chosen.features.includes('free-peoples'));
  }
  assert.equal(modeOf(choose(chosenBy('rich'), ['mines'], true)), undefined);
});

test('an option that adds to another brings it along and goes with it', () => {
  const on = choose(chosenBy('simple'), ['plots'], true);
  assert.deepEqual(on.features, ['secrets', 'plots']);
  assert.deepEqual(choose(on, ['secrets'], false).features, []);
  assert.equal(choose(on, [REAL_WAYS], true).realWays, true);
});

const found: Findings = {
  folder: '/w', cut: false,
  packs: [{ path: '/w/a', name: 'A', origins: true }, { path: '/w/b', name: 'B', error: 'the pack: unknown key \'x\'' }],
  terrains: [{ path: '/w/t.json', name: 't', size: 4096 }, { path: '/w/u.json', name: 'u', size: 8192 }],
  planets: [{ path: '/w/p.orogen', name: 'p', bytes: 1 }],
};

test('a new folder gives what there is no doubt about, a known one only what it gave before', () => {
  const fresh = settleChoice(NO_DATA, found, false);
  assert.equal(fresh.peoples, '/w/a');
  assert.equal(fresh.terrain, undefined);
  assert.equal(fresh.planet, undefined);
  const known = settleChoice({ ...NO_DATA, terrain: '/w/u.json', planet: '/gone', earlyCenturies: true }, found, true);
  assert.deepEqual([known.peoples, known.terrain, known.planet, known.earlyCenturies], [undefined, '/w/u.json', undefined, false]);
  assert.equal(requestOf(NO_DATA), undefined);
  assert.deepEqual(requestOf({ ...fresh, tries: 5, astraSeed: '-12' }), { peoples: '/w/a', tries: 5, astraSeed: -12 });
});

test('settings come back from their file without the folders of who wrote it', () => {
  const preset: Preset = {
    name: 'Great world', evolve: true, data: { ...NO_DATA, folder: 'C:\\private', astraSeed: '77' },
    params: { ...DEFAULT_PARAMS, realWays: true, features: ['land', 'legends'] },
  };
  const file = presetFile(preset);
  assert.ok(!file.includes('private') && !file.includes('77'));
  assert.deepEqual(readPresetFile(file), { ...preset, data: NO_DATA });
  assert.equal(readPresetFile('{"name":"x"}'), null);
  assert.equal(readPresetFile(file.replace('"years": 300', '"years": 900000')), null);

  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  writePresets(withPreset([preset], { ...preset, evolve: false }), store);
  assert.deepEqual(readPresets(store), [{ ...preset, evolve: false }]);
});

test('an estimate grows with the world and learns from this computer', () => {
  const shape = { years: 300, civs: 8, size: 4096 };
  const first = estimate(shape);
  assert.ok(estimate({ ...shape, years: 900 }).seconds > first.seconds);
  assert.ok(estimate({ ...shape, civs: 24, size: 8192 }).megabytes > first.megabytes);
  const slow = estimate(shape, [{ ...shape, seconds: first.seconds * 3, megabytes: first.megabytes }]);
  assert.ok(Math.abs(slow.seconds - 3 * first.seconds) < 1e-6);
  assert.equal(slow.worlds, 1);
});

test('a request for the reader’s own files is held to what the engine takes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'historia-own-'));
  try {
    const terrain = path.join(dir, 't.json'), planet = path.join(dir, 'p.orogen');
    await writeFile(planet, 'x');
    assert.equal(readOwnData(undefined), undefined);
    assert.equal(readOwnData({}), undefined);
    for (const [bad, why] of [
      [{ peoples: 'relative' }, /full path/], [{ planet }, /needs the terrain/], [{ earlyCenturies: true }, /peoples of your own/],
      [{ peoples: dir, tries: 5000 }, /tries/], [{ astraSeed: 1.5 }, /sky seed/], [{ terrain, planet: terrain }, /\.orogen/],
    ] as const) assert.throws(() => readOwnData(bad), why);

    const data = readOwnData({ peoples: dir, terrain, planet, tries: 5, astraSeed: 7 })!;
    assert.deepEqual(ownArguments(data), ['--peoples', dir, '--terrain', terrain, '--tries', '5', '--astra-seed', '7']);
    const inspect = async (target: string) => (target === dir
      ? { packs: [{ path: dir, name: 'A', digest: 'aa', realms: 3 }], terrains: [], planets: [] }
      : { packs: [], terrains: [{ path: terrain, name: 't', digest: 'bb', size: 12288, eastWestPeriodic: true }], planets: [] });
    const settled = await settle({ seed: 1, years: 10, civs: 1, size: 8192, eastWestPeriodic: false }, data, inspect);
    assert.deepEqual([settled.civs, settled.size, settled.eastWestPeriodic, settled.orogen], [3, 12288, true, true]);
    assert.match(settled.ownData.digest, /^[0-9a-f]{8}$/);
    assert.ok(!JSON.stringify(settled).includes(path.basename(dir)), 'the page is never told a path back');
    await assert.rejects(settle(settled, data, async () => ({ packs: [{ path: dir, name: 'A', error: 'broken' }], terrains: [], planets: [] })), /broken/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the next seed starts the story on the page again', () => {
  const run: any = { samples: [[1, 2]], headlines: [{}], pace: [{}], year: 40, phase: 'history' };
  assert.equal(readAttempt(run, 'Raising terrain'), false);
  assert.equal(readAttempt(run, 'Trying seed 43 (2 of 5)'), true);
  assert.deepEqual([run.seed, run.attempt, run.samples, run.year], [43, { at: 2, of: 5 }, [], undefined]);
});

test('faults and contradictions are told in French', () => {
  assert.equal(faultMessage('fr', "the pack: unknown key 'nom'"), 'pack.json : « nom » n’est pas un champ connu. Vérifiez l’orthographe');
  assert.equal(faultMessage('fr', "history/a.json, fact 'f1': contradicts fact 'f2'"), 'Histoire de « a », fait « f1 » : contredit le fait « f2 »');
  assert.match(faultMessage('fr', "people 'a', faith.gods: something new"), /^Peuple « a », champ « faith\.gods », le moteur répond en anglais : something new$/);
  assert.equal(faultMessage('en', 'the pack: x'), 'The pack: x');
  assert.deepEqual(contradictions(['x', 'contradicted: a, war-1: it did not happen', 'contradicted: a, war-1: it did not happen']),
    [{ people: 'a', fact: 'war-1', why: 'it did not happen' }]);
});
