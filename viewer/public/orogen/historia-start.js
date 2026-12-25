// Historia Extera · World Orogen (GPL-3.0), 2026-12-25. The land a planet's plates start from, by itself.
// The same modules, seed and settings as evolution.html give the same first moment, without the history after it.
import { setDelaunator } from './js/sphere-mesh.js';
import Delaunator from './vendor/delaunator/index.js';
import { buildSimMesh } from './v2/js/core/sim-mesh.js';
import { seedOf } from './v2/js/core/seed.js';
import { TERRAIN_SCENES } from './v2/js/tectonics/scenarios/terrain-scenes.js';
import { simulate } from './v2/js/tectonics/simulate.js';
import { synthesizeTerrain } from './v2/js/terrain/synthesize.js';
import { terrainConfig } from './v2/js/terrain/terrain-config.js';
import { terrainMesh } from './v2/js/terrain/terrain-mesh.js';

const MESH_SEED = 12345;      // as evolution-main.js
const WIDTH = 1024;

/**
 * Heights as an equirectangular map from the north-west, one byte each: 128 is the shore, and a step is 20 m.
 * @param {{seed: number, continentPercent: number, simCells: number, terrainCells: number}} settings
 */
export function startLand({ seed, continentPercent, simCells, terrainCells }) {
    setDelaunator(Delaunator);
    const number = seedOf(seed), mesh = buildSimMesh(simCells, MESH_SEED), cfg = terrainConfig();
    const scene = TERRAIN_SCENES.find(s => s.id === 'cycle');
    const world = scene.build(mesh, number, { continentalFraction: continentPercent / 100 });
    world.config.heights = cfg;
    const { frames: [first] } = simulate(world, { untilMyr: 0, drive: w => scene.drive(w) });
    const fine = terrainMesh(terrainCells);
    // Rivers are left out. They move no coast this early.
    const { heightKm } = synthesizeTerrain(first, mesh, fine, { cfg, seed: number });
    const width = WIDTH, height = WIDTH / 2, level = new Uint8Array(width * height);
    for (let row = 0; row < height; row++) {
        const lat = Math.PI * (0.5 - (row + 0.5) / height), out = Math.cos(lat), z = Math.sin(lat);
        for (let col = 0; col < width; col++) {
            const lon = 2 * Math.PI * ((col + 0.5) / width - 0.5);
            const km = heightKm[fine.index.nearest(out * Math.cos(lon), out * Math.sin(lon), z)];
            const steps = Math.max(1, Math.min(255, 128 + Math.round(km * 50)));
            // Rounding never moves the shore.
            level[row * width + col] = km > 0 ? Math.max(129, steps) : Math.min(128, steps);
        }
    }
    return { width, height, level };
}

if (typeof WorkerGlobalScope !== 'undefined') {
    self.onmessage = ({ data }) => {
        const land = startLand(data);
        self.postMessage(land, [land.level.buffer]);
    };
}
