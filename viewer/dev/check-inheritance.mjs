// node dev/check-inheritance.mjs <stone-replay output directory> <history.json.gz>
// Compare a historical export with an independent replay, including its earlier dates.
import assert from 'node:assert/strict';
import { openAsBlob, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildWorld } from '../src/app/store.ts';
import { readWorldJson } from '../src/app/worldBody.ts';

const [dir, file] = process.argv.slice(2);
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json')));
const world = buildWorld(await readWorldJson(new Response(await openAsBlob(file))));
const { prehistory, meta, world: bounds } = world.export;
const { census, settlements, cultures } = prehistory;
const run = read('run'),
  cells = read('cells');
assert.equal(meta.seed, run.seed);
assert.equal(census.seed, run.seed);
assert.equal(census.eastWestPeriodic, run.periodic);
assert.equal(meta.startYear, 0);
assert.equal(meta.endYear, meta.yearsSimulated);
const frame = read('snapshots').find((f) => f.year === census.year);
assert.deepEqual(
  census.cultures,
  read('cultures').filter((c) => c.year <= frame.year),
);
assert.deepEqual(
  census.origins,
  read('origins').filter((o) => o.year <= frame.year),
);
const dates = new Map([[run.origin, 0]]);
for (const event of read('events')) {
  if (event.year <= census.year && event.founded) dates.set(event.region, event.year);
}
const regions = new Map(world.export.regions.map((r) => [r.id, r]));
const opening = world.timeline.settlementsAt(0);
const byRegion = new Map(settlements.map((s) => [s.region, s]));
const source = new Map(census.communities.map((c) => [c.region, c]));
const lineages = new Map(cultures.map((c) => [c.lineage, c.id]));
const owners = world.timeline.ownersAt(0);
const realms = world.timeline.realmsAt(0);
const active = new Set();
const population = (id, year) => {
  const series = world.seriesFor(id).find((s) => s.metric === 'population');
  return series.values[year - series.fromYear];
};
// The record opens on at most six cities, all of them farming if anybody farms.
const farmers = frame.bands.filter((b) => b[5]?.stage === 'farming');
const candidates = farmers.length ? farmers : frame.bands;
assert.equal(opening.length, Math.min(6, candidates.length));
assert.equal(byRegion.size, opening.length);
assert.equal(realms.length, opening.length);
assert.ok(candidates.filter((b) => byRegion.has(b[0])).length === opening.length);
const largest = Math.max(...candidates.map((b) => b[1]));
assert.ok(candidates.some((b) => b[1] === largest && byRegion.has(b[0])));
assert.equal(source.size, frame.bands.length);
assert.equal(new Set(opening.map((t) => t.settlement.regionId)).size, opening.length);
for (const [i, people, culture, minority, share, farm, traits, skills] of frame.bands) {
  const c = source.get(i);
  assert.deepEqual(
    [c.people, c.culture, c.minority, c.share, c.farm ?? null, c.traits ?? null, c.skills],
    [people, culture, minority, share, farm, traits, skills],
  );
  assert.equal(c.settled, dates.get(i));
  const link = byRegion.get(i);
  if (!link) continue;
  const town = opening.find((t) => t.settlement.id === link.id);
  const realm = realms.find((r) => r.id === town.civilizationId);
  const region = regions.get(town.settlement.regionId);
  assert.ok(region.isLand && !['Lake', 'Ocean'].includes(region.biome));
  assert.equal(town.tier, link.tier);
  const first = world.eventsFor(link.id).filter((e) => e.year === 0 && e.subject === link.id);
  const arrival = first.find((e) => e.kind === 'SettlementFounded');
  assert.equal(arrival.data.voice, 'inherited');
  assert.equal(Number(arrival.data.people), people);
  if (farm?.stage === 'farming') {
    assert.equal(first.find((e) => e.kind === 'SettlementSpecialized').data.trade, 'farming');
  }
  const practices = first.filter((e) => e.kind === 'PracticeArrived').map((e) => e.data.craft);
  assert.deepEqual(practices, skills[9] >= 0.8 && skills[10] >= 0.28 ? ['apothecary'] : []);
  assert.equal(realm.cultureId, lineages.get(culture));
  assert.equal(population(link.id, 0), people);
  assert.equal(population(realm.id, 0), people);
  assert.ok(town.isCapital);
  assert.equal(town.settlement.x, bounds.minX + Math.floor(cells[i].x * bounds.width));
  assert.equal(town.settlement.z, bounds.minZ + Math.floor(cells[i].y * bounds.height));
  assert.equal(owners.get(town.settlement.regionId), realm.id);
  active.add(culture);
  if (share) active.add(minority);
}
assert.deepEqual(new Set(lineages.keys()), active);
for (const year of new Set([0, 1, meta.endYear])) {
  const towns = world.timeline.settlementsAt(year);
  const people = towns.reduce((sum, t) => sum + population(t.settlement.id, year), 0);
  console.log({ year, people, settlements: towns.length, realms: world.timeline.realmsAt(year).length });
}
console.log(
  'Verified',
  frame.year,
  'years of prehistory,',
  active.size,
  'cultures with a city and',
  census.origins.length,
  'crop origins.',
);
