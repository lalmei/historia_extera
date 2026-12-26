// Grey pictures of 16 bits, in the plainest form there is: one strip for each row, nothing compressed.
// @ts-check
import { closeSync, createWriteStream, ftruncateSync, openSync, readSync, writeSync } from 'node:fs';
import { once } from 'node:events';
import { crc32, createDeflate } from 'node:zlib';

/**
 * Makes the file with its header and room for every row. Rows can then be written in any order.
 * @param {string} path
 * @param {{ width: number, height: number, west: number, north: number, degreesX: number, degreesY: number }} picture
 * @returns {number} where the first row starts
 */
export function createTiff(path, { width, height, west, north, degreesX, degreesY }) {
  const [SHORT, LONG, DOUBLE] = [3, 4, 12];
  const strips = 4 * height;
  const doubles = [[degreesX, degreesY, 0], [0, 0, 0, west, north, 0]];
  const keys = [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326]; // longitude and latitude, areas, WGS 84
  /** @type {[number, number, number, number][]} tag, type, count, value or place */
  const tags = [];
  const tagCount = 15;
  let at = 8 + 2 + 12 * tagCount + 4;
  const room = (/** @type {number} */ bytes) => { const here = at; at += bytes + (bytes & 1); return here; };
  const offsets = room(strips), counts = room(strips), scale = room(24), tie = room(48), geo = room(2 * keys.length);
  const data = Math.ceil(at / 16) * 16;
  tags.push([256, LONG, 1, width], [257, LONG, 1, height], [258, SHORT, 1, 16], [259, SHORT, 1, 1], [262, SHORT, 1, 1],
    [273, LONG, height, offsets], [274, SHORT, 1, 1], [277, SHORT, 1, 1], [278, LONG, 1, 1], [279, LONG, height, counts], [284, SHORT, 1, 1],
    [339, SHORT, 1, 1], [33550, DOUBLE, 3, scale], [33922, DOUBLE, 6, tie], [34735, SHORT, keys.length, geo]);
  if (data + 2 * width * height > 0xffffffff) throw new Error('this picture is too large for a TIFF file');
  const head = Buffer.alloc(data);
  head.write('II', 0, 'latin1'); head.writeUInt16LE(42, 2); head.writeUInt32LE(8, 4); head.writeUInt16LE(tagCount, 8);
  tags.forEach(([tag, type, count, value], i) => {
    const o = 10 + 12 * i;
    head.writeUInt16LE(tag, o); head.writeUInt16LE(type, o + 2); head.writeUInt32LE(count, o + 4);
    if (type === SHORT && count === 1) head.writeUInt16LE(value, o + 8); else head.writeUInt32LE(value, o + 8);
  });
  for (let r = 0; r < height; r++) {
    head.writeUInt32LE(data + 2 * width * r, offsets + 4 * r);
    head.writeUInt32LE(2 * width, counts + 4 * r);
  }
  doubles.forEach((list, k) => list.forEach((v, i) => head.writeDoubleLE(v, (k ? tie : scale) + 8 * i)));
  keys.forEach((v, i) => head.writeUInt16LE(v, geo + 2 * i));
  const file = openSync(path, 'w');
  writeSync(file, head, 0, data, 0);
  ftruncateSync(file, data + 2 * width * height);
  closeSync(file);
  return data;
}

/** A rectangle of a picture made by createTiff. @typedef {{ x: number, y: number, w: number, h: number }} Box */

/** @param {number} file @param {number} data @param {number} width @param {Box} box @param {Uint16Array} [into] */
export function readBox(file, data, width, { x, y, w, h }, into = new Uint16Array(w * h)) {
  for (let r = 0; r < h; r++) readSync(file, into, r * w * 2, w * 2, data + 2 * ((y + r) * width + x));
  return into;
}

/** @param {number} file @param {number} data @param {number} width @param {Box} box @param {Uint16Array} values */
export function writeBox(file, data, width, { x, y, w, h }, values) {
  for (let r = 0; r < h; r++) writeSync(file, values, r * w * 2, w * 2, data + 2 * ((y + r) * width + x));
}

/**
 * The same picture as a PNG, or one of flat colours: `rows` gives each row as bytes, big-endian.
 * @param {string} path @param {{ width: number, height: number, bits: 8 | 16, colours?: number[][] }} picture
 * @param {(y: number) => Buffer} rows
 */
export async function writePng(path, { width, height, bits, colours }, rows) {
  const out = createWriteStream(path);
  const chunk = (/** @type {string} */ type, /** @type {Buffer} */ body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length, 0); b.write(type, 4, 'latin1'); body.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length);
    out.write(b);
  };
  out.write(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = bits; head[9] = colours ? 3 : 0;
  chunk('IHDR', head);
  if (colours) chunk('PLTE', Buffer.from(colours.flat()));
  const squeeze = createDeflate({ level: 4 });
  squeeze.on('data', (part) => chunk('IDAT', part));
  const step = bits / 8;
  for (let y = 0; y < height; y++) {
    const row = rows(y), line = Buffer.alloc(1 + row.length);
    if (colours) row.copy(line, 1);
    else { line[0] = 1; for (let i = 0; i < row.length; i++) line[1 + i] = row[i] - (i < step ? 0 : row[i - step]); }
    if (!squeeze.write(line)) await once(squeeze, 'drain');
  }
  squeeze.end();
  await once(squeeze, 'end');
  chunk('IEND', Buffer.alloc(0));
  out.end();
  await once(out, 'close');
}
