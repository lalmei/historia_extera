import { settlementRadius, type MapView, type Point } from './mapView.ts';
import type { SettlementTier } from './types.ts';

export type Town = Point & {
  id: string;
  name: string;
  tier: SettlementTier;
  capital: boolean;
  faded: boolean;
  /** How far its plan reaches, when the map draws one instead of a dot. */
  drawn?: number;
};
export type Box = { x: number; y: number; width: number; height: number };
export type Label = Box & { town: Town; size: number; weight: number };
export type MapNames = {
  towns: Town[];
  obstacles: (Point & { radius: number; offset?: { mx: number; my: number }; away?: number })[];
};

const minZoom = { City: 1.3, Town: 2, Village: 4, Hamlet: 7 };
const fontSize = { City: 14, Town: 13, Village: 12, Hamlet: 11 };
export const labelFont = 'system-ui, sans-serif';
export const labelFill = '#fffaf0';

export type Measure = (
  name: string, size: number, weight: number, variant?: 'normal' | 'small-caps',
) => number;

/** Font sizes are in pixels, so each name needs measuring once for all pans, zooms and years. */
export function textMeasure(): Measure | undefined {
  if (typeof document === 'undefined') return;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return;
  const widths = new Map<string, number>();
  return (name, size, weight, variant = 'normal') => {
    const font = `${variant} ${weight} ${size}px ${labelFont}`;
    const key = `${font} ${name}`;
    const width = widths.get(key);
    if (width !== undefined) return width;
    context.font = font;
    const measured = context.measureText(name).width;
    widths.set(key, measured);
    return measured;
  };
}

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;
}

export function contains(box: Box, point: Point) {
  return point.x >= box.x && point.x <= box.x + box.width &&
    point.y >= box.y && point.y <= box.y + box.height;
}

/** Place names once in screen pixels, including towns visible through the wrapped seam. */
export function layoutNames(
  { towns, obstacles }: MapNames,
  view: MapView,
  side: number,
  periodic: boolean,
  symbolScale: number,
  controls: Box[],
  measure: Measure,
  project?: (point: Point) => Point | null,
  taken: readonly Box[] = [],
  bounds = { width: side, height: side },
): Label[] {
  const { zoom, pan } = view;
  if (zoom < minZoom.City || !side || !towns.length) return [];

  const worldWidth = side * (project ? 1 : zoom);
  const unit = symbolScale * worldWidth / 100;
  const screen = (point: Point) => {
    if (project) {
      const p = project(point);
      return p && { x: p.x * side / 100, y: p.y * side / 100 };
    }
    let x = pan.x * side + point.x * worldWidth / 100;
    if (periodic) x -= worldWidth * Math.round((x - side / 2) / worldWidth);
    return { x, y: pan.y * side + point.y * worldWidth / 100 };
  };

  // A dot under a realm name still gets its own name, beside the realm's.
  const occupied = [...controls, ...taken];
  const reserve = ({ x, y }: Point, radius: number, drawn = 0) => {
    const r = Math.max(radius * unit, drawn * worldWidth / 100) + 1;
    if (x + r < 0 || y + r < 0 || x - r > bounds.width || y - r > bounds.height) return;
    occupied.push({ x: x - r, y: y - r, width: 2 * r, height: 2 * r });
  };
  for (const mark of obstacles) {
    const point = screen(mark);
    if (!point) continue;
    if (mark.offset) {
      const [dx, dy] = [mark.offset.mx - mark.x, mark.offset.my - mark.y];
      const away = unit + ((mark.away ?? 0) * worldWidth) / 100 / (Math.hypot(dx, dy) || 1);
      point.x += dx * away;
      point.y += dy * away;
    }
    reserve(point, mark.radius);
  }

  // Even a hamlet whose name is hidden needs space for its dot and walls.
  const candidates = [];
  for (const town of towns) {
    const point = screen(town);
    if (!point) continue;
    const radius = settlementRadius[town.tier] + 0.5;
    reserve(point, radius, town.drawn);
    if (zoom < (town.capital ? minZoom.City : minZoom[town.tier])) continue;
    if (point.x < 0 || point.x > bounds.width || point.y < 0 || point.y > bounds.height) continue;
    if (controls.some((box) => contains(box, point))) continue;
    candidates.push({ town, ...point, gap: Math.max(radius * unit, (town.drawn ?? 0) * worldWidth / 100) + 2 });
  }

  // Stable order keeps equal-priority neighbours from trading places during a drag.
  candidates.sort((a, b) =>
    Number(a.town.faded) - Number(b.town.faded) ||
    Number(b.town.capital) - Number(a.town.capital) ||
    settlementRadius[b.town.tier] - settlementRadius[a.town.tier]);

  const labels: Label[] = [];
  for (const { town, x, y, gap } of candidates) {
    const size = town.capital ? fontSize.City : fontSize[town.tier];
    const weight = town.capital || town.tier === 'City' ? 700 : 600;
    const width = Math.ceil(measure(town.name, size, weight)) + 8;
    const height = size + 7;
    // Prefer beside the dot, then above or below, then the four corners.
    // Slide a centred label along the edge on narrow screens rather than clipping it.
    const centred = Math.max(0, Math.min(bounds.width - width, x - width / 2)) - x;
    const offsets = [
      [gap, -height / 2], [-gap - width, -height / 2],
      [centred, gap], [centred, -gap - height],
      [gap, gap], [-gap - width, gap], [gap, -gap - height], [-gap - width, -gap - height],
    ];
    for (const [dx, dy] of offsets) {
      const box = { x: x + dx, y: y + dy, width, height };
      if (box.x < 0 || box.y < 0 || box.x + width > bounds.width || box.y + height > bounds.height) continue;
      if (occupied.some((other) => overlaps(box, other))) continue;
      occupied.push(box);
      labels.push({ town, size, weight, ...box });
      break;
    }
  }
  return labels;
}
