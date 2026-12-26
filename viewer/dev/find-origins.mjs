// Runs the first two eras on a saved planet and writes what a pack of peoples starts from.
// Usage: node dev/find-origins.mjs <in.planet> <out.json> --window west,north,width,height [--turned] [--seed 1]
// The window is in pixels of the planet's 1024 × 512 map.
// @ts-check
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { findOrigins } from '../src/app/evolution/origins.ts';
import { unpackPlanet } from './planet-file.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    window: { type: 'string', default: '0,0,1024,512' },
    turned: { type: 'boolean', default: false },
    seed: { type: 'string', default: '1' },
  },
});
const [from, to] = positionals;
const box = values.window.split(',').map(Number);
const seed = Number(values.seed);
if (!from || !to || box.length !== 4 || !box.every(Number.isFinite) || !Number.isSafeInteger(seed)) {
  console.error('usage: node dev/find-origins.mjs <in.planet> <out.json> --window west,north,width,height');
  process.exit(2);
}
const file = readFileSync(from);
const terrain = unpackPlanet(file);
const [west, north, width, height] = box;
const origins = findOrigins(
  terrain,
  {
    west: west / terrain.width,
    north: north / terrain.height,
    width: width / terrain.width,
    height: height / terrain.height,
    turned: values.turned,
  },
  seed,
  createHash('sha256').update(file).digest('hex').slice(0, 16),
);
writeFileSync(to, JSON.stringify(origins, null, 1) + '\n');
const lives = new Map();
for (const place of origins.places) lives.set(place.life, (lives.get(place.life) ?? 0) + 1);
console.log(
  `${origins.places.length} inhabited places, ${new Set(origins.places.map((p) => p.culture)).size} cultures, ` +
  [...lives].map(([life, n]) => `${n} ${life}`).join(', ') + `, ${origins.hearths.length} hearths`,
);
