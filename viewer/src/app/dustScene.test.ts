import assert from 'node:assert/strict';
import test from 'node:test';
import { grainsOf, layOut, viewAt, MOON_ANGLE, MOON_RADIUS, MOON_TURN, STRIDE } from './components/dustScene.ts';

const system = {
  home: { semiMajorAxisAu: 0.346, massEarth: 243 },
  neighbours: [{ semiMajorAxisAu: 0.153, massEarth: 0.3 }, { semiMajorAxisAu: 4.4, massEarth: 14 }],
  moon: true,
};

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
  const turns = (angle: number) => Math.abs(angle / (2 * Math.PI) - Math.round(angle / (2 * Math.PI)));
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
