import type { MapView } from './mapView.ts';
import type { FineGround, Surface } from './planetMap.ts';

/** Where a square flat map puts the west edge of each copy of the world it shows, and how wide one is, in pixels. */
function copies({ zoom, pan }: MapView, size: number, periodic: boolean) {
  const width = zoom * size, out: number[] = [];
  for (const copy of periodic ? [-1, 0, 1] : [0]) {
    const left = pan.x * size + copy * width;
    if (left < size && left + width > 0) out.push(left);
  }
  return { width, lefts: out, top: pan.y * size };
}

/**
 * Nine by nine places of the view, as degrees east and north. Orogen draws no tile for a view that holds a pole, where
 * a globe's columns meet. A flat map has no such trouble, so its places stop short of them.
 */
export function flatPlaces({ zoom, pan }: MapView, periodic: boolean): ([number, number] | null)[] {
  const places: ([number, number] | null)[] = [];
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    const x = (i / 8 - pan.x) / zoom, y = (j / 8 - pan.y) / zoom;
    places.push(periodic || (x >= 0 && x <= 1)
      ? [x * 360 - 180, Math.max(-84.9, Math.min(84.9, 90 - y * 180))]
      : null);
  }
  return places;
}

/** The part of a picture of the world that falls inside the viewport, and where. */
function drawPart(
  context: CanvasRenderingContext2D, source: HTMLCanvasElement,
  left: number, top: number, side: number, size: number,
) {
  const from = Math.max(0, -left / side), to = Math.min(1, (size - left) / side);
  const above = Math.max(0, -top / side), below = Math.min(1, (size - top) / side);
  if (to <= from || below <= above) return;
  // Whole source pixels, or the edges of the viewport shiver as the map is dragged.
  const x0 = Math.floor(from * source.width), x1 = Math.ceil(to * source.width);
  const y0 = Math.floor(above * source.height), y1 = Math.ceil(below * source.height);
  const across = side / source.width, down = side / source.height;
  context.drawImage(source, x0, y0, x1 - x0, y1 - y0,
    left + x0 * across, top + y0 * down, (x1 - x0) * across, (y1 - y0) * down);
}

function drawTiles(
  context: CanvasRenderingContext2D, fine: FineGround, lefts: number[], top: number, side: number, size: number,
) {
  const { tile: inner, slot } = fine.size, edge = (slot - inner) / 2;
  for (const tile of fine.painted()) {
    const across = side / 2 ** tile.L, down = 2 * across;
    const y = top + tile.ty * down;
    if (y > size || y + down < 0) continue;
    for (const left of lefts) {
      const x = left + tile.tx * across;
      if (x > size || x + across < 0) continue;
      // With its neighbours' pixels, so that no seam shows between two tiles.
      const px = across / inner * edge, py = down / inner * edge;
      context.drawImage(fine.paint(tile), x - px, y - py, across + 2 * px, down + 2 * py);
    }
  }
}

/** Paint the ground a square flat map shows, then the finer tiles that are ready. */
export function paintGround(canvas: HTMLCanvasElement, base: Surface, view: MapView, periodic: boolean) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const size = canvas.width;
  const { width, lefts, top } = copies(view, size, periodic);
  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  for (const left of lefts) drawPart(context, base.surface, left, top, width, size);
  if (base.fine) drawTiles(context, base.fine, lefts, top, width, size);
}
