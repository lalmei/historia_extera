// Continents placed on purpose, for a planet of legend: how many, where, how large and how far north and south is told, not
// found by a history of 1,200 Myr. Each lies on a plate of its own with an ocean around it. A short history then raises a
// range along its trench and gives its coasts their isles; the older ranges inland are laid here, along wandering lines.
// Added by Historia Extera, 2026-12-24. GPL-3.0, as the rest of World Orogen.

import { SimplexNoise } from '../../../../js/simplex-noise.js';
import { makeRng } from '../../../../js/rng.js';
import { onlyMechanisms } from '../config.js';
import { CrustType, OrogenyType } from '../model/crust.js';
import { TectonicWorld } from '../model/world.js';
import { latLonToXyz } from '../step/kinematics.js';
import { spreadBelt } from '../step/orogeny.js';
import { updatePlateMotion } from '../step/torque-balance.js';
import { addApronAndTrench, fillBackground, sceneCanvas, sceneTerrane } from './scene-kit.js';

const RAD = Math.PI / 180, KM_PER_DEGREE = 111.2;
/** A cell of land that belongs to an isle, while a land is drawn. */
const ISLE = 2;

/**
 * lon: the middle; north, south: its ends in degrees; halfKm: about half its width; ranges: old ranges inland; trench: the
 * stretch of coast an ocean goes down under, as azimuths (0 east, 90 north, 180 west). seed: always this land, whatever the
 * seed of the planet; drawnAt: the longitude it was first drawn at, so that it keeps its outline wherever it lies. Its outline is a winding column, or drawn from parts that run into each other: latitude, km east of the
 * middle, half its height in degrees, half its width in km. isles: the oval in which isles rise, and how many (0 to 1).
 * @typedef {[number, number, number, number]} Part
 * @typedef {{ name: string, lon: number, north: number, south: number, halfKm: number, ranges: number, trench: [number, number], seed?: number, drawnAt?: number, parts?: Part[], isles?: { within: Part, share: number } }} PlacedLand
 */

/** An example, used unless a planet brings its own: three lands in a row with a wide ocean on either side. @type {PlacedLand[]} */
export const THREE_LANDS = [
    // Tall, with gulfs and a drawn-in middle.
    { name: 'West', lon: -100, north: 54, south: -32, halfKm: 2700, ranges: 4, trench: [140, 230] },
    // Broad, longer from west to east.
    { name: 'Centre', lon: 5, north: 40, south: -24, halfKm: 2500, ranges: 3, trench: [290, 390],
        parts: [[14, -700, 15, 2100], [-2, 800, 14, 1900]] },
    // Two lands of a middling size in a sea of isles.
    { name: 'East', lon: 118, north: 34, south: -26, halfKm: 1300, ranges: 2, trench: [100, 190],
        parts: [[14, 400, 9, 1200], [-9, -700, 8, 900]], isles: { within: [2, 0, 34, 3000], share: 0.55 } },
];

/** @param {{ lands?: PlacedLand[] | null }} start `lands`: a planet's own table in place of the example */
export function buildPlacedLands(simMesh, seed, start = {}) {
    const lands = start.lands ?? THREE_LANDS;
    const world = new TectonicWorld(simMesh, seed), { config } = world, canvas = sceneCanvas(simMesh, config);
    Object.assign(config, onlyMechanisms('wings', 'arcs', 'flatSlabs', 'marginIsles', 'marginErosion', 'arcMaturation', 'arcRecycling'));
    const placed = lands.map((land, k) => {
        const own = land.seed ?? seed, rng = makeRng(own * 131 + k * 7919 + 5), noise = new SimplexNoise((own * 17 + k * 101 + 3) >>> 0);
        const plate = world.addPlate(land.name), isLand = land.parts ? drawn(simMesh, land, noise, rng) : column(simMesh, land, noise, rng);
        const terrane = sceneTerrane(canvas);
        for (let c = 0; c < simMesh.numCells; c++) {
            if (!isLand[c]) continue;
            const [x, y, z] = noisePlace(simMesh, c, land);
            const old = noise.fbm(x * 2.4 + 40, y * 2.4, z * 2.4, 3) > 0.12;
            plate.crust.create(c, old ? CrustType.CRATON : CrustType.CONTINENT, -canvas.landAgeMyr, terrane);
            canvas.taken[c] = 1;
        }
        // A small piece of land lies under the sea unless a range holds it up.
        const isles = [];
        for (let c = 0; c < simMesh.numCells; c++) if (isLand[c] === ISLE) { isles.push(c); isLand[c] = 1; }
        if (isles.length) spreadBelt(plate, simMesh, isles, { type: OrogenyType.URAL, time: -30, widthKm: 160, workKm: 420 }, config);
        for (let r = 0; r < land.ranges; r++) range(simMesh, land, plate, isLand, noise, rng, r, config);
        return { land, plate, isLand, centre: latLonToXyz((land.north + land.south) / 2, land.lon) };
    });
    for (const { land, plate, isLand, centre } of placed) addApronAndTrench(canvas, plate, { centre, isLand }, [land.trench], config);
    fillBackground(canvas, world, config);
    return Object.assign(world, { placedLands: placed.map(({ land }) => land) });
}

/** East of the middle and north of the equator, in km. */
function placeOf(mesh, c, lon) {
    const x = mesh.xyz[3 * c], y = mesh.xyz[3 * c + 1], z = mesh.xyz[3 * c + 2], lat = Math.asin(Math.max(-1, Math.min(1, z))) / RAD;
    return [((Math.atan2(y, x) / RAD - lon + 540) % 360 - 180) * KM_PER_DEGREE * Math.cos(lat * RAD), lat];
}

/** Where the noise is read for a cell: the cell turned back to the longitude the land was first drawn at. */
function noisePlace(mesh, c, { lon, drawnAt = lon }) {
    const x = mesh.xyz[3 * c], y = mesh.xyz[3 * c + 1], turn = (drawnAt - lon) * RAD, cos = Math.cos(turn), sin = Math.sin(turn);
    return [x * cos - y * sin, x * sin + y * cos, mesh.xyz[3 * c + 2]];
}

/** One land: a winding middle line, wide here and narrow there, gulfs and headlands from noise. */
function column(mesh, land, noise, rng) {
    const { lon, north, south, halfKm } = land, { numCells } = mesh, wind = [rng() * 6.28, 2.2 + 1.8 * rng(), 0.2 + 0.2 * rng()], waist = [rng() * 6.28, 4 + 3 * rng()];
    const isLand = new Uint8Array(numCells);
    for (let c = 0; c < numCells; c++) {
        const [east, lat] = placeOf(mesh, c, lon);
        if (lat > north + 8 || lat < south - 8 || Math.abs(east) > 2.2 * halfKm) continue;
        const t = (north - lat) / (north - south), [x, y, z] = noisePlace(mesh, c, land);
        const middle = halfKm * wind[2] * Math.sin(wind[0] + wind[1] * t);
        // Drawn in at a waist or two. The ends are broad: a land that tapers looks like an egg.
        const wide = halfKm * (0.86 + 0.06 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) + 0.2 * Math.sin(waist[0] + waist[1] * t));
        const ends = Math.max(0, 0.1 - t, t - 0.9) / 0.1;
        // Great gulfs and headlands, then bays, then the teeth of the coast.
        const rough = 0.6 * noise.fbm(x * 3.1, y * 3.1, z * 3.1, 3) + 0.55 * noise.fbm(x * 7 + 9, y * 7, z * 7, 4) + 0.25 * noise.fbm(x * 22, y * 22 + 5, z * 22, 3);
        const side = Math.abs(east - middle) / wide;
        if ((side ** 4 + (0.9 * ends) ** 4) ** 0.25 + rough < 1) isLand[c] = 1;
    }
    return withoutNeighbours(mesh, isLand);
}

/** One land from its parts, bent as a whole, with headlands, bays and the teeth of the coast from noise. */
function drawn(mesh, { lon, north, south, parts, isles }, noise, rng) {
    const { numCells, xyz } = mesh, isLand = new Uint8Array(numCells);
    // No two planets have quite the same outlines.
    const own = parts.map((part) => [part[0] + 5 * (rng() - 0.5), part[1] + 600 * (rng() - 0.5), part[2] * (0.88 + 0.24 * rng()), part[3] * (0.88 + 0.24 * rng())]);
    const far = ([lat0, east0, high, wide], lat, east) => Math.hypot((lat - lat0) / high, (east - east0) / wide);
    for (let c = 0; c < numCells; c++) {
        const [east0, lat0] = placeOf(mesh, c, lon);
        if (lat0 > north + 8 || lat0 < south - 8 || Math.abs(east0) > 4500) continue;
        const x = xyz[3 * c], y = xyz[3 * c + 1], z = xyz[3 * c + 2];
        const east = east0 + 1300 * noise.fbm(x * 2.2 + 30, y * 2.2, z * 2.2, 3), lat = lat0 + 9 * noise.fbm(x * 2.2, y * 2.2 + 30, z * 2.2, 3);
        let near = 0;
        for (const part of own) near += Math.exp(-5 * far(part, lat, east));
        const rough = 0.42 * noise.fbm(x * 3.1, y * 3.1, z * 3.1, 3) + 0.5 * noise.fbm(x * 7 + 9, y * 7, z * 7, 4) + 0.18 * noise.fbm(x * 22, y * 22 + 5, z * 22, 3);
        if (-Math.log(near + 1e-9) / 5 + rough < 1) isLand[c] = 1;
        else if (isles) {
            // Isles of all sizes, in strings along the bends of one noise, thinner towards the edge of their sea.
            const edge = far(isles.within, lat, east), string = Math.max(0, 1 - 5 * Math.abs(noise.fbm(x * 3.6 + 50, y * 3.6, z * 3.6, 2)));
            const isle = noise.fbm(x * 9, y * 9 + 60, z * 9, 2) + 0.35 * noise.fbm(x * 24, y * 24 + 80, z * 24, 2);
            if (edge < 1 && isle + 0.22 * string > 0.62 - 0.5 * isles.share + 0.42 * edge ** 2) isLand[c] = ISLE;
        }
    }
    return isles ? isLand : withoutNeighbours(mesh, isLand);
}

/** One land, and no more than a few isles about it: the largest piece, and pieces too small to be another land. */
function withoutNeighbours(mesh, isLand) {
    const { numCells } = mesh;
    const piece = new Int32Array(numCells), sizes = [0];
    for (let c = 0; c < numCells; c++) {
        if (!isLand[c] || piece[c]) continue;
        const id = sizes.length, queue = [c];
        piece[c] = id;
        for (let head = 0; head < queue.length; head++) for (let k = mesh.adjOffset[queue[head]]; k < mesh.adjOffset[queue[head] + 1]; k++) {
            const q = mesh.adjList[k];
            if (isLand[q] && !piece[q]) { piece[q] = id; queue.push(q); }
        }
        sizes.push(queue.length);
    }
    const main = sizes.indexOf(Math.max(...sizes)), isle = numCells / 1500;
    for (let c = 0; c < numCells; c++) if (isLand[c] && piece[c] !== main && sizes[piece[c]] > isle) isLand[c] = 0;
    return isLand;
}

/** An old range inland along a wandering line. Its share of the land is told by its number, so ranges do not bunch. */
function range(mesh, { lon, drawnAt = lon, north, south, halfKm, ranges }, plate, isLand, noise, rng, number, config) {
    const lat0 = north + (south - north) * (0.12 + 0.76 * (number + rng()) / ranges), east0 = (rng() - 0.5) * 0.9 * halfKm;
    const way = rng() * Math.PI, kx = Math.cos(way), ky = Math.sin(way), long = halfKm * (0.45 + 0.6 * rng()), half = Math.max(60, 0.7 * mesh.edgeKm);
    const cells = [];
    for (let c = 0; c < mesh.numCells; c++) {
        if (!isLand[c]) continue;
        const [east, lat] = placeOf(mesh, c, lon), x = east - east0, y = (lat - lat0) * KM_PER_DEGREE, along = x * kx + y * ky, across = y * kx - x * ky;
        if (Math.abs(along) < long && Math.abs(across - 600 * noise.fbm(along / 1500 + 7 * number, 3.7, drawnAt, 3) - 180 * Math.sin(along / 700 + number)) < half) cells.push(c);
    }
    if (!cells.length) return;
    spreadBelt(plate, mesh, cells, { type: rng() < 0.55 ? OrogenyType.HIMALAYAN : OrogenyType.URAL, time: -(15 + 130 * rng()),
        widthKm: 260 + 280 * rng(), workKm: 350 + 500 * rng() }, config);
}

export const PLACED_SCENE = {
    id: 'lands', label: 'Three lands placed on purpose', maxMyr: 40, view: [10, 0], drive: updatePlateMotion,
    about: 'Three continents in a row, the largest in the west, each reaching from the north to the south of the planet. A short history shapes their coasts and ranges.',
    build: buildPlacedLands,
};
