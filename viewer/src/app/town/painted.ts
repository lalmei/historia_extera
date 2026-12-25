import { joined, type Arrival } from './arrivals.ts';
import type { Climate } from './facts.ts';
import type { House } from './houses.ts';
import { seedOf, type Layout } from './layout.ts';
import { keepStands, outOfFive, roofed, templesStand, type TownState } from './state.ts';
import { el, n, path, paths, reachOf, stroke } from './svg.ts';
import {
  add, between, distance, middle, norm, rotate90, scale, subtract, type Point, type Polygon,
} from './watabou/geometry.ts';
import { riverWidth, type Wall } from './watabou/plan.ts';
import { randomFrom } from './watabou/random.ts';
import { overgrown, type Overgrown } from './wild.ts';

/** The colours of a painted plan. They follow the country and not the theme of the page. */
export interface Paint {
  ground: string;
  light: string;
  dark: string;
  ink: string;
  shadow: string;
  road: string;
  roadEdge: string;
  deep: string;
  water: string;
  shallow: string;
  wave: string;
  bank: string;
  /** Ploughed land first, then what grows on it. */
  fields: string[];
  furrow: string;
  wood: string;
  trees: string[];
  roofs: string[];
  stone: string;
  temple: string;
  words: string;
  paper: string;
  /** Roofs one can walk on, where it hardly rains. */
  flat?: boolean;
  /** Trees with needles. */
  pointed?: boolean;
}

const temperate: Paint = {
  ground: '#9fc088', light: '#c9dfae', dark: '#7da672', ink: '#2b3836', shadow: '#24403c', road: '#e6d8b6', roadEdge: '#94906f',
  deep: '#3b7a92', water: '#569ab1', shallow: '#7db9c2', wave: '#d3edef', bank: '#dccfa6',
  fields: ['#a38a79', '#987f6e', '#b0977f', '#b9b36c', '#8dac5f'], furrow: '#54443c', wood: '#41635a',
  trees: ['#4d7863', '#5b8a6d', '#42695b', '#6d9b72'], roofs: ['#b78867', '#c69b78', '#a87a5e', '#bd8f70', '#8796a0'],
  stone: '#a9adb0', temple: '#8d94ab', words: '#2a2833', paper: '#f3f5e4',
};

const paints: Record<Climate, Paint> = {
  temperate,
  cold: {
    ...temperate, ground: '#93ab8c', light: '#b9cba9', dark: '#728f77', wood: '#33524f', trees: ['#3d6358', '#4a7566', '#31544e', '#5a846c'],
    fields: ['#97857a', '#8b796f', '#a69a72'], roofs: ['#9d7b63', '#8f6f5b', '#ab8a70', '#7f8c94'], pointed: true,
  },
  snow: {
    ...temperate, ground: '#e6ecf5', light: '#ffffff', dark: '#c3cfe4', ink: '#34435c', shadow: '#5b76ad', road: '#c9ccd2', roadEdge: '#8e98a9',
    deep: '#6f8fb8', water: '#92aed0', shallow: '#b7cce3', wave: '#ffffff', bank: '#d3d9e2',
    fields: ['#c6c1bb', '#bcb8b5', '#cfccc6'], furrow: '#8d8a8a', wood: '#8ea4cc', trees: ['#c3d3ea', '#a9bcdc', '#dbe6f5', '#93aad2'],
    roofs: ['#d3dcec', '#c2cde2', '#dfe6f2', '#b1bfda'], stone: '#a4acb9', temple: '#a9b4d2', words: '#33415c', paper: '#ffffff', pointed: true,
  },
  dry: {
    ...temperate, ground: '#ecd6a0', light: '#f9ecc6', dark: '#d8b97e', ink: '#4b3631', shadow: '#8a5f4c', road: '#f4dcae', roadEdge: '#c9a573',
    deep: '#549c92', water: '#78b9a4', shallow: '#a9d8a8', wave: '#f2fbe6', bank: '#f6e7b8',
    fields: ['#93b362', '#b5bf5e', '#c7a873', '#a4b868'], furrow: '#5e6b3a', wood: '#457a4b', trees: ['#4a8450', '#5f9a52', '#36705a', '#93ad45'],
    roofs: ['#f3e7cb', '#ead9b5', '#e0cba2', '#f0dcc0'], stone: '#cdb892', temple: '#e3c98f', words: '#4a2540', paper: '#fdf4da', flat: true,
  },
  tropical: {
    ...temperate, ground: '#b9d083', light: '#dfe9ab', dark: '#8fb366', deep: '#3b9187', water: '#5cb3a2', shallow: '#93d3ae', bank: '#f0deaa',
    fields: ['#97b85a', '#b3c257', '#a88c6d'], wood: '#2f6b4a', trees: ['#3b8254', '#4f9a52', '#2f705a', '#7fae48'],
    roofs: ['#c9a56c', '#d6b67c', '#b8925d', '#c39a70'],
  },
};

export const paintOf = (layout: Layout): Paint => paints[layout.facts.land.climate];

/** Written out as a plain colour, because a saved plan is opened by other programs too. */
function blend(hue: string, over: string, share: number): string {
  const channel = (at: number) => {
    const [one, other] = [hue, over].map((colour) => parseInt(colour.slice(at, at + 2), 16));
    return Math.round(other + (one - other) * share).toString(16).padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const slug = (id: string) => `town-${id.replace(/[^a-z0-9]/gi, '')}`;

/** A line with its corners taken off, never further than `most` from a corner. */
function rounded(line: Polygon, most: number, closed = false): string {
  if (line.length < 3) return path(line, closed);
  const parts: string[] = [];
  const count = line.length;
  for (let i = 0; i < count; i++) {
    const v = line[i];
    if (!closed && (i === 0 || i === count - 1)) {
      parts.push(`${i === 0 ? 'M' : 'L'}${n(v.x)} ${n(v.y)}`);
      continue;
    }
    const [from, to] = [line[(i + count - 1) % count], line[(i + 1) % count]];
    const near = (end: Point) => between(v, end, Math.min(most / (distance(v, end) || 1), 0.5));
    const [a, b] = [near(from), near(to)];
    parts.push(`${i === 0 ? 'M' : 'L'}${n(a.x)} ${n(a.y)}Q${n(v.x)} ${n(v.y)} ${n(b.x)} ${n(b.y)}`);
  }
  return parts.join('') + (closed ? 'Z' : '');
}

/** The same line, moved to its left by some distance. */
const beside = (line: Polygon, far: number): Polygon => line.map((v, i) => {
  const along = norm(subtract(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]));
  return add(v, scale(rotate90(along), far));
});

/** The top of a tree, one unit wide on each side. */
function crown(pointed: boolean, turn: number): string {
  const many = pointed ? 13 : 9;
  const at = (i: number, r: number) => {
    const angle = ((i + turn * 0.37) / many) * Math.PI * 2;
    return `${n(Math.cos(angle) * r)} ${n(Math.sin(angle) * r)}`;
  };
  let edge = `M${at(0, 0.9)}`;
  for (let i = 0; i < many; i++) {
    edge += pointed
      ? `L${at(i + 0.5, 0.72)}L${at(i + 1, i % 3 === turn % 3 ? 1.06 : 0.93)}`
      : `A0.38 0.38 0 0 1 ${at(i + 1, i % 3 === turn % 3 ? 0.98 : 0.87)}`;
  }
  // A few leaves caught by the light, on the upper left.
  const leaves = [[-0.42, -0.34], [0.02, -0.5], [-0.12, -0.05], [0.36, -0.12], [-0.5, 0.14], [0.08, 0.36]].map(([x, y], i) =>
    `M${n(x + 0.06 * turn)} ${n(y)}q0.12 ${i % 2 ? '-0.16' : '0.16'} 0.26 0`).join('');
  return `<path d="${edge}Z" stroke-width="0.16"/><path d="${leaves}" fill="none" stroke-width="0.08" stroke-opacity="0.7"/>`;
}

/** The sea from corner to corner, the line of the coast, how far its shallows reach, and the land that lies on the sea. */
function seaside({ country: { shore }, facts }: Layout, reach: number) {
  const out = facts.water.sea ?? 0;
  const inland = scale({ x: Math.cos(out), y: Math.sin(out) }, -reach * 4);
  const along = scale(norm(subtract(shore[shore.length - 1], shore[0])), reach * 4);
  const [first, last] = [subtract(shore[0], along), add(shore[shore.length - 1], along)];
  return {
    coast: rounded(shore, 6),
    depth: Math.min(30, reach * 0.35),
    ground: rounded([first, ...shore, last, add(last, inland), add(first, inland)], 6, true),
  };
}

const everywhere = (reach: number) => `M${n(-reach * 2)} ${n(-reach * 2)}h${n(reach * 4)}v${n(reach * 4)}h${n(-reach * 4)}Z`;

function ploughed(layout: Layout, paint: Paint, fine: boolean): string {
  return paint.fields.map((hue, turn) => {
    const mine = layout.country.fields.filter((_, i) => (i * 7 + Math.floor(i / 3)) % paint.fields.length === turn);
    const shapes = mine.map(({ shape }) => rounded(shape, 1.6, true)).join('');
    const land = el(shapes, `fill="${hue}" stroke="${paint.furrow}" stroke-opacity="0.55" stroke-width="0.25"`);
    if (!fine) return land;
    const furrows = mine.flatMap(({ furrows: lines }) => lines.map((line) => path(line, false))).join('');
    return land + el(furrows, stroke(paint.furrow, 0.2, ` stroke-opacity="0.75" stroke-linecap="round" stroke-dasharray="${2.6 + turn * 0.4} 0.5 1.3 0.6"`));
  }).join('');
}

/** Fields that nobody ploughs any more. */
const fallow = ({ fields, cover, ground }: Overgrown, over: string) =>
  el(fields.map((shape) => rounded(shape, 1.6, true)).join(''),
    `fill="${ground ? blend(ground, over, 0.6) : over}" fill-opacity="${cover}" stroke="${over}" stroke-opacity="${cover}" stroke-width="0.6"`);

/** Every river as a line for its banks, and one for its water that runs on into the sea. */
const flows = ({ plan }: Layout) => plan.rivers.map(({ line, widens }) => {
  const end = line[line.length - 1];
  const into = widens ? [...line.slice(0, -1), add(end, scale(norm(subtract(end, line[line.length - 2])), 2.5))] : line;
  return { edge: rounded(line, 8), water: rounded(into, 8), line };
});

const woodland = ({ country }: Layout) => country.woods.map((shape) => rounded(shape, 5, true)).join('');

/** Everything the years do not change: the ground, the water, the fields and the trees. */
function backdrop(layout: Layout, paint: Paint, fine: boolean): { under: string; over: string } {
  const { country: land, facts } = layout;
  const random = randomFrom(seedOf(facts.seed, facts.id, -2));
  const reach = reachOf(layout) * 1.45;
  const id = slug(facts.id);
  const parts: string[] = [];

  if (fine) {
    parts.push(`<defs><radialGradient id="${id}-light"><stop offset="0" stop-color="${paint.light}" stop-opacity="0.85"/><stop offset="1" stop-color="${paint.light}" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${id}-dark"><stop offset="0" stop-color="${paint.dark}" stop-opacity="0.45"/><stop offset="1" stop-color="${paint.dark}" stop-opacity="0"/></radialGradient>`
      + [0, 1, 2].map((turn) => `<g id="${id}-tree${turn}" stroke="${paint.ink}" stroke-linejoin="round" stroke-linecap="round">${crown(!!paint.pointed, turn)}</g>`).join('')
      + '</defs>');
  }

  // The sea is there first, and the land lies on it.
  const shore = land.shore;
  if (shore.length > 1) {
    const { coast, depth, ground } = seaside(layout, reach);
    parts.push(el(everywhere(reach), `fill="${paint.deep}"`));
    [1, 0.66, 0.4, 0.2].forEach((far, i) => {
      const hue = [paint.deep, paint.water, paint.water, paint.shallow, paint.shallow];
      parts.push(el(coast, stroke(blend(hue[i + 1], hue[i], [0.45, 0.7, 1, 1][i]), depth * far * 2, ' stroke-linecap="round"')));
    });
    if (fine) {
      parts.push(el(rounded(beside(shore, land.seaSide * 2.2), 6), stroke(paint.wave, 0.3, ' stroke-opacity="0.9"')));
      parts.push(el(rounded(beside(shore, land.seaSide * 4.6), 6), stroke(paint.wave, 0.18, ' stroke-opacity="0.6"')));
    }
    parts.push(el(ground, `fill="${paint.ground}" stroke="${paint.ink}" stroke-width="0.6"`));
    parts.push(el(rounded(beside(shore, -land.seaSide * 0.85), 6), stroke(paint.bank, 1.2)));
  } else {
    parts.push(el(everywhere(reach), `fill="${paint.ground}"`));
  }

  const dry = (v: Point) => shore.length < 2 || !land.inSea(v);
  if (fine) {
    for (let i = 0; i < 16; i++) {
      const at = { x: (random.float() * 2 - 1) * reach, y: (random.float() * 2 - 1) * reach };
      const r = reach * (0.18 + random.float() * 0.25);
      if (dry(at) && dry({ x: at.x + r * 0.7, y: at.y }) && dry({ x: at.x - r * 0.7, y: at.y }) && dry({ x: at.x, y: at.y - r * 0.7 }) && dry({ x: at.x, y: at.y + r * 0.7 })) {
        parts.push(`<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${n(r)}" fill="url(#${id}-${i % 2 ? 'dark' : 'light'})"/>`);
      }
    }
    // Rows of short strokes along the slopes.
    let grass = '';
    for (let i = 0; i < 26; i++) {
      const at = { x: (random.float() * 2 - 1) * reach * 0.8, y: (random.float() * 2 - 1) * reach * 0.8 };
      const [r, from] = [6 + random.float() * 14, random.float() * 6];
      for (let k = 0; k < 14; k++) {
        const angle = from + (k * 0.9) / r;
        const v = { x: at.x + Math.cos(angle) * r, y: at.y + Math.sin(angle) * r };
        if (dry(v)) grass += `M${n(v.x)} ${n(v.y)}l${n(Math.cos(angle) * 0.75)} ${n(Math.sin(angle) * 0.75)}`;
      }
    }
    parts.push(el(grass, stroke(paint.shadow, 0.13, ' stroke-opacity="0.45" stroke-linecap="round"')));
  }

  parts.push(ploughed(layout, paint, fine));

  // A river has two banks, a clear middle and a line of light along each side.
  const flow = flows(layout);
  const rivers = [
    ...flow.map(({ edge }) => el(edge, stroke(paint.bank, riverWidth + 2.2))),
    ...flow.map(({ edge }) => el(edge, stroke(paint.ink, riverWidth + 0.7))),
    ...flow.map(({ water }) => el(water, stroke(shore.length > 1 ? paint.shallow : paint.water, riverWidth))),
    ...(fine ? flow.map(({ line, edge }) => el(edge, stroke(paint.deep, riverWidth * 0.4, ' stroke-opacity="0.28"'))
      + el([1, -1].map((side) => rounded(beside(line, side * (riverWidth / 2 - 0.75)), 8)).join(''), stroke(paint.wave, 0.2, ' stroke-opacity="0.8"'))) : []),
  ];

  const trees = [...land.canopy, ...land.trees, ...land.orchards].sort((a, b) => a.at.y - b.at.y);
  const mass = woodland(layout);
  const over: string[] = [el(mass, `fill="${paint.wood}" stroke="${paint.wood}" stroke-width="2" stroke-linejoin="round"`)];
  if (fine) {
    const shade = trees.map(({ at, size }) =>
      `M${n(at.x - size * 0.6)} ${n(at.y - size * 0.3)}a${n(size)} ${n(size)} 0 1 1 ${n(size * 1.7)} ${n(size * 1.5)}Z`).join('');
    over.push(el(shade, `fill="${paint.shadow}" fill-opacity="0.38"`));
    over.push(trees.map(({ at, size }, i) =>
      `<use href="#${id}-tree${(i * 5) % 3}" transform="translate(${n(at.x)} ${n(at.y)}) scale(${n(size)})" fill="${paint.trees[(i * 7 + Math.floor(i / 4)) % paint.trees.length]}"/>`).join(''));
  } else {
    const round = trees.map(({ at, size }) => `M${n(at.x - size)} ${n(at.y)}a${n(size)} ${n(size)} 0 1 0 ${n(size * 2)} 0a${n(size)} ${n(size)} 0 1 0 ${n(-size * 2)} 0Z`).join('');
    over.push(el(round, `fill="${paint.trees[0]}" stroke="${paint.ink}" stroke-width="0.25"`));
  }
  return { under: parts.join('') + rivers.join(''), over: over.join('') };
}

const kept = new WeakMap<Layout, Map<boolean, { under: string; over: string }>>();

function backdropOf(layout: Layout, paint: Paint, fine: boolean) {
  const known = kept.get(layout) ?? kept.set(layout, new Map()).get(layout)!;
  return known.get(fine) ?? known.set(fine, backdrop(layout, paint, fine)).get(fine)!;
}

/** The two sides of a roof, the one in the light first. */
function slopes({ shape, ridge }: House): [Polygon, Polygon] {
  const [a, c] = ridge!;
  const long = distance(shape[0], shape[1]) > distance(shape[1], shape[2]);
  // The ridge runs from the middle of one short side to the middle of the other.
  const halves: [Polygon, Polygon] = long
    ? [[c, shape[0], shape[1], a], [a, shape[2], shape[3], c]]
    : [[a, shape[1], shape[2], c], [c, shape[3], shape[0], a]];
  const lit = (half: Polygon) => middle(half).x * 0.5 + middle(half).y;
  return lit(halves[0]) <= lit(halves[1]) ? halves : [halves[1], halves[0]];
}

/** The lanes, the streets, the roads and the market place of a year, and the lines that bridges carry. */
function trodden(layout: Layout, state: TownState, paint: Paint, arrivals?: readonly Arrival[]): { shapes: string; walked: Polygon[] } {
  const { plan, lanes } = layout;
  const parts: string[] = [];
  const way = (d: string, width: number, more = '') =>
    el(d, stroke(paint.roadEdge, width + 0.35, ` stroke-linecap="round"${more}`)) + el(d, stroke(paint.road, width, ` stroke-linecap="round"${more}`));
  const small = lanes.filter(({ from }) => from < state.most).map(({ line }) => path(line, false)).join('');
  parts.push(way(small, 0.62));

  const walled = plan.wall !== null && state.walls === 'stand';
  const gates = plan.wall?.gates.length ?? plan.streets.length;
  const used = new Set(state.ways.flatMap((one, i) => (one === 'none' ? [] : [plan.gateOf[i]])));
  const streets = plan.streets.filter((_, i) => (i < gates ? walled || used.has(i) || i === 0 : state.citadel));
  const own = plan.roads.flatMap((road, i) => (road && state.ways[i] !== 'none' ? [{ road, state: state.ways[i] }] : []));
  const roads = arrivals ? joined(own, arrivals, reachOf(layout), streets.map(([gate]) => gate), plan.rivers.map(({ line }) => line)) : own;

  if (state.market) {
    const place = plan.wards.find((ward) => ward.kind === 'Market' && ward.turn === 0);
    if (place) parts.push(el(rounded(place.block, 2, true), `fill="${paint.road}" stroke="${paint.roadEdge}" stroke-width="0.3"`));
  }
  const wide = roads.filter((one) => one.state === 'track' || one.state === 'paved');
  // All edges first, so that no road is cut where another meets it.
  for (const pass of [0, 1]) {
    const line = (d: string, width: number, more = '') =>
      parts.push(el(d, stroke(pass ? paint.road : paint.roadEdge, width + (pass ? 0 : 0.4), ` stroke-linecap="round"${more}`)));
    for (const { road, state: kind } of roads) {
      if (kind === 'path') line(rounded(road, 5), 0.8);
      if (kind === 'disused' && pass) line(rounded(road, 5), 0.6, ' stroke-dasharray="1.4 1.6" stroke-opacity="0.75"');
    }
    for (const { road, state: kind } of wide) line(rounded(road, 5), kind === 'paved' ? 1.7 : 1.4);
    for (const street of streets) line(rounded(street, 5), 1.5);
  }
  return { shapes: parts.join(''), walked: [...streets, ...roads.map(({ road }) => road)] };
}

/** The town as a painting: what stands in a year, on the ground it has always had. */
export function paintedShapes(layout: Layout, state: TownState, fine = true): string {
  const { plan, houses, temples, castle } = layout;
  const paint = paintOf(layout);
  const { under, over } = backdropOf(layout, paint, fine);
  const parts = [under];
  const wild = overgrown(layout, state);
  if (wild) parts.push(fallow(wild, paint.ground));

  const ways = trodden(layout, state, paint);
  parts.push(wild ? `<g opacity="${wild.streets}">${ways.shapes}</g>` : ways.shapes);

  const planks = (from: Point, to: Point, width: number) => {
    const deck = path([from, to], false);
    const side = scale(rotate90(norm(subtract(to, from))), width / 2 - 0.12);
    const many = Math.round(distance(from, to) / 0.42);
    let boards = '';
    for (let i = 1; fine && i < many; i++) {
      const at = between(from, to, i / many);
      boards += path([add(at, side), subtract(at, scale(side, i % 3 ? 1 : 0.2))], false);
    }
    return el(deck, stroke(paint.ink, width + 0.45)) + el(deck, stroke('#bd9675', width)) + el(boards, stroke(paint.ink, 0.1, ' stroke-opacity="0.7"'));
  };
  for (const { from, to } of plan.bridges) {
    if (state.decay?.bridges !== false && ways.walked.some((line) => line.includes(from) && line.includes(to))) parts.push(planks(from, to, 1.7));
  }
  if (!state.ruins) for (const [from, to] of layout.country.piers) parts.push(planks(from, to, 0.95));

  // Houses.
  const living = roofed(state);
  const gone = houses.slice(living, state.most).filter((_, i) => i % 5 < outOfFive(state)).map(({ shape }) => shape);
  parts.push(el(paths(gone), `fill="${paint.dark}" fill-opacity="0.35" stroke="${paint.ink}" stroke-opacity="0.55" stroke-width="0.18" stroke-dasharray="${state.ruins ? '1.1 0.6' : '0.6 0.5'}"`));
  const standing = houses.slice(0, living);
  const roofs = paint.roofs.map(() => '');
  let [shade, dark, lines, tops] = ['', '', '', ''];
  const boards = standing.length > 1500 ? 2 : 4;
  standing.forEach((house, i) => {
    const { shape, ridge } = house;
    const d = path(shape, true);
    // The same house keeps its roof whatever is built after it.
    roofs[(i * 11 + Math.floor(i / 5) * 3 + house.ward) % roofs.length] += d;
    if (fine) shade += d;
    if (!ridge) return;
    if (paint.flat) {
      const at = middle(shape);
      tops += path(shape.map((v) => between(v, at, 0.24)), true);
      return;
    }
    const [, low] = slopes(house);
    dark += path(low, true);
    if (!fine) return;
    const beyond = scale(norm(subtract(ridge[1], ridge[0])), 0.22);
    tops += path([subtract(ridge[0], beyond), add(ridge[1], beyond)], false);
    slopes(house).forEach(([from, eave, edge, to], side) => {
      for (let k = 1; k <= boards; k++) {
        const t = (k + 0.3 * Math.sin(i * 3.1 + k * 2.3 + side)) / (boards + 1);
        const [top, foot] = [between(from, to, t), between(eave, edge, t)];
        const start = 0.12 + 0.3 * Math.abs(Math.sin(i * 1.7 + k));
        lines += path([between(top, foot, start), between(top, foot, Math.min(0.95, start + 0.5))], false);
      }
    });
  });
  if (fine) parts.push(`<g transform="translate(0.45 0.6)" fill="${paint.shadow}" fill-opacity="0.5">${el(shade, '')}</g>`);
  roofs.forEach((d, i) => parts.push(el(d, `fill="${paint.roofs[i]}" stroke="${paint.ink}" stroke-width="0.26" stroke-linejoin="round"`)));
  parts.push(el(dark, `fill="${paint.shadow}" fill-opacity="0.24"`));
  parts.push(el(lines, stroke(paint.ink, 0.1, ' stroke-opacity="0.75"')));
  parts.push(el(tops, paint.flat ? `fill="${paint.light}" stroke="${paint.ink}" stroke-width="0.14"` : stroke(paint.ink, 0.2, ' stroke-linecap="round"')));

  const great = (shapes: Polygon[], hue: string, stands: boolean) => {
    const d = paths(shapes);
    if (!stands) return el(d, `fill="${paint.dark}" fill-opacity="0.4" stroke="${paint.ink}" stroke-width="0.3" stroke-dasharray="1.4 0.9"`);
    const inner = shapes.map((shape) => path(shape.map((v) => between(v, middle(shape), 0.14)), true)).join('');
    return `<g transform="translate(0.8 1.1)">${el(d, `fill="${paint.shadow}" fill-opacity="0.5"`)}</g>`
      + el(d, `fill="${hue}" stroke="${paint.ink}" stroke-width="0.9" stroke-linejoin="round"`) + el(d, `fill="${hue}"`)
      + (fine ? el(inner, stroke(paint.ink, 0.16, ' stroke-opacity="0.45"')) : '');
  };
  for (const shapes of temples.slice(0, state.temples)) {
    parts.push(great(shapes, paint.temple, templesStand(state)));
    if (!templesStand(state)) continue;
    const at = middle(shapes[shapes.length - 1]);
    const r = Math.min(...shapes.map((shape) => Math.min(distance(shape[0], shape[1]), distance(shape[1], shape[2])))) * 0.34;
    parts.push(`<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${n(r)}" fill="${paint.light}" stroke="${paint.ink}" stroke-width="0.25"/>`);
  }
  if (state.citadel) parts.push(great(castle, paint.stone, keepStands(state)));
  if (state.market && !state.ruins) {
    const { x, y } = layout.heart;
    parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="0.95" fill="${paint.stone}" stroke="${paint.ink}" stroke-width="0.3"/><circle cx="${n(x)}" cy="${n(y)}" r="0.5" fill="${paint.water}"/>`);
  }

  const thick = Math.min(1.7, Math.max(1.05, layout.radius / 45));
  if (plan.wall && state.walls !== 'none') parts.push(rampart(plan.wall, thick, state.walls === 'stand', paint));
  if (plan.castle && state.citadel) parts.push(rampart(plan.castle, thick, keepStands(state), paint, 1.3));
  parts.push(over);
  if (wild && fine) {
    parts.push(wild.plants.map(({ at, size }, i) =>
      `<use href="#${slug(layout.facts.id)}-tree${(i * 5) % 3}" transform="translate(${n(at.x)} ${n(at.y)}) scale(${n(size)})" fill="${paint.trees[(i * 7 + Math.floor(i / 4)) % paint.trees.length]}"/>`).join(''));
  } else if (wild) {
    const colours = paint.trees.map(() => '');
    wild.plants.forEach(({ at, size }, i) => {
      colours[(i * 7 + Math.floor(i / 4)) % colours.length] += `M${n(at.x - size)} ${n(at.y)}a${n(size)} ${n(size)} 0 1 0 ${n(size * 2)} 0a${n(size)} ${n(size)} 0 1 0 ${n(-size * 2)} 0Z`;
    });
    colours.forEach((d, i) => parts.push(el(d, `fill="${paint.trees[i]}" stroke="${paint.ink}" stroke-width="0.2"`)));
  }
  return parts.join('');
}

function rampart(line: Wall, width: number, stands: boolean, paint: Paint, towers = 1): string {
  const sides = line.shape.flatMap((v, i) => (line.stands[i] ? [[v, line.shape[(i + 1) % line.shape.length]]] : []));
  const d = sides.map((side) => path(side, false)).join('');
  if (!stands) return el(d, stroke(paint.stone, width * 0.7, ' stroke-dasharray="0.5 1.7 1.2 1.1" stroke-linecap="round"'));
  const round = (at: Point, r: number, look: string) => `<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${n(r)}" ${look}/>`;
  const r = width * 0.95 * towers;
  const gate = (at: Point) => {
    const i = line.shape.indexOf(at);
    const [a, b] = [line.shape[(i + line.shape.length - 1) % line.shape.length], line.shape[(i + 1) % line.shape.length]];
    const u = scale(norm(subtract(b, a)), width * 1.35);
    const house = path([subtract(at, u), add(at, u)], false);
    return el(house, stroke(paint.ink, width * 1.7 + 0.4)) + el(house, stroke(paint.stone, width * 1.7))
      + el(path([subtract(at, scale(u, 0.9)), add(at, scale(u, 0.9))], false), stroke(paint.ink, 0.18));
  };
  return `<g transform="translate(0.7 1)" stroke-opacity="0.45">${el(d, stroke(paint.shadow, width))}</g>`
    + el(d, stroke(paint.ink, width + 0.45, ' stroke-linecap="round"')) + el(d, stroke(paint.stone, width, ' stroke-linecap="round"'))
    + el(d, stroke(paint.ink, 0.18, ' stroke-dasharray="0.9 0.6" stroke-opacity="0.7"'))
    + line.towers.map((at) => round(at, r + 0.2, `fill="${paint.stone}" stroke="${paint.ink}" stroke-width="0.4"`) + round(at, r * 0.55, `fill="none" stroke="${paint.ink}" stroke-width="0.16"`)).join('')
    + line.gates.map(gate).join('');
}

/** The town from afar: its built ground, its walls and its water. */
export function townSilhouette(layout: Layout, state: TownState): string {
  const { plan, houses } = layout;
  const paint = paintOf(layout);
  const built = state.ruins ? state.most : state.homes;
  const shows = state.decay ? outOfFive(state) : 5;
  const roofs = state.ruins ? paint.dark : paint.roofs[0];
  const parts = [
    el(paths(plan.sea), `fill="${paint.water}"`),
    ...plan.rivers.map(({ line }) => el(path(line, false), stroke(paint.water, riverWidth + 1))),
    el(paths(layout.country.woods), `fill="${paint.wood}"`),
  ];
  parts.push(el(paths(houses.slice(0, built).filter((_, i) => i % 5 < shows).map(({ shape }) => shape)), `fill="${roofs}" stroke="${paint.ink}" stroke-width="0.5"`));
  const line = (wall: Wall | null, stands: boolean) => {
    const d = wall?.shape.flatMap((v, i) => (wall.stands[i] ? [path([v, wall.shape[(i + 1) % wall.shape.length]], false)] : [])).join('') ?? '';
    return el(d, stroke(stands ? paint.ink : paint.stone, layout.radius / 26, stands ? '' : ' stroke-dasharray="1 2"'));
  };
  if (state.citadel) parts.push(el(paths(layout.castle), `fill="${paint.stone}" stroke="${paint.ink}" stroke-width="0.5"`), line(plan.castle, keepStands(state)));
  if (state.walls !== 'none') parts.push(line(plan.wall, state.walls === 'stand'));
  return parts.join('');
}

/** The colours of a painted plan, taken down to those of the ground around it as seen from space. */
function fromAbove(paint: Paint, hue: string, sea: string | undefined): Paint {
  const deep = sea ?? '#17365a';
  // Trodden ground is lighter than grass and darker than sand and snow.
  const bright = [1, 3, 5].reduce((sum, at) => sum + parseInt(hue.slice(at, at + 2), 16), 0) > 390;
  const earth = blend(bright ? '#7d6648' : blend(paint.road, '#6b5a41', 0.45), hue, bright ? 0.5 : 0.72);
  return {
    ...paint, ground: hue, deep, water: blend('#3f7488', deep, 0.35), shallow: blend('#5c8f94', deep, 0.55),
    bank: blend(blend(paint.bank, '#8a7a58', 0.5), hue, 0.55), dark: earth, road: blend(bright ? '#6f5a3e' : '#c2ae88', earth, 0.4), roadEdge: blend(earth, hue, 0.55),
    fields: paint.fields.map((field) => blend(blend(field, '#4a4a2c', 0.62), hue, 0.6)), furrow: blend('#2f2a1c', hue, 0.55),
    wood: blend(blend(paint.wood, '#1d2f1c', 0.45), hue, 0.8),
  };
}

/**
 * What lies flat on the ground of a town in a year, for solid houses to stand on: a picture `size` pixels wide of the
 * square that `reachOf` spans. `hue` is the colour of the country around it, and `sea` that of its water.
 */
export function townGround(layout: Layout, state: TownState, hue: string, sea: string | undefined, size: number, arrivals?: readonly Arrival[]): string {
  const paint = fromAbove(paintOf(layout), hue, sea);
  const { shore, seaSide } = layout.country;
  const reach = reachOf(layout);
  const parts: string[] = [];

  if (shore.length > 1) {
    const { coast, depth, ground } = seaside(layout, reach);
    parts.push(el(everywhere(reach), `fill="${paint.deep}"`));
    // In many thin steps, as the bottom rises without an edge.
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const far = 1 - (i - 1) / steps;
      parts.push(el(coast, stroke(blend(paint.shallow, paint.deep, (i / steps) ** 1.7), depth * far * 1.5, ' stroke-linecap="round"')));
    }
    parts.push(el(ground, `fill="${hue}"`), el(rounded(beside(shore, -seaSide * 0.6), 6), stroke(paint.bank, 1.4)));
  } else {
    parts.push(el(everywhere(reach), `fill="${hue}"`));
  }

  parts.push(el(woodland(layout), `fill="${paint.wood}" stroke="${paint.wood}" stroke-width="2" stroke-linejoin="round"`));
  parts.push(ploughed(layout, paint, true));
  const wild = overgrown(layout, state);
  if (wild) parts.push(fallow(wild, hue));

  const flow = flows(layout);
  for (const { edge } of flow) parts.push(el(edge, stroke(paint.bank, riverWidth + 1.8, ' stroke-opacity="0.8"')));
  for (const { water } of flow) parts.push(el(water, stroke(shore.length > 1 ? paint.shallow : paint.water, riverWidth)));
  for (const { edge } of flow) parts.push(el(edge, stroke(paint.deep, riverWidth * 0.5, ' stroke-opacity="0.45"')));

  // Where people live the grass is worn away. One path, so that neighbours do not add up.
  const yards = layout.houses.slice(0, state.most).map(({ shape }) => {
    const { x, y } = middle(shape);
    return `M${n(x)} ${n(y)}h0.01`;
  }).join('');
  const worn = [1, 0.7, 0.35, 0][state.decay?.fields ?? 0];
  for (const [width, share] of [[8.4, 0.06], [7.6, 0.07], [6.8, 0.08], [6, 0.09], [5.2, 0.1], [4.4, 0.11], [3.6, 0.12]]) {
    parts.push(el(yards, stroke(paint.dark, width, ` stroke-linecap="round" stroke-opacity="${worn === 1 ? share : n(share * worn)}"`)));
  }
  const { shapes } = trodden(layout, state, paint, arrivals);
  parts.push(wild ? `<g opacity="${wild.streets}">${shapes}</g>` : shapes);

  const box = [-reach, -reach, 2 * reach, 2 * reach].map(n).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${size}" height="${size}">${parts.join('')}</svg>`;
}
