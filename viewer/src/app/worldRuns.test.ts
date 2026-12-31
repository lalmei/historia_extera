import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync, gzipSync } from 'node:zlib';

/**
 * Stands in for the CLI: says what `--controlled` says, and writes a world and its state. It
 * carries a world on only when the state is beside it, and runs 900-year histories until stopped.
 */
const CLI = `#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
const arg = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const say = line => console.log('progress ' + JSON.stringify(line));
const beside = file => file.replace(/\\.(hxw|json(\\.gz)?)$/, '.state.gz');
const source = arg('--continue');
const end = Number(arg('--years'));
const resumed = Boolean(source) && existsSync(beside(source));
const before = source ? JSON.parse(gunzipSync(readFileSync(source))).world.yearsSimulated : 0;
const from = resumed ? before : 0;
const save = years => {
  say({ phase: 'saving', bytes: 10 });
  writeFileSync(arg('--out'), gzipSync(JSON.stringify({ schemaVersion: 70, meta: { seed: 7 }, world: { yearsSimulated: years }, from })));
  writeFileSync(beside(arg('--out')), 'state of ' + years);
  say({ phase: 'saved', years, resumed });
  process.exit(0);
};
say({ phase: source ? 'restoring' : 'terrain' });
say({ phase: 'history', year: from, end, realms: 2, settlements: 3, wars: 0, events: 9, population: 500 });
if (end === 13) { console.error('error: an unlucky world'); process.exit(1); }
if (end !== 900) save(end);
process.stdin.on('data', text => { if (String(text) === 'stop\\n') save(from + 40); });
`;

let dir: string;
let worldDir: string;
let url: string;
let close: () => void;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'historia-runs-'));
  worldDir = path.join(dir, 'worlds');
  const cli = path.join(dir, 'fixture.mjs');
  await writeFile(cli, CLI, { mode: 0o755 });
  // Read once, when the module loads. This file has a process to itself.
  Object.assign(process.env, {
    HISTORIA_CLI: cli,
    HISTORIA_WORLD_DIR: worldDir,
    HISTORIA_TRASH_DIR: path.join(dir, 'trash'),
  });
  const { worldGenerator } = await import('../../dev/world-generator.mjs');
  const server = createServer();
  await worldGenerator().hooks!['astro:config:setup']!({
    command: 'dev',
    injectRoute() {},
    updateConfig(config: any) {
      config.vite.plugins?.[0].configureServer({
        httpServer: server,
        config: { root: path.join(dir, 'viewer') },
        middlewares: { use(handler: RequestListener) { server.on('request', handler); } },
      });
    },
  } as any);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/worlds`;
  close = () => {
    server.closeAllConnections();
    server.close();
  };
});

after(async () => {
  close();
  await rm(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  for (const name of await readdir(worldDir).catch(() => [])) {
    await rm(path.join(worldDir, name), { recursive: true, force: true });
  }
});

const windows = { skip: process.platform === 'win32' };
const files = async () => (await readdir(worldDir)).sort();
const post = (body: object) => fetch(`${url}/runs`, { method: 'POST', body: JSON.stringify(body) });

async function until(response: Response, ready = (run: any) => run.status !== 'running') {
  let run = await response.json();
  assert.equal(response.status, 201, run.error);
  for (let i = 0; !ready(run) && i < 500; i++) {
    await delay(20);
    run = await (await fetch(`${url}/runs/${run.id}`)).json();
  }
  assert.ok(ready(run), 'the run never got there');
  return run;
}

async function settled(count: number) {
  for (let i = 0; (await readdir(worldDir)).length !== count && i < 200; i++) await delay(20);
  return files();
}

async function save(name: string, years: number, state = true) {
  await writeFile(path.join(worldDir, name), gzipSync(JSON.stringify({ schemaVersion: 70, meta: { seed: 7 }, world: { yearsSimulated: years } })));
  if (state) await writeFile(path.join(worldDir, name.replace(/\.(hxw|json\.gz)$/, '.state.gz')), `state of ${years}`);
}

const contents = async (name: string) =>
  JSON.parse(gunzipSync(await readFile(path.join(worldDir, name))).toString('utf8'));

const world = (years: number) => `world-s7-y${years}-c2-z4096.json.gz`;
/** What is made from nothing is compact, and what is continued keeps its form. */
const made = (years: number) => `world-s7-y${years}-c2-z4096.hxw`;
const state = (years: number) => `world-s7-y${years}-c2-z4096.state.gz`;

test('a new world arrives whole, with the state that lets it go on', windows, async () => {
  const run = await until(await post({ seed: 7, years: 300, civs: 2, size: 4096 }));
  assert.equal(run.world, `worlds/${made(300)}`);
  assert.deepEqual(run.census, { realms: 2, settlements: 3, population: 500, wars: 0, events: 9 });
  assert.deepEqual(run.log, []);
  assert.deepEqual(await settled(2), [made(300), state(300)]);
  const { worlds } = await (await fetch(url)).json();
  assert.equal(worlds.length, 1);
  assert.equal(worlds[0].resumable, true);
});

test('a continued world takes the place of the shorter one', windows, async () => {
  await save(world(300), 300);
  const run = await until(await post({ continue: world(300), years: 400 }));
  assert.equal(run.fromYear, 300);
  assert.equal(run.world, `worlds/${world(400)}`);
  assert.deepEqual(await settled(2), [world(400), state(400)]);
  assert.equal((await contents(world(400))).from, 300);
});

test('the shorter world stays when asked for, and when the history had to be told again', windows, async () => {
  await save(world(300), 300);
  await until(await post({ continue: world(300), years: 400, keep: true }));
  assert.deepEqual(await settled(4), [world(300), state(300), world(400), state(400)]);

  await rm(path.join(worldDir, state(300)));
  await until(await post({ continue: world(300), years: 500 }));
  assert.deepEqual(await settled(5), [world(300), world(400), state(400), world(500), state(500)]);
  assert.equal((await contents(world(500))).from, 0);
});

test('a world with a name of its own keeps it as it grows', windows, async () => {
  await save('home.json.gz', 300);
  await until(await post({ continue: 'home.json.gz', years: 400 }));
  assert.deepEqual(await settled(2), ['home.json.gz', 'home.state.gz']);
  assert.equal((await contents('home.json.gz')).world.yearsSimulated, 400);

  await until(await post({ continue: 'home.json.gz', years: 450, keep: true }));
  assert.deepEqual(await settled(4), ['home-y450.json.gz', 'home-y450.state.gz', 'home.json.gz', 'home.state.gz']);
});

test('a planet follows its history', windows, async () => {
  const orogen = (years: number) => `world-s7-y${years}-c2-z4096-orogen`;
  const planet = (years: number) => `world-s7-y${years}-c2-z4096.orogen`;
  await save(`${orogen(300)}.json.gz`, 300);
  await writeFile(path.join(worldDir, planet(300)), 'planet');
  await until(await post({ continue: `${orogen(300)}.json.gz`, years: 400 }));
  assert.deepEqual(await settled(3), [`${orogen(400)}.json.gz`, `${orogen(400)}.state.gz`, planet(400)].sort());
  assert.equal(await readFile(path.join(worldDir, planet(400)), 'utf8'), 'planet');
});

test('a continued world leaves its other form whole', windows, async () => {
  const orogen = (years: number) => `world-s7-y${years}-c2-z4096-orogen`;
  const planet = (years: number) => `world-s7-y${years}-c2-z4096.orogen`;
  await save(`${orogen(300)}.json.gz`, 300);
  await save(`${orogen(300)}.hxw`, 300);
  await writeFile(path.join(worldDir, planet(300)), 'planet');
  await until(await post({ continue: `${orogen(300)}.json.gz`, years: 400 }));
  assert.deepEqual(await settled(6), [
    `${orogen(300)}.hxw`, `${orogen(300)}.state.gz`, planet(300),
    `${orogen(400)}.json.gz`, `${orogen(400)}.state.gz`, planet(400),
  ].sort());
});

test('a world asks before it is continued over its other form', windows, async () => {
  await save('mine.json.gz', 300);
  await save('mine.hxw', 300);
  const refused = await post({ continue: 'mine.json.gz', years: 400, replace: true });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).code, 'forms');
  assert.deepEqual(await files(), ['mine.hxw', 'mine.json.gz', 'mine.state.gz']);
  await until(await post({ continue: 'mine.json.gz', years: 400, dropForms: true }));
  assert.deepEqual(await settled(2), ['mine.json.gz', 'mine.state.gz']);
  assert.equal((await contents('mine.json.gz')).from, 300);
});

test('no other world is overwritten without being asked about', windows, async () => {
  await save(world(300), 300);
  await save(world(400), 400);
  const refused = await post({ continue: world(300), years: 400 });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).code, 'exists');
  await until(await post({ continue: world(300), years: 400, replace: true }));
  assert.deepEqual(await settled(2), [world(400), state(400)]);
  assert.equal((await contents(world(400))).from, 300);
});

test('a run can be stopped and kept, at the length it reached', windows, async () => {
  const simulating = (run: any) => run.phase === 'history';
  const fresh = await until(await post({ seed: 7, years: 900, civs: 2, size: 4096 }), simulating);
  const stopping = await (await fetch(`${url}/runs/${fresh.id}/finish`, { method: 'POST' })).json();
  assert.equal(stopping.stopping, true);
  assert.deepEqual(await settled(2), [made(40), state(40)]);

  // Stopped at a length another world already has: that world is left as it was.
  await save(world(300), 300);
  await save(world(340), 340);
  const longer = await until(await post({ continue: world(300), years: 900 }), simulating);
  await fetch(`${url}/runs/${longer.id}/finish`, { method: 'POST' });
  const done = await until(new Response(JSON.stringify(longer), { status: 201 }));
  assert.equal(done.world, `worlds/${world(900)}`);
  assert.equal((await contents(world(340))).from, undefined);
  assert.equal((await contents(world(900))).world.yearsSimulated, 340);
});

test('discarding or failing leaves the worlds as they were', windows, async () => {
  await save(world(300), 300);
  const run = await until(await post({ continue: world(300), years: 900 }), (r) => r.phase === 'history');
  assert.equal((await (await fetch(`${url}/runs`)).json()).running.id, run.id);
  await fetch(`${url}/runs/${run.id}`, { method: 'DELETE' });
  assert.equal((await (await fetch(`${url}/runs`)).json()).running, null);
  assert.deepEqual(await settled(2), [world(300), state(300)]);

  const failed = await until(await post({ seed: 7, years: 13, civs: 2, size: 4096 }));
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'an unlucky world');
  assert.deepEqual(await settled(2), [world(300), state(300)]);
});

test('a history cannot be continued to where it already is, or from nothing', windows, async () => {
  await save(world(300), 300);
  assert.equal((await post({ continue: world(300), years: 300 })).status, 400);
  assert.equal((await post({ continue: 'gone.json.gz', years: 300 })).status, 404);
  assert.equal((await post({ continue: '../secret.json.gz', years: 300 })).status, 400);
});

test('a deleted world takes its state with it', windows, async () => {
  await save(world(300), 300);
  await fetch(`${url}/files/${world(300)}?permanent=true`, { method: 'DELETE' });
  assert.deepEqual(await files(), []);

  await save(world(300), 300);
  const { recoveryPath } = await (await fetch(`${url}/files/${world(300)}`, { method: 'DELETE' })).json();
  assert.deepEqual(await files(), []);
  const trashed = path.join(dir, 'trash', recoveryPath.split('/').pop().replace('.json.gz', '.state.gz'));
  assert.equal(await readFile(trashed, 'utf8'), 'state of 300');
});

test('the planet and the state stay for as long as the world has another form', windows, async () => {
  const stem = 'world-s7-y300-c2-z4096';
  for (const suffix of ['?permanent=true', '']) {
    await save(`${stem}-orogen.json.gz`, 300);
    await save(`${stem}-orogen.hxw`, 300);
    await writeFile(path.join(worldDir, `${stem}.orogen`), 'planet');
    const remove = (extension: string) => fetch(`${url}/files/${stem}-orogen${extension}${suffix}`, { method: 'DELETE' });

    assert.equal((await remove('.json.gz')).status, 200);
    assert.deepEqual(await files(), [`${stem}-orogen.hxw`, `${stem}-orogen.state.gz`, `${stem}.orogen`]);
    assert.equal(await (await fetch(`${url}/planet/${stem}-orogen.hxw`)).text(), 'planet');

    assert.equal((await remove('.hxw')).status, 200);
    assert.deepEqual(await files(), []);
  }
});

test('a gzipped world says how much JSON it holds', windows, async () => {
  await save(world(300), 300);
  const response = await fetch(url.replace('/api/worlds', `/worlds/${world(300)}`));
  assert.equal(Number(response.headers.get('x-historia-inflated-length')), (await response.arrayBuffer()).byteLength);
});
