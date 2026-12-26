// Historia Extera, 2026-12-25. The relief a chronicle carries has cells some forty kilometres wide, and thirteen kinds of
// country. This draws the ground of any window of that planet, at any size: a coast that wanders within its own cells,
// ranges with crests and side valleys, hills, valleys along the rivers, dunes, and the twenty countries of the game maps.
// Every feature comes from one noise on the globe and shows once a pixel is small enough for it, so that a far view and a
// near one agree, and the same relief always gives the same ground. It is drawing, and the chronicle knows nothing of it.

import { factsOf, skinOf } from './historia-satellite.js';

const RADIUS = 6371;
const hash = (x, y, z, s) => {
    let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ s;
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
    h = Math.imul(h ^ h >>> 12, 0x297a2d39);
    return h ^ h >>> 15;
};

// The slope a corner of the lattice gives the noise, by ten of its hash's bits a direction.
const slope = (h, x, y, z) => ((h & 1023) - 511.5) * x + ((h >>> 10 & 1023) - 511.5) * y + ((h >>> 20 & 1023) - 511.5) * z;

/** Smooth noise in space, about -1 to 1, with features about one unit wide. Turned, so that no grain follows the parallels. */
export function noise(X, Y, Z, seed) {
    const x = 0.36 * X + 0.48 * Y - 0.8 * Z, y = -0.8 * X + 0.6 * Y, z = 0.48 * X + 0.64 * Y + 0.6 * Z;
    const s = Math.imul(seed, 0x9e3779b1), i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const a = x - i, b = y - j, c = z - k;
    const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
    const n0 = slope(hash(i, j, k, s), a, b, c), n1 = slope(hash(i + 1, j, k, s), a - 1, b, c);
    const n2 = slope(hash(i, j + 1, k, s), a, b - 1, c), n3 = slope(hash(i + 1, j + 1, k, s), a - 1, b - 1, c);
    const n4 = slope(hash(i, j, k + 1, s), a, b, c - 1), n5 = slope(hash(i + 1, j, k + 1, s), a - 1, b, c - 1);
    const n6 = slope(hash(i, j + 1, k + 1, s), a, b - 1, c - 1), n7 = slope(hash(i + 1, j + 1, k + 1, s), a - 1, b - 1, c - 1);
    const y0 = n0 + (n1 - n0) * u, y1 = n2 + (n3 - n2) * u, y2 = n4 + (n5 - n4) * u, y3 = n6 + (n7 - n6) * u;
    const z0 = y0 + (y1 - y0) * v, z1 = y2 + (y3 - y2) * v;
    return (z0 + (z1 - z0) * w) / 330;
}

/** The weights of a cubic B-spline over four samples: no overshoot, and no creases for the light to find. */
function spline(t, out) {
    const u = 1 - t, t2 = t * t, t3 = t2 * t;
    out[0] = u * u * u / 6;
    out[1] = (3 * t3 - 6 * t2 + 4) / 6;
    out[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
    out[3] = t3 / 6;
}

/** The highest less the lowest land within one cell of each cell, in metres: what its ridges may add. */
function roughness({ w, h, heightM, ocean }) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (ocean[y * w + x]) continue;
        let low = Infinity, high = -Infinity;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const i = Math.min(h - 1, Math.max(0, y + dy)) * w + (x + dx + w) % w;
            const metres = ocean[i] ? 0 : Math.max(0, heightM[i]);
            if (metres < low) low = metres;
            if (metres > high) high = metres;
        }
        out[y * w + x] = high - low;
    }
    return out;
}

/** The countries of the game maps (dev/game/climate.mjs), by their place in COUNTRIES (src/app/countries.ts). */
const [TEMPERATE_FOREST, BOREAL_FOREST, GRASSLAND, TUNDRA, CONIFER_FOREST, DESERT, SHRUBLAND, SAVANNA, SCRUB, REDWOODS,
    TEMPERATE_RAINFOREST, SALT_FLATS, MONSOON_FOREST, COLD_STEPPE, RAINFOREST, MARSH, BADLANDS, ALPINE, GLACIER, POLAR_DESERT] =
    Array.from({ length: 20 }, (_, i) => i + 1);

/** The usual warmth, in degrees, and rain, from 0 to 1, of each biome of the engine, in the order of BIOME_ORDER. */
const USUAL = [[10, 0.5], [10, 0.5], [-14, 0.3], [-6, 0.3], [2, 0.5], [12, 0.72], [13, 0.48], [8, 0.28], [22, 0.1], [24, 0.34],
    [25, 0.75], [14, 0.92], [0, 0.45]];

/**
 * A chronicle says which biome a place has and not its climate. A place among forests is wetter than one beside a desert,
 * so the climate of a place is the mean of what is usual around it.
 */
function climateOf({ w, h, kind }) {
    let warm = Float32Array.from(kind, k => USUAL[k][0]), rain = Float32Array.from(kind, k => USUAL[k][1]);
    const blur = (from, reach) => {
        const across = new Float32Array(w * h), out = new Float32Array(w * h), size = 2 * reach + 1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let sum = 0;
            for (let d = -reach; d <= reach; d++) sum += from[y * w + (x + d + w) % w];
            across[y * w + x] = sum / size;
        }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let sum = 0;
            for (let d = -reach; d <= reach; d++) sum += across[Math.max(0, Math.min(h - 1, y + d)) * w + x];
            out[y * w + x] = sum / size;
        }
        return out;
    };
    for (let pass = 0; pass < 2; pass++) { warm = blur(warm, 3); rain = blur(rain, 3); }
    return { warm, rain };
}

/** One of the twenty countries for a biome of the engine, by the climate and the ground. `whim` is noise from -1 to 1. */
function countryOf(biome, warm, rain, metres, range, whim) {
    switch (biome) {
        case 2: return rain < 0.24 + 0.03 * whim ? POLAR_DESERT : GLACIER;
        case 3: return metres > 1500 ? ALPINE : TUNDRA;
        case 4: return warm > 4 + 2 * whim ? CONIFER_FOREST : BOREAL_FOREST;
        case 5: return warm > 17 + 2 * whim ? MONSOON_FOREST : rain > 0.78 + 0.05 * whim ? TEMPERATE_RAINFOREST
            : warm > 11 && warm < 15 && whim > 0.8 ? REDWOODS : warm < 7 + 2 * whim ? CONIFER_FOREST : TEMPERATE_FOREST;
        case 6: return warm > 16 + 2 * whim ? SCRUB : GRASSLAND;
        case 7: return range > 900 && warm > 9 && whim > 0 ? BADLANDS : warm > 13 + 2 * whim ? SHRUBLAND : COLD_STEPPE;
        case 8: return range > 750 + 350 * whim ? BADLANDS : range < 90 && whim > 0.72 ? SALT_FLATS : DESERT;
        case 9: return rain < 0.27 + 0.03 * whim ? SHRUBLAND : SAVANNA;
        case 10: return rain < 0.6 + 0.05 * whim ? MONSOON_FOREST : RAINFOREST;
        case 11: return MARSH;
        case 12: return warm < -3 + 2 * whim ? GLACIER : ALPINE;
        default: return GRASSLAND;
    }
}
const DRY = new Set([DESERT, SHRUBLAND, COLD_STEPPE, BADLANDS, SALT_FLATS]);

/** How far each place of a coarse grid is from the nearest river, in kilometres, how large that river is, and which stretch. */
const FAR = 90, GRID = 2048;
export function riverGrid(rivers) {
    const far = new Float32Array(GRID * GRID / 2).fill(FAR), size = new Float32Array(far.length), which = new Int32Array(far.length), px = 2 * Math.PI * RADIUS / GRID;
    for (let i = 0; i < rivers.length; i += 5) {
        const y1 = rivers[i + 1] * GRID / 2, y2 = rivers[i + 3] * GRID / 2, large = rivers[i + 4];
        const narrow = Math.max(0.15, Math.sin(Math.PI * (y1 + y2) / GRID)), x1 = rivers[i] * GRID, x2 = rivers[i + 2] * GRID;
        if (Math.abs(x2 - x1) > GRID / 2) continue;
        const up = FAR / px, wide = Math.min(GRID / 4, up / narrow), dx = (x2 - x1) * narrow, dy = y2 - y1, long = dx * dx + dy * dy;
        for (let y = Math.max(0, Math.floor(Math.min(y1, y2) - up)); y <= Math.min(GRID / 2 - 1, Math.max(y1, y2) + up); y++) {
            for (let x = Math.floor(Math.min(x1, x2) - wide); x <= Math.max(x1, x2) + wide; x++) {
                const ax = (x + 0.5 - x1) * narrow, ay = y + 0.5 - y1, t = long ? Math.max(0, Math.min(1, (ax * dx + ay * dy) / long)) : 0;
                const km = Math.hypot(ax - t * dx, ay - t * dy) * px, at = y * GRID + (x + GRID) % GRID;
                if (km < far[at]) { far[at] = km; size[at] = large; which[at] = i / 5; }
            }
        }
    }
    // Where the nearest river changes, its size must not jump, or the side of its valley would be a cliff.
    let wide = size;
    for (let pass = 0; pass < 3; pass++) {
        const next = wide.slice();
        for (let y = 1; y < GRID / 2 - 1; y++) for (let x = 0; x < GRID; x++) {
            const at = y * GRID + x;
            if (far[at] === FAR) continue;
            let sum = 0, count = 0;
            for (let dy = -GRID; dy <= GRID; dy += GRID) for (let dx = -1; dx <= 1; dx++) {
                const near = y * GRID + (x + dx + GRID) % GRID + dy;
                if (far[near] < FAR) { sum += wide[near]; count++; }
            }
            next[at] = sum / count;
        }
        wide = next;
    }
    return { far, size, wide, which, width: GRID, pixelKm: px };
}

const ease = (from, to, x) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };

/**
 * @param relief { w, h, heightM, ocean, water } of the whole world. It may be square, as an older chronicle's is: its columns
 *     are then twice as wide as its rows are tall. With `cover` { w, h, kind }, a biome of BIOME_ORDER for each place, water
 *     already given to the land beside it, and `rivers`, five numbers a stretch: both ends as fractions, and its size to 1.
 * @returns a function that draws a window: `W` the width of the planet it is part of, then its first column and row and its
 *     size. Heights are in kilometres. `kind` is 0 on water. With `skin`, the window has its colours from space too.
 */
export function groundOf(relief, seed = 7) {
    const { w, h, heightM, ocean, water, cover, rivers } = relief;
    const rough = roughness(relief), cells = h / Math.PI, climate = climateOf(cover), river = riverGrid(rivers ?? []);
    const wrap = x => (x % w + w) % w, clamp = y => Math.max(0, Math.min(h - 1, y)) * w;
    // A cell is open when nothing within reach of its samples is land.
    const open = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        let sea = 1;
        for (let dy = -1; dy <= 2 && sea; dy++) for (let dx = -1; dx <= 2; dx++)
            if (!ocean[clamp(j + dy) + wrap(i + dx)]) { sea = 0; break; }
        open[j * w + i] = sea;
    }
    const wx = new Float32Array(4), wy = new Float32Array(4), cx = [0, 0, 0, 0], cy = [0, 0, 0, 0];
    const votes = new Float32Array(4), ballots = [0, 0, 0, 0], sky = [0, 0], bank = [0, 0, 0];

    return ({ W, x0, y0, w: wide, h: tall, skin = false }) => {
        const H = W / 2, count = wide * tall, pixelKm = 2 * Math.PI * RADIUS / W;
        /** @type {{ h: Float32Array, sea: Uint8Array, wat: Uint8Array, kind: Uint8Array, skin?: Uint8ClampedArray }} */
        const out = { h: new Float32Array(count), sea: new Uint8Array(count), wat: new Uint8Array(count), kind: new Uint8Array(count) };
        const facts = skin ? factsOf(count) : null;
        /** Whether waves this long can be seen, from 0 to 1. */
        const seen = km => ease(1.8, 3.6, km / pixelKm);
        // Every noise below is a list of [waves to a kilometre or cell, height], cut where the pixels end.
        const octaves = (km, height, longer, lower) => {
            const list = [];
            for (let share = 1; seen(km) > 0 && list.length < 12; km /= longer, share *= lower) list.push([1 / km, height * share * seen(km)]);
            return list;
        };
        const cellKm = Math.PI * RADIUS / h;
        const drifts = octaves(cellKm / 0.8, 0.42, 2.3, 0.58), bends = octaves(260, 0.55, 2.3, 0.62), edges = octaves(cellKm / 6.3, 0.12, 2.2, 0.6);
        const ranges = octaves(190, 0.5, 2.07, 0.55), hills = octaves(95, 1, 2.1, 0.52), swells = octaves(420, 0.16, 2.2, 0.55);
        const whims = octaves(210, 1.5, 2.2, 0.55);
        const crests = [[44, 170, 80], [13, 45, 81], [3.6, 12, 82]].map(([km, high, s]) => [km, high * seen(km), s]).filter(([, high]) => high > 0);
        const sum = (list, X, Y, Z, s) => {
            let total = 0;
            for (let q = 0; q < list.length; q++) { const [f, high] = list[q]; total += high * noise(X * f, Y * f, Z * f, s + q); }
            return total;
        };
        /** Crests where the noise turns, and spurs only on what already stands high. About -0.4 to 0.6. */
        const ridged = (X, Y, Z) => {
            let total = 0, above = 1;
            for (let q = 0; q < ranges.length; q++) {
                const [f, high] = ranges[q];
                let crest = 1 - Math.min(1, 1.7 * Math.abs(noise(X * f, Y * f, Z * f, seed + 30 + q)));
                crest *= crest;
                total += high * above * (crest - 0.38);
                above = Math.min(1, 0.25 + 1.4 * crest);
            }
            return total;
        };

        const columns = new Int32Array(4 * wide), shares = new Float32Array(4 * wide), samples = new Int32Array(wide);
        const cos = new Float64Array(wide), sin = new Float64Array(wide), depths = new Float32Array(w);
        for (let i = 0; i < wide; i++) {
            const u = (x0 + i + 0.5) / W * w - 0.5, cell = Math.floor(u), longitude = (x0 + i + 0.5) / W * 2 * Math.PI;
            spline(u - cell, wx);
            for (let q = 0; q < 4; q++) { columns[4 * i + q] = wrap(cell - 1 + q); shares[4 * i + q] = wx[q]; }
            samples[i] = wrap(cell);
            cos[i] = Math.cos(longitude);
            sin[i] = Math.sin(longitude);
        }

        for (let r = 0; r < tall; r++) {
            const y = Math.max(0, Math.min(H - 1, y0 + r)), v0 = (y + 0.5) / H * h - 0.5, row = Math.floor(v0), beneath = clamp(row);
            const latitude = (0.5 - (y + 0.5) / H) * Math.PI, ring = Math.cos(latitude) * RADIUS, Z = Math.sin(latitude) * RADIUS;
            spline(v0 - row, wy);
            for (let q = 0; q < 4; q++) cy[q] = clamp(row - 1 + q);
            for (let i = 0; i < w; i++)
                depths[i] = wy[0] * heightM[cy[0] + i] + wy[1] * heightM[cy[1] + i] + wy[2] * heightM[cy[2] + i] + wy[3] * heightM[cy[3] + i];
            for (let i = 0; i < wide; i++) {
                const at = r * wide + i, X = cos[i] * ring, Y = sin[i] * ring;
                // Out at sea nothing wanders. Above the first row's middle there is no cell to ask, and the slower way does.
                if (row >= 0 && open[beneath + samples[i]]) {
                    const c = 4 * i, metres = shares[c] * depths[columns[c]] + shares[c + 1] * depths[columns[c + 1]]
                        + shares[c + 2] * depths[columns[c + 2]] + shares[c + 3] * depths[columns[c + 3]];
                    out.sea[at] = 1;
                    out.h[at] = Math.min(-1, metres * (1 + sum(swells, X, Y, Z, seed + 90))) / 1000;
                    if (skin) facts.warm[at] = warmthAt(i, r);
                    continue;
                }
                const u = (x0 + i + 0.5) / W * w - 0.5 + sum(drifts, X, Y, Z, seed) * w / (2 * h), v = v0 + sum(drifts, X, Y, Z, seed + 10);
                const left = Math.floor(u), top = Math.floor(v), fx = u - left, fy = v - top;
                spline(fx, wx);
                spline(fy, wy);
                for (let q = 0; q < 4; q++) { cx[q] = wrap(left - 1 + q); cy[q] = clamp(top - 1 + q); }
                let base = 0;
                for (let q = 0; q < 4; q++) base += wy[q] * (wx[0] * heightM[cy[q] + cx[0]] + wx[1] * heightM[cy[q] + cx[1]]
                    + wx[2] * heightM[cy[q] + cx[2]] + wx[3] * heightM[cy[q] + cx[3]]);
                const a = cy[1] + cx[1], b = cy[1] + cx[2], c = cy[2] + cx[1], d = cy[2] + cx[2];
                const mix = field => (1 - fy) * ((1 - fx) * field[a] + fx * field[b]) + fy * ((1 - fx) * field[c] + fx * field[d]);
                const edge = 0.5 + sum(edges, X, Y, Z, seed + 20), wet = mix(ocean);
                if (skin) facts.shore[at] = Math.abs(wet - edge);
                if (wet >= edge) {
                    out.sea[at] = 1;
                    out.h[at] = Math.min(-1, base) / 1000;
                    if (skin) facts.warm[at] = warmthAt(i, r);
                    continue;
                }
                base = Math.max(1, base);
                // Lakes come as kinds or as marks. The kind is that of the nearest cell that has one.
                if (mix(water) > 0 && (1 - fy) * ((1 - fx) * !!water[a] + fx * !!water[b]) + fy * ((1 - fx) * !!water[c] + fx * !!water[d]) >= edge) {
                    out.wat[at] = water[a] || water[b] || water[c] || water[d];
                    out.h[at] = base / 1000;
                    if (skin) facts.warm[at] = warmthAt(i, r);
                    continue;
                }

                const range = Math.min(2600, mix(rough));
                riverAt((x0 + i + 0.5) / W, (y + 0.5) / H);
                const [far, large, broad] = bank, reach = 18 + 45 * Math.sqrt(broad), valley = far < reach ? ease(0, 1, far / reach) : 1;
                // Bent a little, so that no range is a straight line. Rivers keep a floor, and low ground stays low.
                const sway = 38 * noise(X / 150, Y / 150, Z / 150, seed + 40), room = (0.12 + 0.88 * valley) * ease(-150, 500, base);
                let rise = (100 + 0.03 * base + 0.12 * range) * sum(hills, X, Y, Z, seed + 50);
                if (range > 60) rise += 1.25 * range * ridged(X + sway, Y - sway, Z + sway);
                let metres = base + room * rise;
                if (valley < 1) metres -= (1 - valley) * Math.min(0.45 * base, 40 + 0.3 * range);

                const biome = biomeAt(X, Y, Z, (x0 + i + 0.5) / W, (y + 0.5) / H), whim = sum(whims, X, Y, Z, seed + 60);
                let kind = countryOf(biome, sky[0] - 0.0065 * (metres - base), sky[1], metres, range, whim);
                if (skin) {
                    const banks = (3 + 13 * Math.sqrt(large)) * (1 + 0.6 * noise(X / 30, Y / 30, Z / 30, seed + 61));
                    facts.warm[at] = sky[0] - 0.0065 * (metres - base);
                    facts.rain[at] = sky[1];
                    facts.bank[at] = large > 0.005 ? 1 - ease(0.35 * banks, 1.3 * banks, far) : 0;
                    facts.lie[at] = Math.max(-1, Math.min(1, (metres - base) / (90 + 0.35 * range)));
                    for (let q = 0; q < 4; q++) {
                        facts.votes[4 * at + q] = votes[q];
                        facts.kinds[4 * at + q] = votes[q] && countryOf(ballots[q], facts.warm[at], sky[1], metres, range, whim);
                    }
                }
                // Great rivers keep their banks green through dry country.
                if (DRY.has(kind) && large > 0.02 && far < (6 + 16 * Math.sqrt(large)) * (1 + 0.6 * noise(X / 30, Y / 30, Z / 30, seed + 61))) kind = GRASSLAND;
                if (kind === DESERT && range < 900) {
                    // Fields of dunes with bare ground between them, their crests across a wind that hardly turns.
                    const field = room * ease(-0.25, 0.2, noise(X / 330, Y / 330, Z / 330, seed + 70)) * (1 - range / 900);
                    if (field > 0) for (const [km, high, s] of crests) {
                        const phase = (Z + 0.25 * Y) / km + 1.5 * noise(X / km / 3, Y / km / 3, Z / km / 3, seed + s) + 0.5 * noise(X / km, Y / km, Z / km, seed + s + 5);
                        const share = phase - Math.floor(phase), up = share < 0.72 ? share / 0.72 : (1 - share) / 0.28;
                        metres += field * high * (up * (0.45 + 0.55 * up) - 0.3);
                    }
                }
                out.kind[at] = kind;
                out.h[at] = Math.max(1, metres) / 1000;
            }
        }
        if (skin) out.skin = skinOf(out, { W, x0, y0, w: wide, h: tall }, facts, noise, seed, RADIUS);
        return out;

        /** The usual warmth around a place of the window, for its water. */
        function warmthAt(i, r) {
            const x = ((x0 + i + 0.5) / W * cover.w - 0.5 + cover.w) % cover.w, y = Math.max(0, Math.min(cover.h - 1.001, (y0 + r + 0.5) / H * cover.h - 0.5));
            const left = Math.floor(x), top = Math.floor(y), fx = x - left, fy = y - top, right = (left + 1) % cover.w;
            const a = top * cover.w, b = a + cover.w, { warm } = climate;
            return (1 - fy) * ((1 - fx) * warm[a + left % cover.w] + fx * warm[a + right]) + fy * ((1 - fx) * warm[b + left % cover.w] + fx * warm[b + right]);
        }

        /** Fills `bank` with the distance to the nearest river and its size. */
        function riverAt(u, v) {
            const x = (u - Math.floor(u)) * GRID - 0.5, y = Math.max(0, Math.min(GRID / 2 - 1.001, v * GRID / 2 - 0.5));
            const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
            const a = j * GRID + (i + GRID) % GRID, b = j * GRID + (i + 1) % GRID;
            bank[0] = (1 - fy) * ((1 - fx) * river.far[a] + fx * river.far[b]) + fy * ((1 - fx) * river.far[a + GRID] + fx * river.far[b + GRID]);
            bank[1] = river.size[fx < 0.5 ? a : b];
            bank[2] = (1 - fy) * ((1 - fx) * river.wide[a] + fx * river.wide[b]) + fy * ((1 - fx) * river.wide[a + GRID] + fx * river.wide[b + GRID]);
        }

        /** The biome that weighs most around a place, its borders bent by the noise. Fills `sky` with its warmth and rain. */
        function biomeAt(X, Y, Z, u, v) {
            const x = u * cover.w - 0.5 + sum(bends, X, Y, Z, seed + 100) * cover.w / (2 * cover.h), y = v * cover.h - 0.5 + sum(bends, X, Y, Z, seed + 110);
            const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
            let best = 0;
            sky[0] = sky[1] = 0;
            for (let q = 0; q < 4; q++) {
                const place = Math.max(0, Math.min(cover.h - 1, j + (q >> 1))) * cover.w + ((i + (q & 1)) % cover.w + cover.w) % cover.w;
                const weight = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy);
                ballots[q] = cover.kind[place];
                votes[q] = weight;
                sky[0] += weight * climate.warm[place];
                sky[1] += weight * climate.rain[place];
                for (let p = 0; p < q; p++) if (ballots[p] === ballots[q]) { votes[p] += weight; votes[q] = 0; break; }
            }
            for (let q = 1; q < 4; q++) if (votes[q] > votes[best]) best = q;
            return ballots[best];
        }
    };
}

// As a worker: the relief once, then windows.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    let ground;
    self.onmessage = ({ data }) => {
        if (data.relief) { ground = groundOf(data.relief); return; }
        const out = ground(data.win);
        self.postMessage(out, Object.values(out).map(field => field.buffer));
    };
}
