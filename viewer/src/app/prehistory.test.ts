import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areaKm2,
  foodSupply,
  CAMP_SIZE,
  COLUMNS,
  ROWS,
  habitats,
  emergence,
  stoneAge,
  describe,
  century,
  found,
  MIN_BAND,
  type Habitat,
} from './evolution/stoneAgeModel.ts';
import { canoeFishing, index, practice, PREREQUISITE, SKILLS } from './evolution/stoneSkills.ts';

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

test('a move inland erases net making, which can be rediscovered after fishing is relearned', () => {
  const skills = new Float32Array(SKILLS.length);
  const cell = habitat([]);
  function liveHere(centuries: number) {
    for (let i = 0; i < centuries; i++) practice(cell, skills, 100, 0, index.foraging, () => 0);
  }
  cell.coast = true;
  liveHere(1000);
  assert.ok(skills[index.nets] > PREREQUISITE);
  cell.coast = false;
  liveHere(1000);
  assert.equal(skills[index.nets], 0);
  assert.equal(skills[index.fishing], 0);
  assert.ok(skills[index.toolmaking] > PREREQUISITE);
  cell.coast = true;
  liveHere(1);
  assert.ok(skills[index.fishing] > 0);
  assert.equal(skills[index.nets], 0);
  liveHere(1000);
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
  // The first founders on this terrain die out by chance, so draw again.
  const age = stoneAge(cells, life, { trial: 1 });
  assert.deepEqual([...age(0).bands.keys()], [life.origin]);
  assert.equal(age(0).cultures[0].region, life.origin);
  assert.ok(age(30).bands.size > 1);
  for (const i of age(30).bands.keys()) assert.equal(cells[i].x < 0.5, cells[life.origin].x < 0.5);
});

test('100 centuries match a 10,000 year jump, with stable snapshots and bounded skills', () => {
  const cells = habitats(land(), true),
    life = emergence(cells, 42);
  const age = stoneAge(cells, life),
    direct = found(life, cells);
  const early = structuredClone(age(1));
  for (let i = 0; i < 100; i++) {
    if (i % 10 === 0) direct.events = [];
    century(cells, direct, life.seed);
  }
  assert.deepEqual(age(10), direct);
  assert.deepEqual(age(1), early);
  assert.throws(() => age(101), RangeError);
  assert.ok(describe(direct).people > 0);
  for (const [i, b] of direct.bands) {
    assert.ok(b.people >= MIN_BAND);
    // Even fully skilled foragers on this inland fixture support under seven per 100 km².
    assert.ok((100 * b.people) / areaKm2(cells[i]) < 7);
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

test('wild food and fish scale with usable surface, including coastlines and latitude', () => {
  const t = land();
  t.food = {
    wild: new Float32Array(t.ocean.length).fill(0.25),
    fish: new Float32Array(t.ocean.length).fill(0.125),
  };
  const [cell] = habitats(t, false);
  assert.equal(cell.wild, 0.25);
  assert.equal(cell.fish, 0.125);
  const s = new Float32Array(SKILLS.length);
  const equator = { ...cell, y: 0.5 };
  assert.ok(Math.abs(areaKm2({ ...cell, y: 1 / 6 }) / areaKm2(equator) - 0.5) < 1e-8);
  const supply = foodSupply(equator, s, 100, 1);
  assert.ok(supply.land > 0 && supply.water > 0);
  assert.equal(foodSupply({ ...equator, landFraction: 0.25 }, s, 100, 1).total, supply.total / 4);
  assert.equal(foodSupply({ ...equator, wild: 0, fish: 0 }, s, 100, 1).total, 0);
});

test('camp-sized migrations follow food and cannot create people on barren ground', () => {
  const cells = [habitat([1, 2]), { ...habitat([0]), wild: 0, fish: 0 }, habitat([0])];
  const frame = found({ origin: 0, seed: 1, learning: [0, 1] });
  for (let t = 0; t < 100 && !frame.bands.has(2); t++) century(cells, frame, 1);
  const move = frame.events.find((e) => e.kind === 'migration');
  assert.ok(move);
  assert.equal(move.from, 0);
  assert.equal(move.region, 2);
  assert.ok(move.migrants! >= MIN_BAND && move.migrants! <= CAMP_SIZE);
  assert.equal(frame.bands.get(2)?.people, move.migrants);
  assert.ok(!frame.bands.has(1));
  cells[2].wild = 0;
  for (let t = 0; t < 20; t++) century(cells, frame, 1);
  assert.ok(!frame.bands.has(2));
  assert.ok(frame.lastLoss.has(2));
});

test('a fishing canoe can develop on an inland river without navigation and fade away on dry land', () => {
  const c = { ...habitat([]), fish: 0.2 };
  const s = new Float32Array(SKILLS.length);
  s[index.fishing] = s[index.fire] = s[index.toolmaking] = 1;
  function live(n: number, draw: number) {
    for (let t = 0; t < n; t++) practice(c, s, 100, 0, index.foraging, () => draw);
  }
  live(400, 1);
  assert.equal(s[index.watercraft], 0);
  live(400, 0);
  assert.ok(canoeFishing(c, s));
  assert.equal(s[index.navigation], 0);
  const shore = s.slice();
  shore[index.watercraft] = 0;
  const boats = foodSupply(c, s, 0, 1),
    bank = foodSupply(c, shore, 0, 1);
  assert.equal(boats.land, bank.land);
  assert.ok(boats.water > bank.water);
  c.fish = 0;
  live(400, 0);
  assert.equal(s[index.watercraft], 0);
  assert.equal(foodSupply(c, s, 0, 1).water, 0);
});

test('one narrow sea channel can be navigated, a broad one cannot', () => {
  const t = land();
  t.width *= 8;
  const n = t.width * t.height;
  t.ocean = new Uint8Array(n);
  t.lake = new Uint8Array(n);
  t.heightM = new Int16Array(n).fill(100);
  t.rainfallMm = new Float32Array(n).fill(800);
  t.temperatureC = new Float32Array(n).fill(17);
  const i = (COLUMNS * ROWS) / 2;
  t.ocean[i * 8 + 8] = 1;
  const shore = habitats(t, false)[i];
  assert.ok(!shore.neighbors.includes(i + 1));
  assert.ok(shore.straits.includes(i + 1));
  t.ocean[i * 8 + 9] = 1;
  assert.ok(!habitats(t, false)[i].straits.includes(i + 1));
});
