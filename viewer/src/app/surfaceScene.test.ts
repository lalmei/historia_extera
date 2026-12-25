import assert from 'node:assert/strict';
import test from 'node:test';
import { dustSystem, STAGE_SECONDS } from './components/dustScene.ts';
import {
  angleBetween, fallAt, hitsOf, landAt, landsOf, spinAt, surfaceAt, surfaceTimes, turned, type Surface, type Vec3,
} from './components/surfaceScene.ts';
import type { FormationStageKind } from './types.ts';

const kinds: FormationStageKind[] = [
  'Disk', 'Planetesimals', 'Embryos', 'GiantImpact', 'HomeMoons',
  'MagmaOcean', 'FirstRain', 'Bombardment', 'Continents', 'Life', 'Oxygen', 'Supercontinent',
];
const system = dustSystem({
  name: 'Borion', kind: 'Planet', designation: '', star: { class: 'G', radiusSolar: 1, luminositySolar: 1 }, home: { semiMajorAxisAu: 1.1, massEarth: 0.9 },
  formation: kinds.map((kind, i) => ({ kind, startMyr: i, durationMyr: 1 })),
});
const at = surfaceTimes(system);
const near = (a: Vec3, b: Vec3) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9);

test('the surface takes over where the collision leaves it', () => {
  assert.equal(at.magma, 5 * STAGE_SECONDS);
  const { heat, ...rest } = surfaceAt(at.magma, at);
  assert.equal(heat, 1);
  for (const [name, value] of Object.entries(rest)) assert.equal(value, 0, name);
  assert.equal(spinAt(at.magma, at), 0);
});

test('each change shows by the end of the stage that tells of it, and never jumps', () => {
  const end = (start: number) => surfaceAt(start + 0.85 * STAGE_SECONDS, at);
  const melt = end(at.magma), rain = end(at.rain), rocks = end(at.rocks), air = end(at.air);
  assert.ok(melt.steam > 0.6 && melt.crust > 0.9 && melt.sea === 0);
  assert.ok(rain.sea > 0.4 && rain.steam < 0.5 && rain.heat === 0);
  assert.ok(rocks.steam === 0 && rocks.rain === 0 && rocks.life === 0);
  assert.ok(end(at.life).life === 1 && end(at.life).rust === 0);
  assert.ok(surfaceAt(at.air + 1.9, at).rust > 0.9 && air.rust < 0.2 && air.blue > 0.5);
  let last = surfaceAt(at.magma, at);
  for (let s = at.magma; s < at.gathered + 20; s += 0.05) {
    const now = surfaceAt(s, at);
    for (const name of Object.keys(now) as (keyof Surface)[]) {
      assert.ok(now[name] >= 0 && now[name] <= 1 && Math.abs(now[name] - last[name]) < 0.08, name);
    }
    last = now;
  }
});

test('falling rock lands where it was aimed, in sight, and grows rarer', () => {
  const hits = hitsOf(system, at);
  assert.deepEqual(hits, hitsOf(system, at));
  hits.forEach((hit, i) => {
    near(turned(hit.ground, spinAt(hit.time, at)), hit.seen);
    assert.ok(hit.seen[2] > 0.5 && hit.time > at.rocks);
    near(fallAt(hit, hit.time - 1e-12)!, hit.seen);
    assert.equal(fallAt(hit, hit.time), undefined);
    // On its way it never passes through the world.
    for (let left = 0.05; left < 0.7; left += 0.05) assert.ok(Math.hypot(...fallAt(hit, hit.time - left)!) > 1);
    if (i > 2) assert.ok(hit.time - hits[i - 1].time > hits[i - 1].time - hits[i - 2].time);
  });
});

test('the continents rise apart and end as one, facing us', () => {
  const lands = landsOf(system, at);
  const places = (s: number) => lands.map((land) => landAt(land, s, at));
  const where = ([x, y, z]: readonly number[]): Vec3 => [x, y, z];
  assert.ok(places(at.land).every((land) => land[3] === 0));
  const apart = places(at.life);
  for (const [i, a] of apart.entries()) {
    assert.ok(Math.abs(Math.hypot(a[0], a[1], a[2]) - 1) < 1e-9);
    for (const b of apart.slice(i + 1)) assert.ok(angleBetween(where(a), where(b)) > 0.5);
  }
  const end = at.gathered + 3, middle = where(places(end)[0]);
  assert.ok(turned(middle, spinAt(end, at))[2] > 0.98);
  for (const land of places(end)) {
    assert.ok(land[3] >= 0.3 && angleBetween(where(land), middle) < 0.6);
  }
});
