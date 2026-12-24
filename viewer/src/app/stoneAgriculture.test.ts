import assert from 'node:assert/strict';
import test from 'node:test';
import { found, type Contact, type Frame, type Habitat } from './evolution/stoneAgeModel.ts';
import { cropYield, cultivate } from './evolution/stoneAgriculture.ts';

const valley: Habitat = {
  x: 0.5,
  y: 0.5,
  quality: 1,
  rain: 1000,
  temperature: 18,
  wild: 0.2,
  fish: 0,
  coast: false,
  lakeside: false,
  neighbors: [],
  straits: [],
  rainfed: 1.2,
};

function communities(n: number) {
  const frame = found({ origin: 0, seed: 1, learning: [0, 1] });
  const founder = frame.bands.get(0)!;
  founder.people = 800;
  founder.skills.fill(1);
  for (let i = 1; i < n; i++) frame.bands.set(i, structuredClone(founder));
  return frame;
}

function tick(frame: Frame, cells: Habitat[], moves: Contact[] = [], rate = 1) {
  frame.year += 100;
  const previous = frame.bands;
  frame.bands = new Map([...previous].map(([i, b]) => [i, { ...b, farm: undefined }]));
  cultivate(cells, frame, previous, moves, () => 0, rate);
}

test('isolated valleys can independently manage, cultivate, select and rely on crops', () => {
  const frame = communities(2);
  const cells = [valley, valley];
  for (let t = 0; t < 100; t++) {
    tick(frame, cells);
    const farm = frame.bands.get(0)!.farm!;
    const extra = cropYield(valley, farm, frame.year, 1);
    if (farm.origin === undefined) assert.equal(extra, 0);
    else assert.ok(extra > 0);
  }
  assert.deepEqual(
    frame.events.filter((e) => e.region === 0).map((e) => e.kind),
    ['origin', 'management', 'cultivation', 'domestication', 'farming'],
  );
  assert.equal(frame.origins.length, 2);
  for (const [region, b] of frame.bands) {
    const farm = b.farm!;
    assert.equal(farm.stage, 'farming');
    assert.deepEqual(frame.origins[farm.origin!], { region, culture: b.culture, year: farm.since });
  }
});

test('migrants and visits propagate a known origin no faster than one link per century', () => {
  const frame = communities(1);
  const cells = [valley, valley, valley];
  for (let t = 0; t < 100; t++) tick(frame, cells);
  const original = frame.bands.get(0)!.farm!;
  const before = structuredClone(original);
  const residents = communities(3).bands;
  frame.bands.set(1, residents.get(1)!);
  frame.bands.set(2, residents.get(2)!);
  frame.contacts = [{ from: 2, to: 1, strength: 1, migrants: 0 }];
  tick(frame, cells, [{ from: 0, to: 1, strength: 1, migrants: 40 }], 0);
  assert.deepEqual(original, before);
  assert.equal(frame.bands.get(1)!.farm!.origin, 0);
  assert.equal(frame.bands.get(2)!.farm, undefined);
  tick(frame, cells, [], 0);
  assert.deepEqual(
    frame.events.filter((e) => e.kind === 'adoption').map((e) => [e.year, e.from, e.region, e.origin]),
    [
      [10100, 0, 1, 0],
      [10200, 1, 2, 0],
    ],
  );
  assert.equal(frame.origins.length, 1);
});

test('rich fishing, missing potential, or no experiments prevent independent cultivation', () => {
  const frame = communities(3);
  const cells = [
    { ...valley, fish: 1 },
    { ...valley, rainfed: undefined },
    { ...valley, wild: 0 },
  ];
  for (let t = 0; t < 100; t++) tick(frame, cells);
  for (let t = 0; t < 100; t++) tick(frame, [valley, valley, valley], [], 0);
  assert.equal(frame.origins.length, 0);
  for (const b of frame.bands.values()) assert.equal(cropYield(valley, b.farm, frame.year, 1), 0);
});

test('loss of suitable conditions ends cultivation without erasing historical provenance', () => {
  const frame = communities(1);
  for (let t = 0; t < 100; t++) tick(frame, [valley]);
  tick(frame, [{ ...valley, rainfed: 0 }]);
  assert.equal(frame.bands.get(0)!.farm, undefined);
  assert.equal(frame.origins.length, 1);
  assert.equal(frame.events.at(-1)!.kind, 'abandon');
  assert.equal(frame.events.at(-1)!.origin, 0);
});
