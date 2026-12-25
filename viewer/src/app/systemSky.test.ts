import assert from 'node:assert/strict';
import test from 'node:test';
import { systemSky } from './evolution/systemSky.ts';
import { sampleStars } from './nightSky.ts';
import type { BirthStar, ExportGalaxy } from './types.ts';

const galaxy: ExportGalaxy = {
  morphology: 'BarredSpiral', stellarMassSolar: 6e10, diskScaleLengthKpc: 2.6, thinDiskScaleHeightPc: 300,
  bulgeToDiskMass: 0.25, solarAnalogMetallicityFeH: 0, metallicityGradientDexPerKpc: -0.06, metallicityScatterDex: 0.1,
  spiralArmCount: 4, spiralPitchDeg: 12, innerHabitableRadiusKpc: 5, outerHabitableRadiusKpc: 11,
  sersicIndex: 1, axisRatio: 0.1, metallicityReferenceRadiusKpc: 8, canHostIronCore: true, canHostOres: true,
  location: {
    galactocentricRadiusKpc: 8, azimuthRad: 0.4, heightPc: 20, metallicityFeH: 0, inSpiralArm: false,
    localStellarDensityRelativeToSolar: 1, supernovaRateRelativeToSolar: 1,
  },
};
const sun: BirthStar = { class: 'G', radiusSolar: 1, luminositySolar: 1 };

test("the globe's sky is the world's own, and the same every time", () => {
  const sky = systemSky(galaxy, 7, sun, 1);
  assert.deepEqual(systemSky(galaxy, 7, sun, 1), sky);
  assert.equal(sky.stars.length, sampleStars(galaxy, 7).length);
  assert.ok(sky.stars.length > 500);
  for (const { x, y, z, size, colour } of sky.stars) {
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9 && size > 1 && size < 5);
    assert.ok(colour.every(c => c > 0 && c <= 1));
  }
  assert.notDeepEqual(systemSky(galaxy, 8, sun, 1).stars, sky.stars);
  assert.notDeepEqual(
    systemSky({ ...galaxy, location: { ...galaxy.location, galactocentricRadiusKpc: 5 } }, 7, sun, 1).stars, sky.stars);
});

test('its star is as wide and as red as the system makes it', () => {
  const ours = systemSky(galaxy, 7, sun, 1).sun;
  assert.ok(Math.abs(ours.angle * 2 * 180 / Math.PI - 0.53) < 0.01);
  const red = systemSky(galaxy, 7, { class: 'M', radiusSolar: 0.2, luminositySolar: 0.004 }, 0.05).sun;
  assert.ok(red.angle > ours.angle && red.colour[2] < ours.colour[2]);
});
