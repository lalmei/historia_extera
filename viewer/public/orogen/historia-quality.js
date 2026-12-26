// Historia Extera, 2026-12-25. How much the globe and the relief ask of a computer. The reader chooses a level, or leaves
// it to the page, which starts from the graphics card and goes down a level when the picture does not keep up.

/**
 * pixels: the most drawn for each of the page's own, at rest; moving: the share of them drawn while the view moves;
 * shades: the dots of the shadows' picture, a side; soft: whether shadows have soft edges; folds: the detail of clouds;
 * tiles and keep: the tiles wanted for a view, and kept; painted: the pixels of a tile's picture, a side;
 * paintMs: the time a frame may spend on such pictures.
 */
export const LEVELS = {
    high: { pixels: 1.5, moving: 1, shades: 2048, soft: true, folds: 6, tiles: 130, keep: 260, painted: 512, paintMs: 14 },
    medium: { pixels: 1.25, moving: 0.75, shades: 1024, soft: true, folds: 3, tiles: 90, keep: 170, painted: 512, paintMs: 10 },
    low: { pixels: 1, moving: 0.6, shades: 1024, soft: false, folds: 0, tiles: 56, keep: 100, painted: 256, paintMs: 7 },
};
const ORDER = ['high', 'medium', 'low'];
const KEY = 'historia-extera.quality.found';
/** Slower than this a frame, in milliseconds, the picture does not keep up. */
const SLOW = 27, FRAMES = 30;

/** The level to start with for a graphics card, from its name, and the number of processor cores. */
export function firstLevel(card, cores = 4) {
    if (/swiftshader|llvmpipe|basic render|software/i.test(card)) return 'low';
    if (weakCard(card) || cores <= 4) return 'medium';
    return 'high';
}
/** Whether it is one that shares the processor's memory. */
export const weakCard = card => /intel(?!.*\barc\b)|radeon\(tm\) graphics|vega \d+ graphics|mali|adreno|powervr|videocore/i.test(card);

/** The name of a card without what the browser adds: "ANGLE (Intel, Intel(R) UHD Graphics 630 (0x3E9B) Direct3D11 …)". */
export function cardName(text) {
    const inside = /^ANGLE \([^,]*, (.*?)(?: \(0x[0-9a-f]+\))?(?: Direct3D.*| OpenGL.*| Metal.*|, .*)?\)$/i.exec(text)?.[1] ?? text;
    return inside.replace(/^ANGLE Metal Renderer: /, '').replace(/\((?:R|TM)\)/gi, '').replace(/\s+/g, ' ').trim();
}

/** Tells from the time between frames that a level is too much. Loading and other hitches do not count: most frames must be slow. */
export function pace(slow = SLOW, frames = FRAMES) {
    let last = NaN, times = [];
    return {
        /** A frame drawn while the view moves, or `false` for any other. Gives true once it is too slow. */
        frame(now, moving) {
            const took = now - last;
            last = moving ? now : NaN;
            if (!moving || !(took < 1000)) return false;
            times.push(took);
            if (times.length < frames) return false;
            const usual = times.sort((a, b) => a - b)[Math.floor(frames / 3)];
            times = [];
            return usual > slow;
        },
        forget() { last = NaN; times = []; },
    };
}

/** The quality of one page's pictures. `renderer` is three.js's. */
export function qualityFor(renderer) {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const card = cardName(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''));
    let found, chosen = 'auto';
    // Another card in the same computer starts afresh.
    try { const kept = JSON.parse(localStorage.getItem(KEY)); if (kept?.card === card && LEVELS[kept.level]) found = kept.level; } catch { /* none kept */ }
    found ??= firstLevel(card, navigator.hardwareConcurrency);
    const watch = pace();
    const quality = {
        card,
        weak: weakCard(card),
        get level() { return chosen === 'auto' ? found : chosen; },
        get now() { return LEVELS[quality.level]; },
        choose(level) { chosen = LEVELS[level] ? level : 'auto'; watch.forget(); },
        /** Every frame that is drawn. Gives true when the level has gone down. */
        frame(now, moving) {
            if (!watch.frame(now, moving) || chosen !== 'auto' || found === 'low') return false;
            found = ORDER[ORDER.indexOf(found) + 1];
            try { localStorage.setItem(KEY, JSON.stringify({ card, level: found })); } catch { /* not kept */ }
            return true;
        },
    };
    return quality;
}
