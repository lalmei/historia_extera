import assert from 'node:assert/strict';
import test from 'node:test';
import type { Climate, TownFacts } from './town/facts.ts';
import { layoutOf } from './town/layout.ts';
import { solidTown, type Solid } from './town/solid.ts';
import { stateAt } from './town/state.ts';

/** Grows for a century, then holds. */
const facts = (over: Partial<TownFacts> = {}): TownFacts => {
  const peak = over.peak ?? 3000;
  return {
    id: 'set:1', seed: 42, founded: 1, lastYear: 300, peak, yearly: true, trade: 'Trade', tradeYear: 40,
    population: (year) => Math.round(peak * Math.min(1, year / 100)),
    walls: [{ from: 60, until: 120, lost: 'Sacked' }], citadelYear: 30, marketYear: 25, temples: [35],
    ways: [{ angle: -Math.PI / 2, routes: [] }, { angle: 0.4, routes: [] }],
    water: { sea: 2, river: { from: 5, to: 2, near: 0.5 } },
    land: { climate: 'temperate', arable: 0.8, woods: [0.1, 0.1, 0.5, 0.5, 0.4, 0.1, 0.1, 0.1] }, ...over,
  };
};
const climates: Climate[] = ['temperate', 'cold', 'snow', 'dry', 'tropical'];
const countOf = ({ position }: Solid) => position.length / 3;
/** Corners of house walls, which only houses, temples and keeps with roofs have. */
const lived = ({ colour }: Solid) => colour.filter((v, i) => i % 4 === 3 && v === 255).length;

function check({ position, normal, colour, wall, index }: Solid) {
  const count = position.length / 3;
  assert.equal(normal.length, 4 * count);
  assert.equal(colour.length, 4 * count);
  assert.equal(wall.length, 2 * count);
  assert.ok(position.every(Number.isFinite) && wall.every(Number.isFinite));
  assert.ok(position.every((v, i) => i % 3 !== 2 || v >= 0), 'below the ground');
  assert.ok(index.every((i) => i < count));
  let wrong = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const [ax, ay, az] = position.subarray(3 * a, 3 * a + 3);
    const [ux, uy, uz] = [position[3 * b] - ax, position[3 * b + 1] - ay, position[3 * b + 2] - az];
    const [vx, vy, vz] = [position[3 * c] - ax, position[3 * c + 1] - ay, position[3 * c + 2] - az];
    const out = (uy * vz - uz * vy) * normal[4 * a] + (uz * vx - ux * vz) * normal[4 * a + 1] + (ux * vy - uy * vx) * normal[4 * a + 2];
    if (!(out > 0)) wrong++;
  }
  assert.equal(wrong, 0, 'faces that look inwards');
}

test('every face looks outwards and nothing is below the ground', () => {
  for (const climate of climates) {
    const layout = layoutOf(facts({ peak: 1500, land: { ...facts().land, climate } }));
    for (const year of [10, 110, 200]) for (const detail of ['whole', 'simple'] as const) check(solidTown(layout, stateAt(layout, year), detail));
  }
  const gone = layoutOf(facts({ peak: 1500, ended: 150 }));
  check(solidTown(gone, stateAt(gone, 160), 'whole'));
});

test('a town grows, and far off it is simpler', () => {
  const layout = layoutOf(facts());
  const at = (year: number, detail: 'whole' | 'simple' = 'whole') => solidTown(layout, stateAt(layout, year), detail);
  assert.ok(lived(at(100)) > 2 * lived(at(20)));
  assert.ok(countOf(at(100, 'simple')) < 0.8 * countOf(at(100)));
  assert.deepEqual(at(100), at(100));
});

test('walls stand from the year they were raised until they are lost', () => {
  const layout = layoutOf(facts());
  const { wall } = layout.plan;
  assert.ok(wall);
  // The highest thing over the middle of a side of the wall.
  const i = wall.stands.indexOf(true);
  const [a, b] = [wall.shape[i], wall.shape[(i + 1) % wall.shape.length]];
  const near = (year: number) => {
    const { position } = solidTown(layout, { ...stateAt(layout, year), homes: 0, most: 0 }, 'simple');
    let high = 0;
    for (let k = 0; k < position.length; k += 3) {
      const [x, y] = [position[k], -position[k + 1]];
      if (Math.hypot(x - a.x, y - a.y) < 1 || Math.hypot(x - b.x, y - b.y) < 1) high = Math.max(high, position[k + 2]);
    }
    return high;
  };
  assert.ok(near(59) < 3 && near(60) >= 3.4 && near(130) < 3);
});

test('a ruin has no roofs and no lit windows', () => {
  const layout = layoutOf(facts({ ended: 150, land: { ...facts().land, woods: [0, 0, 0, 0, 0, 0, 0, 0] } }));
  layout.country = { ...layout.country, trees: [], orchards: [], canopy: [], woods: [] };
  const { position, ...rest } = solidTown(layout, stateAt(layout, 160), 'whole');
  assert.equal(lived({ position, ...rest }), 0);
  assert.ok(position.length > 0 && position.every((v, i) => i % 3 !== 2 || v < 1.7));
});

test('the largest town stays small enough to draw', (t) => {
  for (const [name, peak] of [['hamlet', 80], ['capital', 35000]] as const) {
    const layout = layoutOf(facts({ peak }));
    const state = stateAt(layout, 110);
    const from = performance.now();
    const [whole, simple] = (['whole', 'simple'] as const).map((detail) => countOf(solidTown(layout, state, detail)));
    t.diagnostic(`${name}: ${state.homes} houses, ${whole} and ${simple} corners, ${Math.round(performance.now() - from)} ms for both`);
    assert.ok(whole < 450_000 && simple < whole);
  }
});
