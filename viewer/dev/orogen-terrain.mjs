// @ts-check
import { lstatSync, renameSync } from 'node:fs';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

// The client sends an optional bounded census, four little-endian planes, the optional layers its address
// announces, then an untouched Orogen Evolution archive. Only what precedes the archive lives in RAM. No client-supplied
// filenames or archive entries ever reach the filesystem or the CLI.
const PIXELS = 1024 * 512;
const PREFIX = PIXELS * (2 + 4 + 4 + 1);
// Rivers of a planet with 160,000 land cells take under a megabyte.
const MAX_RIVER_BYTES = 16 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = PREFIX + PIXELS + MAX_RIVER_BYTES + 512 * 1024 * 1024;

/** @param {string} name */
export function planetName(name) {
  return /^world-s\d+-y\d+-c\d+-z\d+(?:-ewp)?(?:-ways)?(?:-f[0-9a-f]+)?(?:-h\d+)?(?:-g\d+)?(?:-d[0-9a-f]{8})?(?:-p\d+)?-orogen\.json\.gz$/.test(name)
    ? name.replace(/-orogen\.json\.gz$/, '.orogen')
    : null;
}

/**
 * @param {Buffer} bytes
 * @param {number} offset
 * @param {'height' | 'temperature' | 'rainfall' | 'water' | 'ore'} field
 * @param {number} min
 * @param {number} max
 */
function pgm(bytes, offset, field, min, max) {
  const header = Buffer.from('P5\n1024 512\n65535\n');
  const image = Buffer.allocUnsafe(header.length + PIXELS * 2);
  header.copy(image);
  for (let i = 0; i < PIXELS; i++) {
    const v = field === 'height' ? bytes.readInt16LE(offset + 2 * i)
      : field === 'water' || field === 'ore' ? bytes[offset + i]
      : bytes.readFloatLE(offset + 4 * i);
    if (!Number.isFinite(v) || (field === 'water' && v > 1)) {
      throw new Error(`invalid Orogen ${field} sample`);
    }
    const unit = Math.min(1, Math.max(0, (v - min) / (max - min)));
    image.writeUInt16BE(Math.round(unit * 65535), header.length + 2 * i);
  }
  return image;
}

/**
 * Reads the river lines and writes them again, so nothing but whole numbers reaches the engine.
 * @param {Buffer} bytes
 */
function riverFile(bytes) {
  const lines = JSON.parse(bytes.toString('utf8')).lines;
  if (!Array.isArray(lines) || !lines.every((line) => Array.isArray(line) && line.length >= 6 &&
      line.length % 3 === 0 && line.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535))) {
    throw new Error('invalid Orogen rivers');
  }
  return JSON.stringify({ lines });
}

/**
 * Detect wrong/truncated uploads without unpacking the archive. The bundled
 * Evolution writer puts a small deflated manifest first and a ZIP footer last.
 * Full decoding and per-entry CRC checks belong to the Orogen reader.
 * @param {import('node:fs/promises').FileHandle} file
 * @param {number} size
 */
async function checkArchive(file, size) {
  const head = Buffer.alloc(43); // local header + "manifest.json"
  const tail = Buffer.alloc(22);
  if (size < head.length + tail.length) throw new Error('missing Orogen planet');
  await file.read(head, 0, head.length, 0);
  await file.read(tail, 0, tail.length, size - tail.length);
  const length = head.readUInt32LE(18);
  if (head.readUInt32LE() !== 0x04034b50 || head.readUInt16LE(8) !== 8 ||
      head.readUInt16LE(26) !== 13 || head.readUInt16LE(28) !== 0 ||
      head.toString('ascii', 30) !== 'manifest.json' || length > 65536 ||
      tail.readUInt32LE() !== 0x06054b50 || tail.readUInt16LE(10) < 6 ||
      tail.readUInt32LE(12) + tail.readUInt32LE(16) !== size - tail.length) {
    throw new Error('invalid or incomplete Orogen planet');
  }
  const packed = Buffer.alloc(length);
  await file.read(packed, 0, length, head.length);
  const manifest = JSON.parse(inflateRawSync(packed, { maxOutputLength: 65536 }).toString('utf8'));
  if (manifest.format !== 'orogen-evolution' ||
      !Number.isSafeInteger(manifest.history?.frames) || manifest.history.frames <= 0 ||
      manifest.detail?.frame !== manifest.history.frames - 1) {
    throw new Error('expected an Orogen planet with a detailed final frame');
  }
  return manifest.settings?.seed;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {string} worldDir
 * @param {number} size
 * @param {{ ore?: boolean, rivers?: number }} [layers] the optional layers that follow the lakes,
 *   and how many bytes the rivers take
 * @param {{bytes:number, year:number, seed:number, civs:number, eastWestPeriodic:boolean}} [handoff]
 */
export async function stageTerrain(req, worldDir, size, { ore = false, rivers = 0 } = {}, handoff = undefined) {
  if (!Number.isSafeInteger(rivers) || rivers < 0 || rivers > MAX_RIVER_BYTES) throw new Error('invalid Orogen rivers');
  const planes = PREFIX + (ore ? PIXELS : 0);
  const dir = await mkdtemp(path.join(worldDir, '.terrain-'));
  const planet = path.join(dir, 'planet.orogen');
  const terrain = path.join(dir, 'terrain.json');
  const output = path.join(dir, 'history.json.gz');
  const cleanup = () => rm(dir, { recursive: true, force: true });
  try {
    const bytes = handoff?.bytes ?? 0;
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > 16 * 1024 * 1024)
      throw new Error('invalid census length');
    const packet = Buffer.allocUnsafe(bytes + planes + rivers);
    const prefix = packet.subarray(bytes);
    const prehistory = handoff && path.join(dir, 'prehistory.json');
    const archive = await open(planet, 'wx+');
    try {
      let received = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (received + chunk.length > MAX_UPLOAD_BYTES) throw new RangeError('planet exceeds 512 MiB');
        const count = Math.max(0, Math.min(packet.length - received, chunk.length));
        if (count) chunk.copy(packet, received, 0, count);
        if (count < chunk.length) await archive.writeFile(chunk.subarray(count));
        received += chunk.length;
      }
      const seed = await checkArchive(archive, received - packet.length);
      if (handoff && prehistory) {
        const data = packet.subarray(0, bytes);
        const census = JSON.parse(data.toString('utf8'));
        if (census.version !== 1 || census.year !== handoff.year || census.seed !== handoff.seed ||
            seed !== handoff.seed || census.eastWestPeriodic !== handoff.eastWestPeriodic ||
            !Array.isArray(census.communities) ||
            new Set(census.communities.map(/** @param {{culture:number}} c */ c => c.culture)).size !== handoff.civs)
          throw new Error('Stone Age census does not match planet or request');
        await writeFile(prehistory, data);
      }
    } finally {
      await archive.close();
    }

    // File names, units and byte ordering are fixed so the engine's terrain
    // digest is stable across random staging directories and native/dev runs.
    await writeFile(path.join(dir, 'height.pgm'), pgm(prefix, 0, 'height', -12000, 12000));
    await writeFile(path.join(dir, 'temperature.pgm'), pgm(prefix, 2 * PIXELS, 'temperature', -80, 60));
    await writeFile(path.join(dir, 'rainfall.pgm'), pgm(prefix, 6 * PIXELS, 'rainfall', 0, 2000));
    await writeFile(path.join(dir, 'water.pgm'), pgm(prefix, 10 * PIXELS, 'water', 0, 1));
    if (ore) await writeFile(path.join(dir, 'ore.pgm'), pgm(prefix, PREFIX, 'ore', 0, 255));
    if (rivers) await writeFile(path.join(dir, 'rivers.json'), riverFile(prefix.subarray(planes)));
    await writeFile(terrain, JSON.stringify({
      worldSize: size,
      height: { file: 'height.pgm', min: -12000, max: 12000, seaLevel: 0.5 },
      temperature: { file: 'temperature.pgm', min: -80, max: 60 },
      rainfall: { file: 'rainfall.pgm' },
      water: { file: 'water.pgm' },
      ...(ore ? { ore: { file: 'ore.pgm' } } : {}),
      ...(rivers ? { rivers: 'rivers.json' } : {}),
      eastWestPeriodic: true,
    }));
    return { dir, planet, terrain, output, cleanup, prehistory };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/**
 * Publish only after a successful CLI exit. The stage is on the same filesystem
 * as the worlds. Keep the two renames together in one turn of the event loop.
 * @param {Awaited<ReturnType<typeof stageTerrain>>} staged
 * @param {string} history
 * @param {string} planet
 * @param {boolean} replace
 */
export function publishTerrain(staged, history, planet, replace) {
  const previous = lstatSync(planet, { throwIfNoEntry: false });
  const world = lstatSync(history, { throwIfNoEntry: false });
  if (!replace && (previous || world)) throw new Error('world already exists');
  if ((previous && !previous.isFile()) || (world && !world.isFile())) {
    throw new Error('cannot overwrite a directory or link');
  }
  const backup = path.join(staged.dir, 'previous.orogen');
  if (previous) renameSync(planet, backup);
  let installed = false;
  try {
    renameSync(staged.planet, planet);
    installed = true;
    renameSync(staged.output, history);
  } catch (error) {
    if (previous) renameSync(backup, planet);
    else if (installed) renameSync(planet, staged.planet);
    throw error;
  }
}
