import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { deflateRawSync } from 'node:zlib';
import { MAX_UPLOAD_BYTES, planetName, publishTerrain, stageTerrain } from '../../dev/orogen-terrain.mjs';

// A minimal fixture for the upload envelope. The native Orogen reader owns
// individual frame decoding and checksums. This server never unpacks a frame.
function archive() {
  const name = Buffer.from('manifest.json');
  const json = JSON.stringify({ format: 'orogen-evolution', settings: { seed: 42 }, history: { frames: 2 }, detail: { frame: 1 } });
  const packed = deflateRawSync(json);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50);
  head.writeUInt16LE(8, 8);
  head.writeUInt32LE(packed.length, 18);
  head.writeUInt16LE(name.length, 26);
  const tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50);
  tail.writeUInt16LE(6, 10);
  tail.writeUInt32LE(head.length + name.length + packed.length, 16);
  return Buffer.concat([head, name, packed, tail]);
}

const filename = 'world-s42-y12-c2-z4096-ewp-orogen.json.gz';
const post = '/runs/orogen?seed=42&years=12&size=4096&civs=2&eastWestPeriodic=true';
const headers = { 'content-type': 'application/octet-stream' };

test('only generated Orogen names can resolve a companion archive', () => {
  assert.equal(planetName(filename), 'world-s42-y12-c2-z4096-ewp.orogen');
  assert.equal(planetName(filename.replace('-ewp', '')), 'world-s42-y12-c2-z4096.orogen');
  for (const name of ['../' + filename, 'story.json', filename.replace('-orogen', ''), 'other-orogen.json.gz']) {
    assert.equal(planetName(name), null);
  }
});

test('failed history publication rolls back the planet beside the previous save', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'historia-pair-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const history = path.join(dir, filename);
  const planet = path.join(dir, planetName(filename)!);
  const staged = {
    dir, output: path.join(dir, 'missing.json.gz'), planet: path.join(dir, 'upload.orogen'),
    terrain: '', prehistory: undefined, cleanup: async () => {},
  };
  await writeFile(history, 'previous history');
  await writeFile(planet, 'previous planet');
  await writeFile(staged.planet, 'next planet');
  assert.throws(() => publishTerrain(staged, history, planet, true), /ENOENT/);
  assert.equal(await readFile(history, 'utf8'), 'previous history');
  assert.equal(await readFile(planet, 'utf8'), 'previous planet');
});

test('the optional layers are staged only when the address announces them', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'historia-stage-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const pixels = 1024 * 512;
  const planes = Buffer.alloc(pixels * 11);
  const ore = Buffer.alloc(pixels, 51);
  const stage = (parts: Buffer[], layers?: object) =>
    stageTerrain(Readable.from([Buffer.concat(parts)]) as any, dir, 4096, layers);
  const plain = await stage([planes, archive()]);
  const manifest = JSON.parse(await readFile(plain.terrain, 'utf8'));
  assert.deepEqual(Object.keys(manifest), ['worldSize', 'height', 'temperature', 'rainfall', 'water', 'eastWestPeriodic']);
  const rich = await stage([planes, ore, archive()], { ore: true });
  assert.deepEqual(JSON.parse(await readFile(rich.terrain, 'utf8')), { ...manifest, ore: { file: 'ore.pgm' } });
  assert.equal((await readFile(path.join(rich.dir, 'ore.pgm'))).readUInt16BE(18), 13107);
  assert.deepEqual(await readFile(path.join(rich.dir, 'height.pgm')), await readFile(path.join(plain.dir, 'height.pgm')));
  assert.deepEqual(await readFile(rich.planet), archive());
  const lines = { lines: [[0, 1, 2, 3, 4, 5]] };
  const text = Buffer.from(JSON.stringify(lines));
  const wet = await stage([planes, text, archive()], { rivers: text.length });
  assert.equal(JSON.parse(await readFile(wet.terrain, 'utf8')).rivers, 'rivers.json');
  assert.deepEqual(JSON.parse(await readFile(path.join(wet.dir, 'rivers.json'), 'utf8')), lines);
  await wet.cleanup();
  for (const bad of ['{"lines":[[0,1,2,3,4]]}', '{"lines":[[0,1,2,3,4,65536]]}', '{"lines":[["a",1,2,3,4,5]]}', '{}']) {
    await assert.rejects(stage([planes, Buffer.from(bad), archive()], { rivers: bad.length }), /rivers/);
  }
  await assert.rejects(stage([planes, archive()], { rivers: -1 }));
  await assert.rejects(stage([planes, archive()], { rivers: 1e9 }));
  await assert.rejects(stage([planes, archive()], { ore: true }));
  await assert.rejects(stage([planes, ore, archive()]));
  await Promise.all([plain.cleanup(), rich.cleanup()]);
  assert.deepEqual(await readdir(dir), []);
});

test('Orogen uploads stage a matched terrain and only replace a save on success',
  { skip: process.platform === 'win32' }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'historia-orogen-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cli = path.join(dir, 'fixture.mjs');
  const worldDir = path.join(dir, 'worlds');
  const trashDir = path.join(dir, 'trash');
  await writeFile(cli, `#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
const arg = name => process.argv[process.argv.indexOf(name) + 1];
const terrain = arg('--terrain');
const manifest = JSON.parse(readFileSync(terrain));
const census = process.argv.includes('--prehistory') && JSON.parse(readFileSync(arg('--prehistory')));
if (census && process.argv.includes('--civs')) process.exit(2);
const first = name => readFileSync(path.join(path.dirname(terrain), manifest[name].file)).readUInt16BE(18);
const samples = ['height','temperature','rainfall','water'].map(first);
const world = { schemaVersion: 69, meta: {seed:42, generation:{version:1,terrainSource:'raster:abc'}},
  world:{width:manifest.worldSize, samples}, census };
writeFileSync(arg('--out'), gzipSync(JSON.stringify(world)));
if (samples[0] === 0) process.exit(1);
if (samples[0] === 65535) setTimeout(() => {}, 5000);
`, { mode: 0o755 });

  // Load the same middleware that the macOS runtime runs, isolated from user saves.
  const before = { ...process.env };
  Object.assign(process.env, { HISTORIA_CLI: cli, HISTORIA_WORLD_DIR: worldDir, HISTORIA_TRASH_DIR: trashDir });
  const { worldGenerator } = await import('../../dev/world-generator.mjs');
  for (const key of ['HISTORIA_CLI', 'HISTORIA_WORLD_DIR', 'HISTORIA_TRASH_DIR']) {
    if (before[key] === undefined) delete process.env[key];
    else process.env[key] = before[key];
  }
  const server = createServer();
  const setup = worldGenerator().hooks!['astro:config:setup']!;
  await setup({
    command: 'dev', injectRoute() {},
    updateConfig(config: any) {
      config.vite.plugins?.[0].configureServer({
        httpServer: server, config: { root: path.join(dir, 'viewer') },
        middlewares: { use(handler: RequestListener) { server.on('request', handler); } },
      });
    },
  } as any);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/worlds';
  const send = (body: Blob, query = '') => fetch(url + post + query, { method: 'POST', headers, body });
  const done = async (r: Response) => {
    assert.equal(r.status, 201);
    let run = await r.json();
    for (let i = 0; run.status === 'running' && i < 750; i++) {
      await delay(20);
      run = await (await fetch(url + '/runs/' + run.id)).json();
    }
    return run;
  };

  const oversized = request(url + post, {
    method: 'POST', headers: { ...headers, 'content-length': MAX_UPLOAD_BYTES + 1 },
  });
  oversized.end();
  const [response] = await once(oversized, 'response');
  assert.equal(response.statusCode, 413);
  response.resume();
  assert.equal((await send(new Blob(['short']))).status, 400);
  const pending = request(url + post, { method: 'POST', headers, agent: false });
  pending.on('error', () => {}); // client below deliberately hangs up
  pending.write('partial');
  const staging = async () => (await readdir(worldDir)).some(name => name.startsWith('.terrain-'));
  for (let i = 0; i < 500 && !(await staging()); i++) await delay(10);
  assert.equal(await staging(), true);
  assert.equal((await send(new Blob())).status, 409);
  pending.destroy();
  for (let i = 0; i < 500 && await staging(); i++) await delay(10);
  assert.equal(await staging(), false);
  const pixels = 1024 * 512;
  const data = new Uint8Array(pixels * 11);
  const view = new DataView(data.buffer);
  view.setFloat32(pixels * 2, NaN, true);
  data[10 * pixels] = 1;
  const planet = archive();
  const packet = () => new Blob([data, planet]);
  assert.equal((await send(packet())).status, 400);
  view.setFloat32(pixels * 2, -10, true);
  view.setFloat32(pixels * 6, 500, true);
  assert.equal((await send(new Blob([data, planet.subarray(0, -1)]))).status, 400);
  assert.deepEqual(await readdir(worldDir), []);

  const run = await done(await send(packet()));
  assert.equal(run.status, 'done', run.error);
  assert.equal(run.params.orogen, true);
  assert.equal(run.world, 'worlds/' + filename);
  const world = await (await fetch(new URL('/' + run.world, url))).json();
  assert.equal(world.world.width, 4096);
  assert.deepEqual(world.world.samples, [32768, 32768, 16384, 65535]);
  const catalog = (await (await fetch(url)).json()).worlds;
  assert.equal(catalog.length, 1);
  assert.equal(catalog[0].orogen, true);
  assert.equal(catalog[0].params, null);
  const get = () => fetch(url + '/planet/' + filename);
  assert.deepEqual(Buffer.from(await (await get()).arrayBuffer()), planet);
  assert.equal((await fetch(url + '/planet/..%2F' + filename)).status, 400);

  const census = {version: 1, seed: 42, eastWestPeriodic: true, year: 8000, communities: [{culture: 0}, {culture: 2}]};
  const extra = new Blob([JSON.stringify(census)]);
  const query = '&prehistoryBytes=' + extra.size + '&prehistoryYear=8000';
  const body = new Blob([extra, packet()]);
  assert.equal((await send(body, query.replace('8000', '9000'))).status, 400);
  assert.equal((await send(body, query.replace(String(extra.size), '999999999'))).status, 400);
  const inherited = await done(await send(body, query));
  assert.equal(inherited.status, 'done', inherited.error);
  const paired = filename.replace('-orogen', '-p8000-orogen');
  assert.equal(inherited.world, 'worlds/' + paired);
  assert.deepEqual((await (await fetch(new URL('/' + inherited.world, url))).json()).census, census);
  assert.deepEqual(Buffer.from(await (await fetch(url + '/planet/' + paired)).arrayBuffer()), planet);
  assert.equal((await send(body, query)).status, 409);
  assert.equal((await fetch(url + '/files/' + paired + '?permanent=true', { method: 'DELETE' })).status, 200);

  const previous = await readFile(path.join(worldDir, filename));
  assert.equal((await send(new Blob())).status, 409);
  view.setInt16(0, -12000, true);
  assert.equal((await done(await send(packet(), '&replace=true'))).status, 'failed');
  view.setInt16(0, 12000, true);
  const longRun = await (await send(packet(), '&replace=true')).json();
  const cancel = await fetch(url + '/runs/' + longRun.id, { method: 'DELETE' });
  assert.equal((await cancel.json()).status, 'cancelled');
  for (let i = 0; i < 500 && await staging(); i++) await delay(10);
  assert.equal(await staging(), false);
  assert.deepEqual(await readFile(path.join(worldDir, filename)), previous);
  assert.deepEqual(Buffer.from(await (await get()).arrayBuffer()), planet);

  const remove = (suffix = '') => fetch(url + '/files/' + filename + suffix, { method: 'DELETE' });
  const recovery = await (await remove()).json();
  assert.deepEqual(await readFile(recovery.recoveryPath.replace('.json.gz', '.orogen')), planet);
  assert.equal((await get()).status, 404);
  view.setInt16(0, 0, true);
  assert.equal((await done(await send(packet()))).status, 'done');
  assert.equal((await remove('?permanent=true')).status, 200);
  for (let i = 0; i < 500 && await staging(); i++) await delay(10);
  assert.deepEqual(await readdir(worldDir), []);
});
