import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUND, TILE, tilesFor, waysOver } from '../../public/orogen/historia-ways.js';

const H = ROUND / 2;
type Place = { height?: number; sea?: boolean };
type Line = { kind: 'land' | 'river' | 'sea'; points: Float32Array };
const line = (kind: Line['kind'], ...points: number[]): Line => ({ kind, points: Float32Array.from(points, (v, i) => v / (i % 2 ? H : ROUND)) });

/** The ways over ground given place by place, as points in places of the planet. */
function ways(ground: (x: number, y: number) => Place, lines: Line[], towns: number[] = [], rivers: number[] = []) {
  const tiles = new Map<number, unknown>();
  for (const { key, x0, y0 } of tilesFor(lines)) {
    const count = TILE * TILE;
    const tile = { h: new Float32Array(count), sea: new Uint8Array(count), wat: new Uint8Array(count), kind: new Uint8Array(count) };
    for (let i = 0; i < count; i++) {
      const { height = 0.2, sea = false } = ground(x0 + (i % TILE), y0 + Math.floor(i / TILE));
      tile.h[i] = height;
      tile.sea[i] = sea ? 1 : 0;
    }
    tiles.set(key, tile);
  }
  const flat = Float32Array.from(towns, (v, i) => v / (i % 2 ? H : ROUND));
  const out: Float32Array[] = waysOver(tiles, lines, flat, Float32Array.from(rivers, (v, i) => (i % 5 === 4 ? v : v / (i % 5 % 2 ? H : ROUND))));
  return out.map((points) => Array.from({ length: points.length / 2 }, (_, i) => ({ x: points[2 * i] * ROUND, y: points[2 * i + 1] * H })));
}
/** Where a line crosses a meridian. */
function rowAt(points: { x: number; y: number }[], x: number) {
  const i = points.findIndex((p, k) => k > 0 && (p.x - x) * (points[k - 1].x - x) <= 0);
  const [p, q] = [points[i - 1], points[i]];
  return p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x || 1);
}

test('a way goes round a height and keeps its ends', () => {
  const hill = (x: number, y: number) => ({ height: 0.2 + 3 * Math.exp(-(((x - 1100) / 12) ** 2) - ((y - 2045) / 12) ** 2) });
  const [way] = ways(hill, [line('land', 1050, 2048, 1150, 2048)]);
  assert.ok(Math.abs(rowAt(way, 1100) - 2045) > 14);
  assert.ok(Math.hypot(way[0].x - 1050, way[0].y - 2048) < 0.01 && Math.hypot(way.at(-1)!.x - 1150, way.at(-1)!.y - 2048) < 0.01);
});

test('a later way takes the road that is there', () => {
  const [first, second] = ways(() => ({}), [line('land', 1040, 2040, 1160, 2040), line('land', 1040, 2050, 1160, 2050)],
    [1040, 2040, 1160, 2040, 1040, 2050, 1160, 2050]);
  assert.ok(Math.abs(rowAt(first, 1100) - rowAt(second, 1100)) < 1.5);
});

test('ways that meet still meet, and towns stay', () => {
  const [a, b, c] = ways(() => ({}), [line('land', 1040, 2020, 1100, 2048), line('land', 1100, 2048, 1160, 2048), line('land', 1100, 2048, 1060, 2080)],
    [1040, 2020, 1160, 2048, 1060, 2080]);
  assert.deepEqual(a.at(-1), b[0]);
  assert.deepEqual(b[0], c[0]);
  assert.ok(Math.hypot(a[0].x - 1040, a[0].y - 2020) < 0.01);
});

test('a way can end in the place it starts in', () => {
  const [way] = ways(() => ({}), [line('land', 1100.1, 2048.1, 1100.3, 2048.2)]);
  assert.equal(way.length, 2);
});

test('a way over the seam stays in one piece', () => {
  const [way] = ways(() => ({}), [line('land', ROUND - 40, 2048, ROUND + 40, 2048)]);
  assert.ok(way.every((p, i) => !i || Math.abs(p.x - way[i - 1].x) < 60));
  assert.ok(Math.abs(way.at(-1)!.x - ROUND - 40) < 0.01);
});

test('a boat goes round a cape and a boat on a river turns with it', () => {
  const cape = (x: number, y: number) => ({ sea: !(Math.abs(x - 1100) < 6 && y < 2060) });
  const [lane] = ways(cape, [line('sea', 1060, 2048, 1140, 2048)]);
  assert.ok(rowAt(lane, 1100) > 2060);
  const river = [1060, 2048, 1080, 2048, 0.5, 1080, 2048, 1100, 2072, 0.5, 1100, 2072, 1120, 2048, 0.5, 1120, 2048, 1140, 2048, 0.5];
  const [boat] = ways(() => ({}), [line('river', 1062, 2048, 1138, 2048)], [], river);
  assert.ok(rowAt(boat, 1100) > 2056);
});
