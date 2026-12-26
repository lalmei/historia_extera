import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as legendJs from '../../public/orogen/v2/js/climate/legend.js';
import * as sphereJs from '../../public/orogen/js/sphere-mesh.js';
import delaunator from '../../public/orogen/vendor/delaunator/index.js';
import * as meshJs from '../../public/orogen/v2/js/core/sim-mesh.js';
import * as landsJs from '../../public/orogen/v2/js/tectonics/scenarios/placed-lands.js';

const { byLatitude, LEGEND, raiseIceWall, toLegend } = legendJs as any;

test('a planet of legend grows warmer all the way from its north pole to its south pole', () => {
  let last = Infinity;
  for (let lat = -90; lat <= 90; lat += 3) {
    const warm = byLatitude(LEGEND.warm, lat);
    assert.ok(warm < last);
    last = warm;
  }
  assert.ok(byLatitude(LEGEND.rain, -30) < 25 && byLatitude(LEGEND.rain, -60) > 300, 'a desert, then a sea of storms');
});

test('the climate is moved to its latitude and keeps what the land made of it', () => {
  const w = 8, h = 36, size = w * h, lat = Array.from({ length: h }, (_, j) => 87.5 - 5 * j);
  const T = new Float32Array(2 * size), P = new Float32Array(2 * size).fill(50), meanLandKm = new Float32Array(size).fill(NaN);
  for (let c = 0; c < size; c++) { T[c] = 20; T[size + c] = 10; }
  const warmer = 20 * w + 3;
  T[warmer] += 6; T[size + warmer] += 6;
  toLegend({ w, h, size, lat }, { meanLandKm }, { T, P }, 6.5);
  const year = (c: number) => (T[c] + T[size + c]) / 2;
  assert.ok(Math.abs(year(5) - byLatitude(LEGEND.warm, 87.5)) < 0.5);
  assert.ok(year(warmer) > year(warmer - 1) + 3);
  assert.ok(T[5] - T[size + 5] > T[size - 1] - T[2 * size - 1], 'the south has hardly any seasons');
});

test('three lands apart from each other, the largest in the west, and a wall of ice in the north', () => {
  sphereJs.setDelaunator(delaunator);
  const mesh = meshJs.buildSimMesh(8000, 12345);
  for (const seed of [1, 2, 3]) {
    const world = landsJs.buildPlacedLands(mesh, seed), sizes = ['West', 'Centre', 'East'].map((name) => {
      const { crust } = (world.plates as any[]).find((p) => p.name === name);
      return crust.mask.reduce((n: number, m: number, c: number) => n + (m && crust.type[c] !== 0 ? 1 : 0), 0);
    });
    assert.ok(sizes[0] > 1.2 * sizes[1] && sizes[1] > 1.2 * sizes[2] && sizes[2] > 100, sizes.join());
  }
  const own = [{ ...landsJs.THREE_LANDS[2], name: 'Dunmere', lon: 0 }];
  const alone = landsJs.buildPlacedLands(mesh, 1, { lands: own } as any);
  assert.deepEqual((alone as any).placedLands.map((land: any) => land.name), ['Dunmere']);
  const z = new Float32Array(mesh.numCells).fill(-3);
  raiseIceWall(mesh, z, 1);
  for (let c = 0; c < mesh.numCells; c++) {
    const lat = (Math.asin(mesh.xyz[3 * c + 2]) * 180) / Math.PI;
    if (lat > 78) assert.ok(z[c] > 0.05);
    if (lat < 50) assert.equal(z[c], -3);
  }
});
