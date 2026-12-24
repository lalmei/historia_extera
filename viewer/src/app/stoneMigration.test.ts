import assert from 'node:assert/strict';
import test from 'node:test';
import { found, MIN_BAND, type Habitat } from './evolution/stoneAgeModel.ts';
import { connections, accessible, journey } from './evolution/stoneMigration.ts';
import { routes } from './evolution/stoneRoutes.ts';
import { index, SKILLS } from './evolution/stoneSkills.ts';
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
  assert.deepEqual(connections(cells, 0), []);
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
