import assert from 'node:assert/strict';
import test from 'node:test';
import { drawnAt } from './ashore.ts';
import { journeyLegs } from './journey.ts';
import type { World } from './store.ts';
import { BIOME_ORDER, type ExportRiver, type Settlement, type TradeRoute } from './types.ts';
import { pathOf, seenPath } from './wayPaths.ts';
import { SEASONED, stretchAt, waysOf } from './ways.ts';

const SIZE = 64;
const CELL = 16;

type Ground = (col: number, row: number) => { sea?: boolean; height?: number };

function world(ground: Ground, towns: Partial<Settlement>[], routes: Partial<TradeRoute>[], over: { periodic?: boolean; rivers?: ExportRiver[] } = {}): World {
  const cells = Array.from({ length: SIZE * SIZE }, (_, i) => ground(i % SIZE, Math.floor(i / SIZE)));
  const biome = Uint8Array.from(cells, ({ sea }) => (sea ? 0 : 6));
  return {
    raster: {
      resolution: SIZE, minHeight: 0, maxHeight: 255, height: Uint8Array.from(cells, ({ sea, height }) => (sea ? 0 : height ?? 40)),
      biome, flags: new Uint8Array(biome.length), biomeAt: (i: number) => BIOME_ORDER[biome[i]],
    },
    export: {
      world: { minX: 0, minZ: 0, width: SIZE * CELL, height: SIZE * CELL, eastWestPeriodic: over.periodic ?? false, rivers: over.rivers ?? [] },
      settlements: towns.map((town, i) => ({ id: `set:${i}`, site: 'Plain', ...town })),
      tradeRoutes: routes.map((route, i) => ({ id: `rte:${i}`, settlementAId: 'set:0', settlementBId: 'set:1', mode: 'Overland', foundedYear: 100, ...route })),
    },
  } as unknown as World;
}
const at = (col: number, row: number) => ({ x: (col + 0.5) * CELL, z: (row + 0.5) * CELL });
const cellsOf = (made: World, route = 'rte:0', i = 0) =>
  waysOf(made).courses.get(route)![i].cells.map((cell) => ({ col: cell % SIZE, row: Math.floor(cell / SIZE) }));
const yard = (sinceYear: number, lostYear?: number) => ({ practices: [{ craft: 'Shipwright', sinceYear, lostYear, origin: 'Arose' }] }) as Partial<Settlement>;

test('a road goes through the pass and not over the ridge', () => {
  const ridge: Ground = (col, row) => ({ height: Math.abs(col - 32) < 3 && Math.abs(row - 14) > 2 ? 220 : 40 });
  const cells = cellsOf(world(ridge, [at(10, 32), at(54, 32)], [{}]));
  assert.ok(cells.filter(({ col }) => col === 32).every(({ row }) => Math.abs(row - 14) <= 2));
});

test('a land way keeps off the water, and takes a ferry only where there is no other', () => {
  const gulf: Ground = (col, row) => ({ sea: Math.abs(col - 32) < 2 && row > 6 });
  assert.ok(cellsOf(world(gulf, [at(10, 32), at(54, 32)], [{}])).every(({ col, row }) => !gulf(col, row).sea));
  const strait: Ground = (col) => ({ sea: Math.abs(col - 32) < 2 });
  assert.ok(cellsOf(world(strait, [at(10, 32), at(54, 32)], [{}])).some(({ col, row }) => strait(col, row).sea));
});

test('a second road joins the first instead of running beside it', () => {
  const made = world(() => ({}), [at(6, 30), at(56, 30), at(6, 34), at(56, 34)],
    [{}, { settlementAId: 'set:2', settlementBId: 'set:3', foundedYear: 120 }]);
  const first = new Set(waysOf(made).courses.get('rte:0')![0].cells);
  const second = waysOf(made).courses.get('rte:1')![0].cells;
  assert.ok(second.filter((cell) => first.has(cell)).length > second.length / 2);
  assert.ok(waysOf(made).stretches.some(({ uses }) => new Set(uses.map(({ route }) => route.id)).size === 2));
});

test('later routes leave the way of an earlier one as it was', () => {
  const towns = [at(6, 30), at(56, 20), at(30, 50)];
  const alone = world(() => ({}), towns, [{}]);
  const more = world(() => ({}), towns, [{}, { settlementBId: 'set:2', foundedYear: 150 }]);
  assert.deepEqual(waysOf(more).courses.get('rte:0'), waysOf(alone).courses.get('rte:0'));
});

test('ships follow the coast until a yard has been at work long enough, and again once it is lost', () => {
  // A deep bay, wide enough that its middle is out of sight of land.
  const bay: Ground = (col, row) => ({ sea: row < 44 && col > 22 && col < 42 });
  const towns = [{ ...at(22, 8), site: 'Harbour' as const, ...yard(130, 300) }, { ...at(42, 8), site: 'Harbour' as const }];
  const made = world(bay, towns, [{ mode: 'Coastal' }]);
  const courses = waysOf(made).courses.get('rte:0')!;
  assert.deepEqual(courses.map(({ since, highSea }) => [since, highSea]), [[100, false], [130 + SEASONED, true], [300, false]]);
  const deepest = (i: number) => cellsOf(made, 'rte:0', i).filter(({ col, row }) => bay(col, row).sea && col > 28 && col < 36 && row < 36).length;
  assert.equal(deepest(0), 0);
  assert.ok(courses[1].cells.length < courses[0].cells.length);
  for (const { cells } of courses) {
    const dry = cells.filter((cell) => !bay(cell % SIZE, Math.floor(cell / SIZE)).sea);
    assert.ok(dry.length <= 6, `${dry.length} steps over land`);
  }
});

test('a way crosses the seam when that is shorter, and is drawn in two pieces', () => {
  const made = world(() => ({}), [at(3, 30), at(60, 30)], [{}], { periodic: true });
  assert.ok(cellsOf(made).length < 10);
  const line = waysOf(made).lineOf('rte:0', 100)!;
  assert.ok(line.every((point, i) => i === 0 || Math.abs(point.x - line[i - 1].x) < CELL * 10));
  const d = pathOf(line.map(({ x, z }) => ({ x: (x / (SIZE * CELL)) * 100, y: (z / (SIZE * CELL)) * 100 })), true);
  assert.equal(d.match(/M/g)?.length, 2);
  assert.ok((d.match(/-?[\d.]+/g) ?? []).every((number) => Number(number) >= 0 && Number(number) <= 100));
});

test('a stretch shows the best of its ways in a year and what they carry', () => {
  const road = { grade: 'Paved', builtYear: 150, pavedYear: 200, length: 1, points: [] } as unknown as TradeRoute['road'];
  const made = world(() => ({}), [at(6, 30), at(56, 30)], [{ road, endedYear: 250 }]);
  const [stretch] = waysOf(made).stretches;
  const state = (year: number) => stretchAt(stretch, year, () => 0.5)?.state;
  assert.deepEqual([99, 120, 160, 220, 260].map(state), [undefined, 'path', 'track', 'paved', 'disused']);
  assert.equal(stretchAt(stretch, 260, () => 0.5)!.traffic, 0);
  const bare = world(() => ({}), [at(6, 30), at(56, 30)], [{ endedYear: 250 }]);
  assert.equal(stretchAt(waysOf(bare).stretches[0], 260, () => 0.5), null);
});

test('a port is drawn on the shore, and an inland town where it is', () => {
  const east: Ground = (col) => ({ sea: col >= 34 });
  const made = world(east, [{ ...at(30, 20), site: 'Harbour' }, at(30, 40)], []);
  const [port, inland] = made.export.settlements;
  const moved = drawnAt(made, port);
  assert.ok(moved.x > 33 * CELL && moved.x <= 34 * CELL && Math.abs(moved.z - port.z) < CELL);
  assert.equal(drawnAt(made, inland), inland);
});

test('a journey follows the ways of its legs from the first stop to the last', () => {
  const made = world(() => ({}), [at(6, 30), at(56, 20), at(30, 50)], [{}]);
  const stops = [made.export.settlements[1], made.export.settlements[0], made.export.settlements[2]];
  const [back, on] = journeyLegs(made, stops, stops, 120);
  assert.ok(Math.hypot(back[0].x - stops[0].x, back[0].z - stops[0].z) < CELL);
  assert.ok(Math.hypot(back.at(-1)!.x - stops[1].x, back.at(-1)!.z - stops[1].z) < CELL);
  assert.equal(on.length, 2);
});

test('on a globe a line stops where the world turns away', () => {
  const line = [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }));
  assert.equal(seenPath(line, (point) => (point.x === 2 ? null : point)), 'M0 0L1 0M3 0L4 0');
  assert.equal(seenPath(line, () => null), '');
});
