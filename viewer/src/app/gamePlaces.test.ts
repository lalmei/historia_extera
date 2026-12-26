import assert from 'node:assert/strict';
import { test } from 'node:test';
import { betweenArms, flatten, saltPlain } from '../../dev/game/places.mjs';

const line = (points: number[][]) => ({ x: Float32Array.from(points, (p) => p[0]), y: Float32Array.from(points, (p) => p[1]), high: new Float32Array(points.length) });
const town = (name: string, x: number, y: number) => ({ id: name, name, realm: '', realmId: '', tier: 'City', people: 4000, radius: 200, founded: 1, x, y });
const steps = (n: number, at: (i: number) => number[]) => Array.from({ length: n }, (_, i) => at(i));
// Two arms from the north meet at 1000, 1000 and go on south.
const main = line(steps(41, (i) => [600 + Math.min(i, 20) * 20, i * 50])), side = line(steps(21, (i) => [1400 - i * 20, i * 50]));

test('a town is moved between two rivers, just above their meeting, and nowhere if they do not meet', () => {
  const marrow = town('Marrow', 900, 1300);
  assert.ok(betweenArms(marrow, [main, side], 2));
  const near = (river: { x: Float32Array; y: Float32Array }) => Math.min(...Array.from(river.x, (x, i) => Math.hypot(x - marrow.x, river.y[i] - marrow.y)));
  assert.ok(marrow.y < 1000 && marrow.y > 500, `${marrow.y}`);
  assert.ok(Math.abs(marrow.x - 1000) < 40 && near(main) > 90 && near(side) > 90);
  assert.equal(betweenArms(town('Quell', 900, 1300), [main], 2), false);
});

test('a plain of salt is flat, near its town, off the rivers and off the other towns', () => {
  const marrow = town('Marrow', 3000, 3000), quell = town('Quell', 3900, 3000), all = [marrow, quell];
  const river = line(steps(100, (i) => [2800, i * 60]));
  const metres = (x: number, y: number) => 300 + (y > 3000 ? 200 : 60) * Math.sin(x / 90) * Math.sin(y / 90);
  const salt = saltPlain(marrow, all, [river], metres, 2, 5);
  assert.ok(salt);
  assert.ok(salt.y < 3000, 'on the flatter side');
  assert.ok(Math.abs(salt.x - 2800) > 400 && Math.hypot(salt.x - quell.x, salt.y - quell.y) > 500);
  const half = Math.ceil(salt.reach), box = { x: Math.floor(salt.x) - half, y: Math.floor(salt.y) - half, w: 2 * half, h: 2 * half };
  const grey = Uint16Array.from({ length: box.w * box.h }, (_, i) => 20000 + 5 * metres(box.x + (i % box.w), box.y + Math.floor(i / box.w)));
  const before = grey.slice();
  flatten(grey, box, salt, 19000, 60);
  const on = new Set<number>();
  let cells = 0;
  grey.forEach((v, i) => {
    const share = salt.share(box.x + (i % box.w), box.y + Math.floor(i / box.w));
    if (share >= 1) { on.add(v); cells++; }
    if (share === 0) assert.equal(v, before[i]);
  });
  assert.equal(on.size, 1);
  assert.ok(cells * 4 > 7e5, `${cells * 4} square blocks`);
  assert.equal(before[0], grey[0]);
  assert.equal(saltPlain(marrow, all, [river], () => -5, 2, 5), null);
});
