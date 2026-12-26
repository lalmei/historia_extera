// Historia Extera, 2026-12-25. The ways of a chronicle go from cell to cell of a coarse raster, a hundred kilometres and
// more at a stride. This finds them again on the ground historia-ground.js draws: round what is steep, along valleys, over a
// river where it is worth it, and on an older way where there is one. A way keeps near the line it had, and towns keep
// their places. It is drawing: how long a journey takes is unchanged.
import { noise } from './historia-ground.js';

const RADIUS = 6371;
/** The ground is read in tiles of a planet so many places round. */
export const ROUND = 8192, TILE = 256;
/** How far a way may stray from the line it had, in kilometres, and how far it looks for a better place to fork. */
const REACH = 190, FORK = 130;
/** What a kilometre costs more in each of the twenty countries, over 1 for easy ground. */
const COUNTRY = [0, 0.15, 0.25, 0, 0.3, 0.2, 0.35, 0.05, 0.05, 0.05, 0.25, 0.35, 0.15, 0.3, 0.05, 0.5, 0.9, 0.7, 0.8, 3, 0.6];
/** The steps from a place: to those beside it, and two over and one across, so that a line can take sixteen bearings. */
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
    [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]];

/** How often the corners of a line are rounded. A boat on a river turns where the river does. */
const SMOOTH = { land: 8, river: 2, sea: 14 };
const LONGS = new Float64Array(16);
const H = ROUND / 2, KM = 2 * Math.PI * RADIUS / ROUND;
const narrowAt = y => Math.max(0.05, Math.sin(Math.PI * (y + 0.5) / H));
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const tileOf = (x, y) => (y >> 8) * (ROUND / TILE) + ((x % ROUND + ROUND) % ROUND >> 8);

/** The tiles the ways of these lines may cross. Lines are pairs of fractions of the world, in one piece over the seam. */
export function tilesFor(lines) {
    const out = new Set();
    for (const { points } of lines) for (let i = 2; i < points.length; i += 2) {
        const [x1, y1, x2, y2] = [points[i - 2] * ROUND, points[i - 1] * H, points[i] * ROUND, points[i + 1] * H];
        const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 40) || 1;
        for (let k = 0; k <= steps; k++) {
            const x = x1 + (x2 - x1) * k / steps, y = y1 + (y2 - y1) * k / steps, up = REACH / KM, wide = Math.min(ROUND / 8, up / narrowAt(y));
            for (let ty = Math.max(0, Math.floor((y - up) / TILE)); ty <= Math.min(H / TILE - 1, Math.floor((y + up) / TILE)); ty++)
                for (let tx = Math.floor((x - wide) / TILE); tx <= Math.floor((x + wide) / TILE); tx++) out.add(tileOf(tx * TILE, ty * TILE));
        }
    }
    return [...out].map(key => ({ key, W: ROUND, x0: key % (ROUND / TILE) * TILE, y0: Math.floor(key / (ROUND / TILE)) * TILE, w: TILE, h: TILE }));
}

/**
 * @param tiles a Map of the ground of each tile of `tilesFor`, as historia-ground.js draws it
 * @param lines { kind, points } in the order the ways were first used. Lines that meet do so in the same point.
 * @param towns pairs of fractions that stay where they are
 * @param rivers five numbers a stretch, as historia-ground.js takes them
 * @returns a line of pairs of fractions for each
 */
export function waysOver(tiles, lines, towns, rivers) {
    for (const tile of tiles.values()) { tile.river = new Uint8Array(TILE * TILE); tile.used = new Uint8Array(TILE * TILE); }
    layRivers(tiles, rivers);
    const nameOf = (x, y) => `${Math.round((x - Math.floor(x)) * 1e5) % 1e5}/${Math.round(y * 1e5)}`;

    // The places where lines meet, and what each is tied to.
    const places = new Map();
    const placeAt = (points, i, other) => {
        const name = nameOf(points[i], points[i + 1]);
        let place = places.get(name);
        if (!place) places.set(name, place = { x: points[i] * ROUND, y: points[i + 1] * H, still: false, ties: [] });
        place.ties.push(other);
        return place;
    };
    const ends = lines.map(({ kind, points }) => {
        const tie = [{ kind }, { kind }];
        const a = placeAt(points, 0, tie[0]), b = placeAt(points, points.length - 2, tie[1]);
        tie[0].place = b;
        tie[1].place = a;
        // A line may lie a turn further round than the place it shares with others.
        const turn = Math.round((points[0] * ROUND - a.x) / ROUND);
        return { a, b, turn, turnB: Math.round((points.at(-2) * ROUND - b.x) / ROUND) };
    });
    for (let i = 0; i < towns.length; i += 2) { const place = places.get(nameOf(towns[i], towns[i + 1])); if (place) place.still = true; }

    // Forks go where the ways from all sides meet at the least cost. A second round, as their neighbours move too.
    const forks = [...places.values()].filter(place => !place.still && place.ties.length > 1);
    for (let round = 0; round < 2; round++) for (const fork of forks) {
        const kinds = new Set(fork.ties.map(({ kind }) => kind));
        const from = fork.ties.map(({ place, kind }) => ({ kind, y: place.y, x: place.x - ROUND * Math.round((place.x - fork.x) / ROUND) }));
        // Near the poles the same ground has many more places across.
        const field = new Field(tiles, box([fork, ...from], 0.5 * REACH), narrowAt(fork.y) < 0.5 ? 4 : 2);
        const total = new Float32Array(field.w * field.h);
        for (const one of from) {
            const cost = field.search(one, null, one.kind);
            for (let i = 0; i < total.length; i++) total[i] += cost[i];
        }
        let best = Infinity, at = null;
        fork.home ??= { x: fork.x, y: fork.y };
        const up = FORK / KM, wide = up / narrowAt(fork.y);
        for (let y = Math.max(0, field.row(fork.home.y - up)); y <= Math.min(field.h - 1, field.row(fork.home.y + up)); y++)
            for (let x = Math.max(0, field.column(fork.home.x - wide)); x <= Math.min(field.w - 1, field.column(fork.home.x + wide)); x++) {
                const i = y * field.w + x;
                if (total[i] < best && (kinds.has('land') ? !field.wet[i] : true) && !field.river[i]) { best = total[i]; at = field.placeOf(i); }
            }
        if (at) Object.assign(fork, at);
    }

    const found = lines.map(({ kind, points }, n) => {
        const { a, b, turn, turnB } = ends[n], line = [];
        for (let i = 0; i < points.length; i += 2) line.push({ x: points[i] * ROUND, y: points[i + 1] * H });
        line[0] = { x: a.x + turn * ROUND, y: a.y };
        line[line.length - 1] = { x: b.x + turnB * ROUND, y: b.y };
        const field = new Field(tiles, box(line, REACH), 1);
        field.keepNear(line);
        const cells = field.search(line[0], line.at(-1), kind);
        if (!cells) return null;
        if (kind === 'land') field.tread(cells);
        const way = cells.map(i => field.placeOf(i));
        // Both ends can be in one place.
        return way.length < 2 ? [line[0], line.at(-1)] : [line[0], ...way.slice(1, -1), line.at(-1)];
    });

    // Corners are rounded in all lines at once, and a fork goes with the lines that meet in it.
    const isLand = ({ x, y }) => {
        const tile = tiles.get(tileOf(Math.floor(x), Math.floor(y))), at = (Math.floor(y) & 255) * TILE + (Math.floor(x) & 255);
        return !tile || !tile.sea[at] && !tile.wat[at];
    };
    for (const place of places.values()) place.loose = !place.still && place.ties.length > 1 && place.ties.every(({ kind }) => kind === 'land');
    found.forEach((way, n) => { if (!way) ends[n].a.loose = ends[n].b.loose = false; });
    for (let pass = 0; pass < Math.max(...Object.values(SMOOTH)); pass++) {
        for (const place of places.values()) place.beside = [];
        found.forEach((way, n) => {
            const { kind } = lines[n], { a, b, turn, turnB } = ends[n];
            if (!way || pass >= SMOOTH[kind]) return;
            a.beside.push({ x: way[1].x - turn * ROUND, y: way[1].y });
            b.beside.push({ x: way.at(-2).x - turnB * ROUND, y: way.at(-2).y });
            found[n] = way.map((p, i) => {
                if (!i || i === way.length - 1) return p;
                const to = { x: (way[i - 1].x + 2 * p.x + way[i + 1].x) / 4, y: (way[i - 1].y + 2 * p.y + way[i + 1].y) / 4 };
                return kind === 'sea' && isLand(to) ? p : to;
            });
        });
        for (const place of places.values()) if (place.loose && place.beside.length) {
            const mean = key => place.beside.reduce((sum, p) => sum + p[key], 0) / place.beside.length;
            Object.assign(place, { x: (place.x + mean('x')) / 2, y: (place.y + mean('y')) / 2 });
        }
        found.forEach((way, n) => {
            if (!way) return;
            const { a, b, turn, turnB } = ends[n];
            way[0] = { x: a.x + turn * ROUND, y: a.y };
            way[way.length - 1] = { x: b.x + turnB * ROUND, y: b.y };
        });
    }
    return found.map((way, n) => way ? Float32Array.from(thinned(way).flatMap(({ x, y }) => [x / ROUND, y / H])) : lines[n].points);
}

/** The rivers as the map draws them, from the middle of one stretch round the corner to the middle of the next. */
function layRivers(tiles, rivers) {
    const starts = new Map(), ends = new Set();
    for (let i = 0; i < rivers.length; i += 5) { starts.set(rivers[i] + '/' + rivers[i + 1], i); ends.add(rivers[i + 2] + '/' + rivers[i + 3]); }
    const mark = (x, y, size) => {
        const tile = tiles.get(tileOf(x, y));
        if (!tile || y < 0 || y >= H) return;
        const at = (y & 255) * TILE + (x & 255);
        tile.river[at] = Math.max(tile.river[at], size);
    };
    for (let i = 0; i < rivers.length; i += 5) {
        const [x1, y1, x2, y2, large] = rivers.subarray(i, i + 5), size = Math.max(1, Math.round(255 * large));
        if (Math.abs(x2 - x1) > 0.5) continue;
        const next = starts.get(x2 + '/' + y2), source = !ends.has(x1 + '/' + y1);
        const middle = [(x1 + x2) / 2, (y1 + y2) / 2];
        const after = next === undefined || Math.abs(rivers[next + 2] - x2) > 0.5 ? [x2, y2] : [(x2 + rivers[next + 2]) / 2, (y2 + rivers[next + 3]) / 2];
        const long = Math.ceil(2 * Math.hypot((x2 - x1) * ROUND, (y2 - y1) * H) + 2 * Math.hypot((after[0] - x2) * ROUND, (after[1] - y2) * H)) + 1;
        for (let k = source ? -long : 0; k <= long; k++) {
            const t = Math.abs(k) / long, u = 1 - t;
            const x = k < 0 ? middle[0] + (x1 - middle[0]) * t : u * u * middle[0] + 2 * u * t * x2 + t * t * after[0];
            const y = k < 0 ? middle[1] + (y1 - middle[1]) * t : u * u * middle[1] + 2 * u * t * y2 + t * t * after[1];
            // Two places wide, so that no step gets past it unseen.
            for (let q = 0; q < 4; q++) mark(Math.floor(x * ROUND + (q & 1) - 0.5), Math.floor(y * H + (q >> 1) - 0.5), size);
        }
    }
}

const box = (line, reach) => {
    const xs = line.map(({ x }) => x), ys = line.map(({ y }) => y), up = reach / KM;
    const wide = Math.min(ROUND / 8, up / Math.min(narrowAt(Math.min(...ys)), narrowAt(Math.max(...ys))));
    return { x0: Math.floor(Math.min(...xs) - wide), y0: Math.max(0, Math.floor(Math.min(...ys) - up)),
        x1: Math.ceil(Math.max(...xs) + wide), y1: Math.min(H - 1, Math.ceil(Math.max(...ys) + up)) };
};

/** A part of the ground to look for ways in, every place of it or every second one. */
class Field {
    constructor(tiles, { x0, y0, x1, y1 }, stride) {
        const w = this.w = Math.floor((x1 - x0) / stride) + 1, h = this.h = Math.floor((y1 - y0) / stride) + 1, count = w * h;
        Object.assign(this, { tiles, x0, y0, stride });
        this.km = new Float32Array(count);
        this.wet = new Uint8Array(count);
        this.river = new Uint8Array(count);
        this.used = new Uint8Array(count);
        this.hard = new Float32Array(count);        // what a kilometre costs on the level, and 0 where nothing is known
        for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
            const x = x0 + c * stride, y = y0 + r * stride, tile = tiles.get(tileOf(x, y)), i = r * w + c;
            if (!tile) continue;
            const at = (y & 255) * TILE + (x & 255), wet = tile.sea[at] || tile.wat[at] ? 1 : 0;
            this.km[i] = wet && tile.sea[at] ? 0 : tile.h[at];
            this.wet[i] = wet;
            this.used[i] = tile.used[at];
            this.hard[i] = 1 + COUNTRY[tile.kind[at]];
            for (let dy = 0; dy < stride; dy++) for (let dx = 0; dx < stride; dx++) {
                const near = (x + dx ^ x) >> 8 || (y + dy ^ y) >> 8 ? tiles.get(tileOf(x + dx, y + dy)) : tile;
                if (near) this.river[i] = Math.max(this.river[i], near.river[(y + dy & 255) * TILE + (x + dx & 255)]);
            }
        }
        this.narrow = Float32Array.from({ length: h }, (_, r) => narrowAt(y0 + r * stride));
        // Nobody walks a straight line over a plain either.
        for (let r = 0; r < h; r++) {
            const latitude = (0.5 - (y0 + r * stride + 0.5) / H) * Math.PI, ring = Math.cos(latitude) * RADIUS, Z = Math.sin(latitude) * RADIUS;
            for (let c = 0; c < w; c++) {
                const i = r * w + c;
                if (!this.hard[i] || this.wet[i]) continue;
                const longitude = (x0 + c * stride + 0.5) / ROUND * 2 * Math.PI, X = Math.cos(longitude) * ring, Y = Math.sin(longitude) * ring;
                const east = (this.km[i + (c < w - 1 ? 1 : 0)] - this.km[i - (c ? 1 : 0)]) / (2 * KM * stride * this.narrow[r]);
                const south = (this.km[i + (r < h - 1 ? w : 0)] - this.km[i - (r ? w : 0)]) / (2 * KM * stride);
                this.hard[i] = (this.hard[i] + 26 * Math.min(0.2, Math.hypot(east, south)))
                    * (1 + 0.55 * noise(X / 85, Y / 85, Z / 85, 611) + 0.4 * noise(X / 30, Y / 30, Z / 30, 612));
            }
        }
    }

    column(x) { return Math.round((x - this.x0) / this.stride); }
    row(y) { return Math.round((y - this.y0) / this.stride); }
    placeOf(i) { return { x: this.x0 + i % this.w * this.stride + 0.5, y: this.y0 + Math.floor(i / this.w) * this.stride + 0.5 }; }
    indexOf({ x, y }) { return clamp(this.row(y - 0.5), 0, this.h - 1) * this.w + clamp(this.column(x - 0.5), 0, this.w - 1); }

    /** Closes what is too far from a line. */
    keepNear(line) {
        const { w, h, hard } = this;
        for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
            const x = this.x0 + c, y = this.y0 + r, narrow = this.narrow[r];
            let near = false;
            for (let k = 1; k < line.length && !near; k++) {
                const p = line[k - 1], q = line[k], dx = (q.x - p.x) * narrow, dy = q.y - p.y, long = dx * dx + dy * dy;
                const t = long ? clamp(((x - p.x) * narrow * dx + (y - p.y) * dy) / long, 0, 1) : 0;
                near = Math.hypot((x - p.x) * narrow - t * dx, y - p.y - t * dy) * KM < REACH;
            }
            if (!near) hard[r * w + c] = 0;
        }
    }

    /**
     * The cheapest way from one place to another as indices, or null. Without a second place, what it costs to reach each.
     * Costs are in kilometres of easy ground.
     */
    search(from, to, kind) {
        const { w, h, km, wet, river, used, hard, narrow, stride } = this, count = w * h;
        const cost = new Float32Array(count).fill(Infinity), before = to && new Int32Array(count).fill(-1), done = new Uint8Array(count);
        const over = STEPS.map(([dx, dy]) => dy * w + dx), between = STEPS.map(([dx, dy], q) => q > 7 ? Math.abs(dx) === 2 ? dx / 2 : dy / 2 * w : 0);
        const start = this.indexOf(from), end = to ? this.indexOf(to) : -1, queue = new Heap();
        const shore = kind === 'sea' ? this.shores() : null;
        const toll = i => {
            if (kind === 'sea') return wet[i] ? shore[i] <= 2 ? 3 : shore[i] <= 4 ? 1.6 : 1 : 30;
            if (kind === 'river' && (river[i] || wet[i])) return 0.25;
            if (wet[i]) return 30;
            return used[i] === 1 ? 0.4 * hard[i] : used[i] ? 1.25 * hard[i] : hard[i];
        };
        const tolls = new Float32Array(count);
        for (let i = 0; i < count; i++) if (hard[i]) tolls[i] = toll(i);
        cost[start] = 0;
        queue.push(0, start);
        while (queue.size) {
            const i = queue.pop();
            if (done[i]) continue;
            done[i] = 1;
            if (i === end) break;
            const c = i % w, r = (i - c) / w, here = tolls[i];
            const longs = LONGS;
            for (let q = 0; q < 16; q++) longs[q] = Math.hypot(STEPS[q][0] * narrow[r], STEPS[q][1]) * KM * stride;
            for (let q = 0; q < 16; q++) {
                const x = c + STEPS[q][0], y = r + STEPS[q][1];
                if (x < 0 || x >= w || y < 0 || y >= h) continue;
                const j = i + over[q];
                if (done[j] || !hard[j]) continue;
                const long = longs[q];
                let sum = here, parts = 1, crosses = 0;
                if (q > 7) {
                    // The two places a long step passes between.
                    const one = i + between[q], two = j - (one - i);
                    if (!hard[one] || !hard[two]) continue;
                    sum += tolls[one] + tolls[two];
                    parts = 3;
                    if (kind === 'land') crosses = Math.max(river[one], river[two]);
                }
                let price = (sum + tolls[j]) / (parts + 1) * long;
                if (kind !== 'sea' && !(kind === 'river' && (river[i] || wet[i]) && (river[j] || wet[j]))) {
                    const climb = Math.abs(km[j] - km[i]), grade = Math.min(0.25, climb / long);
                    if (!wet[i] && !wet[j]) price += climb * (55 + 900 * grade) * (used[j] === 1 ? 0.5 : 1);
                    if (wet[i] !== wet[j]) price += 60;
                    // A ford or a bridge, unless there is one already.
                    if (kind === 'land') {
                        crosses = Math.max(crosses, river[j]);
                        if (crosses && !river[i]) price += (18 + 150 * Math.sqrt(crosses / 255)) * (used[j] === 1 ? 0.15 : 1);
                        if (river[i] && river[j]) price += 3 * long;
                    }
                }
                const next = cost[i] + price;
                if (next >= cost[j]) continue;
                cost[j] = next;
                if (before) before[j] = i;
                queue.push(next, j);
            }
        }
        if (!to) return cost;
        if (cost[end] === Infinity) return null;
        const cells = [];
        for (let i = end; i >= 0; i = before[i]) cells.push(i);
        return cells.reverse();
    }

    /** How many places each water is from land, up to five. */
    shores() {
        const { w, h, wet } = this, out = new Uint8Array(w * h).fill(5);
        for (let i = 0; i < out.length; i++) if (!wet[i]) out[i] = 0;
        for (let pass = 1; pass < 5; pass++) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
            const i = r * w + c;
            if (out[i] > pass && (c && out[i - 1] === pass - 1 || c < w - 1 && out[i + 1] === pass - 1 || r && out[i - w] === pass - 1 || r < h - 1 && out[i + w] === pass - 1)) out[i] = pass;
        }
        return out;
    }

    /** Later ways go where this one went, and have no reason to make their own beside it. */
    tread(cells) {
        const mark = (x, y, how) => {
            const tile = y >= 0 && y < H && this.tiles.get(tileOf(x, y));
            if (!tile) return;
            const at = (y & 255) * TILE + (x & 255);
            if (tile.used[at] !== 1) tile.used[at] = how;
        };
        const each = act => {
            for (let k = 0; k < cells.length; k++) {
                const p = this.placeOf(cells[k]), q = this.placeOf(cells[Math.max(0, k - 1)]);
                act(Math.floor(p.x), Math.floor(p.y));
                act(Math.floor((p.x + q.x) / 2), Math.floor((p.y + q.y) / 2));
            }
        };
        each((x, y) => mark(x, y, 1));
        each((x, y) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) mark(x + dx, y + dy, 2); });
    }
}

/** A line without the points that hardly turn it. */
function thinned(line) {
    const keep = new Uint8Array(line.length);
    keep[0] = keep[line.length - 1] = 1;
    const spans = [[0, line.length - 1]];
    while (spans.length) {
        const [a, b] = spans.pop(), p = line[a], q = line[b], long = Math.hypot(q.x - p.x, q.y - p.y);
        let most = 0.12, at = -1;
        for (let i = a + 1; i < b; i++) {
            const off = long < 1e-6 ? Math.hypot(line[i].x - p.x, line[i].y - p.y)
                : Math.abs((q.x - p.x) * (p.y - line[i].y) - (p.x - line[i].x) * (q.y - p.y)) / long;
            if (off > most) { most = off; at = i; }
        }
        if (at < 0) continue;
        keep[at] = 1;
        spans.push([a, at], [at, b]);
    }
    return line.filter((_, i) => keep[i]);
}

/** The cheapest first, and of two as cheap the one with the lower number. */
class Heap {
    constructor() { this.keys = []; this.values = []; }
    get size() { return this.keys.length; }
    push(key, value) {
        const { keys, values } = this;
        let i = keys.length;
        while (i > 0) {
            const up = (i - 1) >> 1;
            if (keys[up] < key || keys[up] === key && values[up] <= value) break;
            keys[i] = keys[up]; values[i] = values[up];
            i = up;
        }
        keys[i] = key; values[i] = value;
    }
    pop() {
        const { keys, values } = this, top = values[0], key = keys.pop(), value = values.pop();
        if (!keys.length) return top;
        for (let i = 0; ;) {
            let down = 2 * i + 1;
            if (down < keys.length - 1 && (keys[down + 1] < keys[down] || keys[down + 1] === keys[down] && values[down + 1] < values[down])) down++;
            if (down >= keys.length || keys[down] > key || keys[down] === key && values[down] >= value) { keys[i] = key; values[i] = value; return top; }
            keys[i] = keys[down]; values[i] = values[down];
            i = down;
        }
    }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = ({ data }) => self.postMessage(waysOver(new Map(data.tiles), data.lines, data.towns, data.rivers));
}
