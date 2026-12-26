// Heights as shares of a grey picture, in proportion to real metres. The converter turns them into blocks.
// @ts-check

/** The highest mountains stand between these two heights, in metres. White is the second. */
export const PEAKS = [3500, 5000];
/** Hills and river beds are thought of in blocks, for a world of the usual height that the picture fills. */
export const BLOCKS = 1024;

/** @param {{ coast: number, top: number }} world the grey of the coast, and the highest ground of the map in metres */
export function scaleOf({ coast, top }) {
  const [from, to] = PEAKS, metre = (1 - coast) / to, block = 1 / BLOCKS, deep = coast * 0.95;
  // Below `from` in proportion. Above it, squeezed without a kink, unless the map has nothing above `to`.
  const squeeze = (/** @type {number} */ m) =>
    (m <= from || top <= to ? Math.min(m, to) : to - (to - from) * Math.exp(-(m - from) / (to - from)));
  return {
    coast, block, metre,
    /** What black stands for, in metres. The deep sea is squeezed too: it is as empty at 2 km as at 6. */
    lowest: -coast / metre,
    /** Land is a block above the sea at least, and the sea a block below, so that no rounding moves the coast. @param {number} m @param {boolean} sea */
    grey: (m, sea) => (sea
      ? coast - Math.max(block, deep * (1 - Math.exp((Math.min(0, m) * metre) / deep)))
      : coast + Math.max(block, squeeze(m) * metre)),
  };
}

/** @typedef {ReturnType<typeof scaleOf>} Scale */
export const to16 = (/** @type {number} */ grey) => Math.round(Math.min(1, Math.max(0, grey)) * 65535);
