// Historia Extera, 2026-12-25. The colours of the ground as seen from space, for the windows historia-ground.js draws.
// The palette and its rules (rock above the trees, snow above that, hollows greener than ridges, green banks) follow
// World Orogen's Satellite view (v2/js/evolution/sat-style.js, GPL-3.0). That view reads the climate of a finished planet.
// A chronicle has none, so this one goes by the countries and by the climate historia-ground.js infers.
// The colours carry no light of their own: whoever shows them adds the sun.

/** Two colours for each of the twenty countries, which lie in patches, and how much of it is under trees. */
const GROUND = [
    [[54, 82, 42], [80, 102, 54], 0.9],         // temperate forest
    [[44, 68, 46], [72, 86, 58], 0.9],          // boreal forest
    [[108, 122, 68], [140, 138, 86], 0.12],     // temperate grassland
    [[116, 116, 84], [142, 134, 108], 0],       // tundra
    [[40, 64, 42], [66, 84, 52], 0.95],         // conifer forest
    [[214, 186, 140], [194, 156, 112], 0],      // desert
    [[164, 146, 98], [138, 132, 84], 0.08],     // shrubland
    [[152, 146, 80], [122, 128, 64], 0.25],     // savanna
    [[120, 122, 70], [152, 142, 90], 0.3],      // Mediterranean scrub
    [[44, 70, 38], [70, 88, 48], 1],            // redwood forest
    [[34, 68, 38], [54, 86, 46], 1],            // temperate rainforest
    [[220, 211, 194], [204, 190, 166], 0],      // salt flats
    [[60, 94, 40], [96, 116, 54], 0.8],         // monsoon forest
    [[152, 144, 102], [128, 128, 86], 0],       // cold steppe
    [[30, 72, 30], [46, 88, 38], 1],            // tropical rainforest
    [[74, 92, 58], [96, 106, 70], 0.3],         // marsh
    [[176, 126, 88], [146, 108, 82], 0],         // badlands
    [[116, 112, 84], [130, 122, 106], 0],       // alpine
    [[226, 232, 241], [210, 221, 234], 0],      // glacier
    [[150, 140, 124], [128, 120, 110], 0],      // polar desert
];
const MEADOW = [116, 120, 78], ROCK_LOW = [98, 88, 80], ROCK_HIGH = [140, 135, 130], RED_ROCK = [164, 112, 80];
const SNOW = [228, 233, 241], BANKS = [72, 104, 48], SAND = [222, 204, 160];
const DEEP = [9, 26, 58], SHELF = [20, 62, 98], WARM_SHALLOWS = [72, 170, 166], COLD_SHALLOWS = [60, 122, 128], ICE = [226, 236, 243];
const LAKES = [, [26, 58, 74], [66, 118, 120], [226, 220, 204]];     // fresh, salt, and a dry pan

const ease = (from, to, x) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const toward = (out, colour, share) => {
    if (share > 0) for (let c = 0; c < 3; c++) out[c] += (colour[c] - out[c]) * Math.min(1, share);
};

/** What the ground drawer notes of each place besides its height. */
export const factsOf = count => ({
    kinds: new Uint8Array(4 * count), votes: new Float32Array(4 * count),
    warm: new Float32Array(count),              // degrees, at its height
    rain: new Float32Array(count),              // 0 to 1
    bank: new Float32Array(count),              // 1 beside a river, 0 away from it
    lie: new Float32Array(count),               // -1 in a hollow to 1 on a ridge
    shore: new Float32Array(count).fill(1),     // from the coast, in cells of the relief
});

/** Red, green and blue of every place of a window. `noise` is that of historia-ground.js. */
export function skinOf({ h, sea, wat }, { W, x0, y0, w, h: tall }, facts, noise, seed, radius) {
    const out = new Uint8ClampedArray(3 * w * tall), rgb = [0, 0, 0], pixelKm = 2 * Math.PI * radius / W, H = W / 2;
    const seen = km => ease(1.8, 3.6, km / pixelKm);
    // Patches from the width of a country to that of a wood, cut where the pixels end.
    const patches = [[90, 0.5], [34, 0.5], [12, 0.45], [4.2, 0.4], [1.5, 0.36], [0.5, 0.3]]
        .map(([km, high], q) => [1 / km, high * seen(km), seed + 200 + q]).filter(([, high]) => high > 0);
    const crowns = [[2.4, 0.5], [0.7, 0.6], [0.24, 0.6]].map(([km, high], q) => [1 / km, high * seen(km), seed + 210 + q]).filter(([, high]) => high > 0);
    const sum = (list, X, Y, Z) => {
        let total = 0;
        for (const [f, high, s] of list) total += high * noise(X * f, Y * f, Z * f, s);
        return total;
    };
    // Wide pixels level the slopes that lie within them.
    const steep = 0.42 / (1 + 0.9 * pixelKm ** 0.8);
    for (let r = 0; r < tall; r++) {
        const y = Math.max(0, Math.min(H - 1, y0 + r)), latitude = (0.5 - (y + 0.5) / H) * Math.PI, narrow = Math.max(0.05, Math.cos(latitude));
        const ring = Math.cos(latitude) * radius, Z = Math.sin(latitude) * radius, degrees = Math.abs(latitude) * 180 / Math.PI;
        const above = Math.max(0, r - 1) * w, below = Math.min(tall - 1, r + 1) * w;
        for (let i = 0; i < w; i++) {
            const at = r * w + i, longitude = (x0 + i + 0.5) / W * 2 * Math.PI, X = Math.cos(longitude) * ring, Y = Math.sin(longitude) * ring;
            const warm = facts.warm[at];
            if (sea[at]) {
                const near = 1 - ease(0, 0.42, facts.shore[at]), depth = -h[at] * 1000, whim = noise(X / 60, Y / 60, Z / 60, seed + 220);
                for (let c = 0; c < 3; c++) rgb[c] = DEEP[c];
                toward(rgb, SHELF, Math.max(ease(3400, 60, depth), 0.5 * near));
                // Clear shallows hug the coast, wide in some places and hardly there in others.
                const clear = ease(170 + 110 * whim, 0, depth) * near * (0.75 + 0.5 * whim), warmth = ease(4, 18, warm);
                toward(rgb, WARM_SHALLOWS.map((c, k) => COLD_SHALLOWS[k] + (c - COLD_SHALLOWS[k]) * warmth), 0.85 * clear);
                const cold = ease(64, 76, degrees + 5 * whim + 3 * seen(40) * noise(X / 40, Y / 40, Z / 40, seed + 221)) * ease(1, -5, warm);
                if (cold > 0) {
                    // Pack ice, with leads of open water between its floes.
                    const lead = Math.min(1, 6 * Math.abs(noise(X / 26, Y / 26, Z / 26, seed + 222)));
                    toward(rgb, ICE, 0.92 * cold * (1 - 0.5 * seen(26) * (1 - lead)));
                }
            } else if (wat[at]) {
                const lake = LAKES[wat[at]] ?? LAKES[1];
                for (let c = 0; c < 3; c++) rgb[c] = lake[c];
                if (wat[at] !== 3) toward(rgb, ICE, 0.85 * ease(-6, -11, warm));
            } else {
                const patch = sum(patches, X, Y, Z), share = ease(-0.55, 0.6, patch);
                let trees = 0, white = 0, dry = 0, sand = 0, all = 0;
                rgb[0] = rgb[1] = rgb[2] = 0;
                for (let q = 4 * at; q < 4 * at + 4; q++) {
                    if (!facts.votes[q]) continue;
                    // The neighbours show through near a border, and not beyond.
                    const vote = facts.votes[q] ** 2.5, kind = facts.kinds[q], [one, two, wood] = GROUND[kind - 1];
                    for (let c = 0; c < 3; c++) rgb[c] += vote * (one[c] + (two[c] - one[c]) * share);
                    trees += vote * wood;
                    white += vote * (kind === 19 ? 1 : 0);
                    dry += vote * (kind === 6 || kind === 17 || kind === 7 ? 1 : 0);
                    sand += vote * (kind === 6 || kind === 12 ? 1 : 0);
                    all += vote;
                }
                for (let c = 0; c < 3; c++) rgb[c] /= all;
                trees /= all; white /= all; dry /= all; sand /= all;

                const lie = facts.lie[at], hollow = Math.max(0, -lie), ridge = Math.max(0, lie), lean = (0.4 + 0.6 * dry) * (1 - white), green = 1 - sand;
                rgb[0] *= 1 - (0.1 + 0.16 * green) * hollow * lean + 0.14 * ridge * lean;
                rgb[1] *= 1 - 0.12 * hollow * lean + 0.09 * ridge * lean;
                rgb[2] *= 1 - 0.26 * hollow * lean + 0.03 * ridge * lean;
                toward(rgb, BANKS, 0.7 * facts.bank[at] * (1 - 0.6 * trees) * (1 - white) * ease(-9, 0, warm) * (0.75 + 0.5 * patch));

                const east = (h[r * w + Math.min(w - 1, i + 1)] - h[r * w + Math.max(0, i - 1)]) / (2 * pixelKm * narrow);
                const north = (h[above + i] - h[below + i]) / (2 * pixelKm), slope = Math.hypot(east, north);
                // Trees end with the cold, first on the ridges. Then come meadows, bare rock and snow.
                const cold = warm - 1.5 * lie + 2.2 * patch, bare = ease(-1, -5, cold);
                toward(rgb, MEADOW, trees * ease(1, -2.5, cold));
                trees *= 1 - ease(1, -2.5, cold);
                const rock = Math.max(ease(steep, 2.2 * steep, slope) * (1 - 0.55 * trees), 0.8 * bare) * (1 - white);
                if (rock > 0) {
                    const high = ease(0.8, 3.2, h[at]), stone = [0, 1, 2].map(c => ROCK_LOW[c] + (ROCK_HIGH[c] - ROCK_LOW[c]) * high);
                    toward(stone, RED_ROCK, 0.75 * dry);
                    const layer = 1 + 0.22 * patch;
                    toward(rgb, stone.map(c => c * layer), 0.85 * rock);
                }
                // Snow slides off what is steep.
                toward(rgb, SNOW, 0.96 * ease(-5.5, -9, cold) * (1 - 0.65 * ease(1.6 * steep, 3.5 * steep, slope)));
                if (trees > 0.05) {
                    const wood = 1 + 0.42 * trees * sum(crowns, X, Y, Z);
                    for (let c = 0; c < 3; c++) rgb[c] *= wood;
                }
                toward(rgb, SAND, 0.85 * ease(0.018, 0.004, facts.shore[at]) * ease(-4, 6, warm) * seen(3) * (1 - rock));
            }
            for (let c = 0; c < 3; c++) out[3 * at + c] = rgb[c];
        }
    }
    return out;
}
