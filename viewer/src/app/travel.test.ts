import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  journeyText, legDays, MEANS, onTheWay, ROAD_SEASONS, RoadNet, totalDays, type ExportTravel, type RoadLeg, type RoadWorld,
} from './features/travel.ts';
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
  assert.deepEqual(onTheWay(out, ends).met.map((one) => [one.kind, one.at]), [['Border', 2], ['Empty', 3], ['Bridge', 8]]);
  const { met, halts } = onTheWay(back, ends);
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
