import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_SCHEMA_VERSION } from './compat.ts';
import { readDisasterAftermath } from './disasterAftermath.ts';
import type { DisasterLives } from './disasterLives.ts';
import { buildWorld } from './store.ts';
import type { HistoryEvent, WorldExport } from './types.ts';

const event: HistoryEvent = {
  id: 4, year: 12, day: 0, kind: 'DisasterStruck', significance: 'Notable',
  subject: 'set:1', object: 'civ:1', data: { kind: 'wildfire', lost: '20' },
};
const episode: DisasterLives = {
  event, namedDead: ['fig:1'], wounded: [], remembered: ['fig:2'],
};

function read(values?: number[], events: unknown[] = [], claimTransitions: unknown[] = []) {
  const world = buildWorld({
    schemaVersion: MIN_SCHEMA_VERSION, meta: { startYear: 6, endYear: 40 },
    world: { raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    settlements: [{ id: 'set:1' }],
    events: [event, ...events].sort((a, b) => (a as HistoryEvent).id - (b as HistoryEvent).id),
    figures: [{ id: 'fig:1', claims: [{ id: 0, reading: 'its light returns' }] }, { id: 'fig:2' }],
    series: values && [{ entity: 'set:1', metric: 'population', fromYear: 7, values }],
    claimTransitions,
  } as unknown as WorldExport);
  const aftermath = readDisasterAftermath(world, episode);
  assert.ok(aftermath);
  return aftermath;
}

test('uses annual counts and the first year strictly above the pre-disaster count', () => {
  const values = [38, 40, 41, 45, 40, 25, 40, NaN, 41, ...Array(20).fill(45)];
  const result = read(values);
  assert.equal(result.samples[0].year, 8);
  assert.equal(result.samples.at(-1)?.year, 32);
  assert.equal(result.samples.some((point) => point.year === 14), false);
  assert.deepEqual(result.before, { year: 11, count: 40 });
  assert.deepEqual(result.during, { year: 12, count: 25 });
  assert.deepEqual(result.regained, { year: 15, count: 41 });
  assert.equal(read([38, 40, 41, 45, 40, 40, 41]).regained, undefined);
  assert.equal(read([38, 40, 41, 45, NaN, 25, 41]).regained, undefined);
  assert.equal(read([38, 40, 41, 45, 40, NaN, 41]).regained, undefined);
});

test('older exports still show the disaster when the population series is absent', () => {
  const result = read();
  assert.deepEqual(result.samples, []);
  assert.equal(result.event, event);
  assert.equal(result.before, undefined);
  assert.equal(result.during, undefined);
  assert.equal(result.regained, undefined);
});

test('selects dated records tied to this settlement, a witness and a named casualty', () => {
  const casualtyReading = { claimantId: 'fig:1', claimId: 0, realmId: 'civ:1', year: 12, kind: 'Lost',
    carrier: 'Claimant', settlementId: 'set:1', cause: 'its author died' };
  const result = read(undefined, [
    { id: 1, year: 9, kind: 'SettlementPromoted', subject: 'set:1' },
    { id: 2, year: 11, kind: 'SettlementPromoted', subject: 'set:2' },
    { id: 3, year: 12, kind: 'SettlementDeclined', subject: 'set:1' },
    { id: 5, year: 12, kind: 'SettlementDeclined', subject: 'set:1' },
    { id: 6, year: 12, kind: 'ClaimLost', subject: 'fig:1', object: 'civ:1', location: 'set:1',
      data: { cause: 'its author died', reading: 'its light returns' } },
    { id: 7, year: 13, kind: 'CraftAdvanced', subject: 'fig:1', location: 'set:1' },
    { id: 8, year: 13, kind: 'CraftAdvanced', subject: 'fig:2', location: 'set:2' },
    { id: 9, year: 14, kind: 'CraftAdvanced', subject: 'fig:2', location: 'set:1' },
  ], [
    { ...casualtyReading, cause: 'its copy was destroyed' },
    { ...casualtyReading, realmId: 'civ:2' },
    casualtyReading,
  ]);
  assert.equal(result.promotion?.id, 1);
  assert.equal(result.decline?.id, 5);
  assert.equal(result.craft?.id, 9);
  assert.equal(result.loss?.event?.id, 6);
  assert.equal(result.loss?.transition, casualtyReading);
  assert.equal(read(undefined, [], [{ ...casualtyReading, claimantId: 'fig:2' }]).loss, undefined);
});
