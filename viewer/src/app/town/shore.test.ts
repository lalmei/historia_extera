import assert from 'node:assert/strict';
import test from 'node:test';
import type { DecodedRaster } from '../store.ts';
import type { ExportWorld } from '../types.ts';
import { turnFor } from './onMap.ts';
import { seaward } from './shore.ts';

const world = (eastWestPeriodic = false) => ({ minX: 0, minZ: 0, width: 4096, height: 4096, eastWestPeriodic }) as ExportWorld;
const map = (wet: (col: number, row: number) => boolean) => ({
  resolution: 256, biomeAt: (i: number) => (wet((i % 256) + 0.5, Math.floor(i / 256) + 0.5) ? 'Ocean' : 'Grassland'),
}) as unknown as DecodedRaster;
const degrees = (angle: number | undefined) => (angle! * 180) / Math.PI;
const off = (angle: number | undefined, to: number) => Math.abs(((degrees(angle) - to + 540) % 360) - 180);
const town = { x: 128 * 16, z: 128 * 16 };

test('a town faces the sea at the angle the map shows', () => {
  for (const angle of [0, 12, 47, 90, 133, 180, 222, 301]) {
    const [east, south] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    const shore = map((col, row) => (col - 128) * east + (row - 128) * south > 1.5);
    assert.ok(off(seaward(town, world(), shore), angle) < 6, `${angle}`);
  }
});

test('an islet or a pond beside the town does not turn it', () => {
  const shore = map((col, row) => row > 131 || (Math.floor(col) === 126 && Math.floor(row) === 127));
  assert.ok(off(seaward(town, world(), shore), 90) < 12);
});

test('the sea is found across the seam, and nothing is found inland', () => {
  const edge = { x: 4096 - 8, z: town.z };
  const shore = map((col) => col < 20);
  assert.ok(off(seaward(edge, world(true), shore), 0) < 6);
  assert.equal(seaward(edge, world(false), shore), undefined);
  assert.equal(seaward(town, world(), map(() => false)), undefined);
});

test('on a globe a plan turns to face the same shore', () => {
  assert.equal(turnFor(undefined, 2), 0);
  assert.ok(Math.abs(turnFor(0, 2)) < 1e-9 && Math.abs(turnFor(Math.PI / 2, 2)) < 1e-9);
  // One step east and one south on the map: twice as far east as south at the equator.
  assert.ok(Math.abs(turnFor(Math.PI / 4, 2) - (26.565 - 45)) < 0.01);
});
