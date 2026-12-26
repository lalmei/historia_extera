// Rain and biomes of a game map.
// @ts-check
import { byLatitude, LEGEND } from '../../public/orogen/v2/js/climate/legend.js';
import { noise } from './noise.mjs';

/**
 * The biomes of the converter with the colours it gives them, as its paint tool shows them.
 * It has two more: Volcanic wastes #372d32 and Devastation #782832. A planet does not say where those belong.
 */
export const BIOMES = /** @type {const} */ ([
  ['Ocean', 0x1e3c6e], ['Temperate forest', 0x468c46], ['Boreal forest', 0x3c6e50], ['Temperate grassland', 0x96be64],
  ['Tundra', 0xc8d2dc], ['Conifer forest', 0x285a46], ['Desert', 0xd7be82], ['Shrubland', 0xb9a069], ['Savanna', 0xc3c86e],
  ['Mediterranean scrub', 0xa0a050], ['Redwood forest', 0x6e372d], ['Temperate rainforest', 0x1e785a], ['Salt flats', 0xf0ebdc],
  ['Monsoon forest', 0x3c963c], ['Cold steppe', 0xaaaf7d], ['Tropical rainforest', 0x146428], ['Marsh', 0x5a8278],
  ['Badlands', 0xbe643c], ['Alpine', 0x827d78], ['Glacier', 0xebf0fa], ['Polar desert', 0xafaaa0],
]);
/** @typedef {typeof BIOMES[number][0]} BiomeName */
export const biomeId = (/** @type {BiomeName} */ name) => BIOMES.findIndex(([known]) => known === name);
export const PALETTE = BIOMES.map(([, c]) => [c >> 16, (c >> 8) & 255, c & 255]);

/**
 * The biome of a Köppen class, told apart by rain and height where one class covers several.
 * @param {string} code @param {number} rain mm a year @param {number} m metres @param {number} rugged 0 to 1
 * @returns {BiomeName}
 */
export function biomeOf(code, rain, m, rugged) {
  if (code === 'EF') return rain < 150 ? 'Polar desert' : 'Glacier';
  if (code === 'ET') return m > 1500 ? 'Alpine' : rain < 100 ? 'Polar desert' : 'Tundra';
  if (code === 'Af') return 'Tropical rainforest';
  if (code === 'Am' || code === 'Cwa') return 'Monsoon forest';
  if (code === 'Aw') return 'Savanna';
  if (code[0] === 'B') {
    if (rugged > 0.6 && code !== 'BSk') return 'Badlands';
    return code[1] === 'W' ? 'Desert' : code === 'BSh' ? 'Shrubland' : 'Cold steppe';
  }
  if (code === 'Csa') return 'Mediterranean scrub';
  if (code === 'Csb' || code === 'Csc') return rain > 1100 ? 'Redwood forest' : 'Mediterranean scrub';
  if (/^D.[cd]$/.test(code)) return 'Boreal forest';
  if (code === 'Cfb' || code === 'Cfc' || code === 'Cwb' || code === 'Cwc') {
    return rain > 1700 ? 'Temperate rainforest' : rain < 600 ? 'Temperate grassland' : code[2] === 'c' ? 'Conifer forest' : 'Temperate forest';
  }
  // Hot or warm summers, with or without a hard winter.
  if (rain < (code[0] === 'D' ? 500 : 750)) return 'Temperate grassland';
  return code[0] === 'D' && code[2] === 'b' ? 'Conifer forest' : 'Temperate forest';
}

/**
 * The climate without holes: the sea takes the values of the nearest land, so nothing fades to zero at the coast.
 * @param {any} climate @param {any} raster @param {any} drivers
 * @param {string[]} codes Köppen codes, the sea first
 */
export function landClimate({ w, h, tAnnual, pAnnual, koppen }, raster, drivers, codes) {
  const n = w * h, from = new Int32Array(n).fill(-1), queue = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (koppen[i] && tAnnual[i] !== -32768) { from[i] = i; queue[tail++] = i; }
  while (head < tail) {
    const i = queue[head++], x = i % w;
    for (const j of [i - x + (x + 1) % w, i - x + (x + w - 1) % w, i - w, i + w]) {
      if (j >= 0 && j < n && from[j] < 0) { from[j] = from[i]; queue[tail++] = j; }
    }
  }
  const rain = new Float32Array(n), warm = new Float32Array(n), biome = new Uint8Array(n), k = raster.w / w;
  for (let i = 0; i < n; i++) {
    const s = from[i] < 0 ? i : from[i];
    rain[i] = pAnnual[s]; warm[i] = tAnnual[s] / 100;
    const x = s % w, y = (s - x) / w, at = Math.floor(y * k) * raster.w + Math.floor(x * k);
    const d = Math.floor(((y + 0.5) / h) * drivers.h) * drivers.w + Math.floor(((x + 0.5) / w) * drivers.w);
    biome[i] = raster.water[at] === 3 ? biomeId('Salt flats')
      : biomeId(biomeOf(codes[koppen[s]] ?? 'Cfb', rain[i], raster.heightM[at], drivers.rugged[d] / 255));
  }
  return { w, h, rain, warm, biome, made: new Uint8Array(n) };
}

/**
 * Makes the land around some towns a desert, for a people of the sands whose history was run on a steppe.
 * Only the map changes. @param {ReturnType<typeof landClimate>} land @param {import('./frame.mjs').Frame} frame the whole map
 * @param {{ x: number, y: number }[]} towns in pixels of the whole map @param {number} reach in blocks @param {number} seed
 */
export function makeDesert({ w, h, rain, biome, made }, frame, towns, reach, seed) {
  const bpp = frame.blocksPerPixel, edge = noise(0, 1600 / bpp, seed * 7 + 311), dry = biomeId('Desert'), most = (1.5 * reach) / bpp;
  const west = Math.min(...towns.map((t) => t.x)) - most, east = Math.max(...towns.map((t) => t.x)) + most;
  const north = Math.min(...towns.map((t) => t.y)) - most, south = Math.max(...towns.map((t) => t.y)) + most;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [c, r] = frame.pixel((x + 0.5) / w, (y + 0.5) / h), i = y * w + x;
    if (c < west || c > east || r < north || r > south) continue;
    let far = Infinity;
    for (const t of towns) far = Math.min(far, Math.hypot(t.x - c, t.y - r) * bpp);
    // The climate only: mountains stay what they are.
    if (far > reach * (1 + 0.3 * edge(c, r)) || biome[i] === biomeId('Alpine') || biome[i] === biomeId('Glacier')) continue;
    biome[i] = dry; made[i] = 1; rain[i] = Math.min(rain[i], 120);
  }
}

/** On a planet of legend the sea has the warmth and rain of its latitude: storms in the south. @param {ReturnType<typeof landClimate>} land @param {any} raster */
export function stormySea({ w, h, rain, warm }, raster) {
  const k = raster.w / w;
  for (let y = 0; y < h; y++) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    for (let x = 0; x < w; x++) if (raster.ocean[Math.floor((y + 0.5) * k) * raster.w + Math.floor((x + 0.5) * k)]) {
      rain[y * w + x] = Math.min(3000, 12 * byLatitude(LEGEND.rain, lat)); warm[y * w + x] = byLatitude(LEGEND.warm, lat);
    }
  }
}

/** @param {ReturnType<typeof landClimate>} land @param {import('./frame.mjs').Frame} frame a map as large as the pictures */
export function climateOf(land, frame, seed = 1) {
  const { w, h, biome } = land, weights = [new Float64Array(4), new Float64Array(4)];
  const sway = [0, 1].map((i) => noise(frame.round ? frame.width : 0, Math.max(6, frame.height / 90), seed * 7 + 301 + i));
  const spread = (/** @type {number} */ t, /** @type {Float64Array} */ to) => {
    const t2 = t * t, t3 = t2 * t, u = 1 - t;
    to[0] = (u * u * u) / 6; to[1] = (3 * t3 - 6 * t2 + 4) / 6; to[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6; to[3] = t3 / 6;
  };
  const votes = new Float64Array(BIOMES.length);
  const around = (/** @type {number} */ px, /** @type {number} */ py, /** @type {(i: number, weight: number) => void} */ use) => {
    const u = px * w - 0.5, v = py * h - 0.5, x = Math.floor(u), y = Math.floor(v);
    spread(u - x, weights[0]); spread(v - y, weights[1]);
    for (let j = 0; j < 4; j++) {
      const row = Math.min(h - 1, Math.max(0, y - 1 + j)) * w;
      for (let i = 0; i < 4; i++) use(row + ((((x - 1 + i) % w) + w) % w), weights[0][i] * weights[1][j]);
    }
  };
  return {
    /** @param {number} c @param {number} r @param {'rain' | 'warm'} name */
    value(c, r, name) {
      const [px, py] = frame.place(c, r), field = land[name];
      let sum = 0;
      around(px, py, (i, weight) => { sum += weight * field[i]; });
      return sum;
    },
    /** The biome most of the ground around has, along a border that wanders. @param {number} c @param {number} r */
    biome(c, r) {
      const [px, py] = frame.place(c, r);
      votes.fill(0);
      around(px + (0.9 * sway[0](frame.left + c, frame.up + r)) / w, py + (0.9 * sway[1](frame.left + c, frame.up + r)) / h, (i, weight) => { votes[biome[i]] += weight; });
      let best = 1;
      for (let b = 2; b < votes.length; b++) if (votes[b] > votes[best]) best = b;
      return best;
    },
  };
}
