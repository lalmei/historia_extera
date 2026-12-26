import assert from 'node:assert/strict';
import test from 'node:test';
import { describe, stoneAge, type Habitat } from './evolution/stoneAgeModel.ts';

/** A country eight regions wide, dry in the middle of it and rich along its western shore. */
const land = (): Habitat[] => Array.from({ length: 64 }, (_, i) => {
  const [x, y] = [i % 8, Math.floor(i / 8)];
  return {
    x: 0.4 + (x + 0.5) / 128, y: 0.4 + (y + 0.5) / 64, quality: 0.8, temperature: 15, rain: 900, coast: x === 0, lakeside: false, straits: [],
    neighbors: [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => ((dx || dy) && x + dx >= 0 && x + dx < 8 && y + dy >= 0 && y + dy < 8 ? [i + dx + 8 * dy] : []))),
  };
});
const life = { origin: 27, seed: 4, learning: [0, 1] };

test('bands gather with those in reach, and nobody at two places', () => {
  const age = stoneAge(land(), life);
  let marked = 0;
  for (const year of [20, 60, 100]) {
    const { gatherings, monuments, bands } = age(year);
    assert.ok(gatherings!.length > 0);
    const guests = gatherings!.flatMap(({ members }) => members);
    assert.equal(new Set(guests).size, guests.length);
    for (const { region, members } of gatherings!) assert.ok(members.includes(region) && members.length >= 3 && members.every((i) => bands.has(i)));
    assert.ok(monuments!.length >= marked, 'what was raised stays');
    marked = monuments!.length;
  }
  assert.deepEqual(stoneAge(land(), life)(60).gatherings, age(60).gatherings);
});

test('gatherings bring peoples together, and leave the land feeding as many', () => {
  const [apart, together] = [false, true].map((gatherings) => stoneAge(land(), life, { gatherings })(100));
  assert.equal(apart.gatherings, undefined);
  assert.ok(together.contacts.length > apart.contacts.length);
  assert.ok(Math.abs(describe(together).people / describe(apart).people - 1) < 0.1);
});
