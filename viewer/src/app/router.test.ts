import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalWorldUrl, hashParams, linkedYear } from './router.ts';

test('map and timeline links accept years within the selected world', () => {
  const bounds = { startYear: 1, endYear: 300 };
  const map = hashParams('/map?year=1&world=worlds%2Fexample.json');
  assert.equal(linkedYear(map.get('year'), bounds), 1);
  assert.equal(map.get('world'), 'worlds/example.json');
  assert.equal(linkedYear(hashParams('/timeline?year=300').get('year'), bounds), 300);
});

test('missing, invalid and out-of-range years fall back to the view default', () => {
  const bounds = { startYear: 1, endYear: 300 };
  for (const year of [null, '', '0', '301', '1.5', '2e1', '0x10', ' 20', 'NaN']) {
    assert.equal(linkedYear(year, bounds), undefined);
  }
});

test('canonical world links preserve the episode, year, and unrelated query parameters', () => {
  const url = canonicalWorldUrl('https://historia.example/reader/?ref=library#/map?year=290&episode=12929&world=worlds%2Fseed42.json');
  assert.equal(url?.searchParams.get('world'), 'worlds/seed42.json');
  assert.equal(url?.searchParams.get('ref'), 'library');
  assert.equal(url?.hash, '#/map?year=290&episode=12929');
  assert.equal(canonicalWorldUrl('https://historia.example/?world=canonical#/map?world=other')?.searchParams.get('world'), 'canonical');
  assert.equal(canonicalWorldUrl('https://historia.example/?world=canonical#/map?year=5'), undefined);
});
