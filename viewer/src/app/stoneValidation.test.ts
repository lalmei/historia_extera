import assert from 'node:assert/strict';
import test from 'node:test';
import { century, describe, found, stoneAge, type Habitat } from './evolution/stoneAgeModel.ts';
import { stoneInheritance } from './evolution/stoneInheritance.ts';
import { accessible } from './evolution/stoneMigration.ts';

// Two pairs of coastal valleys connected only by a strait. The coarse grid
// deliberately marks the strait as a land link. One valley has no crop potential.
function coast(): Habitat[] {
  const cells: Habitat[] = [[1], [0, 2], [1, 3], [2]].map((neighbors, i) => ({
    x: 0.38 + i * 0.005,
    y: 0.45,
    quality: 0.9,
    rain: 1200,
    temperature: 17,
    wild: 0.23,
    fish: i === 2 ? 0.4 : 0.07,
    rainfed: i === 2 ? 0 : 1.7,
    coast: true,
    lakeside: false,
    neighbors,
    straits: [],
  }));
  for (const [i, c] of cells.entries()) {
    c.routes = c.neighbors.map((to) => {
      const sea = i + to === 3 ? 40 : 0;
      return {
        to,
        km: 200,
        peak: 100,
        cost: 200 + 2 * sea,
        sea,
        hop: sea,
        coastal: true,
        points: [
          [c.x, c.y],
          [cells[to].x, cells[to].y],
        ],
      };
    });
  }
  return cells;
}

const life = { seed: 1, origin: 0, learning: [0, 1] };

test('century ledger reconciles journeys, colonies and teaching against the previous population', () => {
  const cells = coast(),
    frame = found(life);
  let sent = 0,
    arrived = 0,
    deaths = 0,
    returned = 0;
  const kinds = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    frame.events = [];
    const before = frame.bands;
    century(cells, frame, life.seed);
    const founders = new Set<number>();
    for (const e of frame.events) {
      kinds.add(e.kind);
      assert.equal(e.year, frame.year);
      if (e.route) {
        const from = e.from!;
        assert.ok(cells[from].routes!.includes(e.route));
        assert.equal(e.route.to, e.region);
        assert.ok(accessible(cells[from], before.get(from)!.skills, e.route));
        assert.equal(e.sent, e.migrants! + e.deaths! + e.returned!);
        sent += e.sent!;
        arrived += e.migrants!;
        deaths += e.deaths!;
        returned += e.returned!;
        if (e.founded) {
          assert.ok(!before.has(e.region) && frame.bands.has(e.region));
          founders.add(e.region);
        }
      }
      if (e.kind === 'adoption') {
        assert.equal(before.get(e.from!)!.farm!.origin, e.origin);
        assert.ok(frame.origins[e.origin!].year < frame.year);
        assert.ok(
          frame.contacts.some(
            ({ from, to }) => (from === e.from && to === e.region) || (to === e.from && from === e.region),
          ),
        );
      }
      if (e.kind === 'cultivation') {
        assert.deepEqual(frame.origins[e.origin!], { year: e.year, culture: e.culture, region: e.region });
      }
    }
    for (const region of frame.bands.keys()) assert.ok(before.has(region) || founders.has(region));
    const l = frame.ledger;
    assert.deepEqual([l.sent, l.arrived, l.deaths, l.returned], [sent, arrived, deaths, returned]);
    const { people, census } = describe(frame);
    assert.equal(l.initial + l.gains - l.declines - deaths - l.collapse, people);
    assert.ok(Math.abs([...census.values()].reduce((n, v) => n + v, 0) - people) < 1e-6);
  }
  for (const kind of ['crossing', 'failed', 'scout', 'cultivation', 'adoption'])
    assert.ok(kinds.has(kind), kind);
  assert.ok(deaths && returned);
  assert.equal(frame.bands.get(2)?.farm?.origin, undefined);
});

test('late jumps, rewind and incremental playback retain identical states, including farms and ties', () => {
  const cells = coast(),
    jump = stoneAge(cells, life),
    stepped = stoneAge(cells, life);
  const early = structuredClone(jump(45));
  assert.ok(early.origins.length && early.contacts.length);
  jump(100);
  assert.deepEqual(jump(45), early);
  for (let t = 0; t <= 100; t++) assert.deepEqual(stepped(t), jump(t));
  const control = stoneAge(cells, life, { agriculture: false })(100);
  assert.equal(control.origins.length, 0);
  for (const b of control.bands.values()) assert.equal(b.farm, undefined);
});

test('without expeditions ordinary migration cannot use an apparent land link across water', () => {
  const ending = stoneAge(coast(), life, { exploration: 0 })(100);
  assert.ok(ending.bands.has(1));
  assert.ok(!ending.bands.has(2) && !ending.bands.has(3));
});

test('old packed crops supply no farming bonus and irrigation never counts as rainfed', async () => {
  // Load the same ES module as the Orogen iframe, without needing WebGL.
  const bridge = new URL('../../public/orogen/historia.js', import.meta.url);
  const { surfaceOf } = await import(bridge.href);
  const sample = Uint8Array.of(100);
  const farming = {
    w: 1,
    h: 1,
    rain: sample,
    warm: sample,
    flood: sample,
    canal: sample,
    pasture: sample,
    soil: sample,
    slope: sample,
    wetland: sample,
  };
  function project(crops: Uint8Array | Record<string, Uint8Array>) {
    return surfaceOf({
      raster: {
        w: 1,
        h: 1,
        heightM: Int16Array.of(150),
        ocean: Uint8Array.of(0),
        water: Uint8Array.of(0),
        geology: { rock: sample },
        farming: { ...farming, crops },
      },
      climate: {
        raster: {
          w: 1,
          h: 1,
          tAnnual: Int16Array.of(1700),
          pAnnual: Uint16Array.of(1100),
          koppen: sample,
          sat: sample,
        },
      },
    });
  }
  const packed = project(Uint8Array.of(255, 255));
  assert.equal(packed.rainfed, undefined);
  const irrigated = project({ grain: Uint8Array.of(0, 255) });
  assert.equal(irrigated.rainfed[0], 0);
  const rainfed = project({ grain: Uint8Array.of(127, 0) });
  assert.ok(rainfed.rainfed[0] > 0);
  assert.ok(rainfed.food.wild[0] > rainfed.food.game[0]);
  assert.equal(rainfed.food.wild[0], packed.food.wild[0]);
});

test('the handoff freezes the selected census, including the latest recolonization', () => {
  const cells = coast(), age = stoneAge(cells, life);
  const before = stoneInheritance(cells, age, 1, life.seed, true);
  age(100);
  const again = stoneInheritance(cells, age, 1, life.seed, true);
  assert.deepEqual(again, before);
  assert.equal(before.year, 1000);
  assert.equal(before.communities.reduce((n, b) => n + b.people, 0), describe(age(1)).people);
  assert.equal(before.cultures.length, age(1).cultures.length);
  assert.deepEqual(before.origins, age(1).origins);
  for (const c of before.communities) {
    const b = age(1).bands.get(c.region)!;
    assert.deepEqual(c.skills, Array.from(b.skills));
    assert.deepEqual(c.farm, b.farm);
    assert.equal(c.share, b.share);
    assert.equal(c.minority, b.minority);
  }
  const initial = found(life);
  const returned = { ...initial, year: 1000, events: [{ ...initial.events[0], year: 900, kind: 'return' as const, founded: true }] };
  const census = stoneInheritance(cells, m => m ? returned : initial, 1, life.seed, true);
  assert.equal(census.communities[0].settled, 900);
  initial.bands.clear();
  assert.throws(() => stoneInheritance(cells, () => initial, 0, 1, true), /surviving/);
});
