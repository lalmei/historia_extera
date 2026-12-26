import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf } from '../../dev/game/frame.mjs';
import { openSea } from '../../dev/game/open-sea.mjs';

test('land in the edge of a map is sunk whole, across the seam too, and the rest is left alone', () => {
  const w = 1024, h = 512, heightM = new Int16Array(w * h).fill(-4000), ocean = new Uint8Array(w * h).fill(1), water = new Uint8Array(w * h).fill(1);
  const land = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const at = y * w + (x % w); heightM[at] = 900; ocean[at] = water[at] = 0; }
  };
  land(1000, 140, 1050, 190); // the land of the map, over the seam
  land(985, 150, 992, 156); // an isle that reaches a little way in
  land(900, 0, 1100, 104); // a wall of ice in the north
  const before = Int16Array.from(heightM), { sunk, largest } = openSea({ w, h, heightM, ocean, water }, partOf('970,100,100,100', false), 0.18, 0.1);
  const at = (x: number, y: number) => y * w + (x % w);
  assert.ok(largest < 0.02, String(largest));
  for (const [x, y] of [[985, 150], [991, 155], [950, 20], [1020, 103]]) {
    assert.ok(ocean[at(x, y)] === 1 && water[at(x, y)] === 1 && heightM[at(x, y)] < -1000, `${x},${y}`);
    assert.ok(sunk(((x % w) + 0.5) / w, (y + 0.5) / h));
  }
  for (let y = 140; y < 190; y++) for (let x = 1000; x < 1050; x++) assert.ok(!ocean[at(x, y)] && heightM[at(x, y)] === before[at(x, y)]);
  const again = openSea({ w, h, heightM, ocean, water }, partOf('990,130,70,70', false), 0.3, 0.1);
  assert.ok(again.largest > 0.1, 'a map that is too narrow is told');
});
