import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affineBetween, restAfter } from './follow.ts';
import type { Point } from './mapView.ts';
import { cardName, firstLevel, pace, weakCard } from '../../public/orogen/historia-quality.js';

const corners: Point[] = [{ x: 200, y: 160 }, { x: 800, y: 160 }, { x: 200, y: 640 }, { x: 800, y: 640 }];

test('marks follow a move, a turn and a zoom of the ground', () => {
  const move = ({ x, y }: Point) => ({ x: 1.1 * x - 0.2 * y + 30, y: 0.2 * x + 1.1 * y - 12 });
  const [a, b, c, d, e, f] = affineBetween(corners, corners.map(move))!;
  for (const [got, want] of [[a, 1.1], [b, 0.2], [c, -0.2], [d, 1.1], [e, 30], [f, -12]]) assert.ok(Math.abs(got - want) < 1e-9);
});

test('two places in sight only say where to, and none say nothing', () => {
  assert.deepEqual(affineBetween(corners.slice(0, 2), corners.slice(0, 2).map(({ x, y }) => ({ x: 2 * x, y: y + 5 }))), [1, 0, 0, 1, 500, 5]);
  assert.equal(affineBetween([], []), null);
  // The ground turned inside out is another view altogether.
  assert.equal(affineBetween(corners, corners.map(({ x, y }) => ({ x: -x, y }))), null);
});

test('marks that are drawn at once are drawn with every frame, and slow ones seldom', () => {
  assert.equal(restAfter(5), 0);
  assert.equal(restAfter(50), 200);
  assert.equal(restAfter(5000), 600);
});

test('graphics cards are told apart by name', () => {
  const uhd = cardName('ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)');
  const gtx = cardName('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Ti (0x00001C8C) Direct3D11 vs_5_0 ps_5_0, D3D11)');
  assert.equal(uhd, 'Intel UHD Graphics 630');
  assert.equal(gtx, 'NVIDIA GeForce GTX 1050 Ti');
  assert.equal(weakCard(uhd), true);
  assert.equal(weakCard(gtx), false);
  assert.equal(weakCard('Intel Arc A770'), false);
  assert.equal(firstLevel(uhd, 12), 'medium');
  assert.equal(firstLevel(gtx, 8), 'high');
  assert.equal(firstLevel('Google SwiftShader', 16), 'low');
});

test('a level is left when most frames are slow, and not for a few hitches', () => {
  const run = (took: (i: number) => number) => {
    const watch = pace(27, 30);
    let now = 0, slow = false;
    for (let i = 0; i < 31; i++) slow = watch.frame(now += took(i), true) || slow;
    return slow;
  };
  assert.equal(run(() => 40), true);
  assert.equal(run((i) => (i % 2 ? 16 : 90)), false);
  const resting = pace(27, 30);
  for (let i = 0; i < 100; i++) assert.equal(resting.frame(i * 200, false), false);
});
