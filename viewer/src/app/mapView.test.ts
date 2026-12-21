import assert from 'node:assert/strict';
import test from 'node:test';
import { mapPoint, markerDistanceSquared, panView, zoomToward } from './mapView.ts';
import { buildGrid, buildRealms } from './territory.ts';
import type { ExportWorld, Region } from './types.ts';

test('a wrapped map can turn repeatedly in either direction at full extent', () => {
  for (const x of [-3.75, 0.25, 6.25]) {
    const view = panView({ x, y: -1 }, 1, true);
    assert.deepEqual(view.pan, { x: 0.25, y: 0 });
    assert.deepEqual(mapPoint(view, { x: 0.125, y: 0.5 }, true), { x: 87.5, y: 50 });
    assert.deepEqual(mapPoint(view, { x: 0.25, y: 0.5 }, true), { x: 0, y: 50 });
  }
  const left = panView({ x: -0.25, y: 1 }, 1, true);
  assert.deepEqual(mapPoint(left, { x: 0.875, y: 0.5 }, true), { x: 12.5, y: 50 });
});

test('zoom preserves the point on the repeated terrain and pans by the scaled world width', () => {
  const origin = { x: 0.125, y: 0.75 };
  const start = panView({ x: 0.375, y: 0 }, 1, true);
  const zoomed = zoomToward(start, 4, origin, true);
  const target = mapPoint(start, origin, true);
  assert.deepEqual(mapPoint(zoomed, origin, true), target);
  assert.deepEqual(panView({ x: zoomed.pan.x - 4, y: zoomed.pan.y }, 4, true), zoomed);
  assert.deepEqual(zoomToward(zoomed, 0.25, origin, true), start);
});

test('north and south always stop, and ordinary maps also stop east and west', () => {
  assert.deepEqual(panView({ x: 2.25, y: -4 }, 2, true).pan, { x: 0.25, y: -1 });
  assert.deepEqual(panView({ x: -2.25, y: 4 }, 2, true).pan, { x: -0.25, y: 0 });
  assert.deepEqual(panView({ x: 0.25, y: -1 }, 1, false).pan, { x: 0, y: 0 });
  assert.deepEqual(panView({ x: -4, y: 4 }, 2, false).pan, { x: -1, y: 0 });
  assert.deepEqual(panView({ x: 4, y: -4 }, 2, false).pan, { x: 0, y: -1 });
});

test('markers across the seam compete by their visible distance only on wrapped maps', () => {
  const pointer = { x: 0.25, y: 60 };
  const across = { x: 99.75, y: 60 };
  const nearby = { x: 1, y: 60 };
  assert.ok(markerDistanceSquared(pointer, across, true) < markerDistanceSquared(pointer, nearby, true));
  assert.ok(markerDistanceSquared(pointer, across, false) > markerDistanceSquared(pointer, nearby, false));
});

test('a realm spanning the seam has no internal border there', () => {
  const regions = [0, 1, 2].map((minX) => ({ id: String(minX), minX, minZ: 0 } as Region));
  const owners = new Map([['0', 'a'], ['2', 'a']]);
  function border(eastWestPeriodic: boolean) {
    const world = { minX: 0, minZ: 0, width: 3, height: 1, regionSize: 1, eastWestPeriodic } as ExportWorld;
    return buildRealms(buildGrid(world, regions), owners, ['a'])[0].border;
  }
  assert.match(border(false), /M0 0v100/);
  assert.doesNotMatch(border(true), /M(0|100) 0v100/);
  owners.set('2', 'b');
  assert.match(border(true), /M0 0v100/);
});
