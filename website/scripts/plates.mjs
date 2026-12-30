// The ground of a planet while its plates move, as one picture for every few million years, kept in a folder.
// The same plates as the viewer's: seed, meshes and settings are those of viewer/dev/grow-planet.mjs.
// @ts-check
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { setDelaunator } from '../../viewer/public/orogen/js/sphere-mesh.js';
import Delaunator from '../../viewer/public/orogen/vendor/delaunator/index.js';
import { buildSimMesh } from '../../viewer/public/orogen/v2/js/core/sim-mesh.js';
import { BoundaryKind } from '../../viewer/public/orogen/v2/js/tectonics/model/world.js';
import { TERRAIN_SCENES } from '../../viewer/public/orogen/v2/js/tectonics/scenarios/terrain-scenes.js';
import { simulate } from '../../viewer/public/orogen/v2/js/tectonics/simulate.js';
import { synthesizeTerrain } from '../../viewer/public/orogen/v2/js/terrain/synthesize.js';
import { terrainConfig } from '../../viewer/public/orogen/v2/js/terrain/terrain-config.js';
import { terrainMesh } from '../../viewer/public/orogen/v2/js/terrain/terrain-mesh.js';
import { MapRaster, SmoothMapRaster } from '../../viewer/public/orogen/v2/js/view/map-raster.js';
import { hillshade, tintOf } from '../../viewer/public/orogen/v2/js/view/terrain-shade.js';

const SIM_CELLS = 40000, MESH_SEED = 12345, TERRAIN_CELLS = 160000, WIDTH = 1024, PAINTERS = 3;
export const PLATE_MYR = 1200, EVERY_MYR = 4;
/** The sea of the planet at the top of the page, from make-world.mjs. */
export const DEEP = [16, 52, 104], SHELF = [54, 128, 172];
/** Where plates part, where one goes under another, and where lands meet. @type {Record<number, number[]>} */
const LINES = { [BoundaryKind.RIDGE]: [255, 138, 76], [BoundaryKind.SUBDUCTING]: [150, 214, 255], [BoundaryKind.OVERRIDING]: [150, 214, 255], [BoundaryKind.COLLISION]: [255, 226, 130], [BoundaryKind.TRANSFORM]: [214, 214, 220] };

/** @param {string} folder @param {number} i */
const fileOf = (folder, i) => path.join(folder, `${String(i).padStart(4, '0')}.webp`);

/** The pictures' files, oldest first, made if they are not there yet. @param {number} seed @param {string} folder */
export async function platePictures(seed, folder) {
  const count = PLATE_MYR / EVERY_MYR + 1;
  if (!existsSync(folder)) {
    console.log('Moving the plates, which takes some minutes the first time');
    const making = `${folder}.making`;
    rmSync(making, { recursive: true, force: true });
    mkdirSync(making, { recursive: true });
    const painters = Array.from({ length: PAINTERS }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { seed, folder: making } }));
    const done = painters.map((painter) => new Promise((finished, fail) => {
      painter.once('error', fail);
      painter.once('exit', (code) => (code ? fail(new Error(`a painter stopped with ${code}`)) : finished(undefined)));
    }));
    setDelaunator(Delaunator);
    const mesh = buildSimMesh(SIM_CELLS, MESH_SEED), scene = TERRAIN_SCENES.find(({ id }) => id === 'cycle');
    const world = scene.build(mesh, seed, { continentalFraction: 0.3 });
    world.config.heights = terrainConfig();
    let i = 0;
    simulate(world, {
      untilMyr: PLATE_MYR, snapshotEveryMyr: EVERY_MYR, keepFrames: false,
      drive: (/** @type {any} */ w) => scene.drive(w),
      onFrame: (/** @type {any} */ frame) => { painters[i % PAINTERS].postMessage({ i, frame }); i++; },
    });
    for (const painter of painters) painter.postMessage(null);
    await Promise.all(done);
    if (i !== count) throw new Error(`${i} pictures of the plates, not ${count}`);
    renameSync(making, folder);
  }
  return readdirSync(folder).sort().map((name) => path.join(folder, name));
}

function painter() {
  const { seed, folder } = workerData;
  setDelaunator(Delaunator);
  const mesh = buildSimMesh(SIM_CELLS, MESH_SEED), fine = terrainMesh(TERRAIN_CELLS), cfg = terrainConfig();
  const cells = new MapRaster(mesh, WIDTH).pixelCell, smooth = new SmoothMapRaster(fine, WIDTH), n = cells.length;
  const colours = new Uint8Array(3 * fine.numCells), rgba = new Uint8Array(4 * n), rgb = [0, 0, 0];
  let painting = Promise.resolve();
  /** @param {number} i @param {any} frame */
  const paint = async (i, frame) => {
    const { heightKm } = synthesizeTerrain(frame, mesh, fine, { cfg, seed }), shade = hillshade(fine, heightKm);
    for (let c = 0; c < fine.numCells; c++) {
      const h = heightKm[c], light = h < 0 ? 0.8 + 0.2 * shade[c] : 0.35 + 0.65 * shade[c];
      if (h < 0) for (let k = 0; k < 3; k++) rgb[k] = DEEP[k] + (SHELF[k] - DEEP[k]) * Math.exp(h / 0.9);
      else tintOf(h, rgb);
      for (let k = 0; k < 3; k++) colours[3 * c + k] = Math.min(255, rgb[k] * light);
    }
    smooth.paint(colours, rgba);
    for (let at = 0; at < n; at++) {
      const here = cells[at], beside = [cells[at % WIDTH === WIDTH - 1 ? at + 1 - WIDTH : at + 1], cells[Math.min(n - 1, at + WIDTH)]];
      const other = beside.find((cell) => frame.owner[cell] !== frame.owner[here]);
      const line = other !== undefined && LINES[frame.boundary[here] || frame.boundary[other]];
      if (line) for (let k = 0; k < 3; k++) rgba[4 * at + k] += (line[k] - rgba[4 * at + k]) * 0.8;
    }
    await sharp(rgba, { raw: { width: WIDTH, height: n / WIDTH, channels: 4 } }).removeAlpha().webp({ quality: 90 }).toFile(fileOf(folder, i));
  };
  parentPort?.on('message', (told) => {
    painting = told ? painting.then(() => paint(told.i, told.frame)) : painting.then(() => { parentPort?.close(); });
  });
}
if (!isMainThread && workerData?.folder) painter();
