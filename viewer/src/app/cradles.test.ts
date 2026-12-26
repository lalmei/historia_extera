import assert from 'node:assert/strict';
import test from 'node:test';
import { distantHomes, homesOf, lands, regionsOf } from './evolution/cradles.ts';
import {
  COLUMNS, emergence, found, habitats, homelands, ROWS, stoneAge, startAt,
} from './evolution/stoneAgeModel.ts';
import { stoneInheritance } from './evolution/stoneInheritance.ts';
import type { PlanetTerrain } from './evolution/terrain.ts';

/** Three lands of 30, 20 and 12 columns, a wide sea apart, and an islet beside the first. */
function planet(): PlanetTerrain {
  const n = COLUMNS * ROWS;
  const ocean = new Uint8Array(n);
  const isLand = (x: number) => (x >= 5 && x < 35) || (x >= 50 && x < 70) || (x >= 90 && x < 102) || x === 37;
  for (let i = 0; i < n; i++) {
    const y = Math.floor(i / COLUMNS);
    ocean[i] = Number(!isLand(i % COLUMNS) || y < 20 || y > 40);
  }
  return {
    width: COLUMNS, height: ROWS, ocean, lake: new Uint8Array(n),
    heightM: new Int16Array(n).fill(100),
    temperatureC: new Float32Array(n).fill(17),
    rainfallMm: new Float32Array(n).fill(1100),
  };
}
const terrain = planet();
const cells = habitats(terrain, true);
const column = (region: number) => Math.floor(cells[region].x * COLUMNS);

test('lands are told apart by the sea and not by a desert', () => {
  assert.deepEqual(lands(cells, terrain, true).map((land) => land.length), [30 * 21, 20 * 21, 12 * 21, 21]);
  const dry = planet();
  for (let i = 0; i < dry.rainfallMm.length; i++) if (i % COLUMNS === 20) dry.rainfallMm[i] = 10;
  assert.equal(lands(habitats(dry, true), dry, true).length, 4);
});

test('every large distant land gets one homeland, and a known homeland keeps its land', () => {
  const homes = distantHomes(cells, terrain, true, 3);
  assert.equal(homes.length, 3);
  assert.deepEqual(homes.map((home) => (column(home) < 40 ? 0 : column(home) < 80 ? 1 : 2)), [0, 1, 2]);
  const known = cells.findIndex((cell) => Math.floor(cell.x * COLUMNS) === 95);
  const kept = distantHomes(cells, terrain, true, 3, [known]);
  assert.equal(kept[0], known);
  assert.equal(kept.length, 3);
  assert.equal(kept.filter((home) => column(home) >= 90).length, 1);
});

test('the islands of an archipelago share one homeland', () => {
  const islands = planet();
  // Cut the smallest land in three, each piece too small to count alone.
  for (let i = 0; i < islands.ocean.length; i++) if ([94, 97].includes(i % COLUMNS)) islands.ocean[i] = 1;
  const homes = distantHomes(habitats(islands, true), islands, true, 3);
  assert.equal(homes.length, 3);
});

test('a homeland learns at the same pace however it was chosen', () => {
  const best = emergence(cells, 8);
  assert.deepEqual(startAt(cells, 8, [best.origin]), best);
  assert.deepEqual(homelands(startAt(cells, 8, [])), []);
});

test('each homeland starts a people and a tradition of its own, kept by the inheritance', () => {
  const homes = distantHomes(cells, terrain, true, 3);
  const life = startAt(cells, 3, homes);
  const first = found(life);
  assert.equal(first.ledger.initial, 360);
  assert.deepEqual(first.cultures.map((one) => [one.id, one.parent, one.region]), homes.map((home, id) => [id, null, home]));
  const age = stoneAge(cells, life);
  const roots = age(5).cultures.filter((one) => one.parent === null);
  assert.equal(roots.length, 3);
  const census = stoneInheritance(cells, age, 5, 3, true);
  assert.deepEqual(census.cultures.filter((one) => one.parent === null).map((one) => one.region), homes);
});

test('a world opens its prehistory where its own record puts the first people', () => {
  const base = { world: { minX: 0, minZ: 0, width: 1000, height: 1000 }, settlements: [] };
  const data = (extra: object) => ({ ...base, ...extra }) as unknown as Parameters<typeof homesOf>[0];
  assert.equal(homesOf(data({})), undefined);
  assert.deepEqual(regionsOf(cells, undefined), []);

  const root = { id: 0, before: 9, x: 60.5 / COLUMNS, z: 30.5 / ROWS, skill: 'fishing' };
  const peoples = [{ id: 'a', name: 'Tobbin', civilizationId: 'civ:0' }];
  const told = homesOf(data({ authored: { peoples, origins: { cultures: [root, { ...root, id: 1, parent: 0, x: 0 }] } } }));
  assert.deepEqual(regionsOf(cells, told).map(column), [60]);

  const town = (civilizationId: string, foundedYear: number, x: number) => ({ civilizationId, foundedYear, x, z: 480 });
  const settled = homesOf(data({
    authored: { peoples }, settlements: [town('civ:0', 40, 100), town('civ:0', 12, 740), town('civ:1', 1, 100)],
  }));
  assert.deepEqual(regionsOf(cells, settled).map(column), [94]);

  const cultures = [{ parent: null, region: 7 }, { parent: 0, region: 8 }, { parent: null, region: 9 }];
  assert.deepEqual(regionsOf(cells, homesOf(data({ prehistory: { census: { cultures } } }))), [7, 9]);
});
