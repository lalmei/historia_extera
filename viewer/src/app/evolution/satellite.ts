import { cooling, iceCover, iceOnset, seaIceOnset } from './stoneClimate.ts';
import type { PlanetTerrain, SpaceView } from './terrain.ts';

/** What the ice ages need to know about each pixel of the picture from space. */
export interface IceField {
  w: number;
  h: number;
  /** The glacial depth at which ice reaches each pixel, on land or at sea. */
  onset: Float32Array;
  /** Present temperature. Unused at sea. */
  temperature: Float32Array;
  ocean: Uint8Array;
  /** Relief, lit from the north-west, around zero. */
  light: Float32Array;
}

const MARGIN = 0.07;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** Average over neighbours in the mask, a radius in rows. Fills a rim outside it, so that shores interpolate well. */
export function spread(values: ArrayLike<number>, mask: ArrayLike<number>, w: number, h: number, radius: number) {
  let sums = new Float32Array(w * h), weights = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (mask[i]) [sums[i], weights[i]] = [values[i], 1];
  const along = (from: Float32Array, to: Float32Array, start: number, stride: number, count: number, r: number, round: boolean) => {
    const at = (k: number) => (round ? from[start + (((k % count) + count) % count) * stride] : k < 0 || k >= count ? 0 : from[start + k * stride]);
    let total = 0;
    for (let k = -r; k <= r; k++) total += at(k);
    for (let k = 0; k < count; k++) {
      to[start + k * stride] = total;
      total += at(k + r + 1) - at(k - r);
    }
  };
  for (let pass = 0; pass < 2; pass++)
    [sums, weights] = [sums, weights].map((plane) => {
      const rows = new Float32Array(w * h), out = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        // As wide on the ground near the poles as at the equator.
        const wide = Math.round(radius / Math.max(0.05, Math.sin((Math.PI * (y + 0.5)) / h)));
        along(plane, rows, y * w, 1, w, Math.min(wide, Math.floor((w - 1) / 2)), true);
      }
      for (let x = 0; x < w; x++) along(rows, out, x, w, h, radius, false);
      return out;
    });
  return sums.map((v, i) => (weights[i] > 0.01 ? v / weights[i] : mask[i] ? values[i] : NaN));
}

/** Two columns wrapped round the world and two rows held at the poles, ignoring gaps. */
function between(grid: ArrayLike<number>, w: number, h: number, u: number, v: number) {
  const x = u * w - 0.5, y = Math.max(0, Math.min(h - 1, v * h - 0.5));
  const left = Math.floor(x), top = Math.floor(y), fx = x - left, fy = y - top;
  let sum = 0, weight = 0;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const value = grid[Math.min(h - 1, top + j) * w + ((left + i + w) % w)];
      const share = (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
      if (value === value && share) {
        sum += value * share;
        weight += share;
      }
    }
  return weight ? sum / weight : NaN;
}

function lattice(x: number, y: number, z: number) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440670441);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 31 - 1;
}
/** Smooth noise from −1 to 1 on a sphere, so it has neither a seam nor pinched poles. */
function noise(x: number, y: number, z: number) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const a = smooth(x - X), b = smooth(y - Y), c = smooth(z - Z);
  let sum = 0;
  for (let k = 0; k < 8; k++)
    sum += (k & 1 ? a : 1 - a) * (k & 2 ? b : 1 - b) * (k & 4 ? c : 1 - c) * lattice(X + (k & 1), Y + ((k >> 1) & 1), Z + (k >> 2));
  return sum;
}

export function iceField(terrain: PlanetTerrain, { w, h, sea }: Pick<SpaceView, 'w' | 'h' | 'sea'>): IceField {
  const { width, height } = terrain;
  const land = terrain.ocean.map((wet) => 1 - wet);
  // A sheet follows the climate of a wide country, though a single peak still keeps its glacier.
  const broad = spread(terrain.temperatureC, land, width, height, 3);
  const wet = spread(terrain.rainfallMm, land, width, height, 3);
  const waters = sea && spread(sea.temperatureC, sea.mask, sea.w, sea.h, 1);

  // Worked out on the terrain's own grid, then drawn out to the picture's.
  const n = width * height;
  const ashore = new Float32Array(n), afloat = new Float32Array(n), warmth = new Float32Array(n);
  for (let row = 0, i = 0; row < height; row++) {
    const y = (row + 0.5) / height, ring = Math.sin(Math.PI * y), up = Math.cos(Math.PI * y);
    for (let col = 0; col < width; col++, i++) {
      const turn = (2 * Math.PI * (col + 0.5)) / width;
      const X = ring * Math.cos(turn), Z = ring * Math.sin(turn);
      const ragged = MARGIN * (noise(14 * X, 14 * up, 14 * Z) + 0.6 * noise(45 * X, 45 * up, 45 * Z));
      const t = land[i] ? 0.65 * broad[i] + 0.35 * terrain.temperatureC[i] : broad[i];
      warmth[i] = t;
      ashore[i] = iceOnset(t, wet[i], y) + ragged;
      const water = waters ? between(waters, sea.w, sea.h, (col + 0.5) / width, y) : NaN;
      // Where the climate has no sea there is no ice on it either: a pond within a continent, say.
      afloat[i] = water === water ? seaIceOnset(water, y) + ragged : Infinity;
    }
  }

  const source = terrain.travel ?? { ...terrain, water: terrain.lake };
  const onset = new Float32Array(w * h), temperature = new Float32Array(w * h), light = new Float32Array(w * h);
  const ocean = new Uint8Array(w * h);
  for (let row = 0, i = 0; row < h; row++) {
    const v = (row + 0.5) / h, line = Math.floor(v * source.height) * source.width;
    const south = Math.min(source.height - 1, Math.floor(v * source.height) + 1) * source.width;
    for (let col = 0; col < w; col++, i++) {
      const u = (col + 0.5) / w, x = Math.floor(u * source.width);
      ocean[i] = source.ocean[line + x];
      onset[i] = Math.max(0, between(ocean[i] ? afloat : ashore, width, height, u, v));
      if (onset[i] !== onset[i]) onset[i] = Infinity;
      if (ocean[i]) continue;
      temperature[i] = between(warmth, width, height, u, v);
      const here = source.heightM[line + x];
      const fall = 2 * here - source.heightM[line + ((x + 1) % source.width)] - source.heightM[south + x];
      light[i] = Math.max(-1, Math.min(1, -fall / 900));
    }
  }
  return { w, h, onset, temperature, ocean, light };
}

/** Share of all land under ice. */
export function iceShare(terrain: PlanetTerrain, depth: number) {
  const { width, height, ocean, temperatureC, rainfallMm } = terrain;
  let ice = 0, land = 0;
  for (let row = 2; row < height; row += 4) {
    const y = (row + 0.5) / height, area = Math.sin(Math.PI * y);
    for (let i = row * width + 2; i < (row + 1) * width; i += 4) {
      if (ocean[i]) continue;
      land += area;
      if (iceOnset(temperatureC[i], rainfallMm[i], y) <= depth) ice += area;
    }
  }
  return land ? ice / land : 0;
}

const SHEET = [243, 246, 250], RIM = [196, 214, 229], PACK = [222, 232, 240];
const SNOW = [236, 239, 243], STEPPE = [139, 131, 103];

/** The picture from space at one glacial depth. Warm periods give it back as it was. */
export function paintIce(base: ArrayLike<number>, field: IceField, depth: number, out: Uint8ClampedArray) {
  out.set(base);
  if (!depth) return out;
  const { w, h, onset, temperature, ocean, light } = field;
  for (let row = 0, i = 0; row < h; row++) {
    const chill = cooling((row + 0.5) / h, depth);
    for (let col = 0; col < w; col++, i++) {
      const p = 4 * i, cover = iceCover(onset[i], depth);
      if (ocean[i]) {
        if (cover) for (let c = 0; c < 3; c++) out[p + c] += (PACK[c] - out[p + c]) * 0.94 * cover;
        continue;
      }
      if (cover < 1) {
        // Beyond the ice, forests give way to steppe and tundra, and snow lies longer. Only the change
        // from today is added, since the picture already shows today's.
        const t = temperature[i];
        const dry = 0.6 * (smooth((9 - t + chill) / 11) - smooth((9 - t) / 11));
        const white = 0.6 * (smooth((chill - t - 3) / 9) - smooth((-t - 3) / 9));
        const shade = 1 + 0.25 * light[i];
        for (let c = 0; c < 3; c++) {
          out[p + c] += (STEPPE[c] * shade - out[p + c]) * dry;
          out[p + c] += (SNOW[c] * shade - out[p + c]) * white;
        }
      }
      if (!cover) continue;
      // A sheet buries the relief beneath it. Near its rim the ice is thin, blue and shows the land.
      const thick = smooth((depth - onset[i]) / 0.35);
      const shade = 1 + light[i] * (0.22 - 0.17 * thick);
      for (let c = 0; c < 3; c++) {
        const ice = (RIM[c] + (SHEET[c] - RIM[c]) * thick) * shade;
        out[p + c] += (ice - out[p + c]) * cover;
      }
    }
  }
  return out;
}
