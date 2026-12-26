import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { promisify } from 'node:util';
import { found, stoneAge, type Frame, type Habitat } from './evolution/stoneAgeModel.ts';
import { evolveCultures } from './evolution/stoneCulture.ts';
import { index, practice, SKILLS } from './evolution/stoneSkills.ts';
import {
  attention, CUSTOM_KINDS, CUSTOMS, customsOf, customText, describeTradition, EMPHASES, kinOf, leading, leanings,
  renew, selfName, traditionNames,
} from './evolution/traditions.ts';

const cell = (more: Partial<Habitat> = {}): Habitat => ({
  x: 0.5, y: 0.5, quality: 1, temperature: 19, rain: 1100, coast: false, lakeside: false, neighbors: [], straits: [], ...more,
});
const skilled = () => new Float32Array(SKILLS.length).fill(0.9);
const band = (frame: Frame) => ({ ...structuredClone(frame.bands.get(0)!), skills: skilled(), people: 400 });
const start = (cells: Habitat[]) => found({ origin: 0, seed: 1, learning: [0, 1] }, cells);
const at = (name: (typeof EMPHASES)[number]) => EMPHASES.indexOf(name);

test('work follows the land', () => {
  const one = band(start([cell()]));
  const lean = (more: Partial<Habitat>) => EMPHASES[leading(leanings(cell(more), one))];
  assert.equal(lean({}), 'gathering');
  assert.equal(lean({ rain: 250 }), 'hunting');
  assert.equal(lean({ rain: 300, altitude: 1800, temperature: 16 }), 'stonework');
  assert.equal(lean({ temperature: -4, rain: 500 }), 'coldcraft');
  assert.equal(lean({ coast: true, fish: 0.05, wild: 0.2, temperature: 18 }), 'seafaring');
  assert.ok(['fishing', 'building'].includes(lean({ lakeside: true, fish: 0.6, wild: 0.02 })));
});

test('people learn faster what they do most, and slower the rest', () => {
  const traits = EMPHASES.map((name) => (name === 'fishing' ? 0.9 : 0.1));
  assert.ok(attention(traits, index.fishing) > 1.1 && attention(traits, index.hunting) < 1);
  assert.equal(attention([0.9, 0, 0, 0], index.fishing), 1, 'an older census teaches everybody alike');
  const learn = (skill: number) => {
    const skills = new Float32Array(SKILLS.length).fill(0.4);
    practice(cell({ coast: true }), skills, 100, 0, -1, () => 1, undefined, 1, undefined, undefined, (k) => attention(traits, k));
    return skills[skill];
  };
  const alike = new Float32Array(SKILLS.length).fill(0.4);
  practice(cell({ coast: true }), alike, 100, 0, -1, () => 1);
  assert.ok(learn(index.fishing) > alike[index.fishing] && learn(index.foraging) < alike[index.foraging]);
});

function grow(cells: Habitat[], centuries: number) {
  const frame = start(cells);
  cells.forEach((_, i) => frame.bands.set(i, band(frame)));
  for (let t = 0; t < centuries; t++) {
    frame.year += 100;
    evolveCultures(cells, frame, [], () => 0.5);
  }
  return frame;
}

test('neighbours who live alike stay one people, and those who live unalike part', () => {
  assert.equal(grow([cell({ neighbors: [1] }), cell({ neighbors: [0] })], 200).cultures.length, 1);
  const shore = { coast: true, fish: 0.6, wild: 0.02 }, heights = { altitude: 2000, rain: 300, temperature: 2 };
  assert.ok(grow([cell({ ...heights, neighbors: [1] }), cell({ ...shore, neighbors: [0] })], 200).cultures.length > 1);
});

test('customs suit the land, pass to daughters and stay possible', () => {
  let kept = 0, all = 0;
  for (let id = 1; id < 200; id++) {
    const north = cell({ temperature: -5, rain: 300 }), parent = customsOf(north, skilled(), id, 0, id);
    assert.notEqual(parent.dwelling, 'windbreak');
    assert.notEqual(parent.dwelling, 'reedHut');
    assert.notEqual(parent.ornament, 'shells');
    const daughter = customsOf(north, skilled(), id + 1000, 5000, id, parent);
    for (const kind of CUSTOM_KINDS) {
      all++;
      kept += Number(daughter[kind] === parent[kind]);
      assert.ok((CUSTOMS[kind] as readonly string[]).includes(daughter[kind]) && customText[daughter[kind]]);
    }
  }
  assert.ok(kept / all > 0.7 && kept / all < 0.95, String(kept / all));
});

test('a custom changes now and then, one at a time, and often to a neighbour’s', () => {
  const home = cell({ coast: true }), held = customsOf(home, skilled(), 1, 0, 0);
  const other = { ...held, burial: 'cairn' as const, ornament: 'cords' as const };
  let changes = 0;
  for (let year = 100; year <= 1_000_000; year += 100) {
    const next = renew(home, skilled(), 1, year, held, [other]);
    if (!next) continue;
    changes++;
    assert.equal(CUSTOM_KINDS.filter((kind) => next[kind] !== held[kind]).length, 1);
  }
  assert.ok(changes > 50 && changes < 170, String(changes));
});

test('daughters speak their mother’s sounds but for one, and languages drift out of reach', () => {
  const mother = selfName(0, 0, 3), daughter = selfName(1, 9000, 5, mother.sounds);
  assert.deepEqual(selfName(0, 0, 3), mother);
  const [old, young] = [mother, daughter].map((one) => one.sounds.split('|')[0].split(' '));
  assert.equal(young.filter((one) => old.includes(one)).length, old.length - 1);
  for (let id = 0; id < 3000; id++) assert.match(selfName(id, id * 100, id % 700).name, /^[A-Z][a-z]{1,15}$/);

  const line = [[null, 0], [0, 1000], [0, 20_000], [2, 24_000], [2, 26_500], [null, 0]]
    .map(([parent, year], id) => ({ id, parent, year: year! }));
  const kin = kinOf(line, 3, [1, 2, 3, 4, 5], 27_000);
  assert.deepEqual(kin.map((one) => [one.id, one.since, one.language]), [[2, 24_000, 'related'], [4, 24_000, 'related'], [1, 1000, 'distant']]);
  assert.equal(kinOf(line, 4, [2], 27_000)[0].language, 'close');
});

test('a tradition is named by its people and described by its work, and an old census still reads', () => {
  const cultures = [
    { id: 0, parent: null, name: 'Tobbin', country: 'plains', emphasis: 0 },
    { id: 1, parent: 0, name: 'Quell', country: 'coast', emphasis: 2 },
    { id: 2, parent: 0, name: 'Quell', country: 'highlands', emphasis: 4 },
    { id: 3, parent: 0 },
  ];
  assert.deepEqual(traditionNames(cultures), ['Tobbin', 'Quell', 'Quell 2', 'Tradition 4']);
  assert.equal(describeTradition(cultures[1], false), 'Fishers of the coast');
  assert.equal(describeTradition(cultures[2], true), 'Bâtisseurs des hautes terres');
  assert.equal(describeTradition(cultures[0], true), 'Premiers habitants des plaines');
  assert.equal(describeTradition(cultures[3], true), '');
});

test('looking back shows the customs of that time', () => {
  const cells = [cell({ neighbors: [1], wild: 1, fish: 0.5 }), cell({ neighbors: [0], wild: 1, fish: 0.5 })];
  const age = stoneAge(cells, { origin: 0, seed: 3, learning: [0, 1] });
  const before = structuredClone(age(1).cultures);
  age(100);
  assert.deepEqual(age(1).cultures, before);
  assert.notDeepEqual(age(100).cultures[0].customs, before[0].customs);
});

test('the Stone Age modules import each other, and any of them can be loaded first', async () => {
  const folder = new URL('./evolution/', import.meta.url);
  const modules = readdirSync(folder).filter((name) => /^(stone\w+|traditions)\.ts$/.test(name));
  assert.ok(modules.length > 8);
  await Promise.all(modules.map((name) =>
    promisify(execFile)(process.execPath, ['--input-type=module', '-e', `await import('${new URL(name, folder)}')`])));
});
