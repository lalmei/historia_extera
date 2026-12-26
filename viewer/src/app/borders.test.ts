import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bordersOf } from '../../public/orogen/historia-borders.js';
import { provinceAt, realmShapes, squaresOf, type Borders } from './borders.ts';
import { buildGrid } from './territory.ts';
import type { ExportWorld, Region, Settlement } from './types.ts';

/** Eight squares by four on a grid of 128 by 64, with sea north of the first row's middle. */
const w = 128, h = 64, size = 10;
const world = { minX: 0, minZ: 0, width: 80, height: 40, regionSize: size, eastWestPeriodic: true, rivers: [] } as unknown as ExportWorld;
const regions = Array.from({ length: 32 }, (_, i) => ({ id: `r${i}`, minX: i % 8 * size, minZ: (i >> 3) * size, width: size, height: size }) as Region);
const grid = buildGrid(world, regions);
const everybody = new Set(regions.map(region => region.id));
const north = (y: number) => y < 8;

function drawn({ rivers = [] as number[], km = (() => 0.2) as (x: number, y: number) => number, towns = [] as Settlement[], held = everybody } = {}): Borders {
  const land = { w, h, km: new Float32Array(w * h), sea: new Uint8Array(w * h) }, coast = new Uint8Array(4 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    land.sea[y * w + x] = Number(north(y));
    land.km[y * w + x] = north(y) ? -1 : km(x, y);
  }
  for (let y = 0; y < 2 * h; y++) for (let x = 0; x < 2 * w; x++) coast[y * 2 * w + x] = Number(north(y >> 1));
  return bordersOf(land, coast, squaresOf(world, grid, held, towns), Float32Array.from(rivers));
}
/** The region of the place at a column and row of the grid. */
const at = (borders: Borders, x: number, y: number) => provinceAt(borders, grid, (x + 0.5) / w * 100, (y + 0.5) / h * 100)!.id;
/** The rings of a path, as points in 0–100 space. */
const rings = (path: string) => path.split('M').filter(Boolean).map(ring =>
  ring.replace('z', '').split('L').map(point => point.split(' ').map(Number)));
const area = (path: string) => rings(path).reduce((sum, ring) => sum + Math.abs(ring.reduce((total, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return total + (x * ny - nx * y) / 2;
}, 0)), 0);

test('a square keeps its heart, whatever the ground', () => {
  const borders = drawn({ km: (x, y) => Math.abs(Math.sin(x * 12.9 + y * 78.2)) });
  for (let i = 0; i < 32; i++) assert.equal(at(borders, i % 8 * 16 + 8, (i >> 3) * 16 + 8), `r${i}`);
});

test('a border moves to the river or the crest beside it, and a town stays with its square', () => {
  // Squares 9 and 10 meet at column 32 of the grid.
  assert.equal(at(drawn(), 34, 24), 'r10');
  const river = [36.5 / w, 0.2, 36.5 / w, 0.8, 1];
  const fed = drawn({ rivers: river });
  assert.equal(at(fed, 34, 24), 'r9');
  assert.equal(at(fed, 38, 24), 'r10');
  // The line itself lies on the water.
  const line = fed.lines.find(({ a, b }) => a === 10 && b === 11 || a === 11 && b === 10)!;
  const middle = [...line.points].filter((_, i) => i % 2 === 0).slice(1, -1);
  assert.ok(middle.some(x => Math.abs(x - 36.5 / w * 100) < 0.05));

  const ridge = drawn({ km: x => x >= 28 && x < 30 ? 3 : 0.2 });
  assert.equal(at(ridge, 27, 24), 'r9');
  assert.equal(at(ridge, 31, 24), 'r10');

  const town = { x: 33.5 / w * 80, z: 24.5 / h * 40 } as Settlement;
  assert.equal(at(drawn({ rivers: river, towns: [town] }), 33, 24), 'r10');
});

test('realms fill the land they hold and no sea, and have no border inside or along the date line', () => {
  const borders = drawn();
  const all = realmShapes(borders, grid, new Map(regions.map(({ id }) => [id, 'a'])), ['a']);
  assert.equal(all.length, 1);
  assert.equal(all[0].regions, 32);
  assert.ok(Math.abs(area(all[0].fill) - 100 * 87.5) < 20);
  // Only the coast, at one eighth of the way down.
  for (const [, y] of rings(all[0].border).flat()) assert.ok(Math.abs(y - 12.5) < 0.5, `${y}`);

  const halves = realmShapes(borders, grid, new Map(regions.map(({ id }, i) => [id, i % 8 < 4 ? 'a' : 'b'])), ['b', 'a']);
  assert.deepEqual(halves.map(realm => realm.civilizationId), ['b', 'a']);
  assert.ok(Math.abs(area(halves[0].fill) + area(halves[1].fill) - 100 * 87.5) < 20);
  // Here the date line is a border.
  assert.ok(rings(halves[0].border).flat().some(([x, y]) => x === 100 && y > 50));
});

test('land nobody ever holds has no lines', () => {
  const borders = drawn({ held: new Set(['r9']) });
  assert.ok(borders.lines.length > 0);
  for (const { a, b } of borders.lines) assert.deepEqual([a, b].sort((x, y) => x - y), [0, 10]);
});
