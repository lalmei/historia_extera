import assert from 'node:assert/strict';
import test from 'node:test';
import { found, type Habitat } from './evolution/stoneAgeModel.ts';
import { foodSupply, harvest, survival } from './evolution/stoneEcology.ts';
import { index } from './evolution/stoneSkills.ts';

const cell: Habitat = {
  x: 0.5, y: 0.5, quality: 0.8, temperature: 15, rain: 1000,
  wild: 0.23, game: 0.05, fish: 0.15, rainfed: 1.6,
  coast: true, lakeside: false, neighbors: [], straits: [],
};
const residents = () => found({ origin: 0, seed: 7, learning: [1] }).bands.get(0)!;

test('gathering, hunting and fishing use separate resources, even on rich cropland', () => {
  const s = residents().skills;
  const fresh = foodSupply(cell, s, 100, 7);
  assert.equal(fresh.crops, 0);
  assert.equal(fresh.total, fresh.plants + fresh.game + fresh.water);
  for (const [skill, source] of [
    [index.foraging, 'plants'], [index.hunting, 'game'], [index.fishing, 'water'],
  ] as const) {
    const adapted = s.slice();
    adapted[skill] = 1;
    const supply = foodSupply(cell, adapted, 100, 7);
    for (const key of ['plants', 'game', 'water'] as const) {
      if (key === source) assert.ok(supply[key] > fresh[key]);
      else assert.equal(supply[key], fresh[key]);
    }
  }
  assert.equal(foodSupply({ ...cell, game: 0 }, s, 100, 7).game, 0);
  assert.equal(foodSupply({ ...cell, game: cell.wild }, s, 100, 7).plants, 0);
});

test('intense use depletes stocks and a vacancy allows recovery without changing prior snapshots', () => {
  const b = residents();
  const fresh = foodSupply(cell, b.skills, 100, 7);
  const light = harvest(cell, b, fresh, 100);
  b.people = Math.round(fresh.total * 2);
  const heavy = Object.freeze(harvest(cell, b, fresh, 100));
  for (const key of ['plants', 'game', 'fish'] as const) {
    assert.ok(heavy[key] > 0 && heavy[key] < light[key] && light[key] < 1);
  }
  const recent = foodSupply(cell, b.skills, 200, 7, heavy);
  assert.ok(recent.total < foodSupply(cell, b.skills, 200, 7).total);
  const rested = foodSupply(cell, b.skills, 5100, 7, heavy);
  const undisturbed = foodSupply(cell, b.skills, 5100, 7);
  assert.ok(Math.abs(rested.total / undisturbed.total - 1) < 1e-6);
  const again = harvest(cell, b, recent, 200, heavy);
  assert.ok(again.game < heavy.game);
  assert.equal(heavy.year, 100);
});

test('storage and shelter soften scarcity, and food shortages cause net decline', () => {
  const cold = { ...cell, temperature: -3 };
  const b = residents();
  const scarce = foodSupply(cold, b.skills, 100, 7);
  assert.ok(scarce.total < foodSupply(cell, b.skills, 100, 7).total);
  b.skills[index.preservation] = b.skills[index.shelter] = 1;
  assert.ok(foodSupply(cold, b.skills, 100, 7).total > scarce.total);
  const count = (room: number) => survival(cell, b, room, () => 0.51).people;
  assert.equal(count(0), 0);
  assert.ok(count(b.people / 2) < b.people);
  assert.ok(count(b.people * 2) > b.people);
  assert.equal(count(b.people), b.people);
});
