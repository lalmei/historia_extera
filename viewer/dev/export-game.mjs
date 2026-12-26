// Draws a planet as the pictures a world converter for a game reads: heights, rain, biomes, and where the towns are.
// Usage: node dev/export-game.mjs <planet.source | planet.orogen> <out dir> [--window x,y,w,h [--turned]] [--size 25000]
//          [--blocks 50000] [--blocks-high 75000] [--ocean 5000] [--cut x,y,w,h] [--coast 0.3] [--hills 1] [--png] [--name Name]
//          [--world history.json.gz [--world-window x,y,w,h [--world-turned]] [--desert "Realm" [--desert-reach 4500]]
//           [--between-arms "Town"] [--salt "Town"] [--ruins] [--years-after 200]]
// Without a window: the whole planet, twice as wide as high. --cut keeps a rectangle of the pixels, to try the converter on.
// --blocks is the width; a part is as high as it is wide unless --blocks-high is given. --ocean keeps an edge of open sea that
// many blocks wide: land that reaches into it is left out whole.
// --desert makes the land around the towns of a realm a desert with dunes. Its history does not change.
// --between-arms moves a town to the place where two great rivers meet, --salt lays a flat plain of salt near one.
// --ruins also writes the abandoned places of the history and what is left of them, --years-after so many years after its end.
// Docs: docs/dev/design-game-maps.md
// @ts-check
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { availableParallelism, freemem } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { cropSource } from '../public/orogen/v2/js/finish/fine-detail.js';
import { KOPPEN_CLASSES } from '../public/orogen/v2/js/climate/koppen.js';
import { azgaarOf, olderLayout } from './game/azgaar.mjs';
import { bendOf } from './game/bend.mjs';
import { biomeId, BIOMES, climateOf, landClimate, makeDesert, PALETTE, stormySea } from './game/climate.mjs';
import { sandOf } from './game/dunes.mjs';
import { frameOf, fromPlanet, partOf, toPlanet, wholePlanet } from './game/frame.mjs';
import { TILE, windowOf } from './game/ground.mjs';
import { hillsOf } from './game/hills.mjs';
import { noise } from './game/noise.mjs';
import { openSea } from './game/open-sea.mjs';
import { betweenArms, flatten, saltPlain } from './game/places.mjs';
import { linesOf, piecesByTile, REACH } from './game/rivers.mjs';
import { ruinsOf } from './game/ruins.mjs';
import { scaleOf } from './game/scale.mjs';
import { edgesOf, settingsText } from './game/settings.mjs';
import { loadSource } from './game/source.mjs';
import { createTiff, readBox, writeBox, writePng } from './game/tiff.mjs';
import { level, readWorld, toBank, townsOf } from './game/towns.mjs';
import { VALLEY, valleyPieces, valleysOf } from './game/valleys.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    window: { type: 'string' }, turned: { type: 'boolean', default: false }, cut: { type: 'string' },
    size: { type: 'string' }, blocks: { type: 'string' }, 'blocks-high': { type: 'string' }, ocean: { type: 'string', default: '0' }, coast: { type: 'string', default: '0.3' }, hills: { type: 'string', default: '1' },
    png: { type: 'boolean', default: false }, name: { type: 'string', default: 'Example' },
    world: { type: 'string' }, 'world-window': { type: 'string' }, 'world-turned': { type: 'boolean', default: false }, workers: { type: 'string' },
    desert: { type: 'string' }, 'desert-reach': { type: 'string', default: '4500' }, 'between-arms': { type: 'string' }, salt: { type: 'string' },
    ruins: { type: 'boolean', default: false }, 'years-after': { type: 'string' },
  },
});
const [from, out] = positionals;
if (!from || !out) throw new Error('give a planet and a folder to write into');
const number = (/** @type {string} */ text, /** @type {number} */ least, /** @type {number} */ most, /** @type {string} */ what) => {
  const n = Number(text);
  if (!(n >= least && n <= most)) throw new Error(`${what} must be from ${least} to ${most}`);
  return n;
};
const part = values.window ? partOf(values.window, values.turned) : wholePlanet, whole = !values.window;
const width = Math.round(number(values.size ?? (whole ? '40000' : '25000'), 256, 40000, '--size'));
if (whole && width % 2) throw new Error('the whole planet needs an even --size');
/** @type {import('./game/frame.mjs').Size} */
const size = { width, height: whole ? width / 2 : width, blocks: number(values.blocks ?? (whole ? '100000' : '50000'), 256, 100000, '--blocks') };
if (values['blocks-high']) {
  if (whole) throw new Error('--blocks-high is for a part of the planet');
  size.height = Math.round((width * number(values['blocks-high'], 256, 100000, '--blocks-high')) / size.blocks);
}
const across = number(values.ocean, 0, 20000, '--ocean') / size.blocks, down = (across * size.width) / size.height;
if (across && (whole || Math.max(across, down) > 0.45)) throw new Error('--ocean is for a part of the planet, and must leave room for land');
if (2 * size.width * size.height > 2 ** 31 - 65536 - 8 * size.height) throw new Error('height.tif would pass 2 GB, which the converter does not read: lower --size');
if (values.cut) {
  const [x, y, w, h] = values.cut.split(',').map(Number);
  if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || w < 256 || h < 256 || x + w > size.width || y + h > size.height) throw new Error('--cut is west, north, width, height in pixels of the map');
  size.cut = { x, y, w, h };
}
const coast = number(values.coast, 0.05, 0.9, '--coast'), hills = number(values.hills, 0, 3, '--hills');
const frame = frameOf(part, size), bpp = frame.blocksPerPixel;

const started = Date.now(), say = (/** @type {string} */ text) => console.log(`${text} · ${Math.round((Date.now() - started) / 1000)} s`);
mkdirSync(out, { recursive: true });
const { detail, rivers, climate, seed, legend } = await loadSource(from), raster = detail.r;
const open = across ? openSea(raster, part, across, down) : null;
if (open && open.largest > 0.1) throw new Error('a large land reaches into the edge of the map: take a wider --window');
const world = values.world ? readWorld(values.world) : null;
const after = Math.round(number(values['years-after'] ?? '0', 0, 500, '--years-after')), withRuins = values.ruins || after > 0;
if (withRuins && !(world?.features?.ruins || world?.features?.reclaim)) throw new Error('--ruins needs a --world made with --with ruins,reclaim');
if (after && !world.features.reclaim) throw new Error('--years-after needs a --world made with --with reclaim');
const cut = values['world-window'] ? partOf(values['world-window'], values['world-turned']) : part;

// The highest ground of the whole map, cut or not, for the scale: do the peaks have to be squeezed?
let top = 0;
const all = frameOf(part, { ...size, cut: undefined });
for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) {
  const [px, py] = all.place((i / 1023) * (all.width - 1), (j / 1023) * (all.height - 1));
  const at = Math.min(raster.h - 1, Math.floor(py * raster.h)) * raster.w + ((Math.floor(px * raster.w) % raster.w) + raster.w) % raster.w;
  if (!raster.ocean[at]) top = Math.max(top, raster.heightM[at]);
}
const scale = scaleOf({ coast, top });
// Rivers and towns are worked out for the whole map, or a cut would not be the same as the map it is from.
const bend = bendOf(frame, seed), bendAll = bendOf(all, seed), allLines = linesOf(rivers, all, seed).filter(({ x, y }) => { const i = x.length >> 1; return !open?.sunk(...all.place(...bendOf(all, seed).from(x[i], y[i]))); }), allTowns = world ? townsOf(world, cut, all) : [];
/** The planet's height at a pixel of the whole map, in metres. @param {number} x @param {number} y */
const metresAt = (x, y) => {
  const [px, py] = all.place(...bendAll.from(x, y)), u = px * raster.w - 0.5, v = Math.min(raster.h - 1.001, Math.max(0, py * raster.h - 0.5));
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
  const at = (/** @type {number} */ c, /** @type {number} */ r) => raster.heightM[r * raster.w + ((c % raster.w) + raster.w) % raster.w];
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
};
const allValleys = valleysOf(allLines, all, metresAt, (x, y) => {
  // The nearest cell of the sea that has the sea on all sides, or else the nearest one at all.
  const [px, py] = all.place(...bendAll.from(x, y)), c = Math.floor(px * raster.w), r = Math.floor(py * raster.h);
  const sea = (/** @type {number} */ i, /** @type {number} */ j) => j >= 0 && j < raster.h && raster.ocean[j * raster.w + ((i % raster.w) + raster.w) % raster.w];
  let best = Infinity, at = /** @type {number[] | null} */ (null);
  for (let j = r - 3; j <= r + 3; j++) for (let i = c - 3; i <= c + 3; i++) {
    const far = Math.hypot(i - c, j - r) + (sea(i - 1, j) && sea(i + 1, j) && sea(i, j - 1) && sea(i, j + 1) ? 0 : 10);
    if (sea(i, j) && far < best) { best = far; at = [i, j]; }
  }
  // A river may also end in a lake near the coast.
  if (!at || Math.hypot(at[0] - c, at[1] - r) > 3) return null;
  const [u, v] = all.pixel((at[0] + 0.5) / raster.w, (at[1] + 0.5) / raster.h);
  return bendAll.to(u - all.turn * Math.round((u - x) / all.turn), v);
}, scale);
for (const town of allTowns) { [town.x, town.y] = bendAll.to(town.x, town.y); toBank(town, allValleys, bpp); }
const townNamed = (/** @type {string} */ name) => {
  const town = allTowns.find((t) => t.name === name);
  if (!town) throw new Error('no town of this map is called ' + name);
  return town;
};
if (values['between-arms'] && !betweenArms(townNamed(values['between-arms']), allValleys, bpp)) throw new Error('no two great rivers meet near ' + values['between-arms']);
const salt = values.salt ? saltPlain(townNamed(values.salt), allTowns, allValleys, metresAt, bpp, seed) : null;
if (values.salt && !salt) throw new Error('there is no room for a plain of salt near ' + values.salt);
const moved = (/** @type {Float32Array} */ list, /** @type {number} */ by) => (by ? list.map((v) => v - by) : list);
const lines = allLines.map((line) => ({ ...line, x: moved(line.x, frame.left), y: moved(line.y, frame.up) }));
const valleys = allValleys.map((line) => ({ ...line, x: moved(line.x, frame.left), y: moved(line.y, frame.up) }));
const towns = allTowns.map((town) => ({ ...town, x: town.x - frame.left, y: town.y - frame.up }))
  .filter(({ x, y }) => x >= 0 && y >= 0 && x <= frame.width - 1 && y <= frame.height - 1);
say(`planet read, ${lines.length} rivers, highest ground ${top} m`);

const heights = path.join(out, 'height.tif');
const degreesX = (360 / frame.turn), degreesY = Math.abs(frame.north - frame.south) / (frame.height - 1);
const data = createTiff(heights, { width: frame.width, height: frame.height, west: -(degreesX * frame.width) / 2,
  north: (part.turned ? -frame.north : frame.north) + degreesY / 2, degreesX, degreesY });
const file = openSync(heights, 'r+');

/** @type {import('./game/tiff.mjs').Box[]} */
const tiles = [];
for (let y = 0; y < frame.height; y += TILE) for (let x = 0; x < frame.width; x += TILE) {
  tiles.push({ x, y, w: Math.min(TILE, frame.width - x), h: Math.min(TILE, frame.height - y) });
}
const land = landClimate(climate, raster, detail.d, KOPPEN_CLASSES.map(({ code }) => code));
if (legend) stormySea(land, raster);
if (values.desert) {
  const own = allTowns.filter(({ realm }) => realm === values.desert);
  if (!own.length) throw new Error('no town of this map belongs to ' + values.desert);
  makeDesert(land, all, own, number(values['desert-reach'], 100, 20000, '--desert-reach'), seed);
}
const field = hills ? hillsOf(size, whole, seed) : undefined, sand = hills ? sandOf(land, biomeId('Desert')) : undefined;
say('hills made');
// A worker needs up to 600 MB.
const cores = Math.max(1, Math.min(values.workers ? Number(values.workers) : availableParallelism() - 2, Math.floor(freemem() / 6e8), tiles.length));
const workers = Array.from({ length: cores }, () => new Worker(new URL('./game/worker.mjs', import.meta.url), { workerData: { path: heights, data, size, part, coast, top, field, sand } }));

const near = piecesByTile(lines, TILE, REACH / bpp), nearGreat = valleyPieces(valleys, TILE, VALLEY / bpp);
let next = 0, done = 0, told = 0;
await Promise.all(workers.map((worker) => new Promise((resolve, reject) => {
  const go = () => {
    const box = tiles[next++];
    if (!box) { resolve(worker.terminate()); return; }
    worker.postMessage({ box, hills, seed, detail: cropSource(detail, windowOf(frame, box, bend.most).win), pieces: near(box.x / TILE, box.y / TILE), valleys: nearGreat(box.x / TILE, box.y / TILE) });
  };
  worker.on('message', (/** @type {{ error?: string }} */ { error }) => {
    if (error) { reject(new Error(error)); return; }
    const share = Math.floor((10 * ++done) / tiles.length);
    if (share > told) { told = share; say(`ground ${share * 10} %`); }
    go();
  });
  worker.on('error', reject);
  go();
})));

const sea = coast * 65535, unit = scale.block * 65535;
for (const town of towns) {
  const reach = Math.ceil((2 * town.radius) / bpp) + 1, x = Math.max(0, Math.floor(town.x) - reach), y = Math.max(0, Math.floor(town.y) - reach);
  const box = { x, y, w: Math.min(frame.width, Math.ceil(town.x) + reach) - x, h: Math.min(frame.height, Math.ceil(town.y) + reach) - y };
  const grey = readBox(file, data, frame.width, box);
  level(grey, box, town, sea, bpp, unit, valleys);
  writeBox(file, data, frame.width, box, grey);
}

const onSalt = (/** @type {number} */ x, /** @type {number} */ y) => (salt && Math.abs(x + frame.left - salt.x) < salt.reach && Math.abs(y + frame.up - salt.y) < salt.reach ? salt.share(x + frame.left, y + frame.up) : 0);
if (salt) {
  // Heights and share are read in pixels of the whole map.
  const x = Math.max(0, Math.floor(salt.x - frame.left - salt.reach)), y = Math.max(0, Math.floor(salt.y - frame.up - salt.reach));
  const box = { x, y, w: Math.min(frame.width, Math.ceil(salt.x - frame.left + salt.reach)) - x, h: Math.min(frame.height, Math.ceil(salt.y - frame.up + salt.reach)) - y };
  if (box.w > 0 && box.h > 0) {
    const grey = readBox(file, data, frame.width, box);
    flatten(grey, { ...box, x: box.x + frame.left, y: box.y + frame.up }, salt, sea, unit);
    writeBox(file, data, frame.width, box, grey);
  }
}

const oneRow = new Uint16Array(frame.width);
let darkest = 65535, lightest = 0;
for (let y = 0; y < frame.height; y++) {
  for (const grey of readBox(file, data, frame.width, { x: 0, y, w: frame.width, h: 1 }, oneRow)) { if (grey < darkest) darkest = grey; if (grey > lightest) lightest = grey; }
}

// Rain and biomes need no more than 8,192 pixels: a border between two of them is wider than that shows.
const share = Math.max(1, Math.max(frame.width, frame.height) / 8192), w = Math.round(frame.width / share), h = Math.round(frame.height / share);
const sky = climateOf(land, frame, seed);
const column = (/** @type {number} */ x) => Math.min(frame.width - 1, ((x + 0.5) * frame.width) / w - 0.5), row = (/** @type {number} */ y) => Math.min(frame.height - 1, ((y + 0.5) * frame.height) / h - 0.5);
// A great river waters its banks through a desert.
const green = new Uint8Array(w * h), banks = noise(0, 420 / bpp, seed * 7 + 321), fringe = noise(0, Math.max(4 * share, 75 / bpp), seed * 7 + 322), oasis = biomeId('Savanna'), meadow = biomeId('Temperate grassland');
for (const { x, y } of valleys) {
  for (let i = 0, went = Infinity; i < x.length; i++) {
    if (i) went += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]) * bpp;
    if (went < 30 && i + 1 < x.length) continue;
    went = 0;
    const wide = (190 * (1 + 0.6 * banks(x[i] + frame.left, y[i] + frame.up))) / bpp / share, cx = x[i] / share, cy = y[i] / share;
    for (let r = Math.max(0, Math.ceil(cy - wide)); r <= Math.min(h - 1, cy + wide); r++) for (let c = Math.max(0, Math.ceil(cx - wide)); c <= Math.min(w - 1, cx + wide); c++) {
      const far = Math.hypot(c - cx, r - cy) / wide;
      if (far < 0.55 || (far < 1 && far < 0.8 + 0.4 * fringe(column(c) + frame.left, row(r) + frame.up))) green[r * w + c] = 1;
    }
  }
}
await writePng(path.join(out, 'rain.png'), { width: w, height: h, bits: 16 }, (y) => {
  const line = Buffer.alloc(2 * w);
  for (let x = 0; x < w; x++) {
    const rain = Math.max(green[y * w + x] ? 450 : 0, sky.value(column(x), row(y), 'rain'));
    line.writeUInt16BE(Math.round((Math.min(3000, rain) / 3000) * 65535), 2 * x);
  }
  return line;
});
say('rain drawn');
const flats = biomeId('Salt flats'), dry = biomeId('Desert'), biomes = new Uint8Array(w * h), small = new Uint16Array(w * h);
await writePng(path.join(out, 'biomes.png'), { width: w, height: h, bits: 8, colours: PALETTE }, (y) => {
  readBox(file, data, frame.width, { x: 0, y: Math.round(row(y)), w: frame.width, h: 1 }, oneRow);
  const line = Buffer.alloc(w);
  for (let x = 0; x < w; x++) {
    const grey = small[y * w + x] = oneRow[Math.round(column(x))];
    let biome = grey < sea ? 0 : sky.biome(column(x), row(y));
    if (green[y * w + x] && biome === dry) biome = sky.value(column(x), row(y), 'warm') > 18 ? oasis : meadow;
    if (grey >= sea && onSalt(column(x), row(y)) > 0.9) biome = flats;
    line[x] = biomes[y * w + x] = biome;
  }
  return line;
});
say('biomes drawn');
if (values.png) {
  await writePng(path.join(out, 'height.png'), { width: frame.width, height: frame.height, bits: 16 }, (y) => {
    readBox(file, data, frame.width, { x: 0, y, w: frame.width, h: 1 }, oneRow);
    return Buffer.from(oneRow.buffer.slice(0)).swap16();
  });
  say('heights written as PNG too');
}
closeSync(file);

const at = (/** @type {number} */ x, /** @type {number} */ y) => Math.min(h - 1, Math.floor((y / frame.height) * h)) * w + Math.min(w - 1, Math.floor((x / frame.width) * w));
const metresOf = (/** @type {number} */ grey) => (grey / 65535 - coast) / scale.metre;

// A picture to look at: biomes in the light of a sun in the north-west, rivers and towns.
{
  const { default: sharp } = await import('sharp');
  const by = Math.max(1, Math.ceil(Math.max(w, h) / 4096)), W = Math.floor(w / by), H = Math.floor(h / by), rgb = Buffer.alloc(3 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * by * w + x * by, e = y * by * w + Math.min(w - 1, x * by + 1), s = Math.min(h - 1, y * by + 1) * w + x * by, blocks = (share * bpp);
    const slope = (2 * small[i] - small[e] - small[s]) / unit / blocks, light = biomes[i] ? Math.max(0.45, Math.min(1.4, 1 - 0.9 * slope)) : 1 + 0.5 * Math.max(-1, metresOf(small[i]) / 3000);
    PALETTE[biomes[i]].forEach((c, k) => { rgb[3 * (y * W + x) + k] = Math.min(255, c * light); });
  }
  const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {number[]} */ colour) => {
    for (let j = Math.max(0, Math.round(y - r)); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, Math.round(x - r)); i <= Math.min(W - 1, x + r); i++) colour.forEach((c, k) => { rgb[3 * (j * W + i) + k] = c; });
  };
  const sx = W / frame.width, sy = H / frame.height;
  for (const line of lines) for (let i = 0; i < line.x.length; i++) if (line.size[i] > Math.min(0.12, (frame.width * bpp) / W / 200)) dot(line.x[i] * sx, line.y[i] * sy, line.size[i] > 0.4 ? 1 : 0.4, [46, 110, 170]);
  for (const town of towns) { dot(town.x * sx, town.y * sy, 4, [20, 20, 20]); dot(town.x * sx, town.y * sy, 2.5, [240, 60, 40]); }
  await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 90 }).toFile(path.join(out, 'preview.jpg'));
}

/** @type {Map<string, string>} */
const owners = new Map((world?.regions ?? []).map((/** @type {any} */ r) => [`${(r.minX - world.world.minX) / r.width},${(r.minZ - world.world.minZ) / r.height}`, r.owner]));
const realmsAcross = world ? world.world.width / world.world.regionSize : 0, realmsDown = world ? world.world.height / world.world.regionSize : 0;
writeFileSync(path.join(out, 'azgaar.json'), JSON.stringify(olderLayout(azgaarOf({
  name: values.name, seed, frame, lines: lines.filter(({ size: s }) => Math.max(...s) > 0.06), towns,
  realms: (world?.civilizations ?? []).map((/** @type {any} */ c) => ({ id: c.id, name: c.name })),
  metres: (x, y) => { const m = metresOf(small[at(x, y)]); return biomes[at(x, y)] ? Math.max(1, m) : Math.min(-1, m); },
  warm: (x, y) => sky.value(x, y, 'warm'), rain: (x, y) => sky.value(x, y, 'rain'), biome: (x, y) => BIOMES[biomes[at(x, y)]][0],
  realm: (x, y) => { const [u, v] = fromPlanet(cut, ...frame.place(x, y)); return owners.get(`${Math.floor(u * realmsAcross)},${Math.floor(v * realmsDown)}`); },
}), edgesOf(frame, legend))));
if (towns.length) {
  const cell = (/** @type {string | number | undefined | null} */ v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  writeFileSync(path.join(out, 'towns.csv'), '\ufeff' + [['name', 'realm', 'kind', 'people', 'founded', 'abandoned', 'block x', 'block z'],
    ...towns.map((t) => [t.name, t.realm, t.tier, t.people, t.founded, t.abandoned, Math.round((t.x + 0.5) * bpp), Math.round((t.y + 0.5) * bpp)])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
}
if (withRuins) {
  const block = (/** @type {number} */ x, /** @type {number} */ y) => ({ x: Math.round((x + 0.5) * bpp), z: Math.round((y + 0.5) * bpp) });
  const { minX, minZ, width: wide, height: high } = world.world, placed = new Map(towns.map((t) => [t.id, block(t.x, t.y)]));
  const found = ruinsOf(world, {
    after, town: (id) => placed.get(id),
    place: (x, z) => {
      const [ex, ey] = toPlanet(cut, (x - minX) / wide, (z - minZ) / high), [ax, ay] = all.pixel(ex, ey);
      const [u, v] = bendAll.to(ax, ay), px = u - frame.left, py = v - frame.up;
      return px >= 0 && py >= 0 && px <= frame.width - 1 && py <= frame.height - 1 ? block(px, py) : undefined;
    },
  });
  writeFileSync(path.join(out, 'ruins.json'), JSON.stringify(found, null, 1));
  say(`${found.ruins.length} ruins and ${found.roads.length} abandoned roads, ${after} years after the end`);
}
writeFileSync(path.join(out, 'settings.txt'), settingsText({ frame, scale, greys: [darkest, lightest], towns: towns.length, legend }));
say(`written to ${out}, ${cores} cores`);
