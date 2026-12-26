import assert from 'node:assert/strict';
import test from 'node:test';
import { levelled } from '../../public/orogen/historia-level.js';
import { berth } from './mooring.ts';
import { arrivalsOf, joined } from './town/arrivals.ts';
import { chooseInRelief, mostInRelief, mostWhole, widthsInRelief } from './town/onMap.ts';

const RADIUS = 6371;

test('the ground is level under a town and its own shape beyond', async () => {
  const win = { W: 16384, x0: 8000, y0: 4000, w: 100, h: 100 };
  const count = win.w * win.h;
  const ground = { h: Float32Array.from({ length: count }, (_, i) => (i % 100) / 20), sea: new Uint8Array(count).fill(1, 0, 100), wat: new Uint8Array(count) };
  const site = { u: 8050 / 16384, v: 4050 / 8192, reach: 30, level: async () => 2 };
  const { h, sea } = await levelled(ground, win, [site], RADIUS, 2);
  const at = (x: number, y: number) => h[y * 100 + x];
  for (const [x, y] of [[50, 50], [58, 50], [50, 41]]) assert.ok(Math.abs(at(x, y) - 2) < 1e-6);
  assert.equal(at(99, 99), ground.h[9999]);
  assert.equal(sea[50], 1);
  assert.equal(ground.h[5058], Math.fround(58 / 20), 'the picture of the ground keeps its heights');
  // Too small to show in so coarse a window.
  assert.equal(await levelled(ground, win, [site], RADIUS, 20), ground);
});

const shore = (x: number) => {
  const [w, h] = [40, 40];
  return { w, h, narrow: 1, sea: Uint8Array.from({ length: w * h }, (_, i) => (i % w > 20 ? 1 : 0)), wat: new Uint8Array(w * h), x, y: 20, pixel: 5 };
};

test('a port is put on the shore, wherever the coarse map had it', () => {
  for (const x of [4, 12, 32]) {
    const at = berth(shore(x), 10)!;
    assert.ok(at.x <= 20.5 && at.x >= 16, `${at.x}`);
    assert.ok(Math.abs(at.y - 20) <= 1);
  }
  assert.ok(berth(shore(32), null)!.x <= 21);
  assert.equal(berth({ ...shore(4), sea: new Uint8Array(1600) }, 10), null);
});

test('two ports of one bay keep apart', () => {
  const at = berth(shore(25), 10, [{ x: 18.5, y: 20.5, apart: 40 }])!;
  assert.ok(Math.hypot(at.x - 18.5, at.y - 20.5) * 5 > 32);
});

test('towns in the relief have room, and few are drawn whole', () => {
  const widths = widthsInRelief([{ id: 'a', x: 0.05, y: 50, peak: 15000 }, { id: 'b', x: 99.95, y: 50, peak: 60 }, { id: 'c', x: 50, y: 50, peak: 60 }]);
  // Forty kilometres over the seam.
  assert.ok(Math.abs(widths.get('a')! - 32) < 0.5);
  assert.ok(widths.get('c')! < 16);
  const chosen = chooseInRelief(Array.from({ length: 60 }, (_, i) => ({ pixels: i * 10 })));
  assert.ok(chosen.every(({ town }, i) => town.pixels >= 30 && (!i || town.pixels <= chosen[i - 1].town.pixels)));
  assert.equal(chosen.filter(({ detail }) => detail === 'whole').length, mostWhole);
  // A small computer is given fewer.
  assert.ok(chooseInRelief(chosen.map(({ town }) => town), true).length < mostInRelief / 2);
});

test('a road of the world goes on as the nearest road of the plan', () => {
  const line = Array.from({ length: 41 }, (_, i) => ({ x: i - 20, y: 0 }));
  const beside = [{ stretch: {} as never, line }];
  const arrivals = arrivalsOf(beside, ['paved'], 20, 2, 90);
  // It crosses the town, so it comes twice, and the plan is turned a quarter.
  assert.equal(arrivals.length, 2);
  assert.ok(arrivals.every(({ line: [from] }) => Math.abs(from.x) < 1e-6 && Math.abs(from.y) >= 16));
  assert.deepEqual(arrivalsOf(beside, [null], 20, 2, 0), []);
  const roads = [{ road: [{ x: 0, y: 5 }, { x: 0, y: 12 }, { x: 5, y: 30 }], state: 'path' as const }, { road: [{ x: 0, y: -5 }, { x: 0, y: -30 }], state: 'path' as const }];
  const all = joined(roads, arrivals, 20, [{ x: 0, y: 5 }, { x: 0, y: -5 }], []);
  assert.equal(all.length, 4);
  for (const { road } of all.slice(2)) assert.ok(road[0].y * road.at(-1)!.y > 0);
  // With a river before the one road, it goes round to the other.
  const [, , behind] = joined(roads, arrivals.filter(({ line: [from] }) => from.y > 0), 20, [], [[{ x: -30, y: 14 }, { x: 5, y: 14 }]]);
  assert.ok(behind);
});
