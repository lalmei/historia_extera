import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLUMNS,
  ROWS,
  habitats,
  emergence,
  stoneAge,
  describe,
  branchCultures,
  century,
  found,
  ISOLATION,
  MIN_BAND,
  type Habitat,
} from './evolution/stoneAgeModel.ts';
import { index, practice, PREREQUISITE, SKILLS } from './evolution/stoneSkills.ts';

import type { PlanetTerrain } from './evolution/terrain.ts';
function land(): PlanetTerrain {
  const n = COLUMNS * ROWS;
  return {
    width: COLUMNS,
    height: ROWS,
    heightM: new Int16Array(n).fill(100),
    temperatureC: new Float32Array(n).fill(17),
    rainfallMm: new Float32Array(n).fill(1100),
    lake: new Uint8Array(n),
    ocean: new Uint8Array(n),
  };
}

test('only periodic worlds permit migration across the seam, and only oceans make a coast', () => {
  const terrain = land();
  terrain.lake[1] = 1;
  assert.equal(habitats(terrain, false)[0].coast, false);
  assert.equal(habitats(terrain, false)[0].neighbors.includes(COLUMNS - 2), false);
  assert.equal(habitats(terrain, true)[0].neighbors.includes(COLUMNS - 2), true);
  terrain.ocean[COLUMNS] = 1;
  assert.equal(habitats(terrain, false)[0].coast, true);
  terrain.ocean.fill(1);
  assert.equal(emergence(habitats(terrain, true), 1).origin, -1);
});

function habitat(neighbors: number[]): Habitat {
  return {
    x: 0.5,
    y: 0.5,
    quality: 1,
    temperature: 17,
    rain: 1100,
    coast: false,
    lakeside: false,
    neighbors,
    straits: [],
  };
}

test('an occupied corridor resets isolation, then a sustained gap creates one daughter culture', () => {
  const cells = [[1], [0, 2], [1, 3], [2]].map(habitat);
  const frame = found({ origin: 0, seed: 1, learning: [0, 1] });
  const founder = frame.bands.get(0)!;
  const band = (people: number) => ({ ...founder, people, skills: founder.skills.slice() });
  const first = band(20);
  const second = band(60);
  first.skills[index.fire] = 0.5;
  second.skills[index.fire] = 1;
  frame.bands.set(2, first);
  frame.bands.set(3, second);
  function wait(centuries: number) {
    for (let i = 0; i < centuries; i++) {
      frame.year += 100;
      branchCultures(cells, frame);
    }
  }
  wait(ISOLATION - 1);
  frame.bands.set(1, band(MIN_BAND));
  wait(1);
  assert.equal(first.isolated, 0);
  frame.bands.delete(1);
  wait(ISOLATION - 1);
  assert.equal(frame.cultures.length, 1);
  wait(1);
  const daughter = frame.cultures[1];
  assert.equal(daughter.parent, 0);
  assert.equal(daughter.year, frame.year);
  assert.equal(daughter.specialty, index.fire);
  assert.equal(first.culture, daughter.id);
  assert.equal(second.culture, daughter.id);
  assert.equal(founder.culture, 0);
  second.skills[index.fire] = 0;
  assert.equal(daughter.founding[index.fire], 0.875);
  wait(ISOLATION + 1);
  assert.equal(frame.events.filter((e) => e.kind === 'split').length, 1);
});

test('a move inland erases net making, which can be rediscovered after fishing is relearned', () => {
  const skills = new Float32Array(SKILLS.length);
  const cell = habitat([]);
  function liveHere(centuries: number) {
    for (let i = 0; i < centuries; i++) practice(cell, skills, 100, 0, index.foraging);
  }
  cell.coast = true;
  liveHere(100);
  assert.ok(skills[index.nets] > PREREQUISITE);
  cell.coast = false;
  liveHere(100);
  assert.equal(skills[index.nets], 0);
  assert.equal(skills[index.fishing], 0);
  assert.ok(skills[index.toolmaking] > PREREQUISITE);
  cell.coast = true;
  liveHere(1);
  assert.ok(skills[index.fishing] > 0);
  assert.equal(skills[index.nets], 0);
  liveHere(100);
  assert.ok(skills[index.nets] > PREREQUISITE);
});

test('a region below the survival threshold stays empty until a migration restores it', () => {
  const seed = 2;
  const frame = found({ origin: 0, seed, learning: [0, 1] });
  const cells = [habitat([]), { ...habitat([]), y: 0.001 }];
  const source = frame.bands.get(0)!;
  frame.bands.set(1, { ...source, people: MIN_BAND, skills: source.skills.slice() });
  century(cells, frame, seed);
  assert.equal(frame.bands.has(1), false);
  const loss = frame.lastLoss.get(1)!;
  assert.equal(loss.year, 100);
  assert.ok(frame.events.includes(loss));
  cells[1] = habitat([]);
  for (let i = 0; i < 3; i++) century(cells, frame, seed);
  assert.equal(frame.bands.has(1), false);
  cells[0].neighbors = [1];
  cells[1].neighbors = [0];
  for (let i = 0; i < 50 && !frame.bands.has(1); i++) century(cells, frame, seed);
  assert.ok(frame.bands.get(1)!.people >= MIN_BAND);
  assert.ok(frame.events.some((e) => e.region === 1 && e.kind === 'return' && e.year > loss.year));
});

test('one founder in the same habitat as the species, then only reachable land is peopled', () => {
  const terrain = land();
  for (let i = 0; i < terrain.ocean.length; i++)
    if (i % COLUMNS >= 58 && i % COLUMNS < 68) terrain.ocean[i] = 1;
  const cells = habitats(terrain, false);
  const life = emergence(cells, 199485411);
  assert.deepEqual(life, emergence(cells, 199485411));
  assert.equal(life.learning.at(-1), 1);
  assert.ok(life.learning.at(-2)! < 1);
  const age = stoneAge(cells, life);
  assert.deepEqual([...age(0).bands.keys()], [life.origin]);
  assert.equal(age(0).cultures[0].region, life.origin);
  assert.ok(age(10).bands.size > 1);
  for (const i of age(10).bands.keys()) assert.equal(cells[i].x < 0.5, cells[life.origin].x < 0.5);
});

test('100 centuries match a 10,000 year jump, with stable snapshots and bounded skills', () => {
  const cells = habitats(land(), true),
    life = emergence(cells, 42);
  const age = stoneAge(cells, life),
    direct = found(life);
  const early = structuredClone(age(1));
  for (let i = 0; i < 100; i++) {
    if (i % 10 === 0) direct.events = [];
    century(cells, direct, life.seed);
  }
  assert.deepEqual(age(10), direct);
  assert.deepEqual(age(1), early);
  assert.throws(() => age(101), RangeError);
  assert.ok(describe(direct).people > 0);
  for (const b of direct.bands.values()) {
    assert.ok(b.people >= MIN_BAND && b.people < 500);
    assert.ok(b.skills.every((n) => n >= 0 && n <= 1));
    assert.ok(b.share >= 0 && b.share <= 0.5);
  }
});

test('no ghost population after extinction, and no maritime knowledge from across a closed seam', () => {
  const terrain = land();
  terrain.ocean[COLUMNS - 1] = 1;
  assert.equal(habitats(terrain, false)[0].coast, false);
  assert.equal(habitats(terrain, true)[0].coast, true);
  const cells = [{ ...habitat([]), y: 0.001 }];
  const age = stoneAge(cells, emergence(cells, 8));
  assert.equal(age(5).bands.size, 0);
  assert.equal(age(100).bands.size, 0);
  assert.equal(age(100).cultures.length, 1);
  assert.equal(age(100).lastLoss.size, 1);
});

test('crossing a strait requires both boat building and navigation', () => {
  const cells = [
    { ...habitat([]), coast: true, straits: [1] },
    { ...habitat([]), coast: true, straits: [0] },
  ];
  let crossed = false;
  for (let seed = 0; seed < 500; seed++) {
    const frame = found({ origin: 0, learning: [0, 1], seed });
    const skilled = structuredClone(frame);
    skilled.bands.get(0)!.skills.fill(1);
    century(cells, frame, seed);
    assert.ok(!frame.bands.has(1));
    century(cells, skilled, seed);
    if (skilled.bands.has(1)) {
      assert.ok(skilled.events.some((e) => e.kind === 'crossing'));
      crossed = true;
      break;
    }
  }
  assert.ok(crossed);
});
