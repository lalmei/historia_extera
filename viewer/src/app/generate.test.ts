import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { continueRun, generatorSearch, paramsFromExport, paramsFromSearch, worldFileName } from './generate.ts';
import { normalizeExport } from './compat.ts';
import type { WorldExport } from './types.ts';
import { rerunSettings } from './rerun.mjs';
import { readWorldHeader } from '../../dev/world-generator.mjs';

function fixture(): WorldExport {
  return {
    schemaVersion: 62,
    meta: { seed: 42, yearsSimulated: 300, startYear: 1, generation: {
      version: 1, initialCivilizations: 3, terrainSource: '',
    } },
    world: { width: 4096, height: 4096, eastWestPeriodic: false },
  } as WorldExport;
}

test('renamed imports retain the recorded civilization count, ignoring misleading filenames', () => {
  const data = fixture();
  for (const name of ['renamed.json', 'world-s1-y2-c64-z8192.json', undefined]) {
    assert.deepEqual(paramsFromExport(data, name), {
      seed: 42, years: 300, civs: 3, size: 4096, eastWestPeriodic: false,
    });
  }
});

test('real ways are asked for, named and rerun only where a world has them', () => {
  const data = fixture();
  data.meta.generation!.realWays = true;
  const params = paramsFromExport(data)!;
  assert.equal(params.realWays, true);
  assert.equal(worldFileName(params), 'world-s42-y300-c3-z4096-ways.hxw');
  assert.deepEqual(paramsFromSearch(generatorSearch(params)), params);
  assert.ok(!('realWays' in paramsFromSearch('seed=1')!));

  const more = { ...params, features: ['land', 'ruins'] };
  assert.equal(worldFileName(more), 'world-s42-y300-c3-z4096-ways-f401.hxw');
  assert.deepEqual(paramsFromSearch(generatorSearch(more)), more);
  assert.deepEqual(paramsFromSearch('seed=1&with=ruins,dragons,land')!.features, ['land', 'ruins']);
});

test('filename-only bookmarks cannot silently substitute defaults', () => {
  const params = paramsFromSearch('from=world-s42-y300-c3-z4096.json')!;
  assert.ok(Number.isNaN(params.seed));
  assert.ok(Number.isNaN(params.civs));
});

test('old recipes, custom settings and external terrain cannot become default reruns', () => {
  for (const recipe of [undefined, { version: 2 },
    { version: 1, initialCivilizations: 3, terrainSource: 'raster:abc' },
    { version: 1, initialCivilizations: 3, terrainSource: '', unsupportedReason: 'Use original custom configuration.' },
  ]) {
    const data = fixture();
    data.meta.generation = recipe as any;
    assert.equal(paramsFromExport(data, 'world-s42-y300-c3-z4096.json'), null);
    assert.ok(rerunSettings(data.meta, data.world).reason);
  }
});

test('unsafe ulong seeds are rejected on loading and rerunning, never replaced by defaults', () => {
  for (const raw of ['9007199254740992', '9007199254740993', '18446744073709551615']) {
    const data = fixture();
    data.meta.seed = JSON.parse(raw);
    assert.throws(() => normalizeExport(data), /safe integer range/);
    assert.equal(paramsFromExport(data), null);
    assert.ok(Number.isNaN(paramsFromSearch(`seed=${raw}`)!.seed));
    assert.ok(Number.isNaN(paramsFromSearch(`from=world-s${raw}-y300-c3.json`)!.seed));
  }
  const data = fixture();
  data.meta.seed = Number.MAX_SAFE_INTEGER;
  assert.equal(paramsFromExport(data)!.seed, Number.MAX_SAFE_INTEGER);
});

test('catalog reads the same recipe for compact and pretty renamed files and refuses legacy guesses', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'historia-recipe-'));
  try {
    const file = path.join(folder, 'renamed.json');
    for (const spacing of [undefined, 2]) {
      const data = fixture();
      await writeFile(file, JSON.stringify(data, null, spacing));
      assert.deepEqual((await readWorldHeader(file)).rerun.params, paramsFromExport(data));
      delete data.meta.generation;
      await writeFile(file, JSON.stringify(data, null, spacing));
      assert.equal((await readWorldHeader(file)).rerun.params, null);
      data.meta.seed = Number.MAX_SAFE_INTEGER + 1;
      await writeFile(file, JSON.stringify(data, null, spacing));
      assert.match((await readWorldHeader(file)).rerun.reason!, /safe integer range/);
    }
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('catalog reads the header of a gzipped world without inflating the rest', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'historia-gzip-'));
  try {
    const data = fixture();
    // A long tail after the header, so the reader has to stop rather than run to the end.
    const text = JSON.stringify({ ...data, events: Array.from({ length: 50_000 }, (_, i) => i) });
    const file = path.join(folder, 'world-s42-y300-c3-z4096.json.gz');
    await writeFile(file, gzipSync(text));
    const header = await readWorldHeader(file);
    assert.equal(header.schemaVersion, 62);
    assert.deepEqual(header.rerun.params, paramsFromExport(data));
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('continuing a world asks once about each thing it would delete', async (t) => {
  const sent: any[] = [], asked: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push(body);
    const code = !body.replace ? 'exists' : !body.dropForms ? 'forms' : undefined;
    return Response.json(code ? { error: code, code } : { id: '1' }, { status: code ? 409 : 201 });
  });
  const choice = { years: 400, keep: false };
  assert.deepEqual(await continueRun('mine.json.gz', choice, (cost) => { asked.push(cost); return true; }), { id: '1' });
  assert.deepEqual(asked, ['exists', 'forms']);
  assert.equal(sent.length, 3);
  assert.equal(await continueRun('mine.json.gz', choice, (cost) => cost === 'exists'), null);
});
