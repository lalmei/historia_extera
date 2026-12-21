import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_SCHEMA_VERSION } from './compat.ts';
import { disasterForMemory, disasterLives, featuredDisaster, linkedDisaster } from './disasterLives.ts';
import { buildWorld } from './store.ts';
import type { WorldExport } from './types.ts';

function worldOf(events: unknown[], figures: unknown[]) {
  return buildWorld({
    schemaVersion: MIN_SCHEMA_VERSION, meta: { startYear: 1, endYear: 20 },
    world: { raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' } },
    events, figures,
  } as unknown as WorldExport);
}

test('links people by sourced outcome, not by residence, matching name or original memory year', () => {
  const disaster = { kind: 'DisasterStruck', subject: 'set:1', year: 12, data: { lost: '25' } };
  const memory = { kind: 'Hardship', sourceKind: disaster.kind, aboutId: 'set:1', locationId: 'set:1', year: 4, lastReinforcedYear: 12 };
  const injury = { causeId: 'set:1', sourceKind: disaster.kind, year: 12 };
  const world = worldOf([
    { ...disaster, id: 1, year: 4 },
    { ...disaster, id: 2, extra: ['fig:1', 'civ:1', 'fig:404', 'fig:1'] },
    { ...disaster, id: 3, subject: 'set:2', data: { lost: '300' } },
    { ...disaster, id: 4, year: 13, extra: ['fig:1'], data: { lost: '2' } },
  ], [
    { id: 'fig:1' }, { id: 'fig:2', injuries: [injury, injury] },
    { id: 'fig:3', memories: [memory] },
    { id: 'fig:4', memories: [{ ...memory, sourceKind: 'FamineStruck' }], injuries: [{ ...injury, year: 1 }], residenceSettlementId: 'set:1' },
  ]);
  const rows = disasterLives(world);
  const remembered = world.export.figures[2].memories[0];
  assert.equal(disasterForMemory(world, remembered)?.id, 2);
  assert.equal(disasterForMemory(world, { ...remembered, locationId: 'set:2' }), undefined);
  assert.equal(disasterLives(world), rows);
  assert.deepEqual(rows.get(2), { event: world.export.events[1], namedDead: ['fig:1'], wounded: ['fig:2'], remembered: ['fig:3'] });
  assert.deepEqual(rows.get(1)?.remembered, []);
  assert.equal(featuredDisaster(rows)?.event.id, 2);
});

test('older or quiet records do not fabricate a featured life', () => {
  for (const events of [[], [{ kind: 'DisasterStruck', id: 0, year: 1 }]]) {
    assert.equal(featuredDisaster(disasterLives(worldOf(events, [{ id: 'fig:1' }]))), undefined);
  }
});

test('episode links only select disasters present in this world', () => {
  const world = worldOf([
    { kind: 'DisasterStruck', id: 0, year: 1, subject: 'set:1' },
    { kind: 'FamineStruck', id: 1, year: 1, subject: 'set:1' },
  ], []);
  assert.equal(linkedDisaster(world, '0')?.event.subject, 'set:1');
  for (const id of [null, '', '1', '2', '0.5', 'NaN', '9007199254740992']) {
    assert.equal(linkedDisaster(world, id), undefined);
  }
});
