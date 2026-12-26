import type { Layout } from './layout.ts';
import { kindAt, type TownState } from './state.ts';
import { paintedShapes, paintOf } from './painted.ts';
import { engraved, escapeXml, n, reachOf, townShapes, type Look } from './svg.ts';
import { middle, type Point } from './watabou/geometry.ts';
import type { WardKind } from './watabou/plan.ts';

/** The kinds of ward somebody could point at in a year. */
export function kindsIn(layout: Layout, state: TownState): { kind: WardKind; index: number }[] {
  return layout.plan.wards.flatMap((ward, index) => {
    const kind = kindAt(layout, ward, state.year);
    if (ward.kind === 'Castle') return state.citadel ? [{ kind, index }] : [];
    if (ward.kind === 'Temple') return layout.temples.length && templeStands(layout, state, index) ? [{ kind, index }] : [];
    if (ward.kind === 'Market' && ward.turn === 0) return state.market ? [{ kind, index }] : [];
    return layout.opens[index] < state.most ? [{ kind, index }] : [];
  });
}

function templeStands({ plan, temples, heart }: Layout, state: TownState, index: number): boolean {
  const away = (one: number) => {
    const at = middle(plan.wards[one].shape);
    return Math.hypot(at.x - heart.x, at.y - heart.y);
  };
  const order = plan.wards.flatMap((ward, i) => (ward.kind === 'Temple' ? [i] : [])).sort((a, b) => away(a) - away(b));
  return order.indexOf(index) < Math.min(state.temples, temples.length);
}

interface Inks { ink: string; paper: string; words: string }

/** What the quarters are called after: one word for each kind, on the largest of them. */
function quarterNames(layout: Layout, state: TownState, name: (kind: WardKind) => string, palette: Inks): string {
  if (state.ruins || state.homes < 60) return '';
  const { plan, houses } = layout;
  const many = new Map<number, Point[]>();
  for (const { ward, shape } of houses.slice(0, state.homes)) many.set(ward, [...(many.get(ward) ?? []), middle(shape)]);

  const first: WardKind[] = ['Castle', 'Market', 'Temple', 'Harbour', 'Works', 'Barracks'];
  const plain: WardKind[] = ['Houses', 'Farm', 'Gate'];
  const best = new Map<WardKind, number>();
  for (const { kind, index } of kindsIn(layout, state)) {
    if (plain.includes(kind) || (!first.includes(kind) && (many.get(index)?.length ?? 0) < 8)) continue;
    const known = best.get(kind);
    const isBetter = known === undefined || (plan.wards[known].turn !== 0 && (many.get(index)?.length ?? 0) > (many.get(known)?.length ?? 0));
    if (isBetter) best.set(kind, index);
  }

  const size = Math.max(2.2, reachOf(layout) * 0.036);
  const placed: { x: number; y: number; half: number }[] = [];
  const words = [...best].sort(([a], [b]) => (first.indexOf(a) + 9) % 9 - (first.indexOf(b) + 9) % 9).flatMap(([kind, index]) => {
    const spots = many.get(index);
    const at = kind !== 'Castle' && kind !== 'Temple' && spots ? middle(spots) : middle(plan.wards[index].shape);
    const text = name(kind).toUpperCase();
    const half = text.length * size * 0.42;
    if (placed.some((other) => Math.abs(other.x - at.x) < other.half + half && Math.abs(other.y - at.y) < size * 1.3)) return [];
    placed.push({ ...at, half });
    return [`<text x="${n(at.x)}" y="${n(at.y + size * 0.35)}">${escapeXml(text)}</text>`];
  });
  return `<g font-family="'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" font-size="${n(size)}" letter-spacing="${n(size * 0.12)}" text-anchor="middle" fill="${palette.words}" stroke="${palette.paper}" stroke-width="${n(size * 0.22)}" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${words.join('')}</g>`;
}

/** A house of three units is eight metres wide. */
const metres = 2.7;

/** North, and how long a hundred metres are. */
function compassAndScale(layout: Layout, north: string, palette: Inks): string {
  const reach = reachOf(layout);
  const r = reach * 0.075;
  const at = reach - r * 1.5;
  const point = (turn: number, long: number) => {
    const angle = (turn * Math.PI) / 4;
    const [x, y] = [Math.sin(angle), -Math.cos(angle)];
    const w = r * 0.17;
    const side = (s: number) => `${n((x + y * s) * w)} ${n((y - x * s) * w)}`;
    const tip = `${n(x * long)} ${n(y * long)}`;
    return `<path d="M0 0L${side(1)}L${tip}Z" fill="${palette.ink}"/><path d="M0 0L${side(-1)}L${tip}Z" fill="${palette.paper}"/>`;
  };
  const rose = [1, 3, 5, 7].map((turn) => point(turn, r * 0.62)).join('') + [0, 2, 4, 6].map((turn) => point(turn, r)).join('');

  const step = [10, 20, 50, 100, 200, 500].find((one) => one / metres > reach * 0.13) ?? 1000;
  const long = step / metres;
  const [x, y] = [-reach * 0.95, reach * 0.95];
  const size = reach * 0.032;
  const mark = (i: number) => `<text x="${n(x + long * i)}" y="${n(y - size * 0.75)}">${i * step}${i === 2 ? ' m' : ''}</text>`;
  return `<g stroke="${palette.ink}" stroke-width="${n(reach / 350)}" stroke-linejoin="round" pointer-events="none">`
    + `<g transform="translate(${n(at)} ${n(at)})"><circle r="${n(r * 0.72)}" fill="none"/>${rose}</g>`
    + `<path d="M${n(x)} ${n(y)}h${n(long * 2)}M${n(x)} ${n(y)}v${n(-size * 0.5)}m${n(long)} 0v${n(size * 0.5)}m${n(long)} 0v${n(-size * 0.5)}" fill="none"/></g>`
    + `<g font-family="'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" font-size="${n(size)}" text-anchor="middle" fill="${palette.ink}" stroke="${palette.paper}" stroke-width="${n(size * 0.2)}" paint-order="stroke" pointer-events="none">`
    + `${mark(0)}${mark(1)}${mark(2)}<text x="${n(at)}" y="${n(at - r * 1.15)}">${escapeXml(north)}</text></g>`;
}

/** The name of the place in the corner, as on an old map. */
function titleOf(layout: Layout, title: string, below: string, palette: Inks): string {
  const reach = reachOf(layout);
  const size = Math.min(reach * 0.11, (reach * 1.5) / Math.max(8, title.length));
  const line = (text: string, y: number, high: number) =>
    `<text x="${n(-reach * 0.94)}" y="${n(y)}" font-size="${n(high)}" stroke-width="${n(high * 0.16)}">${escapeXml(text)}</text>`;
  return `<g font-family="'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" font-variant="small-caps" font-weight="700" fill="${palette.words}" stroke="${palette.paper}" stroke-linejoin="round" paint-order="stroke" pointer-events="none">`
    + `${line(title, -reach * 0.94 + size * 0.8, size)}${line(below, -reach * 0.94 + size * 1.45, size * 0.52)}</g>`;
}

export interface Words {
  title: string;
  /** How many live here, in words. */
  below: string;
  name: (word: WardKind | 'north') => string;
}

/** A whole plan: the town, its words, north and the scale. The saved file and the page draw the same one. */
export function drawPlan(layout: Layout, state: TownState, look: Look, where: 'page' | 'file', words: Words): { ground: string; shapes: string } {
  const engraving = engraved(where);
  const palette = look === 'painted' ? paintOf(layout) : engraving;
  const shapes = look === 'painted' ? paintedShapes(layout, state) : townShapes(layout, state, engraving);
  return {
    ground: palette.ground,
    shapes: shapes + quarterNames(layout, state, words.name, palette) + compassAndScale(layout, words.name('north'), palette)
      + titleOf(layout, words.title, words.below, palette),
  };
}
