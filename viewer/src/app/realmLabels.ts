import { overlaps, type Box, type Measure } from './mapLabels.ts';
import type { MapView, Point } from './mapView.ts';
import type { RegionGrid } from './territory.ts';
import type { EntityId } from './types.ts';

/** Where one realm's name belongs in one year, in the 0–100 space of the map. */
export type RealmPlace = Point & {
  id: EntityId;
  /** Every region the realm holds. Larger realms choose their place first. */
  regions: number;
  /** Area of the part that carries the name, in squared map units. */
  area: number;
};
export type RealmName = RealmPlace & { name: string; colour: string; faded: boolean };
export type RealmLabel = Box & { realm: RealmName; size: number; spacing: number };

export const realmWeight = 600;
const smallest = 12;
const largest = 26;
/** Text height as a share of the side of a square as large as the realm. */
const sizeShare = 0.2;
const letterSpacing = 0.08;

// Hamlets get their names from the first zoom. By the second, a realm fills the screen.
const fadeFrom = 7;
const fadeTo = 9;

export function realmNamesOpacity(zoom: number) {
  return Math.max(0, Math.min(1, (fadeTo - zoom) / (fadeTo - fadeFrom)));
}

/**
 * The centre of each realm's largest connected part.
 *
 * Regions touch along their sides, and across the seam where the world wraps, so a realm that
 * spans the seam is one part. Of several equal parts the first in reading order wins. The
 * answer depends on the owners alone: a realm whose land did not change keeps its place.
 */
export function realmPlaces(grid: RegionGrid, owners: Map<EntityId, EntityId>): RealmPlace[] {
  const { cols, rows, cellWidth, cellHeight } = grid;
  const seen = new Uint8Array(cols * rows);
  const totals = new Map<EntityId, number>();
  const parts = new Map<EntityId, Point[]>();
  const ownerAt = (col: number, row: number) => {
    const region = grid.at(col, row);
    return region && owners.get(region.id);
  };
  const index = (col: number, row: number) => row * cols + ((col % cols) + cols) % cols;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const owner = ownerAt(col, row);
      if (!owner || seen[index(col, row)]) continue;

      // Columns run on past the seam instead of wrapping, so the average stays inside the part.
      const part: Point[] = [{ x: col, y: row }];
      seen[index(col, row)] = 1;
      for (let i = 0; i < part.length; i++) {
        const { x, y } = part[i];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (ownerAt(nx, ny) !== owner || seen[index(nx, ny)]) continue;
          seen[index(nx, ny)] = 1;
          part.push({ x: nx, y: ny });
        }
      }

      totals.set(owner, (totals.get(owner) ?? 0) + part.length);
      if (part.length > (parts.get(owner)?.length ?? 0)) parts.set(owner, part);
    }
  }

  return [...parts].map(([id, part]) => {
    const centre = {
      x: part.reduce((sum, cell) => sum + cell.x, 0) / part.length,
      y: part.reduce((sum, cell) => sum + cell.y, 0) / part.length,
    };
    // The middle of a crescent can be somebody else's land. Use the realm's nearest region then.
    const distance = (cell: Point) => (cell.x - centre.x) ** 2 + (cell.y - centre.y) ** 2;
    const nearest = part.reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
    const inside = Math.abs(nearest.x - centre.x) <= 0.5 && Math.abs(nearest.y - centre.y) <= 0.5;
    const { x, y } = inside ? centre : nearest;
    return {
      id,
      x: ((x + 0.5 + cols) % cols) * cellWidth,
      y: (y + 0.5) * cellHeight,
      regions: totals.get(id)!,
      area: part.length * cellWidth * cellHeight,
    };
  });
}

/** Place realm names in screen pixels: centred on the land, else just above it, else below. */
export function layoutRealmNames(
  realms: RealmName[],
  { zoom, pan }: MapView,
  side: number,
  periodic: boolean,
  controls: Box[],
  measure: Measure,
  project?: (point: Point) => Point | null,
  bounds = { width: side, height: side },
): RealmLabel[] {
  if (!side || !realmNamesOpacity(zoom)) return [];

  const worldWidth = side * zoom;
  const screen = (point: Point) => {
    if (project) {
      const p = project(point);
      return p && { x: p.x * side / 100, y: p.y * side / 100 };
    }
    let x = pan.x * side + point.x * worldWidth / 100;
    if (periodic) x -= worldWidth * Math.round((x - side / 2) / worldWidth);
    return { x, y: pan.y * side + point.y * worldWidth / 100 };
  };
  /** Screen area of one squared map unit. The globe foreshortens it towards the edge. */
  const unitArea = ({ x, y }: Point) => {
    if (!project) return (worldWidth / 100) ** 2;
    const [west, east, north, south] =
      [[x - 0.5, y], [x + 0.5, y], [x, y - 0.5], [x, y + 0.5]].map(([x, y]) => screen({ x, y }));
    if (!west || !east || !north || !south) return 0;
    return Math.abs((east.x - west.x) * (south.y - north.y) - (east.y - west.y) * (south.x - north.x));
  };

  const occupied = [...controls];
  const labels: RealmLabel[] = [];
  const order = [...realms].sort((a, b) => b.regions - a.regions || b.area - a.area);
  for (const realm of order) {
    const point = screen(realm);
    if (!point || point.x < 0 || point.x > bounds.width || point.y < 0 || point.y > bounds.height) continue;

    const natural = Math.sqrt(realm.area * unitArea(realm)) * sizeShare;
    const size = Math.round(Math.max(smallest, Math.min(largest, natural)));
    const spacing = size * letterSpacing;
    const letters = [...realm.name].length;
    const width = Math.ceil(measure(realm.name, size, realmWeight, 'small-caps') + letters * spacing) + 8;
    const height = size + 7;
    if (width > bounds.width) continue;

    // Slide along the edge of the map rather than clipping the name, as town names do.
    const x = Math.max(0, Math.min(bounds.width - width, point.x - width / 2));
    const middle = Math.max(0, Math.min(bounds.height - height, point.y - height / 2));
    for (const y of [middle, middle - height, middle + height]) {
      const box = { x, y, width, height };
      if (y < 0 || y + height > bounds.height || occupied.some((other) => overlaps(box, other))) continue;
      occupied.push(box);
      labels.push({ realm, size, spacing, ...box });
      break;
    }
  }
  return labels;
}
