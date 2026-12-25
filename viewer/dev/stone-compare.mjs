// Node 24+. Switch each driver of prehistory off in turn and compare several trials.
// Runs nothing but the Stone Age: no recorded history and no saved file.
// node dev/stone-compare.mjs /path/to/world-ewp.orogen [trials] [scenarios-json]
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { surfaceOf } from '../public/orogen/historia.js';
import { decodeTree } from '../public/orogen/v2/js/save/tree-codec.js';
import * as M from '../src/app/evolution/stoneAgeModel.ts';
import { SKILLS } from '../src/app/evolution/stoneSkills.ts';

const [archive, trials = '4', json] = process.argv.slice(2);
if (!archive) throw new Error('Expected an archive');
const scenarios = json
  ? JSON.parse(json)
  : {
      everything: {},
      'no ice ages': { iceAges: 0 },
      'no depletion': { depletion: false },
      neither: { iceAges: 0, depletion: false },
      'no character': { character: false },
      'no focus limit': { focus: false },
    };
const read = (name) =>
  execFileSync('unzip', ['-p', resolve(archive), name], { maxBuffer: 512 * 1024 * 1024 });
const { seed } = JSON.parse(read('manifest.json')).settings;
const tree = JSON.parse(read('detail/moment.json')),
  buf = read('detail/moment.bin');
const terrain = surfaceOf(
  decodeTree(
    tree,
    tree.a.map(([type, offset, len]) => new globalThis[type](buf.buffer, buf.byteOffset + offset, len)),
  ),
);
const cells = M.habitats(terrain, /-ewp(?:-p\d+)?\.orogen$/.test(archive));
const life = M.emergence(cells, seed);

// Share of all people living somewhere else than a millennium before, summed.
function turnover(a, b) {
  const total = (f) => [...f.bands.values()].reduce((n, x) => n + x.people, 0);
  const A = total(a),
    B = total(b);
  let moved = 0;
  if (!A || !B) return 0;
  for (const i of new Set([...a.bands.keys(), ...b.bands.keys()]))
    moved += Math.abs((a.bands.get(i)?.people ?? 0) / A - (b.bands.get(i)?.people ?? 0) / B) / 2;
  return moved;
}

const rows = [];
for (const [name, options] of Object.entries(scenarios)) {
  const sum = {};
  const add = (key, n) => (sum[key] = (sum[key] ?? 0) + n / trials);
  for (let trial = 0; trial < trials; trial++) {
    const age = M.stoneAge(cells, life, { ...options, trial });
    let farming, clothing;
    for (let k = 1; k <= M.MILLENNIA; k++) {
      const f = age(k);
      for (const e of f.events) {
        if (e.kind === 'return') add('resettled', 1);
        if (['moved', 'ice', 'scarcity', 'drought', 'cold', 'illness', 'prey'].includes(e.kind)) add('emptied', 1);
        if (e.kind === 'raid') add('raids', 1);
        if (e.route) add('moved k', e.migrants / 1000);
      }
      if (k > 40) add('turnover %', (100 * turnover(age(k - 1), f)) / 60);
      if (f.origins.length) farming ??= k;
      if ([...f.bands.values()].some((b) => b.skills[SKILLS.indexOf('sewing')] >= 0.28)) clothing ??= k;
    }
    const end = age(M.MILLENNIA),
      d = M.describe(end);
    add('regions', d.occupied);
    add('people k', d.people / 1000);
    add('cultures', d.census.size);
    add('sewing ky', clothing ?? M.MILLENNIA);
    add('farming ky', farming ?? M.MILLENNIA);
  }
  const keys = ['people k', 'regions', 'cultures', 'moved k', 'emptied', 'resettled', 'turnover %', 'raids', 'sewing ky', 'farming ky'];
  rows.push([name, Object.fromEntries(keys.map((key) => [key, +(sum[key] ?? 0).toFixed(1)]))]);
}
console.log(`seed ${seed}, ${cells.length} habitable regions, mean of ${trials} trials`);
console.table(Object.fromEntries(rows));
