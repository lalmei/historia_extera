import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beginsAt, cosmosView, galaxyOf, glowAt, homeAt, onScreen, pointsOf, stretchAt, COSMOS_END, POINT_STRIDE,
} from './components/cosmosScene.ts';
import { ARM_HALF_WIDTH, barOf, spiralArmAngle } from './galaxyShape.ts';
import { COSMIC_STAGES, SHARED_STAGES } from './cosmicStages.ts';
import { tellCosmos } from './cosmos.ts';
import type { ExportGalaxy, GalaxyMorphology } from './types.ts';

const galaxy = (morphology: GalaxyMorphology = 'BarredSpiral') => ({
  morphology, stellarMassSolar: 6.2e10, diskScaleLengthKpc: 3, thinDiskScaleHeightPc: 300, bulgeToDiskMass: 0.3,
  spiralArmCount: morphology === 'Elliptical' ? 0 : 4, spiralPitchDeg: 13, innerHabitableRadiusKpc: 6, axisRatio: 0.7, sersicIndex: 4,
  location: { galactocentricRadiusKpc: 8, azimuthRad: 1.2, heightPc: 40 },
}) as ExportGalaxy;

test('the opening is told in both languages for every kind of galaxy, with nothing left to fill in', () => {
  for (const morphology of ['UnbarredSpiral', 'BarredSpiral', 'Elliptical'] as const) {
    const [en, fr] = ['en', 'fr'].map((language) => tellCosmos({ name: 'Ithil', galaxy: galaxy(morphology) }, language));
    assert.deepEqual(en.map(({ kind }) => kind), COSMIC_STAGES);
    en.forEach((stage, i) => {
      for (const told of [stage, fr[i]]) assert.doesNotMatch(told.title + told.text + told.clue + told.when, /[{}]|\.(title|text|clue|when)/);
      assert.notEqual(stage.text, fr[i].text);
    });
    assert.match(en[10].text, /26,000 light-years/);
  }
});

test('without a world the opening stops before its galaxy', () => {
  const told = tellCosmos(undefined, 'en');
  assert.deepEqual(told.map(({ kind }) => kind), SHARED_STAGES);
  for (const { title, text, clue } of told) assert.doesNotMatch(title + text + clue, /[{}]/);
});

test('the young universe only grows, and has lost its glow by the first stars', () => {
  for (let s = 0; s < COSMOS_END; s += 0.1) assert.ok(stretchAt(s + 0.1) >= stretchAt(s));
  assert.ok(Math.abs(stretchAt(beginsAt('Quarks'))) < 1e-9);
  // Inflation outdoes everything after it.
  assert.ok(stretchAt(beginsAt('Quarks')) - stretchAt(beginsAt('Inflation')) > 5 * stretchAt(COSMOS_END));
  assert.ok(glowAt(beginsAt('Quarks')).strength > 0.3);
  assert.equal(glowAt(beginsAt('FirstStars')).strength, 0);
});

test('a quarter of the nucleons end in helium, with as many neutrons as protons', () => {
  const points = pointsOf();
  assert.deepEqual(points, pointsOf());
  assert.ok(points.every(Number.isFinite));
  let protons = 0, neutrons = 0, fused = 0;
  for (let i = 0; i < points.length; i += POINT_STRIDE) {
    const [x, y, z, , px, py, pz, kind] = points.subarray(i, i + 8);
    if (!kind) continue;
    if (kind === 2) neutrons++; else protons++;
    if (Math.hypot(x - px, y - py, z - pz) > 0) fused++;
  }
  assert.equal(fused / (protons + neutrons), 0.25);
  assert.equal(protons / neutrons, 7);
});

test('the camera ends on our star, at the place the engine gave it', () => {
  for (const morphology of ['BarredSpiral', 'Elliptical'] as const) {
    const made = galaxyOf(galaxy(morphology)), end = homeAt(COSMOS_END, made.home), view = cosmosView(COSMOS_END, made.home);
    assert.deepEqual(made.stars, galaxyOf(galaxy(morphology)).stars);
    assert.ok(made.stars.every(Number.isFinite));
    assert.ok(Math.abs(Math.atan2(end[1], end[0]) - 1.2) < 1e-9);
    assert.ok(made.home.radius < 0.95);
    view.look.forEach((c, i) => assert.ok(Math.abs(c - end[i]) < 1e-9));
    const before = cosmosView(beginsAt('Homeward'), made.home);
    assert.ok(before.zoom === 1 && Math.hypot(...before.look) === 0);
  }
});

test('the galaxy is the one on the map: north up, the same arms, and a bar they start from', () => {
  const [, down] = onScreen([0, 1, 0]), [right] = onScreen([1, 0, 0]);
  assert.ok(down < 0 && right > 0);
  for (const morphology of ['UnbarredSpiral', 'BarredSpiral', 'Elliptical'] as const) {
    const made = galaxy(morphology), { shape: [arms, pitch, bar, unit] } = galaxyOf(made), half = barOf(made);
    assert.equal(arms, made.spiralArmCount);
    assert.ok(Math.abs(bar - (half?.halfKpc ?? 0) * unit) < 1e-9);
    if (half) assert.equal(half.angle, spiralArmAngle(made, 0, half.halfKpc));
    // What the shader works out for a star at 5 kpc is what the map draws.
    if (arms) assert.ok(Math.abs(Math.log(5 / 8) / pitch - spiralArmAngle(made, 0, 5)) < 1e-9);
  }
});

test('a star the engine puts in an arm is in one here too', () => {
  // Seed 11, which has `inSpiralArm`.
  const real = { spiralArmCount: 4, spiralPitchDeg: 11.725 } as ExportGalaxy, radius = 10.228, azimuth = 6.014;
  const off = Math.min(...[0, 1, 2, 3].map((arm) => {
    const turn = (azimuth - spiralArmAngle(real, arm, radius)) / (2 * Math.PI);
    return Math.abs(turn - Math.round(turn)) * 2 * Math.PI;
  }));
  assert.ok(off < ARM_HALF_WIDTH);
});

test('the first stars light up where the gas is thickest', () => {
  const points = pointsOf(), places: number[][] = [], lit: boolean[] = [];
  for (let i = 0; i < points.length; i += POINT_STRIDE) {
    places.push([...points.subarray(i + 8, i + 11)]);
    lit.push(points[i + 11] >= 0.9);
  }
  const crowd = (bright: boolean) => {
    const some = places.filter((_, i) => lit[i] === bright).slice(0, 300);
    return some.reduce((sum, a) => sum + places.filter((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.05).length, 0) / some.length;
  };
  assert.ok(crowd(true) > 1.2 * crowd(false));
});
