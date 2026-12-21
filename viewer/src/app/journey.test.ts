import assert from 'node:assert/strict';
import test from 'node:test';
import { journeyMapPoints, journeyOutcomeAt, recordedItinerary } from './journey.ts';
import type { World } from './store.ts';
import type { Journey, Settlement, TradeRoute } from './types.ts';

const pilgrimage: Journey = {
  kind: 'Pilgrimage', year: 205, day: 0, durationDays: 468,
  fromSettlementId: 'set:3', toSettlementId: 'set:5',
  settlementIds: ['set:3', 'set:4', 'set:5'],
  routeIds: ['rte:11', 'rte:12'], outcome: 'Returned',
  returnSettlementId: 'set:3', returnYear: 206, returnDay: 108,
};

test('recorded stops use the export order and transport follows each matching leg', () => {
  const departure = { id: 'set:3', x: 95, z: 33 } as Settlement;
  const stop = { id: 'set:4', x: 5, z: 31 } as Settlement;
  const shrine = { id: 'set:5', x: 21, z: 27 } as Settlement;
  const coast = { id: 'rte:11', settlementAId: 'set:4', settlementBId: 'set:3', mode: 'Coastal' } as TradeRoute;
  const unrelated = { id: 'rte:12', settlementAId: 'set:3', settlementBId: 'set:5', mode: 'Overland' } as TradeRoute;
  const world = { byId: new Map([shrine, stop, departure, coast, unrelated].map(place => [place.id, place])) } as World;

  assert.deepEqual(recordedItinerary(world, pilgrimage), {
    stops: [departure, stop, shrine],
    modes: ['Coastal', undefined],
  });
  assert.equal(recordedItinerary(world, { ...pilgrimage, settlementIds: undefined }), undefined);
  world.byId.delete(stop.id);
  assert.equal(recordedItinerary(world, pilgrimage), undefined);
});

test('year limits withhold a later return and an unrecorded ending', () => {
  assert.equal(journeyOutcomeAt(pilgrimage, 205), undefined);
  assert.deepEqual(journeyOutcomeAt(pilgrimage, 206), {
    kind: 'Returned', place: 'set:3', year: 206, day: 108,
  });
  assert.equal(journeyOutcomeAt({ ...pilgrimage, returnYear: undefined }, 400), undefined);
  assert.deepEqual(journeyOutcomeAt({ ...pilgrimage, outcome: 'Lost' }, 205), {
    kind: 'Lost', year: 205,
  });
});

test('a wrapping journey is drawn along the short crossing between its recorded stops', () => {
  const stops = [{ x: 94, z: 16 }, { x: 4, z: 20 }, { x: 22, z: 35 }];
  assert.deepEqual(journeyMapPoints(stops), stops);
  assert.deepEqual(journeyMapPoints(stops, 100).map(point => point.x), [94, 104, 122]);
});
