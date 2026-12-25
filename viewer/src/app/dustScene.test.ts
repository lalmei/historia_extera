import assert from 'node:assert/strict';
import test from 'node:test';
import { follow, grainsOf, layOut, viewAt, MOON_ANGLE, MOON_RADIUS, MOON_TURN, STAGE_SECONDS, STRIDE } from './components/dustScene.ts';
import type { FormationStageKind } from './types.ts';
import { debrisOf, impactorAt, placeMoons, widthOf, CONTACT, DEBRIS_STRIDE, HIT, SPREAD } from './components/impactScene.ts';

const stages: FormationStageKind[] = [
  'Disk', 'Planetesimals', 'HostGiant', 'MoonCloud', 'GiantImpact',
  'MagmaOcean', 'FirstRain', 'Bombardment', 'Continents', 'Life', 'Oxygen', 'Supercontinent',
];
const system = {
  star: { class: 'K' as const, radiusSolar: 0.7, luminositySolar: 0.2 },
  stages,
  home: { semiMajorAxisAu: 0.346, massEarth: 243 },
  neighbours: [{ semiMajorAxisAu: 0.153, massEarth: 0.3 }, { semiMajorAxisAu: 4.4, massEarth: 14 }],
  moon: true,
  impact: { stage: 4, massEarth: 0.07, worldMassEarth: 0.8 },
  moons: [],
};
const planet = {
  ...system, moon: false,
  moons: [{ orbitalDistanceEarthRadii: 90, massEarth: 0.001 }, { orbitalDistanceEarthRadii: 40, massEarth: 0.01 }],
};
const turns = (angle: number) => Math.abs(angle / (2 * Math.PI) - Math.round(angle / (2 * Math.PI)));

test('the scene keeps up with the words, and goes straight to a stage the reader turns to', () => {
  for (const drift of [-0.5, 0, 1]) {
    const next = follow(10, 10 + drift, 0.02);
    assert.ok(next > 10 && next <= 10.04);
  }
  assert.equal(follow(3 * STAGE_SECONDS, 2 * STAGE_SECONDS, 0.02), 2 * STAGE_SECONDS);
  assert.equal(follow(50, 0, 0.02), 0);
  assert.equal(follow(0, STAGE_SECONDS, 0.02), STAGE_SECONDS);
});

test('the dust keeps the system’s own order and stays inside its disk', () => {
  const [home, inner, outer] = layOut(system);
  assert.ok(inner.radius < home.radius && home.radius < outer.radius && outer.radius < 1);
  assert.ok(inner.turn > home.turn && home.turn > outer.turn);
  const [alone] = layOut({ ...system, neighbours: [] });
  assert.ok(alone.radius > 0.24 && alone.radius < 0.88);
});

test('the same system always has the same dust, and every grain is caught without a jump', () => {
  const planets = layOut(system), grains = grainsOf(system, planets);
  assert.deepEqual(grains, grainsOf(system, planets));
  for (let i = 0; i < grains.length; i += STRIDE) {
    const [, angle, turn, caught] = grains.subarray(i, i + 4);
    const [, planetAngle, planetTurn, behind] = grains.subarray(i + 8, i + 12);
    const [, around, spin] = grains.subarray(i + 12, i + 16);
    const [joins, moonBehind] = grains.subarray(i + 16, i + 18);
    if (caught < 1000) assert.ok(turns(angle + turn * caught - planetAngle - planetTurn * caught - behind) < 1e-4);
    if (joins < 1000) assert.ok(turns(around + spin * joins - MOON_ANGLE - MOON_TURN * joins - moonBehind) < 1e-4);
  }
});

test('the camera starts on the star and ends on the world', () => {
  const [home] = layOut(system);
  const start = viewAt(0, home, true);
  assert.ok(Math.hypot(start.x, start.y) === 0 && start.zoom === 1 && !start.planet && !start.moon);
  for (const moon of [false, true]) {
    const s = moon ? 18 : 13.5, end = viewAt(s, home, moon), angle = home.angle + home.turn * s;
    const from = Math.hypot(end.x - home.radius * Math.cos(angle), end.y - home.radius * Math.sin(angle));
    assert.ok(Math.abs(from - (moon ? MOON_RADIUS : 0)) < 1e-9);
    assert.equal(moon ? end.moon : end.planet, 1);
  }
});

test('the wreckage gathers into the moons the world has, and only those', () => {
  const [far, near] = placeMoons(planet);
  assert.ok(near.radius < far.radius && near.turn > far.turn && near.size > far.size && near.radius > 1 + near.size);
  const pieces = debrisOf(planet, [far, near]);
  assert.deepEqual(pieces, debrisOf(planet, [far, near]));
  const caughtBy = new Set<number>();
  for (let i = 0; i < pieces.length; i += DEBRIS_STRIDE) {
    const [delay, , spread, , , , , turn, radius, angle, moonTurn, caught, behind] = pieces.subarray(i, i + DEBRIS_STRIDE);
    if (caught > 1000) continue;
    caughtBy.add(radius);
    const s = caught - HIT - delay;
    const at = CONTACT + spread * (1 - Math.exp(-s / SPREAD)) + turn * s;
    assert.ok(turns(at - angle - moonTurn * caught - behind) < 1e-4);
  }
  assert.equal(caughtBy.size, 2);

  // Without moons to make, none of it stays up.
  const none = debrisOf(system, placeMoons(system));
  for (let i = 0; i < none.length; i += DEBRIS_STRIDE) assert.ok(none[i + 4] !== 1 && none[i + 11] > 1000);
});

test('the other body touches the world when the flash comes, and not before', () => {
  const size = widthOf(0.07, 0.8);
  const gap = (t: number) => { const b = impactorAt(t, size); return Math.hypot(b.x, b.y, b.up) - 1 - size; };
  assert.ok(Math.abs(gap(HIT)) < 1e-9);
  for (let t = 0; t < HIT; t += 0.1) assert.ok(gap(t) > 0 && gap(t) > gap(t + 0.05));
  assert.equal(impactorAt(HIT + 0.5, size).size, 0);
});
