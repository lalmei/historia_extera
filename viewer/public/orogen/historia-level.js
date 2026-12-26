// Historia Extera, 2026-12-25. Level ground for the towns of historia-land.js, which would hang on slopes no town stands on.

/** How far beyond a town the ground is back to its own shape, in the town's own reach. */
const SLOPE = 1.75;
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const smooth = t => t * t * (3 - 2 * t);

/**
 * The ground of a window with level places for the towns that are wide enough to show in it.
 * @param sites { u, v, reach, level }, the level as a promise
 * @returns the same ground, or a copy of its heights and waters
 */
export async function levelled(ground, { W, x0, y0, w, h }, sites, radius, cell) {
    const pixel = 2 * Math.PI * radius / W, near = [];
    for (const site of sites) {
        if (site.reach < cell * pixel) continue;
        const narrow = Math.max(0.05, Math.sin(Math.PI * site.v)), down = site.reach * SLOPE / pixel, across = down / narrow;
        const y = site.v * W / 2 - y0;
        let x = site.u * W - x0;
        x -= W * Math.round((x - w / 2) / W);
        if (x + across > 0 && x - across < w && y + down > 0 && y - down < h) near.push({ site, narrow, down, across, x, y });
    }
    if (!near.length) return ground;
    const levels = await Promise.all(near.map(({ site }) => site.level()));
    const out = { ...ground, h: Float32Array.from(ground.h), sea: ground.sea.slice(), wat: ground.wat.slice() };
    for (let i = 0; i < out.h.length; i++) if (ground.sea[i]) out.h[i] = 0;
    near.forEach(({ site, narrow, down, across, x, y }, k) => {
        for (let r = Math.max(0, Math.floor(y - down)); r < Math.min(h, y + down); r++) for (let c = Math.max(0, Math.floor(x - across)); c < Math.min(w, x + across); c++) {
            const a = (c + 0.5 - x) * narrow, b = r + 0.5 - y, away = Math.sqrt(a * a + b * b) * pixel / site.reach;
            if (away >= SLOPE) continue;
            const at = r * w + c, share = 1 - smooth(clamp((away - 1) / (SLOPE - 1), 0, 1));
            out.h[at] += (levels[k] - out.h[at]) * share;
            out.sea[at] = 0;
            if (share > 0.5) out.wat[at] = 0;
        }
    });
    return out;
}
