// What a map for a game is drawn from: the ground, the rocks, the climate and the rivers of a finished planet.
// @ts-check
import { openAsBlob, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';

const FORMAT = 'historia-game-source/1';

/**
 * @typedef {{ start: Int32Array, lat: Float32Array, lon: Float32Array, q: Float32Array, regime?: Uint8Array }} Rivers
 * @typedef {{ r: any, d: any, g: any, c: any, seed: number, cellKm: number }} Detail what Orogen's fineWindow reads
 * @typedef {{ detail: Detail, rivers: Rivers, climate: any, seed: number, legend?: boolean }} Source
 */

/** @param {string} path @param {{ raster: any, drivers: any, rivers: any, cells: number, seed: number, legend?: boolean, surface?: any }} planet surface: what a history is run on, for cut-land.mjs */
export function saveSource(path, { raster, drivers, rivers, cells, seed, legend = false, surface }) {
  const { w, h, heightM, ocean, water, geology, climate } = raster;
  // Only what is read: the rest is twice as large.
  writeFileSync(path, serialize({
    format: FORMAT, cells, seed, legend, drivers,
    surface: surface && { width: surface.width, height: surface.height, heightM: surface.heightM, temperatureC: surface.temperatureC, rainfallMm: surface.rainfallMm, lake: surface.lake, ore: surface.ore, rivers: surface.rivers },
    raster: { w, h, heightM, ocean, water, geology: geology && { w: geology.w, h: geology.h, rock: geology.rock } },
    climate: { w: climate.w, h: climate.h, tAnnual: climate.tAnnual, pAnnual: climate.pAnnual, koppen: climate.koppen },
    rivers: { start: rivers.start, lat: rivers.lat, lon: rivers.lon, q: rivers.q, regime: rivers.regime },
  }));
}

/** Reads a `.source` file of grow-planet.mjs, or a planet saved by World Orogen. @param {string} path @returns {Promise<Source>} */
export async function loadSource(path) {
  const { detailSource } = await import('../../public/orogen/v2/js/finish/fine-detail.js');
  if (!/\.orogen$/i.test(path)) {
    const saved = deserialize(readFileSync(path));
    if (saved.format !== FORMAT) throw new Error(path + ' is not a source written by grow-planet.mjs');
    const { raster, drivers, climate, rivers, cells, seed } = saved;
    const detail = detailSource({ raster: { ...raster, drivers }, cells, climate: { raster: climate } }, seed);
    return { detail, rivers, climate, seed, legend: saved.legend };
  }
  const { readPlanet } = await import('../../public/orogen/v2/js/save/planet-file.js');
  const { manifest, detail: kept } = await readPlanet(await openAsBlob(path));
  if (!kept) throw new Error('This planet was saved without its detail. Open it, choose Add detail, and save it again.');
  const { moment } = kept;
  if (!moment.raster?.drivers || !moment.rivers || !moment.climate?.raster?.pAnnual) {
    throw new Error('This planet was detailed by an older World Orogen. Add detail again and save it.');
  }
  const seed = manifest.settings.seed;
  return { detail: detailSource(moment, seed), rivers: moment.rivers, climate: moment.climate.raster, seed };
}
