// What to type into the converter, under the names its own options have.
// @ts-check
import { byLatitude, LEGEND } from '../../public/orogen/v2/js/climate/legend.js';

/** °C at the level of the sea by degrees from the equator, from the bands the converter lists for a map. Beyond 64 it is a guess. */
const SHOWN = { lat: [0, 15, 30, 45, 60, 64, 90], warm: [30, 28, 22, 14, 3, -1, -20] };

/**
 * What to call the edges of a map of a planet of legend. The converter knows one climate: warm at the equator, cold away from
 * it. There the south only gets hotter, so its own latitudes would freeze the desert. The south edge becomes the equator, and
 * the north edge the latitude that brings the warmth between them nearest to the planet's.
 * @param {number} north @param {number} south @returns {[number, number]}
 */
export function legendEdges(north, south) {
  let best = 90, least = Infinity;
  for (let top = 10; top <= 90; top++) {
    let off = 0;
    // The outer tenths are sea.
    for (let k = 0.1; k <= 0.9; k += 0.025) off += (byLatitude(LEGEND.warm, north + (south - north) * k) - byLatitude(SHOWN.warm, top * (1 - k), SHOWN.lat)) ** 2;
    if (off < least) [least, best] = [off, top];
  }
  return [best, 0];
}

/** What the converter is to call the north and the south edge. @param {import('./frame.mjs').Frame} frame @returns {[number, number]} */
export function edgesOf(frame, legend = false) {
  if (legend) return legendEdges(frame.north, frame.south);
  // A part turned upside down has its own pole at the top, whichever half of the planet it came from.
  return frame.part.turned ? [-frame.north, -frame.south] : [frame.north, frame.south];
}

/**
 * The converter stretches the picture from its darkest to its lightest grey before it reads the sea level and the heights.
 * @param {import('./scale.mjs').Scale} scale @param {[number, number]} greys of 65535
 */
export function stretched(scale, [darkest, lightest]) {
  const metres = (/** @type {number} */ grey) => Math.round((grey / 65535 - scale.coast) / scale.metre);
  return { sea: (scale.coast * 65535 - darkest) / (lightest - darkest), lowest: metres(darkest), highest: metres(lightest) };
}

/** @param {{ frame: import('./frame.mjs').Frame, greys: [number, number], scale: import('./scale.mjs').Scale, towns: number, legend?: boolean }} map */
export function settingsText({ frame, scale, greys, towns, legend = false }) {
  const { width, height, blocksPerPixel, round } = frame;
  const [top, bottom] = edgesOf(frame, legend), { sea, lowest, highest } = stretched(scale, greys);
  const lines = [
    ['Heightmap', 'height.tif'],
    ['Blocks per map pixel', String(Math.round(blocksPerPixel * 1000) / 1000)],
    ['Sea level', sea.toFixed(4)],
    ['Inland map (no sea)', 'off'],
    ['World height (blocks)', '1024'],
    null,
    ['Read heights from the GeoTIFF', 'off (its values are shares of grey, not metres)'],
    ['Lowest point (metres)', String(lowest)],
    ['Highest point (metres)', String(highest)],
    ['Metres per heightmap pixel', '0 (with 1 there were no rivers)'],
    null,
    ['Latitude at the top edge', top.toFixed(1)],
    ['Latitude at the bottom edge', bottom.toFixed(1)],
    ['Rainfall picture', 'rain.png'],
    ['Rainfall picture: white means (mm/yr)', '3000'],
    ['Rainfall picture: black means (mm/yr)', '0'],
    null,
    ['Biome picture', 'biomes.png'],
    ['Biome picture: force every pixel', 'on'],
    null,
    ['Terrace smoothing, flat fixes', 'off: the picture has neither terraces nor dead-flat land'],
  ];
  return [
    `${width} x ${height} pixels, ${Math.round(width * blocksPerPixel)} x ${Math.round(height * blocksPerPixel)} blocks${round ? ', the whole planet: its east edge continues at its west edge' : ''}.`,
    'The option names are those of the converter. Everything not listed can stay as it is.', '',
    ...lines.map((line) => (line ? `${line[0]}: ${line[1]}` : '')), '',
    'Rivers, lakes, rocks and ores are left to the converter: height.tif is dry land and sea floor only.',
    ...(towns ? [`towns.csv has the block of each of the ${towns} towns, counted from the north-west corner.`] : []), '',
  ].join('\n');
}
