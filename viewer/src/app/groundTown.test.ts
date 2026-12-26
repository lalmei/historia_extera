import assert from 'node:assert/strict';
import test from 'node:test';
import type { Climate, TownFacts } from './town/facts.ts';
import { layoutOf } from './town/layout.ts';
import { townGround } from './town/painted.ts';
import { stateAt } from './town/state.ts';
import { path } from './town/svg.ts';
import type { TradeRoute } from './types.ts';

const route = (foundedYear: number): TradeRoute => ({
  id: 'rte:1', settlementAId: 'set:1', settlementBId: 'set:2', mode: 'Overland', status: 'Active', foundedYear, traffic: 0.5, peakTraffic: 0.5,
});
const facts = (climate: Climate, over: Partial<TownFacts> = {}): TownFacts => ({
  id: 'set:1', seed: 42, founded: 1, lastYear: 300, peak: 2500, yearly: true, trade: 'Fishing', tradeYear: 40,
  population: (year) => Math.min(2500, 25 * year), walls: [{ from: 60 }], citadelYear: 30, marketYear: 25, temples: [35],
  ways: [{ angle: Math.PI, routes: [route(20)] }, { angle: -1.6, routes: [route(80)] }],
  water: { sea: 0.2 }, land: { climate, arable: 0.8, woods: [0.1, 0.1, 0.5, 0.5, 0.1, 0.1, 0.1, 0.1] }, ...over,
});
const hue = '#7a8450';

test('the ground of a town is a whole picture of numbers and plain colours', () => {
  for (const climate of ['temperate', 'cold', 'snow', 'dry', 'tropical'] as const) {
    for (const water of [{}, { sea: 0.2 }, { river: { from: 0.3, to: 3.4, near: 1.8 } }]) {
      const layout = layoutOf(facts(climate, { water }));
      const svg = townGround(layout, stateAt(layout, 200), hue, undefined, 512);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-\d. ]+" width="512" height="512">(<path [^<>]*\/>)+<\/svg>$/);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
      // A name given twice, and no browser shows the picture.
      for (const [tag] of svg.matchAll(/<[^>]+>/g)) {
        const names = [...tag.matchAll(/ ([\w-]+)=/g)].map(([, name]) => name);
        assert.equal(new Set(names).size, names.length, tag.slice(-200));
      }
      assert.ok(svg.includes(`fill="${hue}"`));
      assert.equal(svg, townGround(layout, stateAt(layout, 200), hue, undefined, 512));
    }
  }
});

test('nothing that stands is painted on the ground', () => {
  const layout = layoutOf(facts('temperate'));
  const svg = townGround(layout, stateAt(layout, 200), hue, undefined, 512);
  for (const { shape } of layout.houses) assert.ok(!svg.includes(path(shape, true)));
  for (const shape of [...layout.castle, ...layout.temples.flat()]) assert.ok(!svg.includes(path(shape, true)));
});

test('roads and yards come with the years, and the sea takes the colour it is given', () => {
  const layout = layoutOf(facts('temperate'));
  const at = (year: number) => townGround(layout, stateAt(layout, year), hue, '#102030', 512);
  assert.notEqual(at(10), at(50));
  assert.notEqual(at(70), at(90));
  assert.ok(at(90).includes('#102030'));
});
