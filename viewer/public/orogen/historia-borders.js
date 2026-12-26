// Historia Extera, 2026-12-25. The chronicle holds land by squares of its grid. This gives each square the shape its ground
// suggests, so that borders run along rivers, crests and coasts. A square keeps its heart and its towns, and the land between
// hearts goes to whichever reaches it more easily, settled squares first. It is drawing: who holds which square is unchanged.
import { noise, riverGrid } from './historia-ground.js';

/** The part of a square's width that is always its own, and how much land a square without a town needs to have a heart. */
const HEART = 0.16, SHORE = 0.4;
/** Costs are in parts of a square's width. Empty squares, and those nobody ever holds, set out later than settled ones. */
const UNITS = 400, EMPTY = 0.15, UNHELD = 0.35, CREST = 16;

/** Heights less those around them, in kilometres: crests stand out, and high plains do not. */
function crestsOf(km, sea, w, h, reach = 4) {
    const across = new Float32Array(w * h), mean = new Float32Array(w * h), size = 2 * reach + 1;
    const high = i => sea[i] ? 0 : km[i];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -reach; d <= reach; d++) sum += high(y * w + (x + d + w) % w);
        across[y * w + x] = sum / size;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -reach; d <= reach; d++) sum += across[Math.max(0, Math.min(h - 1, y + d)) * w + x];
        mean[y * w + x] = Math.max(0, high(y * w + x) - sum / size);
    }
    return mean;
}

/**
 * The square each place belongs to, counted from one, on the grid of the heights.
 * @param land { w, h, km, sea } heights in kilometres and what is open sea
 * @param squares { cols, rows, wraps, held, towns } where towns are pairs of fractions of the world
 */
export function provincesOf({ w, h, km, sea }, { cols, rows, wraps, held, towns }, river) {
    const owner = new Uint16Array(w * h), cost = new Int32Array(w * h).fill(0x7fffffff), queue = [[]];
    const crest = crestsOf(km, sea, w, h), scale = river.width / w;
    const squareAt = (x, y) => Math.floor((y + 0.5) / h * rows) * cols + Math.floor((x + 0.5) / w * cols);
    const dry = new Uint32Array(cols * rows), settled = new Uint8Array(cols * rows), enough = SHORE * w * h / (cols * rows);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!sea[y * w + x]) dry[squareAt(x, y)]++;
    for (let t = 0; t < towns.length; t += 2) settled[Math.floor(towns[t + 1] * rows) * cols + Math.floor(towns[t] * cols)] = 1;
    const start = (x, y, late = 0) => {
        const i = y * w + x;
        if (cost[i] <= late) return;
        owner[i] = squareAt(x, y) + 1;
        cost[i] = late;
        (queue[late] ??= []).push(i);
    };
    const inHeart = share => Math.abs(share - Math.floor(share) - 0.5) < HEART / 2;
    for (let y = 0; y < h; y++) if (inHeart((y + 0.5) / h * rows))
        for (let x = 0; x < w; x++) if (inHeart((x + 0.5) / w * cols)) {
            const square = squareAt(x, y);
            // A square of sea with a strip of shore leaves it to those behind it.
            if (settled[square] || dry[square] >= enough) start(x, y, settled[square] ? 0 : UNITS * (held[square] ? EMPTY : UNHELD));
        }
    for (let t = 0; t < towns.length; t += 2) {
        const col = Math.floor(towns[t] * cols), row = Math.floor(towns[t + 1] * rows);
        const cx = Math.floor(towns[t] * w), cy = Math.floor(towns[t + 1] * h);
        for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
            if (x < 0 || x >= w || y < 0 || y >= h) continue;
            if (squareAt(x, y) === row * cols + col) start(x, y);
        }
    }

    const wander = (x, y) => {
        const longitude = 2 * Math.PI * (x + 0.5) / w, latitude = Math.PI * (0.5 - (y + 0.5) / h);
        const X = 6371 * Math.cos(latitude) * Math.cos(longitude), Y = 6371 * Math.cos(latitude) * Math.sin(longitude), Z = 6371 * Math.sin(latitude);
        return noise(X / 260, Y / 260, Z / 260, 401) + 0.8 * noise(X / 110, Y / 110, Z / 110, 402) + 0.5 * noise(X / 50, Y / 50, Z / 50, 403);
    };
    // How dear it is to enter each place.
    const across = UNITS * cols / w, down = UNITS * rows / h, aslant = Math.hypot(across, down), toll = new Uint16Array(w * h), rough = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, at = Math.floor((y + 0.5) * scale) * river.width + Math.floor((x + 0.5) * scale);
        // Level ground has no reason for a border here or there. The noise keeps it from being a straight line.
        rough[i] = sea[i] ? 1.6 : Math.exp(3.2 * wander(x, y)) + CREST * Math.min(1, crest[i]);
        if (!sea[i] && river.far[at] < Math.min(80, river.pixelKm * scale * 0.75)) toll[i] = UNITS * (0.3 + 0.4 * Math.sqrt(river.size[at]));
    }
    for (let now = 0; now < queue.length; now++) {
        const due = queue[now];
        if (!due) continue;
        for (let k = 0; k < due.length; k++) {
            const i = due[k];
            if (cost[i] !== now) continue;
            const x = i % w;
            const enter = (j, step) => {
                const next = now + Math.max(1, Math.round(step * rough[j])) + toll[j];
                if (next >= cost[j]) return;
                cost[j] = next;
                owner[j] = owner[i];
                (queue[next] ??= []).push(j);
            };
            for (let dx = -1; dx <= 1; dx++) {
                const nx = wraps ? (x + dx + w) % w : x + dx;
                if (nx < 0 || nx >= w) continue;
                const j = i - x + nx, step = dx ? aslant : down;
                if (dx) enter(j, across);
                if (j >= w) enter(j - w, step);
                if (j < w * (h - 1)) enter(j + w, step);
            }
        }
        queue[now] = undefined;
    }
    return owner;
}

/**
 * The lines between provinces, cut where three meet, so that any set of them can be outlined later.
 * @param label the province of each place, 0 where nobody will ever hold it
 * @returns lines with both sides, and what lies across the date line for those that run along it. Places are 0 to 100.
 */
export function linesOf(label, w, h, wraps, bend) {
    const at = (x, y) => x < 0 || x >= w || y < 0 || y >= h ? 0 : label[y * w + x];
    const wide = w + 1, seen = new Uint8Array(2 * wide * (h + 1));
    // Edges leave a corner eastward (0) or southward (1). Each has a province on either side.
    const sides = (x, y, south) => south ? [at(x - 1, y), at(x, y)] : [at(x, y - 1), at(x, y)];
    const there = (x, y, south) => {
        if (x < 0 || y < 0 || x > w || y > h || (south ? y === h : x === w)) return false;
        const [a, b] = sides(x, y, south);
        return a !== b;
    };
    /** The edges at a corner, as [x, y, south, the corner at their other end]. */
    const around = (x, y) => [[x, y, 0, x + 1, y], [x, y, 1, x, y + 1], [x - 1, y, 0, x - 1, y], [x, y - 1, 1, x, y - 1]]
        .filter(([ex, ey, south]) => there(ex, ey, south));
    const rim = (x, y) => x === 0 || x === w || y === 0 || y === h;
    const lines = [];
    const follow = (x, y, edge) => {
        const points = [x, y], [a, b] = sides(edge[0], edge[1], edge[2]), first = y * wide + x;
        let along;
        for (;;) {
            const [ex, ey, south, nx, ny] = edge;
            seen[2 * (ey * wide + ex) + south] = 1;
            points.push(nx, ny);
            if (south && (ex === 0 || ex === w)) along = wraps ? at(ex ? 0 : w - 1, ey) : 0;
            else if (!south && (ey === 0 || ey === h)) along = a || b;       // the edge of the map is no border
            if (rim(nx, ny) || ny * wide + nx === first) break;
            const next = around(nx, ny);
            if (next.length !== 2) break;
            edge = next.find(([qx, qy, qs]) => !seen[2 * (qy * wide + qx) + qs]);
            if (!edge) break;
        }
        const last = points.at(-1) * wide + points.at(-2);
        // Islets of a pixel or three would be nothing but outline.
        if (first === last && points.length < 24) return;
        lines.push({ a, b, along, first, last, points: along === undefined ? bend(points, first === last) : points });
    };
    for (const corners of [true, false]) for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
        if (!there(x, y, 0) && !there(x, y, 1) && !there(x - 1, y, 0) && !there(x, y - 1, 1)) continue;
        const edges = around(x, y);
        if (corners && edges.length === 2 && !rim(x, y)) continue;
        for (const edge of edges) if (!seen[2 * (edge[1] * wide + edge[0]) + edge[2]]) follow(x, y, edge);
    }
    for (const line of lines) line.points = Float32Array.from(line.points, (v, i) => 100 * v / (i % 2 ? h : w));
    return lines;
}

/** Puts a line of corners on the river beside it, and rounds the rest. Ends stay, as other lines meet there. */
export function bender(rivers, river, w, h, sea) {
    const scale = river.width / w, pixelKm = river.pixelKm * scale, near = 3.2 * pixelKm;
    const wet = (x, y) => sea[Math.max(0, Math.min(h - 1, y)) * w + (x + w) % w];
    return (points, closed) => {
        const count = points.length / 2, fixed = new Uint8Array(count);
        let line = Float64Array.from(points);
        for (let i = closed ? 0 : 1; i < count - 1; i++) {
            const x = points[2 * i], y = points[2 * i + 1];
            if (wet(x, y) || wet(x - 1, y) || wet(x, y - 1) || wet(x - 1, y - 1)) continue;
            const cell = Math.min(river.width / 2 - 1, Math.floor(y * scale)) * river.width + Math.floor(x * scale) % river.width;
            if (river.far[cell] > near) continue;
            const s = 5 * river.which[cell], x1 = rivers[s] * w, y1 = rivers[s + 1] * h, dx = rivers[s + 2] * w - x1, dy = rivers[s + 3] * h - y1;
            const narrow = Math.sin(Math.PI * y / h) ** 2, long = dx * dx * narrow + dy * dy;
            const t = long ? Math.max(0, Math.min(1, ((x - x1) * dx * narrow + (y - y1) * dy) / long)) : 0;
            const nx = x1 + t * dx, ny = y1 + t * dy;
            if (Math.hypot((nx - x) * Math.sqrt(narrow), ny - y) * pixelKm > near) continue;
            line[2 * i] = nx;
            line[2 * i + 1] = ny;
            fixed[i] = 1;
        }
        if (closed) { line[2 * count - 2] = line[0]; line[2 * count - 1] = line[1]; }
        for (let pass = 0; pass < 6; pass++) {
            const next = line.slice();
            for (let i = 1; i < count - 1; i++) {
                if (fixed[i]) continue;
                for (let c = 0; c < 2; c++) next[2 * i + c] = (line[2 * i - 2 + c] + 2 * line[2 * i + c] + line[2 * i + 2 + c]) / 4;
            }
            line = next;
        }
        // Points that hardly turn the line are not worth their ink.
        const kept = [line[0], line[1]];
        for (let i = 1; i < count - 1; i++) {
            const [px, py] = kept.slice(-2), x = line[2 * i], y = line[2 * i + 1], qx = line[2 * i + 2], qy = line[2 * i + 3];
            const long = Math.hypot(qx - px, qy - py);
            const off = long ? Math.abs((x - px) * (qy - py) - (y - py) * (qx - px)) / long : Math.hypot(x - px, y - py);
            if (off > 0.12) kept.push(x, y);
        }
        kept.push(line[2 * count - 2], line[2 * count - 1]);
        return kept;
    };
}

/**
 * @param land { w, h, km, sea } on a grid half as fine as `coast`, the open sea on its own
 * @param squares also `held`, a 1 for each square that somebody holds in some year
 */
export function bordersOf(land, coast, squares, rivers) {
    const river = riverGrid(rivers), province = provincesOf(land, squares, river);
    const w = 2 * land.w, h = 2 * land.h, label = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, square = province[(y >> 1) * land.w + (x >> 1)];
        if (!coast[i] && squares.held[square - 1]) label[i] = square;
    }
    return { w: land.w, h: land.h, province, lines: linesOf(label, w, h, squares.wraps, bender(rivers, river, w, h, coast)) };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = ({ data }) => self.postMessage(bordersOf(data.land, data.coast, data.squares, data.rivers));
}
