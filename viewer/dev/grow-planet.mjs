// Grows a World Orogen planet outside the browser and saves the layers the first eras are run on.
// Usage: node dev/grow-planet.mjs <seed> <out.planet> [--scene cycle] [--lands my-lands.json] [--sim 40000] [--terrain 160000] [--length 1200] [--mesh 12345] [--source <out.source>]
// --source also keeps what a land for a history is cut from (cut-land.mjs) and a map for a game is drawn from (export-game.mjs), 120 MB with
// 2.5 million cells of terrain. With 10 million its valleys are twice as fine, but 5 GB of free memory was not enough.
// --scene lands puts continents where a table says, an example or your own with --lands. --legend gives the planet a north of ice and a south of fire:
// docs/dev/design-legend-planets.md.
// The page grows every planet on mesh 12345, so the same seed and settings give the same planet here and there.
// @ts-check
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { saveSource } from './game/source.mjs';
import { packPlanet } from './planet-file.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    scene: { type: 'string' },
    lands: { type: 'string' },
    sim: { type: 'string', default: '40000' },
    terrain: { type: 'string', default: '160000' },
    length: { type: 'string' },
    // MESH_SEED in public/orogen/v2/js/evolution/evolution-main.js.
    mesh: { type: 'string', default: '12345' },
    source: { type: 'string' },
    legend: { type: 'boolean', default: false },
  },
});
const [seedText, out] = positionals;
const seed = Number(seedText);
if (!Number.isSafeInteger(seed) || !out) {
  console.error('usage: node dev/grow-planet.mjs <seed> <out.planet>');
  process.exit(2);
}

/** @param {string} path @returns {Promise<any>} */
const orogen = (path) => import(new URL('../public/orogen/' + path, import.meta.url).href);
const { setDelaunator } = await orogen('js/sphere-mesh.js');
setDelaunator((await orogen('vendor/delaunator/index.js')).default);
const { buildSimMesh } = await orogen('v2/js/core/sim-mesh.js');
const { simulate } = await orogen('v2/js/tectonics/simulate.js');
const { historyEnding } = await orogen('v2/js/tectonics/ending.js');
const { TERRAIN_SCENES } = await orogen('v2/js/tectonics/scenarios/terrain-scenes.js');
const { terrainConfig } = await orogen('v2/js/terrain/terrain-config.js');
const { TerrainPool } = await orogen('v2/js/terrain/terrain-pool.js');
const { finishPlanet, finishRaster } = await orogen('v2/js/finish/finish.js');
const { surfaceOf } = await orogen('historia.js');

const scene = TERRAIN_SCENES.find((/** @type {{ id: string }} */ s) => s.id === (values.scene ?? (values.lands ? 'lands' : 'cycle')));
if (!scene) {
  console.error('unknown scene, use one of: ' + TERRAIN_SCENES.map((/** @type {{ id: string }} */ s) => s.id).join(', '));
  process.exit(2);
}
if (values.lands && scene.id !== 'lands') {
  console.error('--lands is for the scene lands');
  process.exit(2);
}
const lands = values.lands ? JSON.parse(readFileSync(values.lands, 'utf8')) : null;
const started = performance.now();
const say = (/** @type {string} */ what) =>
  console.error(`${what} · ${Math.round((performance.now() - started) / 1000)} s`);

const mesh = buildSimMesh(Number(values.sim), Number(values.mesh));
const world = scene.build(mesh, seed, { continentalFraction: 0.3, lands });
world.config.heights = terrainConfig({});
const { untilMyr, stopAt } = historyEnding(Number(values.length ?? scene.maxMyr ?? 1200), 'none', world.config);
/** @type {any} */
let frame;
simulate(world, {
  untilMyr,
  stopAt,
  drive: (/** @type {any} */ w) => scene.drive(w),
  snapshotEveryMyr: 10,
  onFrame: (/** @type {any} */ f) => { frame = f; },
  keepFrames: false,
});
say('continents moved');
const pool = await TerrainPool.create(mesh, 2);
const fin = await finishPlanet({
  frame, simMesh: mesh, seed, cells: Number(values.terrain), pool, closePool: true, driversWidth: values.source ? 2048 : 1024,
  climateOptions: values.legend ? { legend: true } : {},
});
say('land shaped');
const raster = finishRaster(
  fin.mesh, fin.z, fin.ocean, 2048, () => {}, fin.lake, fin.lakeLevel, fin.climate.cell, fin.geology, fin.farming,
);
const climate = { ...fin.climate, raster: raster.climate };
const surface = surfaceOf({ raster, climate, rivers: fin.rivers });
writeFileSync(out, packPlanet(surface));
say('saved ' + out);
if (values.source) {
  const wide = finishRaster(
    fin.mesh, fin.z, fin.ocean, Number(values.terrain) >= 5e6 ? 8192 : 4096, () => {}, fin.lake, fin.lakeLevel, fin.climate.cell, fin.geology, fin.farming,
  );
  saveSource(values.source, { raster: wide, drivers: fin.drivers, rivers: fin.rivers, cells: Number(values.terrain), seed, legend: values.legend, surface });
  say('saved ' + values.source);
}
process.exit(0);
