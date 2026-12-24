import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutNames } from './mapLabels.ts';
import { companionName, planetRaster, regionalBattles } from './planetMap.ts';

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
});

test('the globe preserves the north-west origin, elevations and water of a standalone export', () => {
  const raster = planetRaster({
    resolution: 2, minHeight: -100, maxHeight: 155,
    height: Uint8Array.of(0, 255, 104, 90), biome: new Uint8Array(4), flags: new Uint8Array(4),
    biomeAt: i => i === 0 ? 'Ocean' : i === 2 ? 'Lake' : 'Grassland',
  });
  assert.deepEqual([raster.w, raster.h], [4, 2]);
  assert.deepEqual([...raster.heightM], [-100, -100, 155, 155, 4, 4, -10, -10]);
  assert.deepEqual([...raster.ocean], [1, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...raster.water], [0, 0, 0, 0, 1, 1, 0, 0]);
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
