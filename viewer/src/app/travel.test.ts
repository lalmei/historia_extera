import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  journeyText, legDays, MEANS, onTheWay, ROAD_SEASONS, RoadNet, totalDays, type ExportTravel, type RoadLeg, type RoadWorld,
} from './features/travel.ts';
import { crossroads, type DrawnRoad, type Sheet, type Site } from './features/crossroads.ts';
import { partOfLine } from './journey.ts';
import { plain } from './features/placeText.ts';
import en from './i18n/lang/en.json' with { type: 'json' };

const road = (id: string, days: number, more: Partial<RoadLeg> = {}): RoadLeg => ({ id, days, length: days * 12, by: 'Land', surface: 'Path', winter: 100, ...more });
const routes: Record<string, [string, string]> = {
  'rte:1': ['set:1', 'set:2'], 'rte:2': ['set:2', 'set:3'], 'rte:3': ['set:1', 'set:3'], 'rte:4': ['set:1', 'set:4'], 'rte:5': ['set:4', 'set:3'],
};
const travel: ExportTravel = {
  unitsPerDay: 12,
  roads: [
    road('rte:1', 10, {
      surface: 'Paved',
      met: [{ at: 2, kind: 'Border', id: 'civ:2', from: 'civ:1' }, { at: 3, kind: 'Empty', days: 4, id: 'reg:1' }, { at: 8, kind: 'Bridge', id: 'reg:2' }],
      halts: [{ at: 3, kind: 'Inn', name: 'Orla' }, { at: 6, kind: 'Well' }], beast: 'wolves', waylaid: 2, waylaidEvent: 5,
    }),
    road('rte:2', 5, { winter: 150, bar: 'Snow' }),
    road('rte:3', 6, { by: 'Sea', surface: undefined, winter: 110, bar: 'Ice' }),
    road('rte:4', 9), road('rte:5', 6),
  ],
  towns: [{ id: 'set:2', lordId: 'fig:1', brigands: 7, inns: [{ host: 'Ada', sign: 'Lamp', note: 'Dog' }] }],
};
const ends = (id: string) => ({ a: routes[id][0], b: routes[id][1] });
const net = new RoadNet(travel, ends, 5);
const world: RoadWorld = {
  travel, ends, nameOf: (id) => ({ 'set:2': 'Ambry', 'civ:2': 'Orland', 'civ:1': 'Marrow', 'fig:1': 'Ilda', 'war:1': 'War of the Reeds' })[id] ?? id,
  realmOf: (id) => (id === 'set:1' ? 'civ:1' : 'civ:2'), leftIn: () => 90,
  wars: [{ id: 'war:1', attackers: ['civ:2'], defenders: ['civ:9'] }],
};
const walk = { means: 'Foot', season: 'Summer' } as const;
const through = (from: string, to: string, going: Parameters<RoadNet['way']>[2] = walk) => net.way(from, to, going)?.map((one) => one.leg.id) ?? null;

test('the quickest way is taken, and another one when the first is shut', () => {
  assert.deepEqual(through('set:1', 'set:3'), ['rte:3']);
  // Fifteen days either way: the town that comes first in the world decides, as in the engine.
  assert.deepEqual(through('set:1', 'set:3', { ...walk, dry: true }), ['rte:4', 'rte:5']);
  assert.deepEqual(through('set:1', 'set:3', { means: 'Foot', season: 'Winter' }), ['rte:4', 'rte:5']);
  assert.deepEqual(through('set:2', 'set:3', { means: 'Cart', season: 'Winter' }), ['rte:1', 'rte:4', 'rte:5']);
  assert.equal(through('set:1', 'set:1'), null);
  assert.equal(through('set:1', 'set:9'), null);
  assert.deepEqual(net.from('set:1').map(({ to }) => to), ['set:3', 'set:4', 'set:2']);
});

test('how far every town is agrees with the way to it', () => {
  const towns = ['set:1', 'set:2', 'set:3', 'set:4'];
  for (const means of MEANS) {
    for (const season of ROAD_SEASONS) {
      for (const dry of [false, true]) {
        for (const from of towns) {
          const reach = net.reach(from, { means, season, dry });
          assert.equal(reach.has(from), false);
          for (const to of towns.filter((one) => one !== from)) {
            const way = net.way(from, to, { means, season, dry });
            assert.deepEqual(reach.get(to), way ? { days: totalDays(way), stages: way.length, water: way.some(({ leg }) => leg.by !== 'Land') } : undefined);
          }
        }
      }
    }
  }
  assert.equal(net.reach('set:9', walk).size, 0);
});

test('on foot in summer a road takes the days of the engine, and nobody is slower than a cart on a path', () => {
  for (const leg of travel.roads!) {
    assert.equal(legDays(leg, walk), leg.days);
    if (leg.by !== 'Land') continue;
    assert.ok(legDays(leg, { means: 'Horse', season: 'Summer' })! <= leg.days);
    assert.ok(legDays(leg, { means: 'Cart', season: 'Summer' })! >= leg.days);
  }
  assert.equal(legDays(travel.roads![1], { means: 'Foot', season: 'Winter' }), 8);
  assert.equal(legDays(travel.roads![1], { means: 'Cart', season: 'Winter' }), null);
});

test('on the way back everything is met in the other order, and the border is crossed the other way', () => {
  const [out] = net.way('set:1', 'set:2', walk)!;
  const [back] = net.way('set:2', 'set:1', walk)!;
  assert.deepEqual(onTheWay(out).met.map((one) => [one.kind, one.at]), [['Border', 2], ['Empty', 3], ['Bridge', 8]]);
  const { met, halts } = onTheWay(back);
  assert.deepEqual(met.map((one) => [one.kind, one.at]), [['Bridge', 2], ['Empty', 3], ['Border', 8]]);
  assert.deepEqual([met[2].id, met[2].from], ['civ:1', 'civ:2']);
  assert.deepEqual(halts.map((one) => [one.kind, one.at]), [['Well', 4], ['Inn', 7]]);
});

test('a stage is told from its facts, and no toll is made up where an author wrote the people', () => {
  for (const language of ['en', 'fr'] as const) {
    for (const means of MEANS) {
      for (const season of ROAD_SEASONS) {
        const steps = net.way('set:4', 'set:2', { means, season })!;
        for (const stage of journeyText(language, steps, world, season)) {
          const lines = [stage.road, ...stage.halts.map((one) => one.text), ...[...stage.met, ...stage.fears].map((one) => plain(one.parts, world.nameOf)),
            ...stage.tolls.map((one) => plain(one, world.nameOf))];
          for (const line of lines) assert.doesNotMatch(line, /[{}]|undefined|^\w+\.\w+/);
        }
      }
    }
  }
  const steps = net.way('set:1', 'set:2', walk)!;
  const [stage] = journeyText('en', steps, world, 'Summer');
  assert.equal(stage.tolls.length, 3);
  assert.deepEqual(stage.fears.map((one) => one.eventId), [undefined, 7, 5, undefined]);
  assert.match(plain(stage.fears[0].parts, world.nameOf), /War of the Reeds/);
  const [quiet] = journeyText('en', steps, { ...world, travel: { ...travel, unsaid: ['civ:2'] } }, 'Summer');
  assert.equal(quiet.tolls.length, 0);
  assert.equal(quiet.met.length, 3);
  assert.equal(totalDays(steps), 10);
});

test('every road, meeting and halt has its words', () => {
  assert.deepEqual(Object.keys(en.travel.halt).sort(), Object.keys(en.travel.plain).sort());
  assert.deepEqual(Object.keys(en.travel.by.Land), Object.keys(en.travel.went.Land));
});

// A sheet of ten by ten cells of 12 units, one day each. Two roads share the ground from (3,5) to (6,5).
const sheet: Sheet = {
  size: 10, periodic: false, beside: 24, wet: () => false,
  middle: (cell) => ({ x: (cell % 10) * 12, z: Math.floor(cell / 10) * 12 }),
  apart: (p, q) => Math.hypot(p.x - q.x, p.z - q.z),
};
const site = (id: string, x: number, z: number): Site => ({ id, x: x * 12, z: z * 12, cell: z * 10 + x });
const row = (z: number, ...xs: number[]) => xs.map((x) => z * 10 + x);
const drawnRoads: DrawnRoad[] = [
  { id: 'rte:1', a: 'set:1', b: 'set:2', cells: row(5, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9) },
  { id: 'rte:2', a: 'set:3', b: 'set:4', cells: [23, 33, 43, 53, 54, 55, 56, 46, 36, 26] },
];
const crossedRoads: ExportTravel = {
  unitsPerDay: 12,
  roads: [
    road('rte:1', 9, {
      met: [{ at: 1, kind: 'River', id: 'reg:1' }, { at: 5, kind: 'Border', id: 'civ:2', from: 'civ:1' }, { at: 2, kind: 'Empty', days: 6, id: 'reg:1' }],
      halts: [{ at: 2, kind: 'Well' }, { at: 8, kind: 'Barn' }], beast: 'wolves',
    }),
    road('rte:2', 9),
  ],
};
const crossedEnds = (id: string) => (id === 'rte:1' ? { a: 'set:1', b: 'set:2' } : { a: 'set:3', b: 'set:4' });
const all = [site('set:1', 0, 5), site('set:2', 9, 5), site('set:3', 3, 2), site('set:4', 6, 2), site('set:5', 8, 6)];
const crossed = (more: Partial<ExportTravel> = {}) =>
  new RoadNet({ ...crossedRoads, ...more }, crossedEnds, 6, () => crossroads(drawnRoads, all, sheet));

test('roads that share ground are joined where they part, and a town beside a road is on it', () => {
  const { spots, places } = crossroads(drawnRoads, all, sheet);
  assert.deepEqual([...places.keys()].sort(), ['x:53', 'x:56']);
  assert.deepEqual(spots.get('rte:1')!.map((one) => one.node), ['set:1', 'x:53', 'x:56', 'set:5', 'set:2']);
  assert.equal(spots.get('rte:1')!.find((one) => one.node === 'set:5')!.off, 12);
  const slants = crossroads([
    { id: 'rte:1', a: 'set:1', b: 'set:2', cells: [0, 11, 22, 33] }, { id: 'rte:2', a: 'set:3', b: 'set:4', cells: [3, 12, 21, 30] },
  ], [], sheet);
  assert.equal(slants.places.size, 1);
  assert.equal(slants.spots.get('rte:2')!.length, 3);
  assert.equal(crossroads(drawnRoads, all, { ...sheet, beside: 6 }).spots.get('rte:1')!.some((one) => one.node === 'set:5'), false);
  assert.equal(crossroads(drawnRoads, all, { ...sheet, wet: () => true }).places.size, 0);
});

test('a road is left where it meets another, and only the part travelled is told', () => {
  const crossing = crossed();
  assert.equal(crossing.byTowns('set:1', 'set:4', walk), null);
  const steps = crossing.way('set:1', 'set:4', walk)!;
  assert.deepEqual(steps.map((one) => [one.from, one.to, one.days]), [['set:1', 'x:53', 3], ['x:53', 'set:4', 6]]);
  assert.ok(crossing.placeOf('x:53'));
  assert.equal(totalDays(crossing.way('set:4', 'set:1', walk)!), 9);

  const [out] = steps;
  assert.deepEqual(onTheWay(out).met.map((one) => [one.kind, one.at, one.days]), [['River', 1, undefined], ['Empty', 2, 1]]);
  assert.deepEqual(onTheWay(out).halts.map((one) => one.at), [2]);
  const told = { ...world, travel: crossedRoads, ends: crossedEnds };
  const [first, second] = journeyText('en', steps, told, 'Summer');
  assert.equal(first.tolls.length, 0);
  assert.equal(first.fears.length, 0);
  assert.equal(journeyText('en', steps, { ...told, livesOn: () => true }, 'Summer')[0].fears.length, 1);
  assert.match(plain(first.turns[0], told.nameOf), /where it meets the one from set:3 to set:4/);
  assert.match(plain(second.turns[0], told.nameOf), /follows the road from set:3 to set:4/);
  assert.match(plain(journeyText('fr', steps, told, 'Summer')[0].turns[0], told.nameOf), /au croisement avec celle de set:3 à set:4/);
});

test('one may get off at a town that a road passes, and whole roads stay as the engine counts them', () => {
  const crossing = crossed();
  const [aside] = crossing.way('set:1', 'set:5', walk)!;
  assert.deepEqual([aside.from, aside.to, aside.days], ['set:1', 'set:5', 9]);
  assert.deepEqual(crossing.way('set:1', 'set:2', walk), crossing.byTowns('set:1', 'set:2', walk));
  // The drawn line is rough: a part of a road never takes less than the straight line would.
  const short = crossed({ roads: [road('rte:1', 3), road('rte:2', 9)] });
  assert.equal(short.way('set:1', 'set:4', walk)![0].days, 3);
  // A change that saves no day is not made.
  const boat = crossed({ roads: [...crossedRoads.roads!, road('rte:1', 9, { by: 'Sea' })] });
  assert.deepEqual(boat.way('set:3', 'set:4', walk)!.map((one) => one.leg.id), ['rte:2']);
  assert.equal(crossed({ roads: crossedRoads.roads!.map((one) => ({ ...one, bar: 'Snow' as const })) }).way('set:1', 'set:4', { means: 'Cart', season: 'Winter' }), null);
});

test('only the part travelled is drawn, whichever way and across the seam', () => {
  const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }, { x: 30, z: 0 }];
  assert.deepEqual(partOfLine(line, { x: 5, z: 0 }, { x: 15, z: 3 }, 0).map((one) => one.x), [5, 5, 10, 15, 15]);
  assert.deepEqual(partOfLine(line, { x: 15, z: 0 }, { x: 5, z: 0 }, 0).map((one) => one.x), [15, 15, 10, 5, 5]);
  assert.deepEqual(partOfLine(line, { x: 105, z: 0 }, { x: 115, z: 0 }, 100).map((one) => one.x), [105, 105, 110, 115, 115]);
});
