import assert from 'node:assert/strict';
import test from 'node:test';
import { beginFarming, farmingCentury, lifeOf, worth } from './evolution/farmingModel.ts';
import { findOrigins, inWindow } from './evolution/origins.ts';
import { century, COLUMNS, emergence, found, habitats, ROWS } from './evolution/stoneAgeModel.ts';
import type { PlanetTerrain } from './evolution/terrain.ts';

function planet(rain = 40, herd = 1): PlanetTerrain {
  const n = COLUMNS * ROWS;
  return {
    width: COLUMNS,
    height: ROWS,
    heightM: new Int16Array(n).fill(100),
    temperatureC: new Float32Array(n).fill(17),
    rainfallMm: new Float32Array(n).fill(900),
    lake: new Uint8Array(n),
    // One small continent.
    ocean: Uint8Array.from({ length: n }, (_, i) => {
      const x = i % COLUMNS, y = Math.floor(i / COLUMNS);
      return x >= 40 && x < 50 && y >= 26 && y < 36 ? 0 : 1;
    }),
    food: { wild: new Float32Array(n).fill(0.1), fish: new Float32Array(n) },
    farming: {
      rain: new Float32Array(n).fill(rain),
      flood: new Float32Array(n).fill(rain),
      herd: new Float32Array(n).fill(herd),
    },
  };
}
const whole = { west: 0, north: 0, width: 1, height: 1, turned: false };

test('nobody farms land that would not feed them better than gathering', () => {
  const poor = habitats(planet(0.5, 0.1), true);
  assert.equal(poor.some((cell) => worth(cell, 'crops') || worth(cell, 'herds')), false);
  assert.equal(worth(habitats(planet(), true)[0], 'crops'), true);
  assert.equal(findOrigins(planet(0.5, 0.1), whole, 4, 'p', 60).places.every((p) => p.life === 'gathering'), true);
});

test('farming begins somewhere, spreads to the neighbours and feeds more people', () => {
  const cells = habitats(planet(), true);
  const stone = found(emergence(cells, 5));
  for (let i = 0; i < 150; i++) century(cells, stone, 5);
  const people = () => [...age.frame.bands.values()].reduce((sum, band) => sum + band.people, 0);
  const age = beginFarming(stone);
  const before = people(), bands = new Map(stone.bands);
  for (let i = 0; i < 80; i++) farmingCentury(cells, age, 5);
  assert.ok(age.hearths.length > 0);
  assert.ok(people() > before * 5);
  assert.ok([...age.frame.bands.keys()].filter((i) => lifeOf(cells, age, i, 5) === 'farming').length > cells.length / 2);
  for (const band of age.frame.bands.values()) assert.ok(Number.isInteger(band.people) && band.people > 0);
  assert.deepEqual(stone.bands, bands, 'the Stone Age keeps its last frame');
});

test('those whom fields feed leave the wild alone', () => {
  const cells = habitats(planet(), true);
  const stone = found(emergence(cells, 5));
  for (let i = 0; i < 100; i++) century(cells, stone, 5);
  const [region] = stone.bands.keys();
  const game = (grown: number) => {
    const frame = structuredClone(stone);
    century(cells, frame, 5, { agriculture: false, grown: () => grown });
    return frame.stocks.get(region)!.game;
  };
  assert.ok(game(100_000) > game(0));
});

test('the first people appear inside the window and every culture has its ancestors', () => {
  const window = { west: 40 / COLUMNS, north: 26 / ROWS, width: 5 / COLUMNS, height: 10 / ROWS, turned: false };
  const origins = findOrigins(planet(), window, 9, 'p', 200);
  assert.deepEqual(origins, findOrigins(planet(), window, 9, 'p', 200));
  const known = new Map(origins.cultures.map((culture) => [culture.id, culture]));
  for (const place of origins.places) assert.ok(known.has(place.culture));
  for (const culture of origins.cultures) {
    assert.ok(culture.parent === null || known.get(culture.parent)!.before >= culture.before);
    assert.ok(culture.x >= 0 && culture.x <= 1 && culture.z >= 0 && culture.z <= 1);
  }
  const first = origins.cultures.find((culture) => culture.parent === null)!;
  assert.equal(first.before, 28_000);
  assert.deepEqual(origins.eras, [
    { id: 'firstPeople', from: 28_000, to: 8000 },
    { id: 'farming', from: 8000, to: 0 },
  ]);
});

test('a window may cross the edge of the map and be turned half round', () => {
  const window = { west: 0.9, north: 0.5, width: 0.2, height: 0.25, turned: true };
  assert.deepEqual(inWindow(window, { x: 0.05, y: 0.55 }), { x: 0.25, z: 0.8 });
  assert.equal(inWindow(window, { x: 0.5, y: 0.55 }), null);
});
