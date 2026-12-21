import assert from 'node:assert/strict';
import test from 'node:test';
import { readCraftSupplyHistory } from './craftSupplyHistory.ts';
import type { CraftSupplyChange } from './types.ts';

test('an export with no craft supply observations yields no historical rows', () => {
  assert.deepEqual(readCraftSupplyHistory({}).rows, []);
});

test('initial shortages, losses and recoveries keep their own comparisons', () => {
  const changes: CraftSupplyChange[] = [
    {
      year: 3, specialization: 'Mining', initialShortage: true,
      unavailable: ['Smith'], tradeSupport: 80, tradeSupportWithoutChange: 100,
    },
    {
      year: 8, specialization: 'Mining', initialShortage: false,
      unavailable: ['Smith', 'CharcoalBurner'], becameUnavailable: ['CharcoalBurner'],
      tradeSupport: 60, tradeSupportWithoutChange: 80,
    },
    {
      year: 10, specialization: 'Mining', initialShortage: false,
      becameAvailable: ['Smith', 'CharcoalBurner'], tradeSupport: 120, tradeSupportWithoutChange: 72,
    },
  ];

  const { rows } = readCraftSupplyHistory({ craftSupplyChanges: changes });
  assert.deepEqual(rows.map(row => row.year), [10, 8, 3]);
  assert.deepEqual(changes.map(change => change.year), [3, 8, 10]);
  assert.deepEqual(rows[0].notes, ['Became available: Smith and Charcoal burner']);
  assert.equal(rows[0].comparison, 'With previous craft supply: 72');
  assert.deepEqual(rows[1].notes, ['Became unavailable: Charcoal burner', 'Still unavailable: Smith']);
  assert.deepEqual(rows[2].notes, ['Already unavailable when first measured: Smith']);
  assert.equal(rows[2].comparison, 'With all required crafts: 100');
  assert.deepEqual(
    readCraftSupplyHistory({ craftSupplyChanges: changes }, 'fr').rows[2].notes,
    ['Déjà indisponible au premier relevé : Forgeron'],
  );
});
