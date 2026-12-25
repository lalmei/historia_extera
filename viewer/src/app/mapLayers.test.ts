import assert from 'node:assert/strict';
import test from 'node:test';
import { housesOnMap, riverPaths } from './mapLayers.ts';
import { residenceAt } from './residences.ts';
import { buildWorld } from './store.ts';
import type { EntityId, Figure, Residence, WorldExport } from './types.ts';

function worldWith(member: Partial<Figure>, schemaVersion = 68) {
  return buildWorld({
    schemaVersion,
    meta: { startYear: 1, endYear: 40 },
    world: {
      width: 100, height: 100, minX: 0, minZ: 0,
      raster: { resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==' },
    },
    civilizations: [{ id: 'civ:1', foundedYear: 1 }],
    settlements: [
      { id: 'set:1', x: 1, z: 1, foundedYear: 1 },
      { id: 'set:2', x: 2, z: 2, foundedYear: 5, abandonedYear: 25 },
      { id: 'set:3', x: 3, z: 3, foundedYear: 6 },
    ],
    dynasties: [{ id: 'dyn:1', founderId: 'fig:1', memberIds: ['fig:1', 'fig:2'] }],
    figures: [
      {
        id: 'fig:1', dynastyId: 'dyn:1', birthYear: 1, birthSettlementId: 'set:1',
        residences: [{ fromYear: 1, reason: 'Birth', settlementId: 'set:1' }],
      },
      { id: 'fig:2', birthYear: 2, birthSettlementId: 'set:1', ...member },
    ],
    events: [
      { id: 1, year: 1, kind: 'CivilizationFounded', subject: 'civ:1', location: 'set:1' },
      { id: 2, year: 1, kind: 'RulerCrowned', subject: 'fig:1', object: 'civ:1' },
    ],
  } as unknown as WorldExport);
}

function marksAt(world: ReturnType<typeof worldWith>, year: number) {
  const entry = housesOnMap(world, year, 'civ:1')[0];
  return [
    entry.hasResidenceFallback,
    entry.marks.map(({ settlement, living, fallbackLiving }) => [settlement.id, living, fallbackLiving]),
  ];
}

function span(settlementId: EntityId, fromYear: number, reason: Residence['reason'] = 'Posting'): Residence {
  return { settlementId, fromYear, reason };
}

test('house markers follow a recorded move at its effective year', () => {
  const residences = [span('set:1', 2, 'Birth'), span('set:2', 18), span('set:3', 18)];
  const world = worldWith({ residenceSettlementId: 'set:3', residences, deathYear: 20 });
  const member = world.export.figures[1];

  assert.equal(residenceAt(member, 1), undefined);
  assert.equal(residenceAt(member, 17), residences[0]);
  assert.equal(residenceAt(member, 18), residences[2]);
  assert.equal(residenceAt(member, 20), residences[2]);
  assert.equal(residenceAt(member, 21), undefined);

  assert.deepEqual(marksAt(world, 2), [false, [['set:1', 2, 0]]]);
  assert.deepEqual(marksAt(world, 18), [false, [['set:1', 1, 0], ['set:3', 1, 0]]]);
  assert.deepEqual(marksAt(world, 20), [false, [['set:1', 1, 0]]]);
  assert.deepEqual(marksAt(world, 21), [false, [['set:1', 1, 0]]]);
});

test('partial dated records leave earlier years unknown and skip towns that had already emptied', () => {
  const world = worldWith({ residenceSettlementId: 'set:2', residences: [span('set:2', 18)] });

  assert.deepEqual(marksAt(world, 17), [false, [['set:1', 1, 0]]]);
  assert.deepEqual(marksAt(world, 18), [false, [['set:1', 1, 0], ['set:2', 1, 0]]]);
  assert.deepEqual(marksAt(world, 25), [false, [['set:1', 1, 0]]]);
});

test('legacy exports label fallback occupants and leave future or abandoned towns empty', () => {
  const world = worldWith({ residenceSettlementId: 'set:2' }, 41);

  assert.deepEqual(marksAt(world, 4), [false, [['set:1', 1, 0]]]);
  assert.deepEqual(marksAt(world, 5), [true, [['set:1', 1, 0], ['set:2', 1, 1]]]);
  assert.deepEqual(marksAt(world, 25), [false, [['set:1', 1, 0]]]);

  const birthplaceOnly = worldWith({}, 41);
  assert.deepEqual(marksAt(birthplaceOnly, 2), [true, [['set:1', 2, 1]]]);
});

test('rivers of a like width share one path, joined only where they meet', () => {
  const reach = (x1: number, z1: number, x2: number, z2: number, strength: number) => ({ x1, z1, x2, z2, strength });
  const world = {
    minX: 0, minZ: 0, width: 200, height: 100,
    rivers: [
      reach(0, 0, 20, 10, 0.25), reach(20, 10, 40, 10, 0.25), reach(40, 10, 60, 20, 1), reach(100, 0, 120, 0, 0.25),
    ],
  } as unknown as WorldExport['world'];
  assert.deepEqual(riverPaths(world), [
    { strength: 0.25, d: 'M0 0L10 10L20 10M50 0L60 0' },
    { strength: 1, d: 'M20 10L30 20' },
  ]);
});
