import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { azgaarOf, olderLayout } from '../../dev/game/azgaar.mjs';
import { bendOf } from '../../dev/game/bend.mjs';
import { biomeId, BIOMES, biomeOf, makeDesert, PALETTE } from '../../dev/game/climate.mjs';
import { dunesOf } from '../../dev/game/dunes.mjs';
import { frameOf, fromPlanet, partOf, toPlanet, wholePlanet } from '../../dev/game/frame.mjs';
import { hillAt, hillsOf } from '../../dev/game/hills.mjs';
import { scaleOf } from '../../dev/game/scale.mjs';
import { createTiff, readBox, writeBox } from '../../dev/game/tiff.mjs';
import { level, toBank, townsOf } from '../../dev/game/towns.mjs';
import { valleyIn, valleyPieces, valleysOf } from '../../dev/game/valleys.mjs';

const near = (a: number, b: number, within = 1e-6) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);

test('a pixel of a game map and its place on the planet are the same both ways, also over the seam', () => {
  for (const turned of [false, true]) {
    const part = partOf('1000,100,60,40', turned), frame = frameOf(part, { width: 500, height: 500, blocks: 1000 });
    for (const [c, r] of [[0, 0], [499, 499], [120, 333]]) {
      const [x, y] = frame.pixel(...frame.place(c, r));
      near(x, c, 1e-6); near(y, r, 1e-6);
    }
    const [u, v] = fromPlanet(part, ...toPlanet(part, 0.3, 0.8));
    near(u, 0.3); near(v, 0.8);
  }
  assert.throws(() => partOf('0,500,60,40', false));
});

test('a cut is the same map, only smaller', () => {
  const size = { width: 800, height: 800, blocks: 4000 }, part = partOf('10,100,60,60', true);
  const whole = frameOf(part, size), cut = frameOf(part, { ...size, cut: { x: 300, y: 200, w: 256, h: 256 } });
  assert.deepEqual(cut.place(5, 7), whole.place(305, 207));
  const [x, y] = bendOf(whole, 3).from(305, 207), [cx, cy] = bendOf(cut, 3).from(5, 7);
  near(cx + 300, x); near(cy + 200, y);
});

test('the coast is where the settings say and the highest peaks fill the picture', () => {
  const scale = scaleOf({ coast: 0.3, top: 9000 });
  assert.ok(scale.grey(0, false) > 0.3 && scale.grey(0, true) < 0.3 && scale.grey(-9000, true) >= 0);
  assert.ok(scale.grey(9000, false) <= 1 && scale.grey(9000, false) > scale.grey(5000, false));
  near(scale.grey(3000, false), 0.3 + 0.7 * 0.6);
});

test('hills end, come out the same twice, close on themselves and are of many heights', () => {
  const size = { width: 1000, height: 500, blocks: 12000 }, hills = hillsOf(size, true, 9), again = hillsOf(size, true, 9);
  assert.deepEqual(hills.field.slice(0, 5000), again.field.slice(0, 5000));
  const at = hillAt(hills);
  near(at(0, 200), at(1000, 200), 1e-4);
  const sorted = Float32Array.from(hills.field).sort();
  assert.ok(sorted[0] < -5 && sorted[sorted.length - 1] > 40 && sorted[sorted.length - 1] < 400);
});

test('sand lies in the desert only, and no dune is too steep to climb', () => {
  const frame = frameOf(partOf('10,100,60,60', false), { width: 25000, height: 25000, blocks: 50000 });
  const field = (v: number) => ({ field: new Float32Array(16).fill(v), w: 4, h: 4 });
  assert.deepEqual(dunesOf(frame, field(0), 1)(500, 500, 0.5, 0.5, 1, 0), [0, 0]);
  const dunes = dunesOf(frame, field(1), 1);
  let top = 0, steep = 0;
  for (let y = 0; y < 300; y += 3) for (let x = 0; x < 300; x++) {
    const here = dunes(x, y, 0.5, 0.5, 1, 0)[1];
    top = Math.max(top, here);
    steep = Math.max(steep, Math.abs(dunes(x + 1, y, 0.5, 0.5, 1, 0)[1] - here) / frame.blocksPerPixel);
  }
  assert.ok(top > 15 && top < 45, `${top}`);
  assert.ok(steep < 1.5, `${steep}`);
});

test('every biome has its own colour, and every climate a biome', () => {
  assert.equal(new Set(PALETTE.map(String)).size, BIOMES.length);
  const names = new Set<string>(BIOMES.map(([name]) => name));
  for (const code of ['Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dfb', 'Dwc', 'Dfd', 'ET', 'EF']) {
    for (const rain of [20, 900, 2500]) assert.ok(names.has(biomeOf(code, rain, 100, 0)), code);
  }
  assert.equal(biomeOf('BWh', 50, 200, 0.1), 'Desert');
});

test('a TIFF gives back what was written into it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'game-'));
  try {
    const file = path.join(dir, 'a.tif'), data = createTiff(file, { width: 6, height: 4, west: 0, north: 10, degreesX: 1, degreesY: 1 });
    const open = openSync(file, 'r+');
    writeBox(open, data, 6, { x: 2, y: 1, w: 3, h: 2 }, Uint16Array.of(1, 2, 3, 4, 5, 60000));
    assert.deepEqual([...readBox(open, data, 6, { x: 3, y: 1, w: 3, h: 2 })], [2, 3, 0, 5, 60000, 0]);
    closeSync(open);
    const bytes = readFileSync(file);
    assert.equal(bytes.length, data + 48);
    assert.equal(bytes.readUInt32LE(0), 0x002a4949);
  } finally { rmSync(dir, { recursive: true }); }
});

test('towns stand where the history put them, on gentler ground that never becomes sea', () => {
  const part = partOf('10,100,60,60', true), frame = frameOf(part, { width: 401, height: 401, blocks: 4010 });
  const world = { world: { minX: 0, minZ: 0, width: 4096, height: 4096 }, civilizations: [{ id: 'civ:0', name: 'Tobbin' }],
    settlements: [{ id: 'set:0', name: 'Marrow', x: 1024, z: 3072, civilizationId: 'civ:0', population: 0, peakPopulation: 500, tier: 'Town', foundedYear: 3 }] };
  const [town] = townsOf(world, part, frame);
  near(town.x, 100, 1e-6); near(town.y, 300, 1e-6);
  assert.equal(town.realm, 'Tobbin');
  const box = { x: 80, y: 280, w: 41, h: 41 }, grey = Uint16Array.from({ length: 41 * 41 }, (_, i) => (i % 41 < 15 ? 900 : 1000 + 40 * (i % 41)));
  const before = Math.max(...grey);
  level(grey, box, town, 1000, frame.blocksPerPixel, 10);
  assert.equal(grey[0], 900);
  assert.ok(grey.every((v) => v === 900 || v > 1000) && Math.max(...grey) <= before);
});

test('the Azgaar file is a whole map: every cell has its neighbours both ways', () => {
  const frame = frameOf(wholePlanet, { width: 400, height: 200, blocks: 4000 });
  const map = azgaarOf({ name: 'Example', seed: 1, frame, cells: 800, metres: (x) => (x < 200 ? 500 : -500), warm: () => 12, rain: () => 800,
    biome: (x) => (x < 200 ? 'Temperate forest' : 'Ocean'), realm: () => 'civ:0', realms: [{ id: 'civ:0', name: 'Tobbin' }],
    towns: [{ id: 'set:0', name: 'Marrow', realm: 'Tobbin', realmId: 'civ:0', tier: 'City', people: 4000, radius: 60, founded: 1, x: 100, y: 100 }], lines: [] });
  const { cells } = map.grid;
  for (const { i, c, v } of cells) { assert.ok(v.length >= 3); for (const n of c) assert.ok(cells[n].c.includes(i)); }
  assert.ok(cells.some(({ h }) => h >= 20) && cells.some(({ h }) => h < 20));
  const [, burg] = map.pack.burgs as { cell: number; capital: number; state: number }[];
  assert.deepEqual([burg.capital, burg.state, map.pack.cells[burg.cell].burg], [1, 1, 1]);
  const old = olderLayout(map, [78, 0]);
  assert.equal(old.biomesData.name.length, map.pack.biomes.length);
  assert.ok(!('biomes' in old.pack) && old.pack.cells.every((c: { biome: number }) => old.biomesData.i.includes(c.biome)));
  assert.deepEqual([old.mapCoordinates.latN, old.mapCoordinates.latS, old.mapCoordinates.latT], [78, 0, 78]);
});

test('a great river runs down to the sea without a step up, also where another joins it half way', () => {
  const frame = frameOf(partOf('10,100,60,60', false), { width: 2000, height: 1000, blocks: 2000 }), scale = scaleOf({ coast: 0.3, top: 4000 });
  const line = (points: number[][]) => ({ x: Float32Array.from(points, (p) => p[0]), y: Float32Array.from(points, (p) => p[1]), size: Float32Array.from(points, () => 0.5) });
  const row = (from: number, to: number, y: (x: number) => number) => Array.from({ length: (to - from) / 5 + 1 }, (_, i) => [from + 5 * i, y(from + 5 * i)]);
  // The second one meets the first at x = 1000. The planet's ground goes up and down all the way.
  const main = line(row(0, 1800, () => 500)), side = line(row(600, 1000, (x) => 100 + (x - 600)));
  const brook = { ...line(row(0, 500, () => 900)), size: new Float32Array(101).fill(0.01) };
  const valleys = valleysOf([main, side, brook], frame, (x, y) => 200 + 90 * Math.sin(x / 40) - y / 10, (x, y) => (x > 1700 ? [x + 50, y] : null), scale);
  assert.equal(valleys.length, 2);
  for (const { high } of valleys) for (let i = 1; i < high.length; i++) assert.ok(high[i] <= high[i - 1]);
  assert.ok(valleys[1].high[80] >= valleys[0].high[200]);
  assert.ok(valleys[0].high[360] > 0.3 && valleys[0].high[360] < 0.3 + 2 * scale.block, 'no waterfall into the sea');
  assert.equal(valleys[0].x[361], 1850, 'and it goes on into the water');
  // The ground in the middle of the valley is as high as the valley says, whatever was there.
  const box = { x: 1000, y: 0, w: 1000, h: 1000 }, ground = valleyIn(box, valleyPieces(valleys, 1000, 320)(1, 0), frame, scale.block);
  near(ground(300, 500, 0.5), valleys[0].high[260], scale.block / 4);
  assert.equal(ground(300, 900, 0.5), 0.5);
});

test('a town near a great river stands on its bank, and one far away stays', () => {
  const river = { x: Float32Array.from([0, 100, 200]), y: Float32Array.from([50, 50, 50]), high: new Float32Array(3) };
  const town = (y: number) => ({ id: 'a', name: 'Dunmere', realm: 'Marrow', realmId: 'm', tier: 'City', people: 500, radius: 100, founded: 1, x: 100, y });
  const [close, far, there] = [town(250), town(900), town(60)];
  for (const place of [close, far, there]) toBank(place, [river], 2);
  near(close.y, 50 + (90 + 25) / 2, 1e-4);
  assert.deepEqual([far.y, there.y], [900, 60]);
});

test('a desert is made around the towns of a realm, and mountains stay mountains', () => {
  const frame = frameOf(partOf('0,0,512,512', false), { width: 1000, height: 1000, blocks: 10000 }), n = 64 * 32;
  const land = { w: 64, h: 32, warm: new Float32Array(n), rain: new Float32Array(n).fill(900), biome: new Uint8Array(n).fill(biomeId('Conifer forest')), made: new Uint8Array(n) };
  const [x, y] = frame.pixel(20.5 / 64, 16.5 / 32);
  land.biome[16 * 64 + 21] = biomeId('Alpine');
  makeDesert(land as never, frame, [{ x, y }] as never, 1000, 1);
  assert.equal(land.biome[16 * 64 + 20], biomeId('Desert'));
  assert.ok(land.rain[16 * 64 + 20] <= 120 && land.made[16 * 64 + 20] === 1);
  assert.equal(land.biome[16 * 64 + 21], biomeId('Alpine'));
  assert.equal(land.biome[16 * 64 + 40], biomeId('Conifer forest'));
});
