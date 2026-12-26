// The climate of a planet of legend: ice at the north pole, fire at the south one, and a sea of storms beyond the last land.
// No sun shines so on a sphere. The planet's own climate is calculated first; then each latitude is moved to the warmth and
// the rain it is told to have, and what the seas, coasts, winds and mountains made of the climate stays on top of that.
// Everything after reads the result: snow, ice, rivers, soils, biomes and harvests.
// Added by Historia Extera, 2026-12-24. GPL-3.0, as the rest of World Orogen.

import { FastNoise } from '../core/fast-noise.js';

/** By latitude: °C at the level of the sea over a year, mm of rain a month, and the share of its seasons a place keeps. */
export const LEGEND = Object.freeze({
    lat: [-90, -60, -50, -44, -36, -24, -12, 0, 12, 24, 36, 48, 60, 72, 90],
    warm: [41, 40, 39, 37, 33.5, 28.5, 23, 17.5, 12.5, 7.5, 1.5, -5.5, -15, -28, -42],
    rain: [420, 380, 300, 110, 17, 20, 50, 75, 88, 86, 78, 65, 48, 40, 40],
    seasons: [0.2, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.7, 0.85, 1, 1, 1, 1, 1, 1],
    /** The wall of ice: where it begins, how far its edge wanders, how high it stands, and how far its bergs drift. */
    wall: { lat: 73, wander: 2.6, highKm: 0.28, bergs: 15 },
    /** North of this the storms of the southern sea have died down. */
    storms: -46,
});

/** A value of a table by latitude, along straight lines. @param {number[]} table @param {number} lat */
export function byLatitude(table, lat, at = LEGEND.lat) {
    let k = 1;
    while (k < at.length - 1 && at[k] < lat) k++;
    const f = Math.min(1, Math.max(0, (lat - at[k - 1]) / (at[k] - at[k - 1])));
    return table[k - 1] + (table[k] - table[k - 1]) * f;
}

/**
 * Moves a climate to the legend's, in place.
 * @param {{ w: number, h: number, size: number, lat: ArrayLike<number> }} grid @param {{ meanLandKm: Float32Array }} surface
 * @param {{ T: Float32Array, P: Float32Array }} anchors K layers of the grid each @param {number} lapse °C per km
 */
export function toLegend(grid, surface, { T, P }, lapse) {
    const { w, h, size } = grid, K = T.length / size;
    const high = (c) => (surface.meanLandKm[c] > 0 ? surface.meanLandKm[c] : 0);
    const year = new Float64Array(size), wet = new Float64Array(size), warmRow = new Float64Array(h), wetRow = new Float64Array(h);
    for (let c = 0; c < size; c++) {
        for (let k = 0; k < K; k++) { year[c] += T[k * size + c] / K; wet[c] += Math.max(0, P[k * size + c]) / K; }
        warmRow[Math.floor(c / w)] += (year[c] + lapse * high(c)) / w; wetRow[Math.floor(c / w)] += wet[c] / w;
    }
    // What a latitude has of itself, without the steps between single rows.
    const smooth = (row) => row.map((_, j) => {
        let sum = 0, all = 0;
        for (let i = -8; i <= 8; i++) if (j + i >= 0 && j + i < h) { const s = Math.exp(-i * i / 32); sum += s * row[j + i]; all += s; }
        return sum / all;
    });
    const warmOf = smooth(warmRow), wetOf = smooth(wetRow);
    for (let c = 0; c < size; c++) {
        const j = Math.floor(c / w), lat = grid.lat[j];
        // A place keeps two thirds of how it differs from its latitude.
        const own = year[c] + lapse * high(c) - warmOf[j], mean = byLatitude(LEGEND.warm, lat) + 0.66 * own - lapse * high(c), keep = byLatitude(LEGEND.seasons, lat);
        const share = Math.min(3.5, Math.max(0.15, (wet[c] + 2) / (wetOf[j] + 2))) ** 0.8, rain = byLatitude(LEGEND.rain, lat) * share;
        for (let k = 0; k < K; k++) {
            const i = k * size + c;
            T[i] = mean + keep * (T[i] - year[c]);
            P[i] = rain * (1 + keep * (wet[c] > 1 ? Math.max(0, P[i]) / wet[c] - 1 : 0));
        }
    }
}

/** Raises the wall of ice out of the northern sea, and its bergs before it. @param {{ xyz: ArrayLike<number> }} mesh @param {Float32Array} z heights in km */
export function raiseIceWall(mesh, z, seed) {
    const { lat, wander, highKm, bergs } = LEGEND.wall, edge = new FastNoise((seed * 0x51ed + 7) >>> 0), drift = new FastNoise((seed * 0x2b1d + 11) >>> 0);
    for (let c = 0; c < z.length; c++) {
        const x = mesh.xyz[3 * c], y = mesh.xyz[3 * c + 1], s = mesh.xyz[3 * c + 2], here = Math.asin(Math.max(-1, Math.min(1, s))) * 180 / Math.PI;
        if (here < lat - bergs - wander) continue;
        const in_ = here - lat + 2 * wander * edge.fbm(x * 9, y * 9, s * 9, 5, 0.55);
        if (in_ > 0) z[c] = Math.max(z[c], highKm * (0.55 + 0.45 * Math.min(1, in_ / 3)) + 0.25 * Math.min(1, in_ / 12) + 0.05 * edge.fbm(x * 40, y * 40, s * 40, 3, 0.5));
        // Bergs: many at the wall, few far from it, none on land.
        else if (z[c] < 0 && in_ > -bergs) {
            const far = -in_ / bergs, berg = drift.fbm(x * 55, y * 55, s * 55, 2, 0.5);
            if (berg > 0.36 + 0.34 * far) z[c] = 0.03 + 0.16 * (berg - 0.36);
        }
    }
}
