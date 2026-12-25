import assert from 'node:assert/strict';
import test from 'node:test';
import { layOut, type DustSystem } from './components/dustScene.ts';
import { colourOf, heatOf, starSize, wanderersAt } from './components/skyScene.ts';

const system: DustSystem = {
  star: { class: 'G', radiusSolar: 1, luminositySolar: 1 },
  home: { semiMajorAxisAu: 1, massEarth: 1 },
  neighbours: [
    { semiMajorAxisAu: 0.72, massEarth: 0.8, radiusEarth: 0.95 },
    { semiMajorAxisAu: 5.2, massEarth: 318, radiusEarth: 11.2 },
    { semiMajorAxisAu: 19, massEarth: 14.5, radiusEarth: 4 },
  ],
  moon: false, impact: { stage: 3, massEarth: 0.1, worldMassEarth: 1 }, moons: [], stages: [],
};

test('a star looks as hot and as large as it is', () => {
  assert.equal(heatOf(system.star), 5772);
  const red = { class: 'M' as const, radiusSolar: 0.2, luminositySolar: 0.004 };
  assert.ok(heatOf(red) > 2800 && heatOf(red) < 3500);
  const [r, , b] = colourOf(heatOf(red));
  assert.ok(r === 1 && b < 0.45 && colourOf(5772)[2] > 0.85 && colourOf(7000)[0] < 1);
  assert.ok(colourOf(1000)[2] < 0.3 && colourOf(20000)[2] === 1);
  // Ours is about half a degree across.
  const degrees = (2 * starSize(system, 1) * 0.61 * 180) / Math.PI;
  assert.ok(Math.abs(degrees - 0.53) < 0.01);
  assert.ok(starSize({ ...system, star: red, home: { semiMajorAxisAu: 0.05, massEarth: 1 } }, 1) > 3 * starSize(system, 1));
});

test('inner planets keep near the star, and near and large ones are the brightest', () => {
  const planets = layOut(system);
  let widest = 0;
  const best = [0, 0, 0];
  for (let s = 0; s < 200; s += 0.25) {
    wanderersAt(s, system, planets).forEach(({ apart, bright }, i) => {
      assert.ok(apart >= 0 && apart <= Math.PI && bright >= 0 && bright <= 1);
      if (!i) widest = Math.max(widest, apart);
      best[i] = Math.max(best[i], bright);
    });
  }
  assert.ok(widest <= Math.asin(0.72) + 1e-9 && widest > 0.75);
  assert.ok(best[0] > best[1] && best[1] > best[2] && best[2] > 0);
});
