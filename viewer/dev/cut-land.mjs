// Cuts one land out of a grown planet, as the terrain a history is run on.
// Usage: node dev/cut-land.mjs <in.source> <out folder> --window x,y,width,height [--size 4096] [--pixels 512]
// The window is in pixels of the planet's 1024 × 512 map, as in find-origins.mjs and export-game.mjs. Give the engine the
// folder's terrain.json. The source must be written by this version of grow-planet.mjs --source.
// @ts-check
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize } from 'node:v8';
import { parseArgs } from 'node:util';
import { cutRivers } from './game/cut-rivers.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { window: { type: 'string', default: '' }, size: { type: 'string', default: '4096' }, pixels: { type: 'string', default: '512' } },
});
const [from, to] = positionals;
const box = values.window.split(',').map(Number), n = Number(values.pixels), size = Number(values.size);
const [x0, y0, wide, high] = box;
if (!from || !to || box.length !== 4 || !box.every(Number.isInteger) || !(wide > 1 && wide <= 1024 && high > 1 && y0 >= 0 && y0 + high <= 512)) {
  console.error('usage: node dev/cut-land.mjs <in.source> <out folder> --window x,y,width,height');
  process.exit(2);
}
const { surface } = deserialize(readFileSync(from));
if (!surface) throw new Error(from + ' holds no map for a history. Grow it again with this version.');
const { width: W, height: H } = surface;

/** @param {number} x @param {number} y */
const cell = (x, y) => Math.min(H - 1, Math.max(0, y)) * W + ((x % W) + W) % W;
/** @param {ArrayLike<number>} plane @param {number} x @param {number} y */
const nearest = (plane, x, y) => plane[cell(Math.round(x), Math.round(y))];
/** @param {ArrayLike<number>} plane @param {number} x @param {number} y */
const between = (plane, x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  return (1 - v) * ((1 - u) * plane[cell(i, j)] + u * plane[cell(i + 1, j)]) + v * ((1 - u) * plane[cell(i, j + 1)] + u * plane[cell(i + 1, j + 1)]);
};
mkdirSync(to, { recursive: true });
/** @param {string} name @param {(x: number, y: number) => number} at @param {number} min @param {number} max */
const plane = (name, at, min, max) => {
  const head = Buffer.from(`P5\n${n} ${n}\n65535\n`), image = Buffer.alloc(head.length + 2 * n * n);
  head.copy(image);
  for (let r = 0, i = head.length; r < n; r++) for (let c = 0; c < n; c++, i += 2) {
    const value = at(x0 + (c / (n - 1)) * (wide - 1), y0 + (r / (n - 1)) * (high - 1));
    image.writeUInt16BE(Math.round(Math.min(1, Math.max(0, (value - min) / (max - min))) * 65535), i);
  }
  writeFileSync(join(to, name + '.pgm'), image);
};
plane('height', (x, y) => between(surface.heightM, x, y), -12000, 12000);
// The climate at sea is a stand-in, so it is not mixed into the coast.
plane('temperature', (x, y) => nearest(surface.temperatureC, x, y), -80, 60);
plane('rainfall', (x, y) => nearest(surface.rainfallMm, x, y), 0, 2000);
plane('water', (x, y) => nearest(surface.lake, x, y), 0, 1);
if (surface.ore) plane('ore', (x, y) => nearest(surface.ore, x, y), 0, 255);
const lines = cutRivers(surface.rivers ?? [], [x0, y0, wide, high], W, H);
if (lines.length) writeFileSync(join(to, 'rivers.json'), JSON.stringify({ lines }));
/** @param {number} y */
const latitude = (y) => 90 - ((y + 0.5) / H) * 180;
writeFileSync(join(to, 'terrain.json'), JSON.stringify({
  worldSize: size,
  latitudes: [latitude(y0), latitude(y0 + high - 1)],
  height: { file: 'height.pgm', min: -12000, max: 12000, seaLevel: 0.5 },
  temperature: { file: 'temperature.pgm', min: -80, max: 60 },
  rainfall: { file: 'rainfall.pgm' },
  water: { file: 'water.pgm' },
  ...(surface.ore ? { ore: { file: 'ore.pgm' } } : {}),
  ...(lines.length ? { rivers: 'rivers.json' } : {}),
  eastWestPeriodic: false,
}));
console.log(`written to ${to}, ${lines.length} stretches of river${surface.ore ? '' : ', no ore'}`);
