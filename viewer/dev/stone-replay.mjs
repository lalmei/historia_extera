// Node 24+. Read the final moment without importing, rewriting or resaving the planet.
// node dev/stone-replay.mjs /path/to/world-ewp.orogen /path/to/output [options-json]
// Set STONE_VIEWER to compare another checkout. Output JSON uses zero-based IDs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [archive, out, json = '{}'] = process.argv.slice(2);
if (!archive || !out) throw new Error('Expected archive, output directory and optional JSON settings');
const base = process.env.STONE_VIEWER
  ? pathToFileURL(resolve(process.env.STONE_VIEWER) + '/')
  : new URL('../', import.meta.url);
const { surfaceOf } = await import(new URL('public/orogen/historia.js', base));
const { decodeTree } = await import(new URL('public/orogen/v2/js/save/tree-codec.js', base));
const M = await import(new URL('src/app/evolution/stoneAgeModel.ts', base));
const options = JSON.parse(json);
const periodic = options.periodic ?? /-ewp(?:-ways)?(?:-f[0-9a-f]+)?(?:-h\d+)?(?:-g\d+)?(?:-p\d+)?\.orogen$/.test(archive);
const read = (name) =>
  execFileSync('unzip', ['-p', resolve(archive), name], { maxBuffer: 512 * 1024 * 1024 });
const {
  settings: { seed },
} = JSON.parse(read('manifest.json'));
function load() {
  const tree = JSON.parse(read('detail/moment.json')),
    buf = read('detail/moment.bin');
  return surfaceOf(
    decodeTree(
      tree,
      tree.a.map(([type, offset, len]) => new globalThis[type](buf.buffer, buf.byteOffset + offset, len)),
    ),
  );
}
const terrain = load();
const start = performance.now(),
  cells = M.habitats(terrain, periodic),
  life = M.emergence(cells, seed);
const ready = performance.now();
const age = M.stoneAge(cells, life, options);
const end = age(M.MILLENNIA);
const replayMs = performance.now() - ready;
global.gc?.();
const memory = process.memoryUsage();
const counts = {},
  snapshots = [],
  series = [],
  events = [];
const losses = ['scarcity', 'illness', 'cold', 'drought', 'prey', 'moved', 'ice'];
let founding = 0;
for (let t = 0; t <= M.MILLENNIA; t++) {
  const f = age(t),
    d = M.describe(f),
    l = f.ledger;
  if (l) {
    assert.equal(l.initial + l.gains - l.declines - l.deaths - l.collapse, d.people);
    assert.equal(l.sent, l.arrived + l.returned + l.deaths);
  }
  for (const e of f.events) {
    assert.ok(e.year <= f.year && e.year > f.year - 1000);
    counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    if (e.founded ?? ['migration', 'return', 'crossing'].includes(e.kind)) founding++;
    const { route, ...rest } = e;
    if (route) rest.route = cells[e.from].routes.indexOf(route);
    events.push(rest);
  }
  let usable = 0,
    cultivating = 0,
    farmers = 0;
  const bands = [];
  for (const [i, b] of f.bands) {
    usable += M.areaKm2(cells[i]);
    if (b.farm?.origin != null) cultivating++;
    if (b.farm?.stage === 'farming') farmers++;
    if (!options.summary)
      bands.push([i, b.people, b.culture, b.minority, b.share, b.farm, b.traits, Array.from(b.skills)]);
  }
  const extinct = f.cultures.length - d.census.size - (counts.merge ?? 0);
  series.push({
    year: f.year,
    people: d.people,
    occupied: d.occupied,
    areaKm2: Math.round(usable),
    density: usable ? (100 * d.people) / usable : 0,
    cultures: d.census.size,
    mixed: d.shared,
    founding,
    crossings: counts.crossing ?? 0,
    losses: losses.reduce((n, k) => n + (counts[k] ?? 0), 0),
    failed: counts.failed ?? 0,
    scouts: counts.scout ?? 0,
    splits: counts.split ?? 0,
    mergers: counts.merge ?? 0,
    extinct,
    origins: f.origins?.length ?? 0,
    adoptions: counts.adoption ?? 0,
    cultivating,
    farmers,
    ...(l ?? {}),
  });
  if (!options.summary)
    snapshots.push({ year: f.year, bands, contacts: f.contacts, stocks: f.stocks && [...f.stocks] });
}
mkdirSync(out, { recursive: true });
const save = (file, data) => writeFileSync(join(out, file + '.json'), JSON.stringify(data));
const info = {
  seed,
  periodic,
  origin: life.origin,
  options,
  regions: cells.length,
  routeMs: ready - start,
  replayMs,
  heapMiB: memory.heapUsed / 2 ** 20,
  arraysMiB: memory.arrayBuffers / 2 ** 20,
  peakRssMiB: process.resourceUsage().maxRSS / 1024,
  counts,
  final: series.at(-1),
};
save('run', info);
save('series', series);
writeFileSync(
  join(out, 'series.csv'),
  [Object.keys(series[0]), ...series.map(Object.values)].map((r) => r.join(',')).join('\n') + '\n',
);
save('origins', end.origins ?? []);
save(
  'cultures',
  end.cultures.map((c) => ({ ...c, founding: Array.from(c.founding) })),
);
if (!options.summary) {
  save('cells', cells);
  save('events', events);
  save('snapshots', snapshots);
}
console.log(info);
