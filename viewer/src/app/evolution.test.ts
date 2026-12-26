import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveParams, evolutionURL, planetBody, planetFile, planetLayers, planetURL, startPlanetRun } from './evolution/planet.ts';
import { eraHref, linkedEra } from './router.ts';
import { translationsIn } from './i18n/translations.ts';

test('new planets use the selected Historia seed and the 1.2 billion year recipe', () => {
  for (const seed of [0, 199485411, 4294967295]) {
    const url = new URL(evolutionURL(seed), 'http://localhost');
    assert.equal(url.pathname, '/orogen/evolution.html');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      seed: String(seed),
      cont: '30',
      len: '1200',
      sim: '40000',
      terrain: '160000',
      end: 'none',
      historia: '1',
    });
  }
  assert.equal(evolutionURL(), '/orogen/evolution.html?historia=load');
  assert.equal(planetURL('one world.json.gz'), '/api/worlds/planet/one%20world.json.gz');
  assert.equal(planetURL('one world.json.gz', false), '/worlds/one%20world.orogen', 'a site without a server has the file itself');
  assert.equal(planetURL('world-s1-orogen.json.gz', false), '/worlds/world-s1.orogen');
});

test('a site may hold its planet whole or in parts', async (t) => {
  const site: Record<string, string> = { '/worlds/cut.orogen.1': 'PK', '/worlds/cut.orogen.2': '..end', '/worlds/whole.orogen': 'PK' };
  t.mock.method(globalThis, 'fetch', async (url: string) => new Response(site[url] ?? '', { status: url in site ? 200 : 404 }));
  const { signal } = new AbortController();
  const cut = await planetFile('cut-orogen.json.gz', signal, false);
  assert.equal(await cut.file.text(), 'PK..end');
  assert.equal(cut.href, undefined);
  assert.equal((await planetFile('whole-orogen.json.gz', signal, false)).href, '/worlds/whole.orogen');
  await assert.rejects(planetFile('none-orogen.json.gz', signal, false), /404/);
});

test('the Historia sampler receives four numerical planes followed by the whole original archive', async () => {
  const n = 1024 * 512;
  const terrain = {
    width: 1024,
    height: 512,
    heightM: new Int16Array(n + 1).subarray(1),
    temperatureC: new Float32Array(n),
    rainfallMm: new Float32Array(n),
    lake: new Uint8Array(n),
    ocean: new Uint8Array(n),
  };
  terrain.heightM[0] = -230;
  terrain.temperatureC[1] = -4.25;
  terrain.rainfallMm[2] = 987.5;
  terrain.lake[n - 1] = 1;
  const archive = new Blob([new Uint8Array([0, 250, 188, 23])]);
  const body = planetBody(terrain, archive);
  assert.equal(body.type, 'application/octet-stream');
  const bytes = new DataView(await body.arrayBuffer());
  assert.equal(bytes.getInt16(0, true), -230);
  assert.equal(bytes.getFloat32(n * 2 + 4, true), -4.25);
  assert.equal(bytes.getFloat32(n * 6 + 8, true), 987.5);
  assert.equal(bytes.getUint8(n * 11 - 1), 1);
  assert.deepEqual(await body.slice(11 * n).arrayBuffer(), await archive.arrayBuffer());
  assert.deepEqual(planetLayers(terrain), {});
  const ore = new Uint8Array(n).fill(7);
  const rich = planetBody({ ...terrain, ore }, archive);
  assert.equal(rich.size, body.size + n);
  assert.equal(new Uint8Array(await rich.slice(11 * n, 11 * n + 1).arrayBuffer())[0], 7);
  assert.deepEqual(await rich.slice(12 * n).arrayBuffer(), await archive.arrayBuffer());
  assert.deepEqual(planetLayers({ ...terrain, ore }), { ore: 'true' });
  const rivers = [[0, 0, 9, 65535, 65535, 10]];
  const wet = planetBody({ ...terrain, ore, rivers }, archive);
  const layers = planetLayers({ ...terrain, ore, rivers });
  const text = await wet.slice(12 * n, 12 * n + Number(layers.rivers)).text();
  assert.deepEqual(JSON.parse(text), { lines: rivers });
  assert.equal(wet.size, rich.size + text.length);
  assert.throws(() => planetBody({ ...terrain, ore: ore.subarray(1) }, archive));
  assert.throws(() => planetBody({ ...terrain, width: 512 }, archive));
  assert.throws(() => planetBody(terrain, new Blob()));
});

test('replacement requires an explicit decision and an unrelated busy run never prompts', async (t) => {
  const params = { seed: 42, civs: 5, size: 4096, years: 300, eastWestPeriodic: true };
  const signal = new AbortController().signal,
    body = new Blob(['test']);
  let conflict = 'exists';
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    paths.push(path);
    assert.equal(options.signal, signal);
    assert.equal(options.body, body);
    return path.includes('replace=true')
      ? Response.json({ id: 'created' })
      : Response.json({ code: conflict, error: 'busy' }, { status: 409 });
  });
  assert.equal(await startPlanetRun(params, body, signal, () => false), null);
  assert.equal(paths.length, 1);
  assert.equal((await startPlanetRun(params, body, signal, () => true))?.id, 'created');
  assert.equal(paths.length, 3);
  assert.equal(paths[2], paths[0] + '&replace=true');
  await startPlanetRun(params, body, signal, () => true, undefined, { ore: 'true' });
  assert.equal(paths[3], paths[0] + '&ore=true');
  conflict = 'busy';
  await assert.rejects(
    startPlanetRun(params, body, signal, () => assert.fail('unexpected overwrite')),
    /busy/,
  );
});

test('the evolution workflow has matching English and French labels', () => {
  const labels = (lang: string) => Object.keys(translationsIn(lang, 'evolution')).sort();
  assert.ok(labels('en').includes('layers'));
  assert.deepEqual(labels('en'), labels('fr'));
});

test('a saved planet can be simulated again with the settings in its name', () => {
  const settings = { seed: 7, years: 300, civs: 5, size: 4096, eastWestPeriodic: true };
  assert.deepEqual(archiveParams('world-s7-y300-c5-z4096-ewp-orogen.json.gz'), settings);
  assert.deepEqual(archiveParams('world-s7-y300-c5-z4096-ewp-p60000-orogen.json.gz'), settings);
  assert.equal(archiveParams('world-s7-y300-c5-z4096-orogen.json.gz')?.eastWestPeriodic, false);
  assert.equal(archiveParams('world-s7-y300-c5-z4096-ewp.json.gz'), undefined);
  assert.deepEqual(archiveParams('world-s7-y300-c5-z4096-ewp-ways-p60000-orogen.json.gz'), { ...settings, realWays: true });
  assert.deepEqual(archiveParams('world-s7-y300-c5-z4096-ewp-f401-orogen.json.gz'), { ...settings, features: ['land', 'ruins'] });
});

test('changing era keeps the year the map was opened on', () => {
  const opened = new URLSearchParams('year=120&episode=4');
  assert.equal(eraHref('planet', opened), '#/map?year=120&episode=4&era=planet');
  assert.equal(eraHref('history', new URLSearchParams('year=120&era=planet')), '#/map?year=120');
  assert.equal(eraHref('history', new URLSearchParams()), '#/map');
  assert.deepEqual(['birth', 'planet', 'prehistory', 'elsewhere', null].map(linkedEra),
    ['birth', 'planet', 'prehistory', 'history', 'history']);
});
