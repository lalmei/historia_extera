// An open sea along the four edges of a map cut out of a planet.
// @ts-check
import { fromPlanet, toPlanet } from './frame.mjs';

/** In metres. The detail that is drawn later raises isles out of a sea that is less deep. */
const DEEP = -900;
/** How far around a sunk land its shallows go too, in cells. */
const SHALLOWS = 8;
/** How far inside the edge the sea floor rises again, in cells. */
const SLOPE = 14;
/** Cells looked at beyond the end of the map: the detail of its last pixels reads them. */
const MORE = 8;

/**
 * Sinks every piece of land that reaches into the edge of a part, whole, so that no isle is cut in two by the end of the map.
 * Its ground goes down from the depth of the sea around it to the usual depth of that sea. The pieces that lie inside stay as they are.
 * @param {{ w: number, h: number, heightM: Int16Array, ocean: Uint8Array, water: Uint8Array }} raster changed in place
 * @param {import('./frame.mjs').Part} part
 * @param {number} across width of the edge in the west and east, as a share of the map
 * @param {number} down the same in the north and south
 * @returns {{ sunk: (px: number, py: number) => boolean, largest: number }} whether a place of the planet was sunk, and the
 *   largest piece among them as a share of the land of the map
 */
export function openSea(raster, part, across, down) {
  const { w, h, heightM, ocean, water } = raster;
  /** @param {number} px @param {number} py */
  const cell = (px, py) => Math.min(h - 1, Math.max(0, Math.floor(py * h))) * w + ((Math.floor(px * w) % w) + w) % w;
  const gone = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  /** @param {number} at @param {(next: number) => void} visit */
  const around = (at, visit) => {
    const x = at % w, y = (at - x) / w;
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = -1; i <= 1; i++) visit(j * w + ((x + i + w) % w));
  };
  let land = 0, largest = 0;
  /** @type {number[]} */
  const deep = [];
  const cells = [], cols = Math.ceil((part.w / 1024) * w), rows = Math.ceil((part.h / 512) * h);
  for (let j = -MORE; j <= rows + MORE; j++) for (let i = -MORE; i <= cols + MORE; i++) {
    const u = i / cols, v = j / rows, at = cell(...toPlanet(part, u, v));
    if (ocean[at]) { deep.push(heightM[at]); continue; }
    land++;
    if (u < across || u > 1 - across || v < down || v > 1 - down) cells.push(at);
  }
  /** @type {number[]} */
  const all = [];
  for (const start of cells) {
    if (seen[start]) continue;
    const piece = [start];
    seen[start] = 1;
    let inside = 0;
    for (let head = 0; head < piece.length; head++) {
      const at = piece[head], [u, v] = fromPlanet(part, ((at % w) + 0.5) / w, (Math.floor(at / w) + 0.5) / h);
      if (u >= across && u <= 1 - across && v >= down && v <= 1 - down) inside++;
      around(at, (next) => { if (!ocean[next] && !seen[next]) { seen[next] = 1; piece.push(next); } });
    }
    largest = Math.max(largest, inside / land);
    for (const at of piece) { gone[at] = 1; all.push(at); }
  }
  // From its coast inwards, each cell takes the depth of the sea it was reached from.
  let edge = all.filter((at) => {
    let coast = false;
    around(at, (next) => { coast ||= !gone[next]; });
    return coast;
  });
  const left = Uint8Array.from(gone), usual = deep.sort((a, b) => a - b)[deep.length >> 1] ?? -3000;
  for (let ring = 1; edge.length; ring++) {
    /** @type {number[]} */
    const next = [], depths = edge.map((at) => {
      let sum = 0, n = 0;
      around(at, (other) => { if (!left[other] && ocean[other]) { sum += heightM[other]; n++; } });
      const near = n ? sum / n : -200;
      return near + (usual - near) * Math.min(1, ring / 12);
    });
    edge.forEach((at, i) => { heightM[at] = Math.min(-50, Math.round(depths[i])); ocean[at] = 1; water[at] = 1; left[at] = 0; });
    for (const at of edge) around(at, (other) => { if (left[other] === 1) { left[other] = 2; next.push(other); } });
    edge = next;
  }
  // No shallows in the edge, nor where a land was, unless a land that stays is near.
  const reach = new Uint8Array(w * h);
  let front = all;
  for (const at of all) reach[at] = 1;
  for (let ring = 0; ring < SHALLOWS; ring++) {
    /** @type {number[]} */
    const next = [];
    for (const at of front) around(at, (other) => { if (!reach[other] && ocean[other]) { reach[other] = 1; next.push(other); } });
    front = next;
  }
  for (let j = -MORE; j <= rows + MORE; j++) for (let i = -MORE; i <= cols + MORE; i++) {
    const u = i / cols, v = j / rows, at = cell(...toPlanet(part, u, v));
    // How far inside the edge, in cells. The shallows there go down little by little, or an isle would end in a straight line.
    const inside = Math.min((u - across) * cols, (1 - across - u) * cols, (v - down) * rows, (1 - down - v) * rows);
    if (inside <= 0) reach[at] = 1;
    else if (!reach[at] && inside < SLOPE && ocean[at]) heightM[at] = Math.min(heightM[at], Math.round(DEEP * (1 - inside / SLOPE)));
  }
  for (let at = 0; at < reach.length; at++) {
    if (!reach[at] || !ocean[at] || heightM[at] <= DEEP) continue;
    let coast = false;
    around(at, (next) => { coast ||= !ocean[next]; });
    if (!coast) heightM[at] = DEEP;
  }
  return { sunk: (px, py) => gone[cell(px, py)] === 1, largest };
}
