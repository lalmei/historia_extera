// Where each pixel of a game map lies on the planet, and back.
// @ts-check

/**
 * A part of the planet, in pixels of its 1024 x 512 map. The history reads its ground from the centre of the first
 * pixel to the centre of the last, and so does the game, so that a town stands on the same ground in both.
 * @typedef {{ x: number, y: number, w: number, h: number, turned: boolean }} Part
 */
export const MAP = 1024;
/** @type {Part} */
export const wholePlanet = { x: 0, y: 0, w: MAP, h: MAP / 2, turned: false };

/** @param {string} text @param {boolean} turned @returns {Part} */
export function partOf(text, turned) {
  const [x, y, w, h, ...rest] = text.split(',').map(Number);
  if (rest.length || ![x, y, w, h].every(Number.isInteger) || x < 0 || x >= MAP || y < 0 || w < 2 || w > MAP || h < 2 || y + h > MAP / 2) {
    throw new Error('a window is west edge, north edge, width, height, in pixels of a 1024 x 512 map');
  }
  return { x, y, w, h, turned };
}

/**
 * Shares of a part, from 0 to 1, as shares of the planet. The first is not wrapped, so a line across the seam stays whole.
 * @param {Part} part @param {number} u @param {number} v @returns {[number, number]}
 */
export function toPlanet(part, u, v) {
  if (part.turned) [u, v] = [1 - u, 1 - v];
  return [(part.x + u * (part.w - 1) + 0.5) / MAP, (part.y + v * (part.h - 1) + 0.5) / (MAP / 2)];
}

/** The other way, taking the nearest of the places that are one turn of the planet apart. @param {Part} part @param {number} px @param {number} py @returns {[number, number]} */
export function fromPlanet(part, px, py) {
  let u = (px * MAP - 0.5 - part.x) / (part.w - 1);
  const turn = MAP / (part.w - 1);
  u -= turn * Math.round((u - 0.5) / turn);
  const v = (py * (MAP / 2) - 0.5 - part.y) / (part.h - 1);
  return part.turned ? [1 - u, 1 - v] : [u, v];
}

/**
 * A map of `width` pixels of one part. `round`: the whole planet, whose last column touches the first.
 * `cut` keeps one rectangle of that map, exactly as it is on the whole of it.
 * @typedef {{ width: number, height: number, blocks: number, cut?: { x: number, y: number, w: number, h: number } }} Size
 * @param {Part} part @param {Size} size
 */
export function frameOf(part, { width, height, blocks, cut }) {
  const round = part.w === MAP && !cut, whole = part.w === MAP, left = cut?.x ?? 0, up = cut?.y ?? 0;
  // Shares of the part at a pixel.
  /** @type {(c: number, r: number) => [number, number]} */
  const share = (c, r) => 
    [whole ? (left + c + 0.5) / width : (left + c) / (width - 1), whole ? (up + r + 0.5) / height : (up + r) / (height - 1)];
  // On the whole planet the seam closes only if a pixel is a share of the full turn.
  /** @type {(c: number, r: number) => [number, number]} */
  const place = (/** @type {number} */ c, /** @type {number} */ r) => {
    const [u, v] = share(c, r);
    return whole ? [u, v] : toPlanet(part, u, v);
  };
  /** @param {number} px @param {number} py */
  const pixel = (px, py) => {
    if (whole) return [px * width - 0.5 - left, py * height - 0.5 - up];
    const [u, v] = fromPlanet(part, px, py);
    return [u * (width - 1) - left, v * (height - 1) - up];
  };
  const [, first] = place(0, 0), [, last] = place(0, (cut?.h ?? height) - 1);
  return { part, width: cut?.w ?? width, height: cut?.h ?? height, left, up, round, turn: whole ? width : ((width - 1) * MAP) / (part.w - 1), blocksPerPixel: blocks / width, place, pixel, north: 90 - 180 * first, south: 90 - 180 * last };
}

/** @typedef {ReturnType<typeof frameOf>} Frame */
