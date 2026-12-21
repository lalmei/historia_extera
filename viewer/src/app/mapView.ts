import type { SettlementTier } from './types.ts';

// Pan and pointer positions are fractions of the viewport, so resizing preserves the view.
export type Point = { x: number; y: number };
export type MapView = { zoom: number; pan: Point };

export const ZOOM_MIN = 1;
// On a 300px viewport, towns 16 units apart on an 8192-unit map reach 37px apart.
export const ZOOM_MAX = 64;
export const initialView = { zoom: ZOOM_MIN, pan: { x: 0, y: 0 } };

/** Keep the nearest copy of the world, with at most half a world on either side. */
function nearestOffset(x: number, width: number) {
  return x - width * Math.round(x / width);
}

export function panView(pan: Point, zoom: number, periodic: boolean): MapView {
  const bound = (offset: number) => Math.min(0, Math.max(1 - zoom, offset));
  return {
    zoom,
    pan: { x: periodic ? nearestOffset(pan.x, zoom) : bound(pan.x), y: bound(pan.y) },
  };
}

/** Cap a wheel event at a 10% step and preserve finer movement on high-resolution wheels. */
export function wheelZoomFactor(deltaMode: number, deltaY: number): number {
  // WheelEvent reports pixels (0), lines (1), or pages (2).
  const unitsPerStep = deltaMode === 0 ? 100 : deltaMode === 1 ? 3 : 1;
  const steps = Math.max(-1, Math.min(1, -deltaY / unitsPerStep));
  return 1.1 ** steps;
}

export function zoomToward(view: MapView, factor: number, origin: Point, periodic: boolean): MapView {
  const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.zoom * factor));
  if (zoom === view.zoom) return view;
  const ratio = zoom / view.zoom;
  const pan = {
    x: origin.x - (origin.x - view.pan.x) * ratio,
    y: origin.y - (origin.y - view.pan.y) * ratio,
  };
  return panView(pan, zoom, periodic);
}

/** Invert the view transform to get a point in the original 0–100 SVG overlay. */
export function mapPoint(view: MapView, point: Point, periodic: boolean): Point {
  const x = (point.x - view.pan.x) / view.zoom;
  return {
    x: (periodic ? x - Math.floor(x) : x) * 100,
    y: ((point.y - view.pan.y) / view.zoom) * 100,
  };
}

export function markerDistanceSquared(a: Point, b: Point, periodic: boolean) {
  const dx = periodic ? nearestOffset(a.x - b.x, 100) : a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Radii in symbol units. Keep the smallest hamlets visible even at maximum zoom. */
export const settlementRadius: Record<SettlementTier, number> = {
  City: 1.05,
  Town: 0.78,
  Village: 0.59,
  Hamlet: 0.45,
};

export type MapScale = { symbols: number; lines: number; hit: number };

export function mapScale(zoom: number, side: number): MapScale {
  if (side <= 0) return { symbols: 1, lines: 1, hit: 1 };
  const unitsPerPixel = 100 / (zoom * side);
  // A city tapers from 13px to 9px while a hamlet stays near 4px. On a small
  // overview, cap the footprint at the original fraction of the world.
  const symbolPixels = 4 + 2.25 / Math.sqrt(zoom);
  return {
    symbols: Math.min(1, symbolPixels * unitsPerPixel),
    // Roads and rivers keep their relative widths. Hit targets stay generous
    // as the symbols shrink, with the closest marker winning any overlap.
    lines: Math.min(1, 5 * unitsPerPixel),
    hit: Math.min(1, 7.5 * unitsPerPixel),
  };
}

/** Scale an icon's offset about its own town, just as its SVG group does. */
export function markerPosition(anchor: Point, mark: { mx: number; my: number }, scale: number): Point {
  return {
    x: anchor.x + (mark.mx - anchor.x) * scale,
    y: anchor.y + (mark.my - anchor.y) * scale,
  };
}
