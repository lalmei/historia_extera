import assert from 'node:assert/strict';
import test from 'node:test';
import { dustSystem, STAGE_SECONDS } from './components/dustScene.ts';
import {
  angleBetween, fallAt, hitsOf, landAt, landsOf, joinedAt, spinAt, surfaceAt, surfaceTimes, turned, POLE, type Surface, type Vec3,
} from './components/surfaceScene.ts';
import type { FormationStageKind } from './types.ts';
import { landLongitude } from '../../public/orogen/historia-globe.js';
import { startLand } from '../../public/orogen/historia-start.js';
import { PLATE_START } from './evolution/planet.ts';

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

test('the continents rise apart and end as the land the plates start from, facing us', () => {
  const start = startLand({ seed: 42, ...PLATE_START });
  const dry = (lat: number, lon: number) => {
    const row = Math.floor((0.5 - lat / Math.PI) * start.height), col = Math.floor((lon / (2 * Math.PI) + 0.5) * start.width);
    return start.level[Math.min(row, start.height - 1) * start.width + (col % start.width)] > 128;
  };
  const { lands, axes } = landsOf(system, at, start);
  const places = (s: number) => lands.map((land) => landAt(land, s, at));
  const where = ([x, y, z]: readonly number[]): Vec3 => [x, y, z];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  assert.ok(places(at.land).every((land) => land[3] === 0));
  const apart = places(at.life);
  for (const [i, a] of apart.entries()) {
    assert.ok(Math.abs(Math.hypot(a[0], a[1], a[2]) - 1) < 1e-9);
    for (const b of apart.slice(i + 1)) assert.ok(angleBetween(where(a), where(b)) > 0.5);
  }

  const end = at.gathered + 3;
  assert.equal(joinedAt(at.gathered, at), 0);
  assert.equal(joinedAt(end, at), 1);
  for (const [i, land] of places(end).entries()) {
    near(where(land), lands[i].to);
    assert.equal(land[3], 1);
  }
  // North is up along the pole, and east is to the right of it: a map, not its mirror image.
  near(axes[2], POLE.map((c) => c / Math.hypot(...POLE)) as unknown as Vec3);
  let seen = 0, all = 0;
  for (let y = -0.95; y < 1; y += 0.05) for (let x = -0.95; x < 1; x += 0.05) {
    if (x * x + y * y > 0.95) continue;
    const ground = turned([x, y, Math.sqrt(1 - x * x - y * y)], -spinAt(end, at));
    const [mx, my, mz] = axes.map((axis) => dot(axis, ground));
    all++;
    if (dry(Math.asin(Math.max(-1, Math.min(1, mz))), Math.atan2(my, mx))) seen++;
  }
  assert.ok(seen / all > 0.4, `${seen / all} of the side facing us is land`);
  const facing = turned([0, 0, 1], -spinAt(end, at)), right = turned([1, 0, 0], -spinAt(end, at));
  const lon = (v: Vec3) => Math.atan2(dot(axes[1], v), dot(axes[0], v));
  assert.ok(Math.sin(lon(right) - lon(facing)) > 0.5);

  // The plates' globe opens on the same meridian. A cell for each pixel, thinned out towards the poles.
  const xyz: number[] = [], type: number[] = [];
  for (let row = 0; row < start.height; row += 8) {
    const lat = Math.PI * (0.5 - (row + 0.5) / start.height), step = 8 / Math.max(0.02, Math.cos(lat));
    for (let col = 0; col < start.width; col += step) {
      const along = 2 * Math.PI * ((col + 0.5) / start.width - 0.5);
      xyz.push(Math.cos(lat) * Math.cos(along), Math.cos(lat) * Math.sin(along), Math.sin(lat));
      type.push(Number(dry(lat, along)));
    }
  }
  const opened = landLongitude({ owner: type, type }, { numCells: type.length, xyz }) * Math.PI / 180;
  assert.ok(Math.cos(opened - lon(facing)) > Math.cos(0.05), `${opened} and ${lon(facing)}`);
});
