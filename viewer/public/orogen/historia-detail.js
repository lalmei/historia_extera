// Historia Extera · World Orogen (GPL-3.0). Paints the ground of historia-ground.js: the whole planet once, and tiles of
// what the reader looks at closely, kept and laid by Orogen's own DetailTiles and TileLayers.
import { DetailTiles, SLOT, TILE } from './v2/js/evolution/detail-view.js';
import { heightLutOf } from './v2/js/evolution/looks.js';
import { paintWindow } from './v2/js/evolution/finish-view.js';
import { tilesFor } from './historia-ways.js';

export const WIDTH = 4096, HEIGHT = WIDTH / 2;
const SEA = 2048, IDLE_MS = 30_000;
const WATER = [30, 60, 110], LAKE = [46, 110, 170];

/** Workers that each hold one relief and draw windows of it, the nearest to the reader first. They go when left idle. */
class Diggers {
    constructor(relief) {
        this.relief = relief;
        this.most = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
        this.waiting = [];
        this.idle = [];
        this.busy = new Set();
    }

    // What DetailTiles asks of a service.
    source() { return null; }

    run(_, win, signal, ticket = null) {
        return new Promise((resolve, reject) => {
            this.waiting.push({ win, signal, ticket, resolve, reject });
            this.next();
        });
    }

    next() {
        clearTimeout(this.rest);
        while (this.waiting.length) {
            const worker = this.idle.pop() ?? (this.busy.size < this.most ? this.hire() : undefined);
            if (!worker) return;
            const order = ({ ticket }) => ticket?.order ?? Infinity;
            const job = this.waiting.reduce((best, one) => order(one) < order(best) ? one : best);
            this.waiting.splice(this.waiting.indexOf(job), 1);
            if (job.signal?.aborted) {
                this.idle.push(worker);
                job.reject(new DOMException('No longer wanted', 'AbortError'));
                continue;
            }
            this.busy.add(worker);
            worker.onmessage = ({ data }) => { this.done(worker); job.resolve(data); this.next(); };
            worker.onerror = event => {
                this.busy.delete(worker);
                worker.terminate();
                job.reject(new Error(event.message || 'The ground worker stopped'));
                this.next();
            };
            worker.postMessage({ win: job.win });
        }
        if (!this.busy.size) this.rest = setTimeout(() => { for (const worker of this.idle.splice(0)) worker.terminate(); }, IDLE_MS);
    }

    done(worker) { this.busy.delete(worker); this.idle.push(worker); }

    hire() {
        const worker = new Worker(new URL('./historia-ground.js', import.meta.url), { type: 'module' });
        worker.postMessage({ relief: this.relief });
        return worker;
    }
}

// Wide pixels level the slopes that lie within them. The light makes up for some of it.
const steeper = W => 14 * (W / 4096) ** -0.35 + 6;

/**
 * The ways to see the ground: by height, or by country or as from space, under a sun in the north-west and with a dark sea.
 * @returns what paintWindow takes, for a planet `W` wide and the window it paints
 */
const LOOKS = {
    relief: () => () => ({ exaggeration: 20, lakes: true }),
    country: palette => ({ kind }, { W, x0, y0, w }) => ({
        exaggeration: steeper(W),
        lakes: true,
        colorAt(out, o, x, y, wet, light, _, km, lake) {
            const colour = wet ? WATER : lake ? LAKE : palette[kind[(y - y0) * w + ((x - x0) % W + W) % W] - 1];
            // Shelves are lighter than the deep, and the floor barely shows.
            const shade = lake ? 1 : wet ? (1 + 0.5 * Math.max(-1, km / 3)) * (0.7 + 0.3 * light) : Math.max(0.42, light);
            for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, colour[c] * shade);
            out[o + 3] = 255;
        },
    }),
    satellite: () => ({ skin }, { W, x0, y0, w }) => ({
        exaggeration: steeper(W),
        lakes: true,
        colorAt(out, o, x, y, wet, light, _, km, lake) {
            const at = 3 * ((y - y0) * w + ((x - x0) % W + W) % W), shade = wet || lake ? 1 : 0.25 + 0.82 * light;
            for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, skin[at + c] * shade);
            out[o + 3] = 255;
        },
    }),
};
/** Diggers that also ask for what a look needs: its colours from space. */
const diggersFor = (name, diggers) => name !== 'satellite' ? diggers : {
    source: () => null,
    run: (moment, win, signal, ticket) => diggers.run(moment, { ...win, skin: true }, signal, ticket),
};

/**
 * @param relief what historia-ground.js draws from
 * @param {number[][]} palette the colour of each of the twenty countries
 * @returns {{ show(name: 'relief' | 'country' | 'satellite', signal?: AbortSignal): Promise<object>, borders(squares: object): Promise<object> }}
 */
export function detailed(relief, palette) {
    const diggers = new Diggers(relief), lut = heightLutOf('relief'), shown = new Map();
    let land;
    return {
        async show(name, signal) {
            if (!shown.has(name)) {
                const look = LOOKS[name](palette), own = diggersFor(name, diggers);
                const { surface, sea, ground } = await whole(own, lut, look, signal);
                land ??= ground;
                shown.set(name, { surface, sea, fine: tilesOf(relief, own, lut, look) });
            }
            return shown.get(name);
        },
        /** Windows of the ground for historia-land.js, and their pictures without any light, unless the look is another layer's. */
        land(name) {
            const look = name && LOOKS[name](palette), own = diggersFor(name, diggers);
            return {
                space: name === 'satellite',
                dig: (win, signal, ticket) => own.run(null, win, signal, ticket),
                paint: look && ((ground, win) => {
                    const picture = Object.assign(document.createElement('canvas'), { width: win.w, height: win.h });
                    const pixels = new ImageData(win.w, win.h);
                    paintWindow(ground, win, pixels.data, lut, { ...look(ground, win), shaded: false });
                    picture.getContext('2d').putImageData(pixels, 0, 0);
                    return picture;
                }),
            };
        },
        /** The shapes historia-borders.js gives the squares of the chronicle. */
        async borders(squares) {
            if (!land) await this.show('country');
            return once('./historia-borders.js', { ...land, squares, rivers: relief.rivers ?? new Float32Array() });
        },
        /** The lines historia-ways.js finds for the ways of the chronicle, which are given in the order they were first used. */
        async ways(lines, towns) {
            const tiles = await Promise.all(tilesFor(lines).map(async win => [win.key, await diggers.run(null, win)]));
            return once('./historia-ways.js', { tiles, lines, towns, rivers: relief.rivers ?? new Float32Array() },
                tiles.flatMap(([, tile]) => Object.values(tile).map(field => field.buffer)));
        },
    };
}

/** One answer from a worker of its own. */
function once(file, message, moved = []) {
    const worker = new Worker(new URL(file, import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = event => reject(new Error(event.message || `${file} stopped`));
        worker.postMessage(message, moved);
    }).finally(() => worker.terminate());
}

/** The planet painted band by band as its ground arrives, its sea for the sun's glint, and the ground borders follow. */
async function whole(diggers, lut, look, signal) {
    const sheet = (width) => Object.assign(document.createElement('canvas'), { width, height: width / 2 });
    const surface = sheet(WIDTH), sea = sheet(SEA), ctx = surface.getContext('2d'), rows = 64, step = WIDTH / SEA;
    const mask = new ImageData(SEA, SEA / 2), coast = new Uint8Array(WIDTH * HEIGHT);
    const half = { w: SEA, h: SEA / 2, km: new Float32Array(SEA * SEA / 2), sea: new Uint8Array(SEA * SEA / 2) };
    await Promise.all(Array.from({ length: HEIGHT / rows }, async (_, band) => {
        // A row more on either side for the slopes.
        const win = { W: WIDTH, x0: 0, y0: band * rows - 1, w: WIDTH, h: rows + 2 };
        const ground = await diggers.run(null, win, signal);
        const part = new ImageData(WIDTH, rows + 2);
        paintWindow(ground, win, part.data, lut, look(ground, win));
        ctx.putImageData(part, 0, win.y0, 0, 1, WIDTH, rows);
        coast.set(ground.sea.subarray(WIDTH, WIDTH * (rows + 1)), band * rows * WIDTH);
        for (let y = 0; y < rows; y += step) for (let x = 0; x < SEA; x++) {
            const at = (y + 1) * WIDTH + x * step, to = (band * rows + y) / step * SEA + x, o = 4 * to;
            half.km[to] = ground.h[at];
            half.sea[to] = ground.sea[at];
            mask.data[o] = mask.data[o + 1] = mask.data[o + 2] = ground.sea[at] || ground.wat[at] ? 255 : 0;
            mask.data[o + 3] = 255;
        }
    }));
    signal?.throwIfAborted();
    sea.getContext('2d').putImageData(mask, 0, 0);
    return { surface, sea, ground: { land: half, coast } };
}

/** The ground in tiles, painted one way. */
function tilesOf(moment, diggers, lut, look) {
    const tiles = new DetailTiles(diggers, { keep: 260, most: 120, maxLevel: 9, maxSpan: 15 });
    let shown;
    return {
        tiles,
        /** Ask for the tiles of a view: its places as [longitude, latitude] or null, and its height in device pixels. */
        want: (places, pixels) => tiles.want(moment, 0, places, pixels, WIDTH),
        /** Drop what nobody waits for any more. */
        rest() { tiles.onTile = null; tiles.want(moment, 0, [null], 0, WIDTH); },
        /** A drawn tile as a canvas of SLOT pixels: the tile, and one pixel of its neighbours all round. */
        paint(tile) {
            if (tile.canvas) return tile.canvas;
            const { win } = tile;
            if (shown?.width !== win.w) shown = new ImageData(win.w, win.h);
            paintWindow(tile.data, win, shown.data, lut, look(tile.data, win));
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = SLOT;
            canvas.getContext('2d').putImageData(shown, -1, -1);
            tile.data = { painted: true };        // the heights are done with
            return tile.canvas = canvas;
        },
        /** Every painted tile up to the level the view asks for, coarse ones first, so that finer ones cover them. */
        painted() {
            const level = tiles.range?.L ?? -1, out = [];
            for (const tile of tiles.tiles.values()) if (tile.data && tile.L <= level) out.push(tile);
            return out.sort((a, b) => a.L - b.L);
        },
        size: { tile: TILE, slot: SLOT },
    };
}
