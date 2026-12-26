import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruinsOf } from '../../dev/game/ruins.mjs';
import { beastsBack, bridgesStand, decayOf, overgrowth, stateIn, wayLeft } from './features/decay.ts';
import type { EmptyWay, ExportReclaim, WildLand } from './features/reclaim.ts';
import type { ExportRuins, Remain, Ruin } from './features/ruins.ts';
import { landLine, partsIn, stillThere, traceLine } from './features/ruinText.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };
import { solidTown } from './town/solid.ts';
import { layoutOf } from './town/layout.ts';
import { paintedShapes, townGround, townSilhouette } from './town/painted.ts';
import { stateAt } from './town/state.ts';
import { engraved, townShapes } from './town/svg.ts';
import type { TownFacts } from './town/facts.ts';

const wood: WildLand = { biome: 'TemperateForest', becomes: 'Wood', scrubAfter: 8, grownAfter: 70, beasts: [{ beast: 'deer', after: 5 }, { beast: 'wolf', after: 25 }] };
const part = (kind: Remain['kind'], lasts: number, more: Partial<Remain> = {}): Remain => ({ kind, material: 'Timber', since: 200, worn: 0, lasts, state: 'Whole', ...more });
const remains = [part('Houses', 60), part('Walls', 1200, { material: 'Stone' }), part('Temple', 120), part('Graves', 1500)];
const paved: EmptyWay = { id: 'rte:0', since: 200, surface: 'Paved', fadesAfter: 420, bridgesFallAfter: 220 };
const ruin: Ruin = {
  id: 'set:0', cause: 'Plague', year: 200, causeEventIds: [0, 1], heightYear: 100, heightPeople: 1500, endPeople: 40, state: 'Whole', remains,
  traces: [{ kind: 'PlagueDead', eventId: 0 }, { kind: 'Hunger', eventId: 0, until: 193 }, { kind: 'Disaster', eventId: 2 }],
  leftBehind: [{ workId: 'art:0', copy: true, year: 200 }],
};

const world = (features: { ruins?: ExportRuins; reclaim?: ExportReclaim } | undefined) => ({
  features, meta: { endYear: 200 }, regions: [{ id: 'reg:0', biome: 'TemperateForest' }],
  settlements: [
    { id: 'set:0', name: 'Marrow', regionId: 'reg:0', abandonedYear: 200, x: 10, z: 20 },
    { id: 'set:1', name: 'Tobbin', regionId: 'reg:0', x: 40, z: 20 },
  ],
  holySites: [], artifacts: [{ id: 'art:0', name: 'Book of Reeds' }], figures: [],
  events: [{ year: 190, data: {} }, { year: 200, data: {} }, { year: 150, data: { kind: 'an earthquake' } }],
  tradeRoutes: [{ id: 'rte:0', settlementAId: 'set:0', settlementBId: 'set:1', road: { points: [10, 20, 25, 25, 40, 20] } }],
}) as never;
const reclaim: ExportReclaim = { mostYears: 500, lands: [wood], regions: [{ id: 'reg:0', since: 200 }], towns: [{ id: 'set:0', since: 200, siltsAfter: 100 }], ways: [paved] };

test('things wear away by the rule of the engine', () => {
  assert.deepEqual([200, 211, 212, 232, 233, 259, 260, 700].map((year) => stateIn(part('Houses', 60), year)),
    ['Whole', 'Whole', 'Broken', 'Broken', 'Footings', 'Footings', 'Mound', 'Mound']);
  assert.equal(stateIn(part('Walls', 1200, { worn: 0.35 }), 200), 'Broken');
});

test('the wild comes back in its own time', () => {
  assert.deepEqual([0, 4, 8, 34, 35, 70].map((years) => overgrowth(wood, years)), [0, 1, 1, 1, 2, 3]);
  assert.deepEqual([0, 5, 25].map((years) => beastsBack(wood, years).length), [0, 1, 2]);
  assert.equal(wayLeft(paved, 200), 1);
  assert.equal(wayLeft(paved, 620), 0);
  assert.deepEqual([419, 420].map((year) => bridgesStand(paved, year)), [true, false]);
});

test('a world made without them says nothing, and one without ruins has an empty list', () => {
  assert.equal(decayOf(world(undefined)), null);
  assert.equal(decayOf(world({ ruins: {} }))!.townIn('set:0', 300), undefined);
});

test('only what is abandoned wears, and only after its end', () => {
  const decay = decayOf(world({ ruins: { places: [ruin] }, reclaim }))!;
  assert.equal(decay.townIn('set:1', 400), undefined);
  assert.equal(decay.townIn('set:0', 199), undefined);
  assert.deepEqual(decay.townIn('set:0', 300), { houses: 'Mound', walls: 'Whole', keep: undefined, temples: 'Footings', bridges: false, fields: 3, becomes: 'Wood' });
  // While the history lasts the fields are left as the plan has them.
  assert.equal(decay.townIn('set:0', 200)!.fields, 0);
  assert.equal(decay.waySeen(['rte:0'], 410), 0.5);
  assert.equal(decay.waySeen(['rte:0', 'rte:9'], 900), 1, 'a route still in use keeps its road');
  assert.deepEqual(['set:0', 'set:1'].map((id) => decay.left(id)), [true, false]);
  assert.deepEqual([299, 300].map((year) => decay.silted('set:0', year)), [false, true]);
  assert.equal(decayOf(world({ reclaim: { ...reclaim, towns: [{ id: 'set:0', since: 200, remains }] } }))!.townIn('set:0', 300)!.houses, 'Mound');
});

test('the words are there in both languages', () => {
  const keys = (part: object, at = ''): string[] => Object.entries(part).flatMap(([key, value]) => (typeof value === 'string' ? [at + key] : keys(value, `${at}${key}.`)));
  assert.deepEqual(keys(en.ruins), keys(fr.ruins));
  assert.deepEqual(keys(en.reclaim), keys(fr.reclaim));
  const { events } = world(undefined) as { events: never[] };
  assert.deepEqual(ruin.traces!.map((trace) => traceLine(trace, events, 'en')), [
    'Many graves from the plague of 190.', 'Many graves from the hungry years, 190 to 193.', 'The damage done by an earthquake in 150.',
  ]);
  for (const trace of ruin.traces!) assert.doesNotMatch(traceLine(trace, events, 'fr'), /trace|\{|undefined/);
  assert.equal(stillThere(remains, 300, 'en'), 'Town walls, Temple, Graves');
  assert.equal(partsIn([...remains, part('Temple', 900)], 300).find(({ kind }) => kind === 'Temple')!.state, 'Whole', 'the best kept of two');
  assert.equal(landLine(wood, 80, 'fr'), 'de nouveau la forêt · de retour : cerfs, loups');
});

test('the game export has the ruins and the faded roads in blocks', () => {
  const place = (x: number, z: number) => (x < 30 ? { x: x * 10, z: z * 10 } : undefined);
  const map = { after: 100, place, town: (id: string) => (id === 'set:0' ? { x: 111, z: 222 } : undefined) };
  const found = ruinsOf(world({ ruins: { places: [ruin, { ...ruin, id: 'set:1' }] }, reclaim }), map);
  assert.equal(found.ruins.length, 1, 'a place outside of the map is left out');
  const [one] = found.ruins;
  assert.deepEqual([one.x, one.z, one.yearsEmpty, one.state!.key, one.land!.fields, one.land!.harbourSilted], [111, 222, 100, 'Broken', 'grown', true], 'the walls still stand over the houses');
  assert.equal(one.stands.find(({ part }: { part: string }) => part === 'Walls')!.fr, 'Remparts, en bon état');
  assert.deepEqual(one.leftBehind, [{ name: 'Book of Reeds', copy: true, year: 200 }]);
  assert.deepEqual(found.roads.map(({ line, left, bridgesStand: stand }: { line: number[][]; left: number; bridgesStand: boolean }) => [line, left, stand]), [[[[100, 200], [250, 250]], 0.76, true]]);
  assert.throws(() => ruinsOf(world(undefined), map), /--with ruins/);
  assert.throws(() => ruinsOf(world({ ruins: { places: [ruin] } }), map), /reclaim/);
});

const facts: TownFacts = {
  id: 'set:0', seed: 5, founded: 1, ended: 200, lastYear: 200, peak: 1500, population: () => 1500, yearly: true, trade: 'Farming', tradeYear: 1,
  walls: [{ from: 50 }] as TownFacts['walls'], marketYear: 20, temples: [30],
  ways: [{ angle: 0, routes: [{ id: 'rte:0', foundedYear: 10, endedYear: 200, road: { builtYear: 20 } } as never] }],
  water: {} as TownFacts['water'], land: { climate: 'temperate', arable: 0.8, woods: [0, 0, 0, 0, 0, 0, 0, 0] },
};

test('a plan is the same as before without decay, and is taken over with it', () => {
  const layout = layoutOf(facts), decay = decayOf(world({ ruins: { places: [ruin] }, reclaim }))!;
  assert.equal(stateAt(layout, 200).decay, undefined);
  assert.equal(stateAt(layout, 200, null).walls, 'fallen');
  assert.equal(stateAt(layout, 150, decay).ruins, false);

  const at = (year: number) => stateAt(layout, year, decay);
  assert.equal(at(200).walls, 'stand');
  assert.equal(at(2000).walls, 'none');
  assert.deepEqual([at(200).ways[0], at(700).ways[0]], ['disused', 'none']);
  for (const year of [200, 230, 300, 700]) {
    for (const drawn of [townShapes(layout, at(year), engraved('file')), paintedShapes(layout, at(year)), paintedShapes(layout, at(year), false),
      townSilhouette(layout, at(year)), townGround(layout, at(year), '#88aa66', undefined, 512)]) assert.doesNotMatch(drawn, /NaN|undefined/);
    const solid = solidTown(layout, at(year), 'whole');
    assert.ok(solid.position.every(Number.isFinite));
    assert.ok(solid.index.every((i) => 3 * i < solid.position.length));
  }
  // The drawing changes by stages, so a slider does not build a town again for every year.
  const seen = new Set(Array.from({ length: 501 }, (_, i) => JSON.stringify({ ...at(200 + i), year: 0 })));
  assert.ok(seen.size <= 15, `${seen.size} drawings`);
});
