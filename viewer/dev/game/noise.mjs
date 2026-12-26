// Smooth noise between -1 and 1 on a flat map, which may close on itself from east to west.
// @ts-check

/** @param {number} x @param {number} y @param {number} seed */
function corner(x, y, seed) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const COS = Float64Array.from({ length: 256 }, (_, i) => Math.cos((i / 256) * 2 * Math.PI));
const SIN = Float64Array.from({ length: 256 }, (_, i) => Math.sin((i / 256) * 2 * Math.PI));
const ease = (/** @type {number} */ t) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * @param {number} width where the map closes on itself, or 0
 * @param {number} wave the size of one bump, in the units of x and y
 * @param {number} seed
 */
export function noise(width, wave, seed) {
  // A whole number of bumps, or the seam would show.
  const cells = width ? Math.max(3, Math.round(width / wave)) : 0, k = cells ? cells / width : 1 / wave;
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    const u = x * k, v = y / wave, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    const wrap = (/** @type {number} */ n) => (cells ? ((n % cells) + cells) % cells : n);
    const slope = (/** @type {number} */ di, /** @type {number} */ dj) => {
      const a = corner(wrap(i + di), j + dj, seed) & 255;
      return COS[a] * (fx - di) + SIN[a] * (fy - dj);
    };
    const sx = ease(fx), sy = ease(fy);
    const north = slope(0, 0) + sx * (slope(1, 0) - slope(0, 0)), south = slope(0, 1) + sx * (slope(1, 1) - slope(0, 1));
    return 1.5 * (north + sy * (south - north));
  };
}
export const smooth = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
