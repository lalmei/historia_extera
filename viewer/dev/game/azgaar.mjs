// The same map in the JSON layout of Azgaar's Fantasy Map Generator 1.156: a grid of cells with their climate,
// and the rivers, realms and towns on them. Written from the shape of a file the generator saved.
// @ts-check
import Delaunator from '../../public/orogen/vendor/delaunator/index.js';

/** The generator's own biomes, in its order, and which of the converter's each stands for. */
const BIOMES = /** @type {[string, string, string[]][]} */ ([
  ['Marine', '#466eab', ['Ocean']], ['Hot desert', '#fbe79f', ['Desert', 'Badlands', 'Salt flats']], ['Cold desert', '#b5b887', ['Cold steppe']],
  ['Savanna', '#d2d082', ['Savanna', 'Shrubland']], ['Grassland', '#c8d68f', ['Temperate grassland', 'Mediterranean scrub']],
  ['Tropical seasonal forest', '#b6d95d', ['Monsoon forest']], ['Temperate deciduous forest', '#29bc56', ['Temperate forest']],
  ['Tropical rainforest', '#7dcb35', ['Tropical rainforest']], ['Temperate rainforest', '#409c43', ['Temperate rainforest', 'Redwood forest']],
  ['Taiga', '#4b6b32', ['Boreal forest', 'Conifer forest']], ['Tundra', '#96784b', ['Tundra', 'Alpine']], ['Glacier', '#d5e7eb', []], ['Wetland', '#0b9131', ['Marsh']],
]);
/** Land begins at 20 and ends at 100, which stands for 5,000 m with this exponent. */
const EXPONENT = Math.log(5000) / Math.log(82);

/**
 * The map in the older layout, of version 1.110, for programs written before the biomes moved from a table of columns beside
 * the pack into a list inside it. @param {any} map what azgaarOf makes @param {[number, number]} edges latitudes north and south
 */
export function olderLayout(map, [north, south]) {
  const { biomes, ...pack } = map.pack, column = (/** @type {string} */ key) => biomes.map((/** @type {any} */ b) => b[key]);
  return {
    info: { ...map.info, version: '1.110' },
    settings: map.settings,
    mapCoordinates: { ...map.mapCoordinates, latT: Math.round((north - south) * 100) / 100, latN: Math.round(north * 100) / 100, latS: Math.round(south * 100) / 100 },
    pack: { ...pack, cells: pack.cells.map((/** @type {any} */ c) => ({ ...c, routes: {} })) },
    grid: { ...map.grid, cellsDesired: map.grid.cells.length },
    biomesData: { i: column('i'), name: column('name'), color: column('color'), habitability: column('habitability'),
      iconsDensity: column('iconsDensity'), icons: biomes.map(() => []), cost: column('cost') },
    notes: [], nameBases: map.nameBases,
  };
}

/**
 * @param {{ name: string, seed: number, frame: import('./frame.mjs').Frame, cells?: number,
 *   metres: (x: number, y: number) => number, warm: (x: number, y: number) => number, rain: (x: number, y: number) => number,
 *   biome: (x: number, y: number) => string, realm: (x: number, y: number) => string | undefined,
 *   towns: import('./towns.mjs').Town[], realms: { id: string, name: string }[], lines: import('./rivers.mjs').Line[] }} map
 *   everything by place, in pixels of the frame
 */
export function azgaarOf({ name, seed, frame, cells = 20_000, metres, warm, rain, biome, realm, towns, realms, lines }) {
  const width = 1920, height = Math.round((width * frame.height) / frame.width);
  const cols = Math.round(Math.sqrt((cells * width) / height)), rows = Math.round((cols * height) / width), step = width / cols;
  const round2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  // The generator's grid: a point in each square, a little out of line, and a border of points around them.
  let state = (seed ^ 0x9e3779b9) >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
  /** @type {[number, number][]} */
  const points = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const near = (/** @type {number} */ at, /** @type {number} */ most) => round2(Math.min(most, Math.max(0, (at + 0.5 + (random() - 0.5) * 0.9) * step)));
    points.push([near(x, width), near(y, height)]);
  }
  /** @type {[number, number][]} */
  const boundary = [];
  for (let i = 0; i <= cols / 2; i++) boundary.push([round2(2 * i * step), -step], [round2(2 * i * step), height + step]);
  for (let i = 0; i <= rows / 2; i++) boundary.push([-step, round2(2 * i * step)], [width + step, round2(2 * i * step)]);
  const all = [...points, ...boundary], { triangles = new Uint32Array(0), halfedges = new Int32Array(0) } = Delaunator.from(all);
  const vertices = Array.from({ length: triangles.length / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => all[triangles[3 * t + k]]);
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    const [A, B, C] = [a, b, c].map(([x, y]) => x * x + y * y);
    return {
      i: t, p: [round2((A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d), round2((A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d)],
      v: [0, 1, 2].map((k) => (halfedges[3 * t + k] < 0 ? -1 : Math.floor(halfedges[3 * t + k] / 3))), c: [0, 1, 2].map((k) => triangles[3 * t + k]),
    };
  });
  const around = points.map(() => ({ v: /** @type {number[]} */ ([]), c: /** @type {number[]} */ ([]), b: 0 }));
  const seen = new Uint8Array(points.length);
  for (let e = 0; e < triangles.length; e++) {
    const p = triangles[e % 3 === 2 ? e - 2 : e + 1];
    if (p >= points.length || seen[p]) continue;
    seen[p] = 1;
    let at = e;
    do {
      around[p].v.push(Math.floor(at / 3));
      const other = triangles[at];
      if (other < points.length) around[p].c.push(other); else around[p].b = 1;
      at = halfedges[at % 3 === 2 ? at - 2 : at + 1];
    } while (at !== -1 && at !== e);
  }

  const place = (/** @type {[number, number]} */ [x, y]) => /** @type {[number, number]} */ ([
    Math.min(frame.width - 1, (x / width) * frame.width), Math.min(frame.height - 1, (y / height) * frame.height)]);
  const ground = points.map((p) => {
    const [x, y] = place(p), m = metres(x, y);
    const known = BIOMES.findIndex(([, , from]) => from.includes(biome(x, y)));
    return { m, h: m < 0 ? Math.max(0, Math.min(19, Math.round(19 + m / 120))) : Math.max(20, Math.min(100, Math.round(18 + m ** (1 / EXPONENT)))),
      temp: Math.round(warm(x, y)), prec: Math.round(rain(x, y) / 100), biome: m < 0 ? 0 : Math.max(1, known), realm: m < 0 ? undefined : realm(x, y) };
  });

  // Seas, lands and how many cells each is from the coast.
  const feature = new Int32Array(points.length), coast = new Int32Array(points.length);
  /** @type {any[]} */
  const features = [0];
  for (let i = 0; i < points.length; i++) {
    if (feature[i]) continue;
    const land = ground[i].h >= 20, id = features.length, queue = [i];
    let border = false;
    feature[i] = id;
    for (const c of queue) {
      if (around[c].b) border = true;
      for (const n of around[c].c) if (!feature[n] && (ground[n].h >= 20) === land) { feature[n] = id; queue.push(n); }
    }
    const kind = land ? 'island' : border ? 'ocean' : 'lake';
    features.push({ i: id, type: kind, land, border, cells: queue.length, firstCell: i, vertices: [], area: Math.round(queue.length * step * step), shoreline: [], height: 0, tags: [], subtype: land ? 'isle' : kind, name: '' });
  }
  let edge = points.map((_, i) => i).filter((i) => around[i].c.some((n) => feature[n] !== feature[i]));
  for (let far = 1; edge.length; far++) {
    for (const i of edge) coast[i] = ground[i].h >= 20 ? far : -far;
    edge = [...new Set(edge.flatMap((i) => around[i].c))].filter((i) => !coast[i]);
  }

  const cellAt = (/** @type {number} */ x, /** @type {number} */ y) => {
    let best = Math.min(rows - 1, Math.max(0, Math.floor(y / step))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(x / step)));
    const away = (/** @type {number} */ i) => Math.hypot(points[i][0] - x, points[i][1] - y);
    for (let moved = true; moved;) { moved = false; for (const n of around[best].c) if (away(n) < away(best)) { best = n; moved = true; } }
    return best;
  };
  const toMap = (/** @type {number} */ x, /** @type {number} */ y) => [round2((x / frame.width) * width), round2((y / frame.height) * height)];
  const stateOf = new Map(realms.map(({ id }, i) => [id, i + 1])), burgAt = new Map();
  const burgs = [{}, ...towns.map((t, k) => {
    const [x, y] = toMap(t.x, t.y), cell = cellAt(x, y), state = stateOf.get(t.realmId) ?? 0;
    burgAt.set(cell, k + 1);
    return { cell, x, y, i: k + 1, state, culture: state, name: t.name, feature: feature[cell], capital: 0, port: 0, population: round2(t.people / 1000), type: 'Generic', tags: [] };
  })];
  const flows = new Map();
  /** @type {any[]} */
  const rivers = [];
  for (const line of lines) {
    const big = Math.max(...line.size);
    /** @type {number[]} */
    const path = [];
    /** @type {number[][]} */
    const drawn = [];
    for (let i = 0; i < line.x.length; i++) {
      if (!(line.x[i] >= 0 && line.y[i] >= 0 && line.x[i] < frame.width && line.y[i] < frame.height)) continue;
      const [x, y] = toMap(line.x[i], line.y[i]), cell = cellAt(x, y);
      if (path.at(-1) !== cell) { path.push(cell); drawn.push([x, y]); }
    }
    if (path.length < 3) continue;
    /** @type {number} */
    const id = rivers.length + 1;
    for (const c of path) if (ground[c].h >= 20 && !(flows.get(c)?.big > big)) flows.set(c, { id, big });
    rivers.push({ i: id, source: path[0], mouth: path.at(-1), discharge: Math.round(big * big * 150_000), length: round2(path.length * step), width: round2(big * 2), widthFactor: 1, sourceWidth: 0.05,
      parent: 0, basin: id, cells: path, points: drawn, name: '', type: 'River', tags: [] });
  }

  const cellsOf = points.map((p, i) => {
    const g = ground[i], state = g.realm ? stateOf.get(g.realm) ?? 0 : 0, flow = flows.get(i);
    return { i, v: around[i].v, c: around[i].c, p, g: i, h: g.h, area: Math.round(step * step), f: feature[i], t: Math.max(-128, Math.min(127, coast[i])), haven: 0, harbor: 0,
      fl: flow ? Math.round(flow.big * flow.big * 150_000) : 0, r: flow?.id ?? 0, conf: 0, biome: g.biome, s: 0, pop: 0, culture: state, burg: burgAt.get(i) ?? 0, state, religion: 0, province: 0 };
  });
  const colour = (/** @type {number} */ i) => ['#66c2a5', '#fc8d62', '#8da0cb', '#e78ac3', '#a6d854', '#ffd92f', '#e5c494', '#b3b3b3'][i % 8];
  const capital = (/** @type {number} */ s) => /** @type {any[]} */ (burgs).slice(1).filter((b) => b.state === s).sort((a, b) => b.population - a.population)[0];
  const east = 360 / (frame.turn / (frame.width - 1));
  return {
    info: { version: '1.156.0', description: "In the layout of Azgaar's Fantasy Map Generator: azgaar.github.io/Fantasy-map-generator", mapName: name, width, height, seed: String(seed), mapId: seed },
    settings: { distanceUnit: 'km', distanceScale: 1, areaUnit: 'square', heightUnit: 'm', heightExponent: round2(EXPONENT), temperatureScale: '°C', populationRate: 1000, urbanization: 1, urbanDensity: 10, mapName: name },
    mapCoordinates: { latT: round2(frame.north - frame.south), latN: round2(frame.north), latS: round2(frame.south), lonT: round2(east), lonW: round2(-east / 2), lonE: round2(east / 2) },
    grid: { cells: points.map((_, i) => ({ i, v: around[i].v, c: around[i].c, b: around[i].b, f: feature[i], t: cellsOf[i].t, h: ground[i].h, temp: ground[i].temp, prec: ground[i].prec })),
      vertices, sampling: 'square', spacing: round2(step), cellsX: cols, cellsY: rows, points, boundary, seed: String(seed), features },
    pack: { cells: cellsOf, vertices, features,
      biomes: BIOMES.map(([label, color], i) => ({ i, name: label, color, habitability: i ? 50 : 0, iconsDensity: 0, icons: {}, cost: 50 })),
      cultures: [{ i: 0, name: 'Wildlands', base: 0 }, ...realms.map((r, i) => ({ i: i + 1, name: r.name, base: 0, color: colour(i), type: 'Generic' }))],
      states: [{ i: 0, name: 'Neutrals' }, ...realms.map((r, i) => {
        const seat = capital(i + 1);
        if (seat) seat.capital = 1;
        return { i: i + 1, name: r.name, fullName: r.name, color: colour(i), capital: seat?.i ?? 0, center: seat?.cell ?? 0, culture: i + 1, type: 'Generic', expansionism: 1, tags: [] };
      })],
      burgs, rivers, religions: [{ i: 0, name: 'No religion' }], provinces: [0], markers: [], routes: [], zones: [] },
    nameBases: [],
  };
}
