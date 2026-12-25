import assert from 'node:assert/strict';
import test from 'node:test';
import { found, MIN_BAND, type Habitat } from './evolution/stoneAgeModel.ts';
import { connections, accessible, journey, seaRange } from './evolution/stoneMigration.ts';
import { MAX_SEA_KM, routes, STRAIT_KM } from './evolution/stoneRoutes.ts';
import { index, PREREQUISITE, SKILLS } from './evolution/stoneSkills.ts';
import type { PlanetTerrain } from './evolution/terrain.ts';

// 39 km native pixels across the equator. The coarse layer alone sees a
// flat, continuous plain. Only the indicated strip is dry at full resolution.
const width = 1024,
  height = 256,
  row = 129;
function strip() {
  const travel = {
    width,
    height,
    heightM: new Int16Array(width * height).fill(100),
    ocean: new Uint8Array(width * height),
    water: new Uint8Array(width * height).fill(1),
  };
  travel.water.fill(0, row * width, (row + 1) * width);
  const n = (width * height) / 4;
  const terrain: PlanetTerrain = {
    width: width / 2,
    height: height / 2,
    travel,
    ocean: new Uint8Array(n),
    lake: new Uint8Array(n),
    heightM: new Int16Array(n).fill(100),
    temperatureC: new Float32Array(n).fill(18),
    rainfallMm: new Float32Array(n).fill(900),
  };
  const cells: Habitat[] = [100, 108].map((x, i) => ({
    x: x / width,
    y: 0.5,
    quality: 1,
    rain: 900,
    temperature: 18,
    coast: true,
    lakeside: false,
    neighbors: [1 - i],
    straits: [],
  }));
  return { cells, terrain, travel };
}

test('an apparent neighbor is blocked at native resolution until a pass opens', () => {
  const { cells, terrain, travel } = strip();
  const wall = row * width + 105;
  travel.heightM[wall] = 6000;
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
  // The only pass detours through land too high to be a habitat.
  const pass = wall - width;
  travel.water.fill(0, pass - 1, pass + 2);
  travel.heightM[pass] = 3500;
  routes(cells, terrain, false);
  const [r] = connections(cells, 0);
  assert.equal(r.peak, 3500);
  assert.ok(r.cost > r.km);
  assert.ok(r.points.some(([x, y]) => Math.floor(x * width) === 105 && Math.floor(y * height) === row - 1));
  assert.deepEqual(r.points.toReversed(), connections(cells, 1)[0].points);
  const s = new Float32Array(SKILLS.length);
  assert.equal(accessible(cells[0], s, r), false);
  assert.equal(accessible(cells[0], s.fill(1), r), true);
});

test('a lake, long crossing, or cliff cannot serve as a narrow strait', () => {
  const { cells, terrain, travel } = strip();
  const gap = row * width + 105;
  travel.water[gap] = 1;
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
  travel.ocean[gap] = 1;
  routes(cells, terrain, false);
  const [r] = connections(cells, 0);
  assert.ok(r.sea > 38 && r.sea < 40);
  const skills = new Float32Array(SKILLS.length).fill(1);
  assert.ok(accessible(cells[0], skills, r));
  for (const k of [index.watercraft, index.navigation, index.fishing]) {
    skills[k] = 0;
    assert.ok(!accessible(cells[0], skills, r));
    skills[k] = 1;
  }
  for (const cliff of [gap - 1, gap + 1]) {
    travel.heightM[cliff] = 2000;
    routes(cells, terrain, false);
    assert.deepEqual(connections(cells, 0), []);
    travel.heightM[cliff] = 100;
  }
  travel.ocean[gap + 1] = 1;
  routes(cells, terrain, false);
  const [far] = connections(cells, 0);
  assert.ok(far.sea > STRAIT_KM);
  for (const k of [index.watercraft, index.navigation]) {
    skills[k] = PREREQUISITE;
    assert.ok(accessible(cells[0], skills, r) && !accessible(cells[0], skills, far));
    skills[k] = 1;
  }
  assert.ok(accessible(cells[0], skills, far));
});

test('sea range opens with the straits and grows with the weaker of boats and navigation', () => {
  const s = new Float32Array(SKILLS.length).fill(1);
  assert.equal(seaRange(s), MAX_SEA_KM);
  s[index.navigation] = 0.6;
  const partial = seaRange(s);
  assert.ok(partial > STRAIT_KM && partial < MAX_SEA_KM);
  s[index.watercraft] = 0.4;
  assert.ok(seaRange(s) < partial);
  s[index.watercraft] = 0.2;
  assert.equal(seaRange(s), 0);
});

// Two dry strips in open sea. The first ends at column 105.
function islands(from: number, rise = 0) {
  const { cells, terrain, travel } = strip();
  travel.water.fill(0);
  travel.ocean.fill(1);
  travel.ocean.fill(0, row * width + 98, row * width + 106);
  travel.ocean.fill(0, (row + rise) * width + from, (row + rise) * width + from + 6);
  cells[1].x = (from + 2) / width;
  cells[1].y = (row + rise - 1) / height;
  return { cells, terrain, travel };
}

test('a voyage follows open water between separate lands, up to the longest range', () => {
  // Six columns of sea. The straight search for straits would stop at the first.
  const { cells, terrain, travel } = islands(112);
  routes(cells, terrain, false);
  const [r] = connections(cells, 0);
  assert.ok(Math.abs(r.sea - 6 * 39.1) < 1, String(r.sea));
  assert.deepEqual(r.points.toReversed(), connections(cells, 1)[0].points);
  for (let i = 1; i < r.points.length; i++)
    assert.ok(Math.abs(r.points[i][0] - r.points[i - 1][0]) * width < 1.01);

  const wide = islands(115);
  routes(wide.cells, wide.terrain, false);
  assert.deepEqual(connections(wide.cells, 0), []);

  // No straight line along a row or column joins these two.
  const askew = islands(108, 2);
  routes(askew.cells, askew.terrain, false);
  assert.equal(connections(askew.cells, 0).length, 1);

  // Cliffs offer nowhere to land.
  travel.heightM.fill(2000, row * width + 112, row * width + 118);
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
});

test('crews rest on an islet too small to live on, and skill limits the longest hop', () => {
  // Fourteen columns of sea are beyond any crew without the islet halfway.
  const { cells, terrain, travel } = islands(120);
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
  const islet = row * width + 112;
  travel.ocean[islet] = 0;
  routes(cells, terrain, false);
  const [r] = connections(cells, 0);
  assert.ok(Math.abs(r.hop - 7 * 39.1) < 1, String(r.hop));
  assert.ok(Math.abs(r.sea - 13 * 39.1) < 1, String(r.sea));
  const s = new Float32Array(SKILLS.length).fill(1);
  assert.ok(accessible(cells[0], s, r));
  s[index.navigation] = 0.6;
  assert.ok(!accessible(cells[0], s, r));
  travel.heightM[islet] = 2000;
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
});

test('sailors can march to a neighbour’s beach, but not the other way through it', () => {
  const { cells, terrain, travel } = islands(112);
  // Lengthen the first strip westwards to hold a second coastal community.
  travel.ocean.fill(0, row * width + 88, row * width + 98);
  cells.push({ ...cells[0], x: 90 / width });
  routes(cells, terrain, false);
  const direct = connections(cells, 0).find((r) => r.to === 1)!;
  const walk = connections(cells, 2).find((r) => r.to === 0)!;
  const march = connections(cells, 2).find((r) => r.to === 1)!;
  assert.ok(direct.sea > STRAIT_KM && walk.sea === 0);
  assert.equal(march.hop, direct.hop);
  assert.equal(march.km, walk.km + direct.km);
  assert.equal(march.cost, walk.cost + direct.cost);
  assert.equal(new Set(march.points.map(String)).size, march.points.length);
  assert.deepEqual(march.points.at(-1), direct.points.at(-1));
  assert.ok(!connections(cells, 1).some((r) => r.to === 2));
  cells[2].coast = false;
  routes(cells, terrain, false);
  assert.ok(!connections(cells, 2).some((r) => r.to === 1));
});

test('lands already joined overland gain no sea route across a bay', () => {
  const { cells, terrain, travel } = strip();
  travel.water.fill(0);
  for (let y = 100; y <= row; y++) travel.ocean.fill(1, y * width + 102, y * width + 106);
  routes(cells, terrain, false);
  const links = connections(cells, 0);
  assert.equal(links.length, 1);
  assert.equal(links[0].sea, 0);
});

test('few crews leave for land out of sight, and more of them are lost than on a strait', () => {
  function attempts(from: number) {
    const { cells, terrain } = islands(from);
    routes(cells, terrain, false);
    const band = found({ origin: 0, seed: 1, learning: [0] }).bands.get(0)!;
    band.skills.fill(1);
    let state = 7,
      left = 0,
      lost = 0;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 60000; k++) {
      const trip = journey(cells, 0, band, 0, false, () => 80, random);
      if (!trip) continue;
      left++;
      if (trip.reason === 'exposure') lost++;
    }
    return { left, risk: lost / left };
  }
  const strait = attempts(107),
    voyage = attempts(112);
  assert.ok(voyage.left > 0 && voyage.left < strait.left / 3);
  assert.ok(voyage.risk > 2 * strait.risk);
});

test('native path wraps the antimeridian only on a periodic world', () => {
  const { cells, terrain } = strip();
  cells[0].x = 0;
  cells[1].x = (width - 2) / width;
  routes(cells, terrain, false);
  assert.deepEqual(connections(cells, 0), []);
  routes(cells, terrain, true);
  assert.equal(connections(cells, 0)[0].points.length, 3);
});

test('expeditions resolve staging camps, scouts, casualties and failed provisioning without adding people', () => {
  const { cells, terrain } = strip();
  cells[1].x = 130 / width;
  routes(cells, terrain, false);
  const band = found({ origin: 0, seed: 1, learning: [0] }).bands.get(0)!;
  band.skills.fill(1);
  function draw(room: number, ...rolls: number[]) {
    const trip = journey(
      cells,
      0,
      band,
      1,
      false,
      () => room,
      () => rolls.shift() ?? 0.8,
      1,
    )!;
    assert.equal(trip.sent, trip.arrived + trip.returned + trip.deaths);
    assert.ok(trip.expedition);
    return trip;
  }
  const safe = draw(80, 0);
  assert.ok(safe.stops > 0);
  assert.ok(safe.arrived >= MIN_BAND);
  const scout = draw(80, 0, 0, 0);
  assert.equal(scout.reason, 'scout');
  assert.equal(scout.returned, scout.sent);
  const loss = draw(80, 0, 0, 0.8, 0, 0.8, 0);
  assert.equal(loss.reason, 'exposure');
  assert.ok(loss.deaths > 0 && loss.arrived === 0);
  const full = draw(0, 0);
  assert.equal(full.reason, 'shortage');
  assert.equal(full.returned, full.sent);
  assert.equal(
    journey(
      cells,
      0,
      band,
      1,
      false,
      () => 80,
      () => 0,
      0,
    ),
    undefined,
  );
});
