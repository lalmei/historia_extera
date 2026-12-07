#!/usr/bin/env node
// Measures what opening a world costs the viewer: parse time, peak memory and steady heap.
//
//   node dev/measure-load.mjs public/worlds/world-….json [more files…]
//
// Each file is opened in a fresh child process (so one load's peak cannot hide another's),
// through the real `loadWorld` in src/app/store.ts. Only `fetch` is replaced: it answers with
// the file streamed from disk in 64 KiB chunks, which is what a browser hands the loader too.
//
// Reported per file:
//   parse   — fetch to parsed export (`world:parsed` mark), in ms
//   build   — parsed export to finished World (`world:built` mark), in ms
//   peakRss — the process's maximum resident set over the whole load, in MB; the closest
//             thing Node offers to "peak heap" that also counts the response buffer and the
//             decoded text, which live outside the V8 heap or only briefly inside it
//   steady  — V8 heap in use after the World is built and two full collections, in MB, plus
//             the array buffers (raster planes) the World holds
//   base    — the same two figures before the load, so the World's own share can be read off
import { spawnSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const MB = 1024 * 1024;
const here = fileURLToPath(import.meta.url);

if (process.argv[2] === '--child') {
  await child(process.argv[3]);
} else {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('usage: node dev/measure-load.mjs <world.json>...');
    process.exit(2);
  }
  for (const file of files) {
    const run = spawnSync(
      process.execPath,
      ['--expose-gc', '--max-old-space-size=8192', here, '--child', path.resolve(file)],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    );
    if (run.status !== 0) {
      console.log(`${path.basename(file)}: failed (exit ${run.status ?? run.signal})`);
      continue;
    }
    console.log(run.stdout.trim());
  }
}

async function child(file) {
  const { loadWorld } = await import('../src/app/store.ts');

  globalThis.fetch = async () =>
    new Response(Readable.toWeb(createReadStream(file, { highWaterMark: 64 * 1024 })), {
      status: 200,
    });

  gc();
  gc();
  const before = process.memoryUsage();

  const start = performance.now();
  performance.mark('world:start');
  let world = await loadWorld(file);
  const total = performance.now() - start;

  const mark = (name) => performance.getEntriesByName(name, 'mark')[0]?.startTime;
  const started = mark('world:start');
  const parsed = mark('world:parsed');
  const built = mark('world:built');

  gc();
  gc();
  const after = process.memoryUsage();
  const peakRss = process.resourceUsage().maxRSS / 1024; // KiB → MiB

  const counts = {
    figures: world.export.figures.length,
    events: world.export.events.length,
  };
  world = null;

  const out = {
    file: path.basename(file),
    sizeMb: +(statSync(file).size / MB).toFixed(1),
    parseMs: Math.round(parsed - started),
    buildMs: Math.round(built - parsed),
    totalMs: Math.round(total),
    peakRssMb: Math.round(peakRss),
    steadyHeapMb: Math.round(after.heapUsed / MB),
    steadyBuffersMb: Math.round(after.arrayBuffers / MB),
    baseHeapMb: Math.round(before.heapUsed / MB),
    baseRssMb: Math.round(before.rss / MB),
    ...counts,
  };
  console.log(JSON.stringify(out));
}
