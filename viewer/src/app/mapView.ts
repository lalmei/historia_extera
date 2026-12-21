// Pan and pointer positions are fractions of the viewport, so resizing preserves the view.
export type Point = { x: number; y: number };
export type MapView = { zoom: number; pan: Point };

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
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
