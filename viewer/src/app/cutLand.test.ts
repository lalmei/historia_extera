import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { test } from 'node:test';
import { cutRivers } from '../../dev/game/cut-rivers.mjs';

const FULL = 65535;
/** A place of the planet's map, as river lines tell it. */
const on = (x: number, y: number, width = 100) => [Math.round((x / 1023) * FULL), Math.round((y / 511) * FULL), width];

test('a river ends at the edge of the window and begins again where it comes back', () => {
  const line = [...on(110, 110), ...on(150, 110), ...on(150, 130), ...on(110, 130)];
  const cut = cutRivers([line], [100, 100, 41, 41], 1024, 512);
  assert.equal(cut.length, 2);
  assert.ok(Math.abs(cut[0][0] - FULL / 4) < 50 && cut[0][3] === FULL, 'out by the east edge');
  assert.ok(cut[1][0] === FULL && Math.abs(cut[1][3] - FULL / 4) < 50, 'and back in');
  assert.ok(Math.abs(cut[1][1] - 0.75 * FULL) < 100);
  assert.equal(cutRivers([line], [300, 100, 41, 41], 1024, 512).length, 0);
});

test('a window across the seam of the planet holds the rivers of both sides', () => {
  const lines = [[...on(1010, 110), ...on(1015, 120)], [...on(5, 110), ...on(9, 120)]];
  const cut = cutRivers(lines, [1000, 100, 41, 41], 1024, 512);
  assert.equal(cut.length, 2);
  assert.ok(cut[0][0] < FULL / 2 && cut[1][0] > FULL / 2);
});

test('a land is cut with its climate, ore and latitudes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cut-land-')), n = 1024 * 512;
  try {
    const heightM = new Int16Array(n).fill(-3000), temperatureC = new Float32Array(n).fill(15), rainfallMm = new Float32Array(n);
    const ore = new Uint8Array(n), lake = new Uint8Array(n);
    for (let y = 120; y < 140; y++) for (let x = 120; x < 140; x++) {
      heightM[y * 1024 + x] = 600;
      temperatureC[y * 1024 + x] = -20;
      ore[y * 1024 + x] = 255;
    }
    writeFileSync(join(dir, 'p.source'), serialize({ surface: { width: 1024, height: 512, heightM, temperatureC, rainfallMm, lake, ore, rivers: [[...on(122, 122), ...on(130, 130)]] } }));
    execFileSync(process.execPath, ['dev/cut-land.mjs', join(dir, 'p.source'), join(dir, 'out'), '--window', '100,100,61,61', '--pixels', '61']);
    const manifest = JSON.parse(readFileSync(join(dir, 'out/terrain.json'), 'utf8'));
    assert.ok(Math.abs(manifest.latitudes[0] - 54.67) < 0.01 && manifest.latitudes[1] < manifest.latitudes[0]);
    assert.equal(manifest.rivers, 'rivers.json');
    const plane = (name: string) => readFileSync(join(dir, `out/${name}.pgm`)), head = 'P5\n61 61\n65535\n'.length;
    const at = (name: string, x: number, y: number) => plane(name).readUInt16BE(head + 2 * (y * 61 + x)) / FULL;
    assert.ok(Math.abs(at('height', 30, 30) * 24000 - 12600) < 1 && at('height', 5, 5) < 0.5);
    assert.ok(Math.abs(at('temperature', 20, 20) * 140 - 60) < 0.01, 'the coast keeps its own cold');
    assert.equal(at('ore', 30, 30), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
