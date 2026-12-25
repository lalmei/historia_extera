// Historia Extera, 2026-12-23. Local adaptation of World Orogen Evolution (GPL-3.0).
import { decHarvests } from './v2/js/farming/farming.js';
import { GATHER, gatherAt, gatherGround, partsOf } from './v2/js/farming/living.js';
import { colorByPlate } from './v2/js/view/palettes.js';

// Recorded history gets every river at least this large (m³/s), about the size of the Seine's.
const RIVER_FLOW = 500;

/** The planet's rivers as lines running downstream, [u, v, m³/s, …] each, with u and v from the north-west corner. */
export function riversOf({ rivers }) {
    if (!rivers?.start || !rivers.q) return undefined;
    const { start, lat, lon, q } = rivers, lines = [];
    const round = (value, places) => Number(value.toFixed(places));
    for (let r = 0; r < start.length; r++) {
        let line = [];
        const end = start[r + 1] ?? q.length;
        for (let i = start[r]; i <= end; i++) {
            // A river that dries out is not joined to where it flows again.
            if (i < end && q[i] >= RIVER_FLOW) {
                const u = Math.max(0, Math.min(1, (lon[i] + 180) / 360)), v = Math.max(0, Math.min(1, (90 - lat[i]) / 180));
                line.push(round(u, 5), round(v, 5), round(q[i], 0));
            } else {
                if (line.length > 3) lines.push(line);
                line = [];
            }
        }
    }
    return lines;
}

// Keep the original planet intact. This small projection is for the Historia sampler and
// prehistory only. The detailed archive and the export panel still use the native layers.
export function surfaceOf(fin) {
    const r = fin?.raster, c = fin?.climate?.raster;
    const complete = (grid, keys) => grid?.w > 0 && grid.h > 0 &&
        keys.every(key => grid[key]?.length === grid.w * grid.h);
    if (!complete(r, ['heightM', 'water', 'ocean']) || !complete(c, ['tAnnual', 'pAnnual', 'koppen']) ||
        !r.geology?.rock || !r.farming?.crops || !c.sat)
        throw new Error('The saved planet is missing detailed layers.');
    const width = 1024, height = 512, n = width * height;
    const heightM = new Int16Array(n), temperatureC = new Float32Array(n), rainfallMm = new Float32Array(n);
    const lake = new Uint8Array(n), ocean = new Uint8Array(n);
    // Use the same gathering potential as Orogen's Food view, before it
    // compares gathering with farming or herding. Units are people per km².
    const F = r.farming;
    const hasFood = complete(F, ['rain', 'warm', 'flood', 'canal', 'pasture', 'soil', 'slope', 'wetland']);
    const food = hasFood ? { wild: new Float32Array(n), game: new Float32Array(n), fish: new Float32Array(n) } : undefined;
    // Older moments used a packed layer instead of per-crop pairs.
    const crops = hasFood && !ArrayBuffer.isView(F.crops)
        ? Object.values(F.crops).filter(b => b?.length === 2 * F.w * F.h) : [];
    const rainfed = crops.length ? new Float32Array(n) : undefined;
    const grounds = food && gatherGround(r, fin.climate), parts = {}, yieldAt = {};
    // Cell centres, north to south. The numerical height can disagree with the
    // ocean mask near a coast or in an enclosed basin below the datum.
    for (let y = 0, i = 0; y < height; y++) {
        const v = (y + 0.5) / height;
        for (let x = 0; x < width; x++, i++) {
            const u = (x + 0.5) / width;
            const a = Math.floor(v * r.h) * r.w + Math.floor(u * r.w);
            const b = Math.floor(v * c.h) * c.w + Math.floor(u * c.w);
            ocean[i] = r.ocean[a] ? 1 : 0;
            lake[i] = !ocean[i] && r.water[a] ? 1 : 0;
            heightM[i] = ocean[i] ? Math.min(-1, r.heightM[a]) : Math.max(0, r.heightM[a]);
            if (food && !lake[i] && !ocean[i]) {
                const j = Math.floor(v * F.h) * F.w + Math.floor(u * F.w);
                // Even bytes are rainfed harvests. Ignore the irrigated alternative.
                if (rainfed) for (const crop of crops)
                    rainfed[i] = Math.max(rainfed[i], decHarvests(crop[2 * j]));
                partsOf(F, j, parts);
                gatherAt(grounds, 90 - v * 180, u * 360 - 180, parts, F.pasture[j] / 255, yieldAt);
                food.wild[i] = yieldAt.wild;
                // Game is already included in wild. Keep wild intact for emergence.
                food.game[i] = GATHER.gamePeople * (F.pasture[j] / 255);
                food.fish[i] = yieldAt.fish;
            }
            // Orogen's climate raster measures land. Avoid interpolating its sea
            // sentinel (-32768) into the climate of coastal settlements.
            const missing = c.tAnnual[b] === -32768;
            temperatureC[i] = missing ? 15 : c.tAnnual[b] / 100;
            rainfallMm[i] = missing ? 800 : c.pAnnual[b];
        }
    }
    const travel = { width: r.w, height: r.h, heightM: r.heightM, ocean: r.ocean, water: r.water };
    return { width, height, heightM, temperatureC, rainfallMm, lake, ocean, food, rainfed, travel, rivers: riversOf(fin) };
}

// Evolution's export menu lacks Generate's plates. Use the actual simulation mesh
// and the selected frame, including when the player has reopened a saved history.
export const platesRow = {
    id: 'plates', label: 'Plates', colour: true,
    data: [{ key: 'plateId', suffix: 'id', label: 'Plate ID', bits: 16,
        scale: { lo: 0, hi: 65535, unit: 'plate ID plus one (zero for no owner)' } }],
    tip: 'Plate colours by crust type. The 16-bit data file stores the original plate ID plus one. Zero means no owner.',
};

export function plateMap(mesh, { W, look: { frame, centerLon = 0 } }, job) {
    if (job.row.id !== 'plates') return null;
    const H = W >> 1, colour = job.variant === 'colour';
    const data = colour ? new Uint8ClampedArray(W * H * 4) : new Uint16Array(W * H);
    const rgb = colour && new Uint8Array(3 * mesh.numCells);
    if (colour) colorByPlate(frame, rgb);
    const owner = frame.owner;
    const cos = new Float64Array(W), sin = new Float64Array(W);
    // Use the same whole-pixel roll as the other maps in this ZIP.
    const shift = Math.round(W * centerLon / 360);
    for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5 + shift) / W - 0.5) * 2 * Math.PI;
        cos[x] = Math.cos(lon); sin[x] = Math.sin(lon);
    }
    for (let y = 0, i = 0; y < H; y++) {
        const lat = (0.5 - (y + 0.5) / H) * Math.PI, cl = Math.cos(lat), z = Math.sin(lat);
        for (let x = 0; x < W; x++, i++) {
            const j = mesh.index.nearest(cl * cos[x], cl * sin[x], z);
            if (colour) {
                data[i * 4] = rgb[j * 3]; data[i * 4 + 1] = rgb[j * 3 + 1];
                data[i * 4 + 2] = rgb[j * 3 + 2]; data[i * 4 + 3] = 255;
            } else {
                data[i] = owner[j] + 1;
            }
        }
    }
    return { W, H, kind: colour ? 'rgba' : 'gray16', data, categorical: true };
}

/** Gather the layer bar, its legend and the planet card into one docked panel, like the reader's inspector.
 * historia.css gives them back their own places on a phone, where the page has a bottom sheet instead. */
export function dockPanels() {
    const panel = document.createElement('aside');
    panel.id = 'historiaPanel';
    const heading = (text, name) => {
        const h = document.createElement('h2');
        h.textContent = text;
        h.className = name;
        return h;
    };
    const [layers, legend, card] = ['layerBar', 'legendCard', 'ui'].map(id => document.getElementById(id));
    card.before(panel);
    panel.append(
        heading('Map layer', 'historia-layers'), layers, legend,
        heading('View', 'historia-view'), heading('Planet file', 'historia-file'), card,
    );
    card.querySelector('#sidebarHeader h2').textContent = 'Planet';
    // The reader's own type, from the page around this one. Without a connection both use the system's.
    for (const link of window.parent.document.querySelectorAll('link[href*="fonts.googleapis"]'))
        document.head.append(document.importNode(link, true));
}

/** The archive this planet was opened from, beside the export button. */
export function offerDownload(href) {
    const link = document.createElement('a');
    link.className = 'historia-download';
    link.href = href;
    link.download = '';
    link.textContent = 'Download planet';
    document.getElementById('cardAction').after(link);
}
