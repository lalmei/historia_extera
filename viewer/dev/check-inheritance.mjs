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
const total = new Map();
const active = new Set();
const population = (id, year) => {
  const series = world.seriesFor(id).find((s) => s.metric === 'population');
  return series.values[year - series.fromYear];
};
assert.equal(opening.length, frame.bands.length);
assert.equal(byRegion.size, frame.bands.length);
assert.equal(source.size, frame.bands.length);
assert.equal(new Set(opening.map((t) => t.settlement.regionId)).size, opening.length);
for (const [i, people, culture, minority, share, farm, traits, skills] of frame.bands) {
  const link = byRegion.get(i),
    c = source.get(i);
  const town = opening.find((t) => t.settlement.id === link.id);
  const realm = realms.find((r) => r.id === town.civilizationId);
  assert.deepEqual(
    [c.people, c.culture, c.minority, c.share, c.farm ?? null, c.traits ?? null, c.skills],
    [people, culture, minority, share, farm, traits, skills],
  );
  const region = regions.get(town.settlement.regionId);
  assert.ok(region.isLand && !['Lake', 'Ocean'].includes(region.biome));
  assert.equal(c.settled, dates.get(i));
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
  assert.equal(town.settlement.x, bounds.minX + Math.floor(cells[i].x * bounds.width));
  assert.equal(town.settlement.z, bounds.minZ + Math.floor(cells[i].y * bounds.height));
  assert.equal(owners.get(town.settlement.regionId), realm.id);
  total.set(culture, (total.get(culture) ?? 0) + people);
  active.add(culture);
  if (share) active.add(minority);
}
assert.deepEqual(new Set(lineages.keys()), active);
assert.equal(realms.length, total.size);
for (const [culture, people] of total) {
  const realm = realms.find((r) => r.cultureId === lineages.get(culture));
  assert.equal(population(realm.id, 0), people);
  const towns = opening.filter((t) => t.civilizationId === realm.id);
  const capitals = towns.filter((t) => t.isCapital);
  assert.equal(capitals.length, 1);
  assert.equal(
    population(capitals[0].settlement.id, 0),
    Math.max(...towns.map((t) => population(t.settlement.id, 0))),
  );
}
for (const year of new Set([0, 1, meta.endYear])) {
  const towns = world.timeline.settlementsAt(year);
  const people = towns.reduce((sum, t) => sum + population(t.settlement.id, year), 0);
  if (year === 0) assert.equal(people, read('series').find((r) => r.year === frame.year).people);
  console.log({ year, people, settlements: towns.length, realms: world.timeline.realmsAt(year).length });
}
console.log(
  'Verified',
  frame.year,
  'years of prehistory,',
  active.size,
  'living cultures and',
  census.origins.length,
  'crop origins.',
);
