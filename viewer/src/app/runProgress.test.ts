import assert from 'node:assert/strict';
import test from 'node:test';
import { readProgress, remaining } from '../../dev/world-generator.mjs';
import { DEFAULT_PARAMS, type Run } from './generate.ts';
import english from './i18n/lang/en.json' with { type: 'json' };
import french from './i18n/lang/fr.json' with { type: 'json' };
import { historyFraction, landTerrain, populationCurve, stageOf, startedOver, timeLeft, townMarkers } from './runProgress.ts';
import { realmColour } from './store.ts';

const params = DEFAULT_PARAMS;
const serverRun = () => ({ log: [], samples: [], headlines: [], pace: [], phase: 'starting', params }) as any;
const year = (n: number, more = {}) =>
  `progress ${JSON.stringify({ phase: 'history', year: n, end: 5000, realms: 1, settlements: 1, population: n * 10, wars: 0, events: n, ...more })}`;

test('what is kept of a run does not grow with the history', () => {
  const run = serverRun();
  for (let n = 1; n <= 5000; n++) readProgress(run, year(n, { headline: { text: `news of ${n}` } }), n);
  assert.ok(run.samples.length <= 160 && run.samples.length >= 80, String(run.samples.length));
  assert.deepEqual(run.samples[0], [1, 10]);
  assert.deepEqual(run.samples.at(-1), [5000, 50000]);
  for (let i = 1; i < run.samples.length; i++) assert.ok(run.samples[i][0] > run.samples[i - 1][0]);
  assert.equal(run.headlines.length, 6);
  assert.equal(run.headlines.at(-1).text, 'news of 5000');
});

test('ordinary output is not mistaken for progress', () => {
  const run = serverRun();
  for (const line of ['progress 3/300', 'progress {broken', 'wrote world.json']) {
    assert.equal(readProgress(run, line), false);
  }
  assert.equal(run.phase, 'starting');
});

test('the time left follows the recent pace', () => {
  const run = serverRun();
  readProgress(run, year(1), 0);
  assert.equal(remaining(run), undefined);
  // Quick at first, then ten years a second.
  readProgress(run, year(3990), 1000);
  for (let s = 0; s <= 10; s++) readProgress(run, year(4000 + s * 10), 2000 + s * 1000);
  assert.ok(Math.abs(remaining(run)! - 90_000) < 2000, String(remaining(run)));

  assert.equal(timeLeft(undefined), null);
  assert.deepEqual(timeLeft(4000), { unit: 'moments' });
  assert.deepEqual(timeLeft(31_000), { unit: 'seconds', count: 40 });
  assert.deepEqual(timeLeft(150_000), { unit: 'minutes', count: 3 });
});

test('a continued run measures itself from where it began', () => {
  const run = { params, year: 1050, endYear: 1100, fromYear: 1000 };
  assert.equal(historyFraction(run), 0.5);
  assert.equal(historyFraction({ params }), 0);
  const continues = { name: 'a.json.gz', years: 1000 };
  assert.equal(startedOver({ continues, fromYear: 1000, phase: 'history' }), false);
  assert.equal(startedOver({ continues, fromYear: 0, phase: 'history' }), true);
});

test('every phase the engine reports has a stage', () => {
  const stage = (phase: Run['phase'], status: Run['status'] = 'running') => stageOf({ phase, status });
  assert.deepEqual(
    (['starting', 'terrain', 'restoring', 'history', 'saving', 'saved'] as const).map((phase) => stage(phase)),
    ['prepare', 'prepare', 'prepare', 'history', 'save', 'save'],
  );
  assert.equal(stage('saved', 'done'), 'open');
});

test('the population curve leaves room for the years to come', () => {
  assert.equal(populationCurve([[1, 5]], 0, 100, 200, 50), null);
  const curve = populationCurve([[0, 0], [50, 80]], 0, 100, 200, 50)!;
  assert.equal(curve.points.at(-1)!.x, 100);
  assert.equal(curve.peak, 80);
  assert.ok(curve.points.every(({ y }) => y >= 0 && y <= 50));
});

test('the progress screens are written in both languages', () => {
  const flat = (value: unknown, at = ''): Record<string, string> =>
    typeof value === 'string'
      ? { [at]: value }
      : Object.assign({}, ...Object.entries(value as object).map(([key, inner]) => flat(inner, `${at}.${key}`)));
  const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const pick of [(file: any) => file.runProgress, (file: any) => file.generator.continue]) {
    const [en, fr] = [english, french].map((file) => flat(pick(file)));
    assert.ok(Object.keys(en).length > 5);
    assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
    for (const key of Object.keys(en)) assert.deepEqual(slots(fr[key]), slots(en[key]), key);
  }
});

test('the land is kept apart from the reports, and does not count as a phase', () => {
  const run = serverRun();
  const land = { resolution: 2, minHeight: -100, maxHeight: 155, height: btoa('\x00\x64\xff\x64'), biome: btoa('\x00\x06\x0c\x01') };
  assert.equal(readProgress(run, `progress ${JSON.stringify({ phase: 'land', ...land })}`), true);
  assert.equal(run.phase, 'starting');
  assert.deepEqual(run.land, land);

  const ground = landTerrain(run.land);
  assert.deepEqual([ground.width, ground.height], [4, 2]);
  assert.deepEqual([...ground.heightM], [-100, -100, 0, 0, 155, 155, 0, 0]);
  assert.deepEqual([...ground.ocean], [1, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...ground.lake], [0, 0, 0, 0, 0, 0, 1, 1]);
});

test('a town keeps the colour its realm has in the reader, and grows with its people', () => {
  const run = serverRun();
  readProgress(run, year(4, { towns: [[0.25, 0.5, 100, 2, 1], [0.5, 0.5, 6400, 0, 0]] }));
  const [seat, city] = townMarkers(run.towns);
  assert.equal(seat.color, realmColour(2));
  assert.deepEqual([seat.x, seat.y, seat.ring, city.ring], [0.25, 0.5, true, false]);
  assert.ok(city.radius! > seat.radius!);
});
