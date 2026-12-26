import assert from 'node:assert/strict';
import test from 'node:test';
import { iceField, iceShare, paintIce, spread } from './evolution/satellite.ts';
import { iceCover, iceOnset } from './evolution/stoneClimate.ts';
import type { PlanetTerrain } from './evolution/terrain.ts';

const W = 64, H = 32;
/** Warm at the equator and cold at the poles, with sea over the eastern half. */
function planet(): PlanetTerrain {
  const n = W * H;
  const temperatureC = Float32Array.from({ length: n }, (_, i) => {
    const y = (Math.floor(i / W) + 0.5) / H;
    return 27 - 45 * Math.cos(Math.PI * y) ** 2;
  });
  const ocean = Uint8Array.from({ length: n }, (_, i) => Number(i % W >= W / 2));
  return {
    width: W, height: H, temperatureC, ocean,
    lake: new Uint8Array(n),
    heightM: Float32Array.from(ocean, (wet) => (wet ? -3000 : 300)),
    rainfallMm: new Float32Array(n).fill(800),
  } as unknown as PlanetTerrain;
}
const view = () => {
  const { temperatureC, ocean } = planet();
  return { w: 2 * W, h: 2 * H, sea: { w: W, h: H, temperatureC, mask: ocean } } as unknown as Parameters<typeof iceField>[1];
};
const green = new Uint8ClampedArray(4 * 4 * W * H).map((_, i) => [60, 90, 40, 255][i % 4]);
const paint = (depth: number) => paintIce(green, iceField(planet(), view()), depth, new Uint8ClampedArray(green.length));
const pixel = (picture: Uint8ClampedArray, col: number, row: number) => [...picture.slice(4 * (row * 2 * W + col), 4 * (row * 2 * W + col) + 3)];
const white = (picture: Uint8ClampedArray) => {
  let n = 0;
  for (let i = 0; i < picture.length; i += 4) n += Number(Math.min(picture[i], picture[i + 1], picture[i + 2]) > 180);
  return n;
};

test('a warm period shows the planet exactly as it is', () => {
  assert.deepEqual(paint(0), green);
  assert.equal(iceCover(iceOnset(-60, 900, 0), 0), 0);
});

test('ice spreads from the poles as the cold deepens, and leaves the equator alone', () => {
  const areas = [0, 0.25, 0.5, 0.75, 1].map((depth) => white(paint(depth)));
  for (let i = 1; i < areas.length; i++) assert.ok(areas[i] > areas[i - 1], areas.join(' '));
  const shares = [0.25, 0.5, 0.75, 1].map((depth) => iceShare(planet(), depth));
  for (let i = 1; i < shares.length; i++) assert.ok(shares[i] >= shares[i - 1], shares.join(' '));
  assert.ok(shares.at(-1)! > shares[0] && shares.at(-1)! < 0.5);

  const peak = paint(1);
  for (const col of [W / 2, W + W / 2]) {
    assert.ok(Math.min(...pixel(peak, col, 1)) > 180, 'the pole is white on land and at sea');
    assert.ok(Math.max(...pixel(peak, col, H)) < 180, 'the equator is not');
  }
});

test('smoothing joins the map at its seam and never reads across the shore', () => {
  const w = 16, h = 4;
  const mask = Uint8Array.from({ length: w * h }, (_, i) => Number(i % w < 2 || i % w > 13));
  const values = Float32Array.from({ length: w * h }, (_, i) => (i % w < 2 ? 10 : i % w > 13 ? 0 : 999));
  const out = spread(values, mask, w, h, 1);
  assert.ok(out[2 * w] > 0 && out[2 * w] < 10, 'the first column feels the last');
  for (let i = 0; i < w * h; i++) if (mask[i]) assert.ok(out[i] <= 10);
});
