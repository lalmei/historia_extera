import assert from 'node:assert/strict';
import test from 'node:test';
import { translationTree } from './i18n/translations.ts';
import { wayState, type TownFacts } from './town/facts.ts';
import { homesFor, isSquare, squared } from './town/houses.ts';
import { layoutOf, layoutSent, received, sendable } from './town/layout.ts';
import { chooseTowns, onGlobe, townWidths } from './town/onMap.ts';
import { fileName, planFile } from './town/saveSvg.ts';
import { changesIn, stateAt } from './town/state.ts';
import { engraved, townShapes } from './town/svg.ts';
import { apart, plan, type PlanInput } from './town/watabou/plan.ts';
import { isInside, middle, type Polygon } from './town/watabou/geometry.ts';
import type { Settlement, TradeRoute } from './types.ts';
import { hasWalls, wallSpans } from './walls.ts';

const route = (over: Partial<TradeRoute> = {}): TradeRoute => ({
  id: 'rte:1', settlementAId: 'set:1', settlementBId: 'set:2', mode: 'Overland', status: 'Active', foundedYear: 20,
  traffic: 0.5, peakTraffic: 0.5, ...over,
});

/** Grows for a century to its peak, halves, and holds. */
const facts = (over: Partial<TownFacts> = {}): TownFacts => {
  const peak = over.peak ?? 6000;
  return {
    id: 'set:1', seed: 42, founded: 1, lastYear: 300, peak, yearly: true, trade: 'Crafts', tradeYear: 40,
    population: (year) => Math.round(year <= 100 ? (peak * year) / 100 : year <= 150 ? peak * (1 - (year - 100) / 100) : peak / 2),
    walls: [{ from: 60, until: 120, lost: 'Sacked' }, { from: 160 }], citadelYear: 30, marketYear: 25, temples: [35],
    ways: [{ angle: -Math.PI / 2, routes: [route()] }, { angle: 0.4, routes: [route({ foundedYear: 50 })] }],
    water: {}, land: { climate: 'temperate', arable: 0.8, woods: [0.1, 0.1, 0.5, 0.5, 0.1, 0.1, 0.1, 0.1] }, ...over,
  };
};

const crosses = ([a, b]: Polygon, [c, d]: Polygon) => {
  const turn = (p: Polygon[0], q: Polygon[0], r: Polygon[0]) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < -1e-9 && turn(c, d, a) * turn(c, d, b) < -1e-9;
};

const middleOf = (shape: Polygon) => middle(shape);

test('the same town gives the same plan', () => {
  assert.deepEqual(layoutOf(facts()).plan, layoutOf(facts()).plan);
  assert.notDeepEqual(layoutOf(facts()).plan, layoutOf(facts({ id: 'set:2' })).plan);
});

test('a plan drawn by the worker is the one the page draws', () => {
  for (const change of [{}, { peak: 4000, population: (year: number) => Math.min(4000, 40 * year) }]) {
    const given = facts(change);
    const away = received(structuredClone(layoutSent(structuredClone(sendable(given)))), given);
    const here = layoutOf(given), written = (layout: unknown) => JSON.parse(JSON.stringify(layout));
    assert.deepEqual(written(away), written(here));
    assert.equal(townShapes(away, stateAt(away, 200), engraved('file')), townShapes(here, stateAt(here, 200), engraved('file')));
    assert.equal(away.country.inSea(away.heart), false);
  }
});

test('every size, wall, citadel and water finds a plan in few tries', () => {
  const waters: PlanInput['water'][] = [{}, { sea: 1 }, { river: { from: 0.3, to: 3.4, near: 1.8 } },
    { sea: 0, river: { from: 3.1, to: 0, near: 4.7 } }, { river: { from: 0.3, to: 3.4, near: 1.8 }, joined: 1.7 }];
  let reduced = 0;
  let all = 0;
  for (const peak of [60, 600, 2500, 8000]) {
    for (const water of waters) {
      for (const walls of [[], [{ from: 50 }], [{ from: 100 }]]) {
        for (const citadelYear of [undefined, 30]) {
          for (let id = 0; id < (peak > 5000 ? 1 : 2); id++) {
            const layout = layoutOf(facts({ id: `set:${id}`, peak, water, walls, citadelYear }));
            all++;
            if (layout.without.some((one) => one !== 'direction')) reduced++;
            assert.ok(layout.attempts <= 64);
          }
        }
      }
    }
  }
  assert.ok(reduced / all < 0.03, `${reduced} of ${all} had to leave something out`);
});

test('no house stands in the water, on another or across the wall', () => {
  for (let id = 0; id < 8; id++) {
    const { plan: drawn, houses } = layoutOf(facts({ id: `set:${id}`, water: { sea: 1 } }));
    const wall = drawn.wall!;
    for (const house of houses) {
      const at = middleOf(house.shape);
      assert.ok(!drawn.sea.some((shape) => isInside(shape, at)), 'in the sea');
      const inside = house.shape.map((v) => isInside(wall.shape, v));
      assert.ok(inside.every((one) => one === inside[0]), 'across the wall');
      assert.ok(!drawn.rivers.some(({ line }) => line.some((v) => isInside(house.shape, v))), 'in the river');
    }
    for (let i = 0; i < houses.length; i++) {
      const at = middleOf(houses[i].shape);
      if (!isInside(houses[i].shape, at)) continue;
      assert.ok(!houses.some((other, j) => j !== i && isInside(other.shape, at)), 'one on another');
    }
  }
});

test('a road from the north comes in from the north', () => {
  for (let id = 0; id < 12; id++) {
    const { plan: drawn, without } = layoutOf(facts({ id: `set:${id}` }));
    if (without.length) continue;
    const gate = drawn.wall!.gates[drawn.gateOf[0]];
    const heart = middleOf(drawn.wards[0].shape);
    assert.ok(apart(Math.atan2(gate.y - heart.y, gate.x - heart.x), -Math.PI / 2) < Math.PI * 0.6);
    // Every gate has its street, in the same order.
    drawn.wall!.gates.forEach((each, i) => assert.equal(drawn.streets[i][0], each));
  }
});

test('the river of a hamlet by the sea has a course to draw', () => {
  const drawn = layoutOf(facts({
    id: 'set:170', seed: 1200, peak: 72, trade: 'Other', ways: [], walls: [], temples: [],
    water: { sea: 2.6179938779914944, river: { from: -2.0032041023654346, to: 2.6179938779914944, near: -0.432407775570538 } },
  }));
  assert.ok(drawn.plan.rivers.length > 0);
  for (const { line } of drawn.plan.rivers) assert.ok(line.length > 1);
});

test('a street that crosses a river does so on a bridge, straight over the water', () => {
  let bridges = 0;
  for (let id = 0; id < 10; id++) {
    const { plan: drawn, houses, temples, lanes } = layoutOf(facts({ id: `set:${id}`, water: { river: { from: 0.3, to: 3.4, near: 1.8 } } }));
    const wet = drawn.rivers.flatMap(({ line }) => line.slice(1).map((v, i) => [line[i], v]));
    const ways = [...drawn.streets, ...drawn.roads.filter((road) => road !== null)];
    for (const way of ways) {
      for (let i = 1; i < way.length; i++) {
        if (!wet.some((side) => crosses([way[i - 1], way[i]], side))) continue;
        assert.ok(drawn.bridges.some(({ from, to }) => [from, to].includes(way[i - 1]) && [from, to].includes(way[i])), 'no bridge');
      }
    }
    for (const { line } of lanes) assert.ok(!wet.some((side) => crosses(line, side)), 'a lane in the water');
    // Nothing is built on a way.
    for (const shape of [...houses.map((house) => house.shape), ...temples.flat()]) {
      for (const way of ways) {
        for (let i = 1; i < way.length; i++) {
          assert.ok(!shape.some((v, k) => crosses([way[i - 1], way[i]], [v, shape[(k + 1) % shape.length]])), 'on a road');
        }
      }
    }
    bridges += drawn.bridges.length;
  }
  assert.ok(bridges > 0);
});

test('no street touches the sea', () => {
  for (let id = 0; id < 8; id++) {
    const { plan: drawn } = layoutOf(facts({ id: `set:${id}`, water: { sea: 1 } }));
    const shore = new Set(drawn.sea.flat());
    for (const way of [...drawn.streets, ...drawn.roads]) assert.ok(!way?.some((v) => shore.has(v)));
  }
});

test('houses fill and empty with the people, and never move', () => {
  const layout = layoutOf(facts());
  const count = (year: number) => stateAt(layout, year).homes;
  assert.ok(count(10) < count(50) && count(50) < count(100));
  assert.ok(count(150) < count(100) && count(150) > 0);
  assert.equal(count(200), count(250));
  assert.equal(stateAt(layout, 150).most, count(100));
  assert.equal(stateAt(layout, 100).most, count(100));
});

test('there is one house for five people, in a hamlet as in a city', () => {
  for (const peak of [12, 80, 300, 1200, 5000, 24_000]) {
    for (const walls of [[], [{ from: 50 }]]) {
      const layout = layoutOf(facts({ peak, walls }));
      assert.equal(layout.houses.length, homesFor(peak));
      assert.equal(stateAt(layout, 150).homes, homesFor(layout.facts.population(150)));
    }
  }
  assert.deepEqual([0, 1, 5, 500].map(homesFor), [0, 1, 1, 100]);
});

test('every house and every keep has square corners', () => {
  for (let id = 0; id < 4; id++) {
    const { houses, castle } = layoutOf(facts({ id: `set:${id}`, water: { sea: 1 } }));
    for (const { shape } of houses) assert.ok(isSquare(shape));
    for (const shape of castle) assert.ok(isSquare(shape));
  }
  const triangle = [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 0, y: 5 }];
  const house = squared(triangle)!;
  assert.ok(isSquare(house) && house.every((v) => v.x > -1e-6 && v.y > -1e-6 && v.x / 12 + v.y / 5 <= 1.001));
  assert.equal(squared([{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 0.6 }, { x: 0, y: 0.6 }]), null);
});

test('nothing stands before its year', () => {
  const layout = layoutOf(facts());
  const early = stateAt(layout, 20);
  assert.deepEqual([early.walls, early.citadel, early.market, early.temples], ['none', false, false, 0]);
  assert.deepEqual([60, 119, 120, 159, 160].map((year) => stateAt(layout, year).walls),
    ['stand', 'stand', 'fallen', 'fallen', 'stand']);
  assert.deepEqual(changesIn(layout.facts, 120), ['Sacked']);
  assert.deepEqual(changesIn(layout.facts, 160), ['WallsRebuilt']);
});

test('an abandoned town is a ruin from its year on', () => {
  const layout = layoutOf(facts({ ended: 200 }));
  assert.equal(stateAt(layout, 199).ruins, false);
  const after = stateAt(layout, 200);
  assert.deepEqual([after.ruins, after.homes, after.population, after.walls], [true, 0, 0, 'fallen']);
});

test('a road follows its routes', () => {
  const way = { angle: 0, routes: [route({ endedYear: 90, road: { grade: 'Paved', builtYear: 40, pavedYear: 70, length: 9, points: [] } })] };
  assert.deepEqual([10, 30, 50, 80, 95].map((year) => wayState(way, year)), ['none', 'path', 'track', 'paved', 'disused']);
});

test('walls fall by a sack, by a recorded earthquake or without a word', () => {
  const town = (isFortified: boolean) => ({ id: 'set:1', foundedYear: 1, isFortified }) as Settlement;
  const event = (kind: string, year: number, what?: string) =>
    ({ kind, year, subject: 'set:1', data: what ? { kind: what } : undefined });
  const raised = event('SettlementFortified', 50);
  const quake = event('DisasterStruck', 70, 'an earthquake');

  assert.deepEqual(wallSpans([raised, event('SettlementSacked', 60)], town(false)), [{ from: 50, until: 60, lost: 'Sacked' }]);
  assert.deepEqual(wallSpans([raised, quake], town(false)), [{ from: 50, until: 70, lost: 'Earthquake' }]);
  assert.deepEqual(wallSpans([raised, quake], town(true)), [{ from: 50 }]);
  assert.deepEqual(wallSpans([raised, quake, event('SettlementFortified', 90)], town(true)),
    [{ from: 50, until: 70, lost: 'Earthquake' }, { from: 90 }]);
  assert.deepEqual(wallSpans([raised, event('SettlementFortified', 90)], town(true)),
    [{ from: 50, until: 90, lost: 'Unknown' }, { from: 90 }]);
  assert.deepEqual(wallSpans([], town(true)), [{ from: 1 }]);
  assert.equal(hasWalls([{ from: 50, until: 60 }], 60), false);
});

test('the saved file stands alone and says its year', () => {
  const layout = layoutOf(facts());
  const state = stateAt(layout, 80);
  const file = planFile(layout, state, 'painted', 'Dunmere & Co, 80', { title: 'Dunmere', below: 'Marché', name: (word) => `<${word}>` }, 'fr');
  assert.match(file, /<title>Dunmere &amp; Co, 80<\/title>/);
  assert.match(file, /Marché/);
  assert.match(file, /&lt;MARKET&gt;/);
  assert.doesNotMatch(file.replace('http://www.w3.org/2000/svg', ''), /var\(|color-mix|https?:|NaN|undefined|Infinity/);
  assert.equal(fileName('Éldra’s Hold', 80), 'eldra-s-hold-80.svg');
  assert.ok(townShapes(layout, state, engraved('file')).length > 1000);
});

test('every word of the plan is in French', () => {
  const [english, french] = ['en', 'fr'].map((language) => translationTree(language as 'fr', 'townPlan'));
  assert.deepEqual(Object.keys(french).sort(), Object.keys(english).sort());
});

test('towns on the map never lie on one another, and the widest are drawn first', () => {
  const towns = [{ id: 'a', x: 1, y: 50, peak: 20_000 }, { id: 'b', x: 99, y: 50, peak: 80 }, { id: 'c', x: 50, y: 50, peak: 20_000 }];
  const widths = townWidths(towns, true);
  // Two apart over the seam.
  assert.ok(widths.get('a')! / 2 + widths.get('b')! / 2 < 2);
  assert.ok(widths.get('c')! > 4);
  assert.ok(townWidths(towns, false).get('a')! > 4);

  const chosen = chooseTowns([10, 30, 200, 70].map((pixels) => ({ pixels })));
  assert.deepEqual(chosen.map(({ town, detail }) => [town.pixels, detail]), [[200, 'plan'], [70, 'plan'], [30, 'silhouette']]);
  const many = chooseTowns(Array.from({ length: 60 }, (_, i) => ({ pixels: 100 + i })));
  assert.deepEqual([many.length, many.filter(({ detail }) => detail === 'plan').length], [40, 10]);
});

test('on the globe a town keeps its shape, and is left out at the edge', () => {
  // Seen from straight above the equator, half way round.
  const project = ({ x, y }: { x: number; y: number }) => {
    const [lon, lat] = [((x - 50) / 50) * Math.PI, ((50 - y) / 100) * Math.PI];
    return Math.cos(lat) * Math.cos(lon) <= 0 ? null : { x: 50 + 50 * Math.cos(lat) * Math.sin(lon), y: 50 - 50 * Math.sin(lat) };
  };
  const [a, b, c, d] = onGlobe({ x: 50, y: 50 }, project)!.matrix;
  assert.ok(Math.abs(a - d) < 0.01 && Math.abs(b) < 0.01 && Math.abs(c) < 0.01);
  assert.equal(onGlobe({ x: 74, y: 50 }, project), null);
  assert.equal(onGlobe({ x: 90, y: 50 }, project), null);
});

test('a large plan is quick', () => {
  const start = performance.now();
  for (let seed = 1; seed <= 5; seed++) {
    try {
      plan({ seed: seed * 977, wards: 40, walled: 24, citadel: false, market: true, temples: 2, trade: 'Trade', ways: [0, 2, 4], water: {} });
    } catch {
      // Only the time matters here.
    }
  }
  assert.ok((performance.now() - start) / 5 < 1000);
});
