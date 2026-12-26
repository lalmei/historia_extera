import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biomeOf, groundLines, landCover, riverPaths, riverStretches, windowOf } from './mapDetail.ts';
import { COUNTRIES } from './countries.ts';
import { BIOMES } from '../../dev/game/climate.mjs';
import { BIOME_ORDER } from './types.ts';
import { flatPlaces } from './flatGround.ts';
import { groundOf } from '../../public/orogen/historia-ground.js';

const w = 32, h = 16;
/** An island with a mountain on it, in a sea, and a pond of one cell. */
function island() {
  const heightM = new Int16Array(w * h).fill(-3000), ocean = new Uint8Array(w * h).fill(1), water = new Uint8Array(w * h);
  for (let y = 4; y < 12; y++) for (let x = 8; x < 20; x++) {
    const i = y * w + x;
    heightM[i] = 100 + 3000 / (1 + Math.hypot(x - 14, y - 8) ** 2);
    ocean[i] = 0;
  }
  water[6 * w + 10] = 1;
  return { w, h, heightM, ocean, water };
}

const DESERT = BIOME_ORDER.indexOf('Desert');
const all = (biome: number) => landCover(8, 8, () => biome);
const whole = { W: 256, x0: 0, y0: 0, w: 256, h: 128 };

test('ground drawn in windows is the same as in one piece, also across the date line', () => {
  const draw = groundOf({ ...island(), cover: all(DESERT) }), piece = draw(whole);
  const part = draw({ W: 256, x0: -40, y0: 30, w: 160, h: 50 });
  for (let y = 0; y < 50; y++) for (let x = 0; x < 160; x++) {
    const at = (y + 30) * 256 + (x + 216) % 256;
    for (const field of ['h', 'sea', 'wat', 'kind'] as const) {
      assert.ok(Math.abs(part[field][y * 160 + x] - piece[field][at]) < 1e-4, `${field} at ${x}, ${y}`);
    }
  }
});

test('finer ground keeps to the relief: land above the sea, and no coast more than a cell or two away', () => {
  const relief = island(), { h: km, sea, wat, kind } = groundOf({ ...relief, cover: all(DESERT) })(whole);
  let moved = 0;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const i = y * 256 + x, cx = x >> 3, cy = y >> 3;
    assert.equal(km[i] < 0, sea[i] === 1);
    assert.equal(kind[i] === 0, Boolean(sea[i] || wat[i]));
    if (sea[i] !== relief.ocean[cy * w + cx]) moved++;
    const inland = cx >= 10 && cx < 18 && cy >= 6 && cy < 10, offshore = cx < 6 || cx > 21 || cy < 2 || cy > 13;
    if (inland) assert.equal(sea[i], 0);
    if (offshore) assert.equal(sea[i], 1);
  }
  assert.ok(moved > 0, 'the coast wanders');
  assert.ok(wat.includes(1), 'a pond of one cell stays');
});

test('a biome keeps to its own kinds of country, and a river lowers the ground and greens a desert', () => {
  const names = (kind: Uint8Array) => new Set([...kind].filter(Boolean).map(k => COUNTRIES[k - 1][0]));
  const dry = groundOf({ ...island(), cover: all(DESERT) })(whole);
  assert.ok(names(dry.kind).has('Desert'));
  for (const name of names(dry.kind)) assert.ok(['Desert', 'Badlands', 'Salt flats'].includes(name), name);
  const cold = groundOf({ ...island(), cover: all(BIOME_ORDER.indexOf('Glacier')) })(whole);
  for (const name of names(cold.kind)) assert.ok(['Glacier', 'Polar desert'].includes(name), name);

  const rivers = riverStretches([{ x1: 28, z1: 21, x2: 36, z2: 21, strength: 1 }], { minX: 0, minZ: 0, width: 64, height: 32 });
  const fed = groundOf({ ...island(), cover: all(DESERT), rivers })({ W: 1024, x0: 496, y0: 330, w: 32, h: 12 });
  const bare = groundOf({ ...island(), cover: all(DESERT) })({ W: 1024, x0: 496, y0: 330, w: 32, h: 12 });
  const mean = (values: Float32Array) => values.reduce((a, b) => a + b) / values.length;
  assert.ok(names(fed.kind).has('Temperate grassland'));
  assert.ok(mean(fed.h) < mean(bare.h));
});

test('colours from space leave the ground as it is, and agree between windows', () => {
  const draw = groundOf({ ...island(), cover: all(DESERT) }), piece = draw({ ...whole, skin: true }), plain = draw(whole);
  assert.equal(plain.skin, undefined);
  for (const field of ['h', 'sea', 'wat', 'kind'] as const) assert.deepEqual(piece[field], plain[field]);
  const part = draw({ W: 256, x0: -40, y0: 30, w: 160, h: 50, skin: true });
  // Not the rim, whose slopes want a pixel beyond it.
  for (let y = 1; y < 49; y++) for (let x = 1; x < 159; x++) {
    const at = (y + 30) * 256 + (x + 216) % 256;
    if ((x + 216) % 256 === 0 || (x + 216) % 256 === 255) continue;
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(part.skin![3 * (y * 160 + x) + c] - piece.skin![3 * at + c]) <= 1, `${x}, ${y}`);
  }
});

test('seen from space, deserts are pale, forests dark, ice white and the sea blue', () => {
  const mean = (biome: string, wanted: 0 | 1) => {
    const { skin, sea, wat } = groundOf({ ...island(), cover: all(BIOME_ORDER.indexOf(biome as never)) })({ ...whole, skin: true });
    const total = [0, 0, 0, 0];
    for (let i = 0; i < sea.length; i++) if (sea[i] === wanted && !wat[i]) {
      for (let c = 0; c < 3; c++) total[c] += skin![3 * i + c];
      total[3]++;
    }
    return total.slice(0, 3).map(sum => sum / total[3]);
  };
  const [desert, forest, ice, sea] = [mean('Desert', 0), mean('TropicalForest', 0), mean('Glacier', 0), mean('Desert', 1)];
  assert.ok(desert[0] > desert[2] + 30 && desert[0] > 150, String(desert));
  assert.ok(forest[1] > forest[0] && forest[1] > forest[2] && forest[1] < desert[1], String(forest));
  assert.ok(Math.min(...ice) > 180, String(ice));
  assert.ok(sea[2] > 2 * sea[0], String(sea));
});

test('the countries and their colours are those of the game maps', () => {
  assert.deepEqual(COUNTRIES.map(country => [...country]), BIOMES.slice(1).map((biome: readonly [string, number]) => [...biome]));
});

test('land the finer coast adds takes the country behind it', () => {
  const sea = 0, cover = landCover(4, 2, i => [DESERT, sea, sea, 5, sea, sea, sea, sea][i]);
  assert.deepEqual([...cover.kind.subarray(0, 4)], [DESERT, DESERT, 5, 5]);
  assert.ok([...cover.kind].every(kind => kind === DESERT || kind === 5));
  assert.deepEqual([...landCover(2, 1, () => sea).kind], [sea, sea]);
});

test('a climate makes the country the engine would', () => {
  assert.equal(biomeOf(2500, -10, 500), 'Glacier');
  assert.equal(biomeOf(2500, 3, 500), 'Alpine');
  assert.equal(biomeOf(300, 25, 100), 'Desert');
  assert.equal(biomeOf(300, 25, 1500), 'TropicalForest');
  assert.equal(biomeOf(300, 10, 1500), 'TemperateForest');
});

test('a window holds the view, also across the date line, and none is given for a whole planet', () => {
  const near = windowOf([[170, 10], [-170, -10], [180, 0]], 0)!;
  assert.ok(Math.abs(near.width - 20 / 360) < 1e-9 && Math.abs(near.height - 20 / 180) < 1e-9);
  const middle = near.x + near.width / 2;
  assert.ok(Math.abs(middle - Math.round(middle)) < 1e-9);
  assert.equal(windowOf([[-120, 0], [0, 10], [120, 0]]), undefined);
  assert.equal(windowOf([[0, 0], null, null, null]), undefined);
});

test('a flat map asks for the places it shows, and lines thin as a globe nears', () => {
  const places = flatPlaces({ zoom: 4, pan: { x: -1, y: -1 } }, false);
  assert.deepEqual(places[0], [-90, 45]);
  assert.deepEqual(places.at(-1), [0, 0]);
  assert.equal(flatPlaces({ zoom: 1, pan: { x: 0.5, y: 0 } }, false)[0], null);
  assert.equal(groundLines(1), 0.37);
  assert.ok(groundLines(8) < groundLines(3));
});

test('a river is one unbroken curve from its source to its mouth', () => {
  const reach = (x1: number, z1: number, x2: number, z2: number) => ({ x1, z1, x2, z2, strength: 0.5 });
  const paths = riverPaths({ minX: 0, minZ: 0, width: 100, height: 100, rivers: [reach(0, 0, 10, 0), reach(10, 0, 10, 10)] });
  assert.deepEqual(paths.map(({ path }) => path), ['M0 0L5 0M5 0Q10 0 10 5', 'M10 5L10 10']);
});
