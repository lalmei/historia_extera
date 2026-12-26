import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutNames } from './mapLabels.ts';
import { companionName, pathRuns, planetRaster, regionalBattles, unpackRelief } from './planetMap.ts';

test('only a local library export may load the matching saved planet', () => {
  const base = 'http://localhost:4321/?world=worlds%2Fexample.json#/map';
  const name = 'world-s42-y300-c5-z4096-ewp-orogen.json.gz';
  assert.equal(companionName('worlds/' + name, base), name);
  const inherited = name.replace('-orogen', '-p100000-orogen');
  assert.equal(companionName('worlds/' + inherited, base), inherited);
  assert.equal(companionName('/worlds/' + name.replace('-ewp', ''), base), name.replace('-ewp', ''));
  for (const source of ['worlds/world.json', 'other/' + name, 'https://example.org/worlds/' + name]) {
    assert.equal(companionName(source, base), undefined);
  }
  const site = 'https://example.org/my-site/#/map';
  assert.equal(companionName('/my-site/worlds/' + name, site, '/my-site/'), name, 'a site under its own folder');
  assert.equal(companionName('/worlds/' + name, site, '/my-site/'), undefined);
});

test('the globe preserves the north-west origin, elevations and water of a standalone export', () => {
  const raster = planetRaster({
    resolution: 2, minHeight: -100, maxHeight: 155,
    height: Uint8Array.of(0, 255, 104, 90), biome: new Uint8Array(4), flags: new Uint8Array(4),
    biomeAt: i => i === 0 ? 'Ocean' : i === 2 ? 'Lake' : 'Grassland',
  });
  assert.deepEqual([raster.w, raster.h], [4, 2]);
  assert.deepEqual(Array.from(raster.heightM), [-100, -100, 155, 155, 4, 4, -10, -10]);
  assert.deepEqual(Array.from(raster.ocean), [1, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(raster.water), [0, 0, 0, 0, 1, 1, 0, 0]);
});

test('a battle selected at a shared site is the one drawn and picked', () => {
  const a = { id: 'bat:46', regionId: 'reg:713' };
  const b = { id: 'bat:48', regionId: 'reg:713' };
  const c = { id: 'bat:49', regionId: 'reg:12' };
  assert.deepEqual(regionalBattles([a, b, c]), [a, c]);
  assert.deepEqual(regionalBattles([a, b, c], b.id), [b, c]);
  assert.deepEqual(regionalBattles([c], b.id), [c]);
});

test('globe labels follow the projected position and disappear beyond the horizon', () => {
  const capital = { x: 10, y: 15, id: 'set:1', name: 'Seat', tier: 'City' as const, capital: true, faded: false };
  const towns = [capital, { ...capital, id: 'set:2', x: 60 }];
  const labels = layoutNames({ towns, obstacles: [] }, { zoom: 2, pan: { x: 0, y: 0 } },
    600, false, 1, [], () => 32, p => p.x === 10 ? { x: 50, y: 50 } : null);
  assert.deepEqual(labels.map(l => l.town.id), [capital.id]);
  assert.ok(labels[0].x > 300 && labels[0].x < 320);
});

/** Packs relief as the engine does: steps from the cell to the west, low bytes before high ones. */
function pack(width: number, metres: number[]) {
  const bytes = new Uint8Array(metres.length * 2);
  metres.forEach((value, i) => {
    const step = value - (i % width ? metres[i - 1] : 0);
    bytes[i] = step & 255;
    bytes[metres.length + i] = step >> 8 & 255;
  });
  return bytes;
}

test("a planet's exported relief keeps its metres, shoreline and lakes, and is what gets painted", () => {
  // The second row steps by more than 16 bits hold, which has to wrap and come back.
  const metres = [-11000, 8848, -1, 0, 32767, -32768, 12, -12];
  const relief = unpackRelief(4, 2, pack(4, metres), Uint8Array.of(0b01001000));
  assert.ok(relief);
  assert.deepEqual(Array.from(relief.heightM), metres);
  assert.deepEqual(Array.from(relief.ocean), [1, 0, 1, 0, 0, 1, 0, 1]);
  assert.deepEqual(Array.from(relief.water), [0, 0, 0, 1, 0, 0, 1, 0]);
  const raster = {
    resolution: 1, minHeight: 0, maxHeight: 1, relief,
    height: new Uint8Array(1), biome: new Uint8Array(1), flags: new Uint8Array(1), biomeAt: () => 'Ocean' as const,
  };
  assert.equal(planetRaster(raster), relief);
});

test('relief whose sizes disagree is ignored rather than drawn wrong', () => {
  assert.equal(unpackRelief(0, 0, new Uint8Array(0), new Uint8Array(0)), undefined);
  assert.equal(unpackRelief(2, 2, new Uint8Array(8), new Uint8Array(1)), undefined);
  assert.equal(unpackRelief(4, 2, new Uint8Array(15), new Uint8Array(1)), undefined);
  assert.equal(unpackRelief(4, 2, new Uint8Array(16), new Uint8Array(2)), undefined);
});

test('a path is cut at the antimeridian', () => {
  assert.equal(pathRuns([[0.9, 0.5], [0.98, 0.5], [0.02, 0.5], [0.1, 0.4]]), 'M90 50L98 50M2 50L10 40');
  assert.equal(pathRuns([]), '');
});
