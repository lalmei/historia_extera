import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapPoint, markerDistanceSquared, markerPosition, mapScale, panView, settlementRadius,
  wheelZoomFactor, zoomToward, ZOOM_MAX,
} from './mapView.ts';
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

test('wheel zoom caps large ticks, respects fine scrolling and reverses symmetrically', () => {
  for (const [mode, tick] of [[0, 120], [1, 3], [2, 1]]) {
    assert.equal(wheelZoomFactor(mode, -tick), 1.1);
    assert.equal(wheelZoomFactor(mode, tick), 1 / 1.1);
    assert.equal(wheelZoomFactor(mode, 0), 1);
  }
  const fine = wheelZoomFactor(0, -10);
  assert.ok(fine > 1 && fine < 1.01);
  assert.ok(Math.abs(fine ** 10 - wheelZoomFactor(0, -100)) < 1e-12);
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

test('city dots taper with zoom while hamlets remain visible and smaller than villages', () => {
  for (const side of [300, 800, 1200]) {
    const diameter = (zoom: number, radius: number) =>
      2 * radius * mapScale(zoom, side).symbols * zoom * side / 100;
    const city = (zoom: number) => diameter(zoom, settlementRadius.City);
    assert.ok(city(2) > city(8));
    assert.ok(city(8) > city(ZOOM_MAX));
    assert.ok(city(ZOOM_MAX) >= 8 && city(ZOOM_MAX) <= 10);
    assert.ok(diameter(ZOOM_MAX, settlementRadius.Hamlet) >= 3.5);
    assert.ok(settlementRadius.Hamlet < settlementRadius.Village);
    assert.ok(settlementRadius.Village < settlementRadius.Town);
    assert.ok(settlementRadius.Town < settlementRadius.City);
  }
});

test('roads and rivers retain their stroke weights as dots shrink, with room to tap', () => {
  for (const side of [300, 800, 1200]) {
    const pixels = (zoom: number) => mapScale(zoom, side).lines * zoom * side / 100;
    assert.equal(pixels(2), pixels(ZOOM_MAX));
    const { hit, symbols } = mapScale(ZOOM_MAX, side);
    assert.ok(hit > symbols);
    assert.ok(1.6 * hit * ZOOM_MAX * side / 100 >= 12);
  }
});

test('nearby towns across the seam have separate hit areas at maximum zoom', () => {
  const start = panView({ x: 0.5, y: 0 }, 1, true);
  const centre = { x: 0.5, y: 0.5 };
  const view = zoomToward(start, 100, centre, true);
  const east = mapPoint(view, centre, true);
  const west = mapPoint(view, { x: centre.x - (16 / 8192) * view.zoom, y: 0.5 }, true);
  assert.equal(view.zoom, ZOOM_MAX);
  assert.deepEqual(east, { x: 0, y: 50 });
  assert.equal(west.x, 100 - (16 / 8192) * 100);
  const hitRadius = 1.6 * mapScale(view.zoom, 300).hit;
  assert.ok(markerDistanceSquared(east, west, true) > (hitRadius * 2) ** 2);
});

test('attached icons stay beside their own town even when their offset crosses the seam', () => {
  const town = { x: 0.25, y: 50 };
  const mark = { mx: -1.75, my: 51 };
  assert.deepEqual(markerPosition(town, mark, 1), { x: -1.75, y: 51 });
  assert.deepEqual(markerPosition(town, mark, 0.25), { x: -0.25, y: 50.25 });
});
