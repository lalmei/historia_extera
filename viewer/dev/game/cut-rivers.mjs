// The rivers of a planet inside one window of its map.
// @ts-check
const FULL = 65535;

/**
 * Lines of x, y and width as riverLines in public/orogen/historia.js writes them, from 0 to 65535 of the planet and then of
 * the window. A line that leaves the window ends at its edge, and one that comes back begins again there.
 * @param {number[][]} lines
 * @param {number[]} window x, y, width and height in pixels
 * @param {number} W width of the planet's map
 * @param {number} H its height
 */
export function cutRivers(lines, [x0, y0, wide, high], W, H) {
  /** @type {number[][]} */
  const out = [];
  for (const line of lines) for (const shift of [-W, 0, W]) {
    /** @type {number[]} */
    let kept = [];
    const flush = () => {
      if (kept.length >= 6) out.push(kept);
      kept = [];
    };
    /** @param {number} i */
    const at = (i) => [((line[i] / FULL) * (W - 1) + shift - x0) / (wide - 1), ((line[i + 1] / FULL) * (H - 1) - y0) / (high - 1), line[i + 2]];
    for (let i = 0; i + 5 < line.length; i += 3) {
      // Across the seam of the planet's own map.
      if (Math.abs(line[i + 3] - line[i]) > FULL / 2) { flush(); continue; }
      const a = at(i), b = at(i + 3);
      let first = 0, last = 1, seen = true;
      for (const axis of [0, 1]) {
        const step = b[axis] - a[axis];
        if (step === 0) { seen &&= a[axis] >= 0 && a[axis] <= 1; continue; }
        const ends = [-a[axis] / step, (1 - a[axis]) / step].sort((p, q) => p - q);
        first = Math.max(first, ends[0]);
        last = Math.min(last, ends[1]);
      }
      if (!seen || first >= last) { flush(); continue; }
      /** @param {number} t */
      const push = (t) => {
        const p = a.map((v, k) => v + (b[k] - v) * t);
        kept.push(Math.round(Math.min(1, Math.max(0, p[0])) * FULL), Math.round(Math.min(1, Math.max(0, p[1])) * FULL), Math.round(p[2]));
      };
      if (first > 0) flush();
      if (!kept.length) push(first);
      push(last);
      if (last < 1) flush();
    }
    flush();
  }
  return out;
}
