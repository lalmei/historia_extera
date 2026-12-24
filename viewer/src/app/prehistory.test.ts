import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLUMNS,
  ROWS,
  STRIDE,
  FIRST_SKILL,
  habitats,
  emergence,
  stoneAge,
  describe,
  century,
} from './evolution/stoneAgeModel.ts';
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
  assert.deepEqual(emergence(habitats(terrain, true), 1).origins, []);
});

test('emergence pauses at the first threshold and is seed-specific', () => {
  const cells = habitats(land(), true);
  const life = emergence(cells, 199485411);
  assert.deepEqual(life, emergence(cells, 199485411));
  assert.notDeepEqual(life.origins, emergence(cells, 199485412).origins);
  assert.equal(Math.max(...life.learning.at(-1)!), 1);
  assert.ok(Math.max(...life.learning.at(-2)!) < 1);
});

test('10,000 years equals 100 centuries, including migration, learning and scrubbing', () => {
  const cells = habitats(land(), true);
  const run = stoneAge(cells, emergence(cells, 42));
  let current = run(0).slice();
  const original = current.slice();
  for (let i = 0; i < 100; i++) {
    const next = new Float64Array(current.length);
    century(cells, current, next);
    current = next;
  }
  assert.deepEqual(current, run(10));
  assert.deepEqual(original, run(0));
  assert.ok(describe(current).occupied > describe(original).occupied);
  assert.ok(describe(current).shared > 0);
  assert.ok(describe(current).skills.every((value, i) => value > describe(original).skills[i]));
  for (let i = 0; i < current.length; i += STRIDE) {
    if (!current[i]) continue;
    const shares = current.slice(i + 1, i + FIRST_SKILL);
    assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
});
