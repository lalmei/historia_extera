import type { Layout } from './layout.ts';
import { keepStands, outOfFive, roofed, templesStand, type TownState } from './state.ts';
import type { Point, Polygon } from './watabou/geometry.ts';
import { riverWidth, type Wall } from './watabou/plan.ts';
import { overgrown } from './wild.ts';

export type Look = 'engraving' | 'painted';

export interface Palette {
  ground: string;
  ink: string;
  soft: string;
  /** Streets, and the edge around words. */
  paper: string;
  house: string;
  strong: string;
  water: string;
  field: string;
  furrow: string;
  wood: string;
  words: string;
}

const mix = (hue: string, share: number, over: string) => `color-mix(in srgb, ${hue} ${share}%, ${over})`;

/** Follows the theme of the page. */
const engravedPage: Palette = {
  ground: 'var(--panel)', ink: 'var(--ink-soft)', soft: 'var(--ink-faint)', paper: 'var(--panel)',
  house: mix('var(--ink)', 26, 'var(--panel)'), strong: mix('var(--ink)', 66, 'var(--panel)'),
  water: mix('#5b8fc4', 34, 'var(--panel)'), field: mix('#8fa35c', 8, 'var(--panel)'), furrow: mix('var(--ink)', 26, 'var(--panel)'),
  wood: mix('#8fa35c', 30, 'var(--panel)'), words: 'var(--ink)',
};

/** Plain light colours, for a file that leaves the page. */
const engravedFile: Palette = {
  ground: '#ffffff', ink: '#3a3d42', soft: '#8b9097', paper: '#ffffff', house: '#d3d5d9', strong: '#6c7077', water: '#c3d7eb',
  field: '#f7f9f1', furrow: '#c3c9b6', wood: '#d5ddc4', words: '#26282c',
};

export const engraved = (where: 'page' | 'file'): Palette => (where === 'page' ? engravedPage : engravedFile);

export const n = (value: number) => String(Math.round(value * 100) / 100);
export const path = (line: Polygon, closed: boolean) =>
  `M${line.map((v) => `${n(v.x)} ${n(v.y)}`).join('L')}${closed ? 'Z' : ''}`;
export const paths = (shapes: Polygon[]) => shapes.map((shape) => path(shape, true)).join('');

export const escapeXml = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]!);

export const el = (d: string, look: string) => (d ? `<path d="${d}" ${look}/>` : '');
export const stroke = (colour: string, width: number, more = '') =>
  `fill="none" stroke="${colour}" stroke-width="${n(width)}" stroke-linejoin="round"${more}`;

/** A river that opens little by little before it meets the sea. */
function mouth(line: Polygon, extra: number, colour: string): string {
  const [a, b] = line.slice(-2);
  const steps = 10;
  return Array.from({ length: steps }, (_, i) => {
    const at = (t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    return el(path([at(i / steps), at((i + 1) / steps)], false),
      stroke(colour, riverWidth * (1 + (0.6 * (i + 1)) / steps) + extra, ' stroke-linecap="round"'));
  }).join('');
}

/** The edge of a wood: every side becomes a row of tree tops. */
function leafy(shape: Polygon): string {
  let d = '';
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const many = Math.max(1, Math.round(long / 2.3));
    if (i === 0) d += `M${n(a.x)} ${n(a.y)}`;
    for (let k = 1; k <= many; k++) {
      // Uneven on purpose, but the same every time.
      const t = k === many ? 1 : (k + Math.sin(k * 2.4 + a.x) * 0.28) / many;
      const r = (long / many) * (0.56 + 0.12 * Math.sin(k * 1.9 + a.y));
      d += `A${n(r)} ${n(r)} 0 0 1 ${n(a.x + (b.x - a.x) * t)} ${n(a.y + (b.y - a.y) * t)}`;
    }
  });
  return `${d}Z`;
}

const round = ({ at, size }: { at: Point; size: number }, extra: number) => {
  const r = size + extra;
  return `M${n(at.x - r)} ${n(at.y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`;
};

/** The town as an engraving, without the frame around it. */
export function townShapes(layout: Layout, state: TownState, palette: Palette): string {
  const { plan, houses, temples, lanes, country: land } = layout;
  const { ink, soft, paper } = palette;
  const parts: string[] = [];

  // The countryside outlives the town.
  parts.push(el(paths(land.fields.map(({ shape }) => shape)), `fill="${palette.field}" stroke="${palette.furrow}" stroke-width="0.3" stroke-linejoin="round"`));
  parts.push(el(land.fields.flatMap(({ furrows }) => furrows.map((line) => path(line, false))).join(''), stroke(palette.furrow, 0.22)));
  const wild = overgrown(layout, state);
  if (wild) parts.push(el(paths(wild.fields), `fill="${palette.ground}" fill-opacity="${wild.cover}" stroke="${palette.ground}" stroke-width="0.5" stroke-opacity="${wild.cover}"`));
  const woods = land.woods.map(leafy).join('');
  const trees = (extra: number) => [...land.trees, ...land.orchards].map((tree) => round(tree, extra)).join('');
  parts.push(el(woods, stroke(ink, 0.7)), el(woods, `fill="${palette.wood}"`));
  parts.push(el(trees(0.25), `fill="${ink}"`), el(trees(0), `fill="${palette.wood}"`));

  // Water, with one line around all of it.
  const flow = (extra: number, colour: string) => plan.rivers.map(({ line, widens }) =>
    el(path(line, false), stroke(colour, riverWidth + extra, ' stroke-linecap="round"'))
      + (widens ? mouth(line, extra, colour) : '')).join('');
  const sea = paths(plan.sea);
  parts.push(el(sea, stroke(ink, 1)), flow(0.8, ink));
  parts.push(el(sea, `fill="${palette.water}" stroke="${palette.water}" stroke-width="0.35"`));
  const waves = [2, 4.5, 8].map((far) => path(land.shore.map((v) => ({
    x: v.x + Math.cos(layout.facts.water.sea ?? 0) * far, y: v.y + Math.sin(layout.facts.water.sea ?? 0) * far,
  })), false)).join('');
  if (land.shore.length > 1) parts.push(el(waves, stroke(ink, 0.22, ' stroke-opacity="0.65"')));
  parts.push(flow(0, palette.water));
  if (!state.ruins) {
    const piers = land.piers.map((line) => path(line, false)).join('');
    parts.push(el(piers, stroke(ink, 0.9)));
  }

  if (wild) parts.push(`<g opacity="${wild.streets}">`);
  const trodden = lanes.filter(({ from }) => from < state.most).map(({ line }) => path(line, false)).join('');
  parts.push(el(trodden, stroke(soft, 0.28, ' stroke-opacity="0.7"')));

  plan.roads.forEach((road, i) => {
    const way = state.ways[i];
    if (!road || way === 'none') return;
    const d = path(road, false);
    if (way === 'path') parts.push(el(d, stroke(soft, 0.6, ' stroke-dasharray="1.6 1.2"')));
    else if (way === 'disused') parts.push(el(d, stroke(soft, 0.35, ' stroke-dasharray="0.8 1.8"')));
    else {
      const paved = way === 'paved';
      parts.push(el(d, stroke(paved ? ink : soft, paved ? 1.9 : 1.7)), el(d, stroke(paper, paved ? 1.4 : 1.3)));
    }
  });
  const walled = plan.wall !== null && state.walls === 'stand';
  const gates = plan.wall?.gates.length ?? plan.streets.length;
  const used = new Set(state.ways.flatMap((way, i) => (way === 'none' ? [] : [plan.gateOf[i]])));
  const streets = plan.streets.filter((_, i) => (i < gates ? walled || used.has(i) || i === 0 : state.citadel));
  for (const street of streets) parts.push(el(path(street, false), stroke(soft, 1.7)));
  for (const street of streets) parts.push(el(path(street, false), stroke(paper, 1.4)));

  const walked = [...streets, ...plan.roads.filter((road, i) => road && state.ways[i] !== 'none')];
  for (const { from, to } of plan.bridges) {
    if (state.decay?.bridges === false || !walked.some((line) => line?.includes(from) && line.includes(to))) continue;
    const deck = path([from, to], false);
    parts.push(el(deck, stroke(ink, 2.5)), el(deck, stroke(paper, 1.9)));
  }

  const place = plan.wards.find((ward) => ward.kind === 'Market' && ward.turn === 0);
  if (state.market && place) {
    parts.push(el(path(place.block, true), `fill="${paper}" stroke="${soft}" stroke-width="0.3"`));
    if (!state.ruins) {
      parts.push(`<circle cx="${n(layout.heart.x)}" cy="${n(layout.heart.y)}" r="0.9" fill="${palette.strong}" stroke="${ink}" stroke-width="0.3"/>`);
    }
  }

  if (wild) parts.push('</g>');

  const living = roofed(state);
  const gone = houses.slice(living, state.most).filter((_, i) => i % 5 < outOfFive(state)).map(({ shape }) => shape);
  parts.push(el(paths(gone), `fill="none" stroke="${soft}" stroke-width="0.25" stroke-dasharray="${state.ruins ? '1.4 0.9' : '0.7 0.7'}"`));
  const standing = houses.slice(0, living);
  const roofs = paths(standing.map(({ shape }) => shape));
  parts.push(`<g transform="translate(0.28 0.42)">${el(roofs, `fill="${ink}" fill-opacity="0.75"`)}</g>`);
  parts.push(el(roofs, `fill="${palette.house}" stroke="${ink}" stroke-width="0.24" stroke-linejoin="round"`));
  parts.push(el(standing.map(({ ridge }) => (ridge ? path(ridge, false) : '')).join(''), stroke(ink, 0.13, ' stroke-opacity="0.6"')));

  const great = (shapes: Polygon[], width: number, stands: boolean) => {
    const d = paths(shapes);
    if (!stands) return el(d, `fill="none" stroke="${soft}" stroke-width="0.35" stroke-dasharray="1.4 0.9"`);
    return el(d, `fill="${ink}" stroke="${ink}" stroke-width="${width}"`) + el(d, `fill="${palette.strong}"`);
  };
  parts.push(...temples.slice(0, state.temples).map((shapes) => great(shapes, 0.6, templesStand(state))));
  if (state.citadel) parts.push(great(layout.castle, 0.8, keepStands(state)));

  const thick = Math.min(1.9, Math.max(1.1, layout.radius / 45));
  if (plan.wall && state.walls !== 'none') parts.push(wall(plan.wall, thick, state.walls === 'stand', palette));
  if (plan.castle && state.citadel) parts.push(wall(plan.castle, thick, keepStands(state), palette, 1.35));
  if (wild) {
    const plants = (extra: number) => wild.plants.map((tree) => round(tree, extra)).join('');
    parts.push(el(plants(0.2), `fill="${ink}"`), el(plants(0), `fill="${palette.wood}"`));
  }
  return parts.join('');
}

function wall(line: Wall, width: number, stands: boolean, { ink, soft, paper }: Palette, towers = 1): string {
  const sides: Polygon[] = [];
  line.shape.forEach((corner, i) => {
    if (!line.stands[i]) return;
    const next = line.shape[(i + 1) % line.shape.length];
    const last = sides.at(-1);
    if (last && last[last.length - 1] === corner) last.push(next);
    else sides.push([corner, next]);
  });
  const d = sides.map((side) => path(side, false)).join('');
  if (!stands) return el(d, stroke(soft, width * 0.6, ' stroke-dasharray="0.5 1.7 1.2 1.1" stroke-linecap="round"'));

  const gate = (at: Point) => {
    const i = line.shape.indexOf(at);
    const [a, b] = [line.shape[(i + line.shape.length - 1) % line.shape.length], line.shape[(i + 1) % line.shape.length]];
    const size = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [dx, dy] = [((b.x - a.x) / size) * width * 1.6, ((b.y - a.y) / size) * width * 1.6];
    const ends = [{ x: at.x - dx, y: at.y - dy }, { x: at.x + dx, y: at.y + dy }];
    const inner = ends.map((v) => ({ x: at.x + (v.x - at.x) * 0.45, y: at.y + (v.y - at.y) * 0.45 }));
    return el(path(ends, false), stroke(ink, width * 1.9)) + el(path(inner, false), stroke(paper, width * 2));
  };
  const tower = (at: Point) => `<circle cx="${n(at.x)}" cy="${n(at.y)}" r="${n(width * 0.95 * towers)}" fill="${ink}"/>`;
  return el(d, stroke(ink, width)) + line.gates.map(gate).join('') + line.towers.map(tower).join('');
}

/** Half the side of the square that shows the town and a little of its land. */
export const reachOf = (layout: Layout): number => layout.radius * 1.18 + 7;
