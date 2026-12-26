import assert from 'node:assert/strict';
import test from 'node:test';
import { chronicleShare, culturePalette, drySpots, earlyOf, groupsAt, meetingsAt, peopleOf, spot } from './early.ts';
import { campOf } from './town/camp.ts';
import type { World } from './store.ts';
import type { MonumentKind, Origins, WayOfLife } from './types.ts';

const lives: WayOfLife[] = ['Gathering', 'Herding', 'Farming'];
/** Sixteen countries in a square, of which the western half is taken in the year 60. */
function world(ending?: number, more: Partial<Origins> = {}): World {
  const regions = Array.from({ length: 256 }, (_, i) => ({
    id: `reg:${i}`, minX: (i % 16) * 10, minZ: Math.floor(i / 16) * 10, width: 10, height: 10, isLand: i % 16 !== 15, hasRiver: i % 16 === 4,
    isCoastal: i % 16 === 14, fertility: 0.5, habitability: 0.5, meanHeight: 100, biome: 'Grassland', adjacent: [],
  }));
  const origins = {
    eras: [], cellX: 0.02, cellZ: 0.04, hearths: [], descents: [], kin: [], absorbed: [],
    cultures: [{ id: 0, before: 9000, x: 0, z: 0, skill: 'fire' }, { id: 1, parent: 0, before: 500, x: 0, z: 0, skill: 'fishing' }],
    places: Array.from({ length: 16 }, (_, i) => ({ x: 0.28 + 0.02 * (i % 4), z: 0.44 + 0.04 * Math.floor(i / 4), people: i ? 400 * i : 3, villages: 0, life: lives[i % 3], culture: i % 2, since: 100 })),
    ...more,
  };
  return { export: {
    world: { minX: 0, minZ: 0, width: 160, height: 160, regionSize: 10, eastWestPeriodic: true }, regions, meta: { startYear: 1, endYear: 200 },
    events: regions.filter(({ minX }) => minX < 50).map(({ id }, i) => ({ id: i, year: 60, kind: 'RegionClaimed', subject: id, object: 'civ:0' })),
    authored: { origins, ...(ending ? { ending: { year: ending } } : {}) },
  } } as unknown as World;
}

test('the first peoples are counted on the scale of the chronicle', () => {
  const { places } = world().export.authored!.origins!;
  const people = peopleOf(places);
  assert.equal(people[0], 12);
  assert.ok(people.every((n, i) => !i || n >= people[i - 1]));
  const sum = people.reduce((a, b) => a + b);
  assert.ok(Math.abs(sum / places.length - 100) < 4, String(sum));
  assert.ok(Math.abs(chronicleShare(world().export.authored!.origins)! - sum / places.reduce((a, b) => a + b.people, 0)) < 1e-12);
  assert.equal(chronicleShare(undefined), undefined);
});

test('groups live on free land until a realm takes it', () => {
  const early = earlyOf(world())!;
  assert.deepEqual(earlyOf(world()), early, 'the same file has the same groups');
  const first = groupsAt(early, 1);
  assert.equal(first.length, early.groups.length);
  assert.ok(first.every(({ x }) => x < 93.75), 'nobody lives at sea');
  const joined = early.groups.filter(({ end }) => end === 'Joined');
  assert.ok(joined.length > 0 && joined.length < early.groups.length);
  for (const { id, toYear, realm } of joined) {
    assert.ok(toYear! >= 60);
    assert.equal(realm, 'civ:0');
    assert.ok(!groupsAt(early, toYear!).some(({ group }) => group.id === id));
  }
  for (const { stays } of early.groups) assert.ok(stays.every(({ year }, i) => !i || year > stays[i - 1].year));
  assert.ok(early.groups.some(({ life, stays }) => life === 'Gathering' && stays.length > 5));
  assert.equal(groupsAt(earlyOf(world(150))!, 150).length, 0, 'nobody outlives the last day');
  assert.equal(earlyOf({ export: { authored: undefined } } as unknown as World), null);
});

test('what the engine recorded is used as it is', () => {
  const groups = [{ id: 0, culture: 0, life: 'Farming' as const, fromYear: 1, toYear: 9, stays: [{ year: 1, x: 0.1, z: 0.2, people: 30 }, { year: 5, x: 0.3, z: 0.4, people: 28 }] }];
  const early = earlyOf(world(undefined, { groups }))!;
  assert.equal(early.groups, groups);
  assert.deepEqual(groupsAt(early, 4).map(({ x, people }) => [x, people]), [[10, 30]]);
  assert.deepEqual(groupsAt(early, 5).map(({ people }) => people), [28]);
  assert.deepEqual([groupsAt(early, 9), meetingsAt(early, 5)], [[], []]);
});

test('meetings are held while there is somebody to come', () => {
  const early = earlyOf(world())!;
  assert.ok(early.meetings.length > 0);
  for (const { meeting, held, guests } of meetingsAt(early, 1)) assert.ok(!held || (guests >= 4 && guests === meeting.groups.length));
  for (const { held, guests } of meetingsAt(early, 200)) assert.ok(!held || guests >= 2);
});

test('places under the finer water are moved to dry ground', async () => {
  const early = { groups: [{ id: 0, culture: 0, life: 'Farming' as const, fromYear: 1, stays: [{ year: 1, x: 0.5, z: 0.5, people: 9 }] }], meetings: [] };
  const dig = async ({ x0, w, h }: { x0: number; w: number; h: number }) => ({
    sea: Uint8Array.from({ length: w * h }, (_, i) => Number(x0 + (i % w) < 2050)), wat: new Uint8Array(w * h),
  });
  const moved = await drySpots(world(), { dig } as never, early);
  const at = moved.get(spot(50, 50))!;
  assert.ok(at.x > (2050 / 4096) * 100 && at.x < 50.2, String(at.x));
});

test('kin have colours near each other', () => {
  const hue = culturePalette([{ id: 0, before: 9, x: 0, z: 0, skill: '' }, { id: 1, parent: 0, before: 5, x: 0, z: 0, skill: '' }]);
  const [a, b] = [0, 1].map((id) => Number(/hsl\((\d+)/.exec(hue(id))![1]));
  assert.ok(Math.abs(a - b) <= 50 || Math.abs(a - b) >= 310);
});

test('every part of a camp stands on a place of its own', () => {
  const kinds: (MonumentKind | undefined)[] = [undefined, 'StandingStones', 'PaintedCave', 'Mound', 'CarvedRock'];
  for (const monument of kinds) for (const life of lives) for (const guests of [0, 8]) {
    const { solid, item, places, fires } = campOf({ life, people: 48, seed: 5, guests, monument });
    assert.equal(item.length * 3, solid.position.length);
    assert.ok(places.length < 256 && item.every((i) => i < places.length));
    assert.ok(solid.position.every(Number.isFinite) && solid.index.every((i) => i < item.length));
    assert.ok(fires > 0 && item.length < 4000, String(item.length));
    for (let i = 0; i < item.length; i++) assert.ok(Math.hypot(solid.position[3 * i] - places[item[i]][0], solid.position[3 * i + 1] - places[item[i]][1]) < 1.5);
  }
  assert.equal(campOf({ life: 'Gathering', people: 0, seed: 1, monument: 'Mound' }).fires, 0, 'an old monument stands alone');
});
