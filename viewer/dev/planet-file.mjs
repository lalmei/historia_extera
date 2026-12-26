// A finished planet's layers in one file: a line of JSON naming them, then their little-endian bytes.
// @ts-check
import { gunzipSync, gzipSync } from 'node:zlib';

const FORMAT = 'historia-planet/1';
const LAYERS = /** @type {const} */ ({
  heightM: Int16Array,
  temperatureC: Float32Array,
  rainfallMm: Float32Array,
  lake: Uint8Array,
  ocean: Uint8Array,
  'food.wild': Float32Array,
  'food.fish': Float32Array,
  'farming.rain': Float32Array,
  'farming.flood': Float32Array,
  'farming.herd': Float32Array,
});

/** @param {any} terrain @param {string} name */
const layer = (terrain, name) => name.split('.').reduce((at, key) => at?.[key], terrain);

/** @param {import('../src/app/evolution/terrain.ts').PlanetTerrain} terrain */
export function packPlanet(terrain) {
  const { width, height } = terrain;
  const parts = [];
  for (const [name, type] of Object.entries(LAYERS)) {
    const values = layer(terrain, name);
    if (!(values instanceof type) || values.length !== width * height) throw new Error(`planet has no ${name}`);
    parts.push(Buffer.from(values.buffer, values.byteOffset, values.byteLength));
  }
  const head = JSON.stringify({ format: FORMAT, width, height, layers: Object.keys(LAYERS) }) + '\n';
  return gzipSync(Buffer.concat([Buffer.from(head), ...parts]));
}

/** @param {Buffer} file @returns {import('../src/app/evolution/terrain.ts').PlanetTerrain} */
export function unpackPlanet(file) {
  const bytes = gunzipSync(file, { maxOutputLength: 256 * 1024 * 1024 });
  const end = bytes.indexOf(10);
  const head = JSON.parse(bytes.toString('utf8', 0, Math.max(0, end)));
  if (head.format !== FORMAT || String(head.layers) !== String(Object.keys(LAYERS))) {
    throw new Error('not a planet file this version can read');
  }
  /** @type {any} */
  const terrain = { width: head.width, height: head.height, food: {}, farming: {} };
  let at = end + 1;
  for (const [name, type] of Object.entries(LAYERS)) {
    const size = head.width * head.height * type.BYTES_PER_ELEMENT;
    if (at + size > bytes.length) throw new Error('the planet file is cut short');
    const values = new type(bytes.buffer.slice(bytes.byteOffset + at, bytes.byteOffset + at + size));
    const [group, key] = name.split('.');
    if (key) terrain[group][key] = values;
    else terrain[name] = values;
    at += size;
  }
  return terrain;
}
