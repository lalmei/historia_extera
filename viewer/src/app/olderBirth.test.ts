import assert from 'node:assert/strict';
import test from 'node:test';
import { sameWorld } from './olderBirth.ts';
import type { ExportWorld, WorldBirth } from './types.ts';

const birth = {
  name: 'Ithil', kind: 'Moon',
  star: { class: 'M', radiusSolar: 0.178, luminositySolar: 0.0005 },
  home: { semiMajorAxisAu: 0.0274, massEarth: 116.375 },
} as WorldBirth;
const cosmology = {
  starClass: 'M', starRadiusSolar: 0.178, orbitalDistanceAu: 0.0274, worldMassEarth: 0.296, parentGiantMassEarth: 116.375,
};
const world = (changes = {}, name = 'Ithil') =>
  ({ name, kind: 'Moon', cosmology: { ...cosmology, ...changes } }) as unknown as ExportWorld;

test('an older export takes its birth from the engine only while the seed still makes that world', () => {
  assert.ok(sameWorld(birth, world()));
  assert.ok(!sameWorld(birth, world({}, 'Endor')));
  assert.ok(!sameWorld(birth, world({ orbitalDistanceAu: 0.03 })));
  assert.ok(!sameWorld(birth, world({ parentGiantMassEarth: undefined })));
  assert.ok(!sameWorld(birth, { name: 'Ithil', kind: 'Moon' } as unknown as ExportWorld));
});
