import type { RealmShape } from './territory.ts';
import type { EntityId, ExportWorld, Region, Settlement } from './types.ts';
import type { RegionGrid } from './territory.ts';

/** A line between two provinces, from public/orogen/historia-borders.js. Provinces count from one, and 0 is nobody's. */
interface BorderLine {
  a: number;
  b: number;
  /** For a line on the rim of the map, the province beyond it. */
  along?: number;
  first: number;
  last: number;
  points: Float32Array;
}

export interface Borders {
  /** The province of each place, on a grid of the whole world. */
  w: number;
  h: number;
  province: Uint16Array;
  lines: BorderLine[];
}

/** The squares of the world as historia-borders.js takes them. */
export function squaresOf(world: ExportWorld, grid: RegionGrid, held: Set<EntityId>, settlements: Settlement[]) {
  return {
    cols: grid.cols,
    rows: grid.rows,
    wraps: Boolean(world.eastWestPeriodic),
    held: Uint8Array.from(grid.cells, region => Number(region !== undefined && held.has(region.id))),
    towns: Float32Array.from(settlements.flatMap(({ x, z }) =>
      [(x - world.minX) / world.width, (z - world.minZ) / world.height])),
  };
}
export type Squares = ReturnType<typeof squaresOf>;

/** The region a point of the map lies in, in 0–100 space. */
export function provinceAt({ w, h, province }: Borders, grid: RegionGrid, x: number, y: number): Region | undefined {
  const col = Math.floor(x / 100 * w), row = Math.floor(y / 100 * h);
  return col < 0 || col >= w || row < 0 || row >= h ? undefined : grid.cells[province[row * w + col] - 1];
}

const paths = new WeakMap<BorderLine, [string, string]>();
/** The rest of a path along a line, forwards and backwards, without its first point. */
function pathOf(line: BorderLine) {
  let path = paths.get(line);
  if (!path) {
    const points: string[] = [];
    for (let i = 0; i < line.points.length; i += 2) points.push(`${near(line.points[i])} ${near(line.points[i + 1])}`);
    paths.set(line, path = [points.join('L'), points.reverse().join('L')]);
  }
  return path;
}
const near = (value: number) => Number(value.toFixed(3));

/**
 * The realms of one year, outlined along the ground. Lines between two provinces of one realm are left out, and the others
 * joined into rings.
 */
export function realmShapes({ lines }: Borders, grid: RegionGrid, owners: Map<EntityId, EntityId>, order: EntityId[]): RealmShape[] {
  const holders = grid.cells.map(region => region && owners.get(region.id));
  const holder = (province: number) => province ? holders[province - 1] : undefined;
  const around = new Map<EntityId, BorderLine[]>(), borders = new Map<EntityId, string[]>();
  const add = <T,>(to: Map<EntityId, T[]>, id: EntityId, value: T) => {
    const list = to.get(id);
    if (list) list.push(value);
    else to.set(id, [value]);
  };
  for (const line of lines) {
    const a = holder(line.a), b = holder(line.b);
    if (a === b) continue;
    for (const id of [a, b]) {
      if (!id) continue;
      add(around, id, line);
      if (line.along === undefined || holder(line.along) !== id) add(borders, id, 'M' + pathOf(line)[0]);
    }
  }

  const regions = new Map<EntityId, number>();
  for (const id of holders) if (id) regions.set(id, (regions.get(id) ?? 0) + 1);
  return order.filter(id => around.has(id)).map(civilizationId => ({
    civilizationId,
    fill: rings(around.get(civilizationId)!),
    border: (borders.get(civilizationId) ?? []).join(''),
    regions: regions.get(civilizationId)!,
  }));
}

/** Lines that close on one another, as one path to be filled by the even-odd rule. */
function rings(lines: BorderLine[]) {
  const ends = new Map<number, BorderLine[]>(), used = new Set<BorderLine>();
  for (const line of lines) for (const end of [line.first, line.last]) {
    const list = ends.get(end);
    if (list) list.push(line);
    else ends.set(end, [line]);
  }
  let path = '';
  for (const start of lines) {
    let line: BorderLine | undefined = start, corner = start.first;
    if (used.has(start)) continue;
    path += 'M';
    for (let first = true; line; first = false) {
      used.add(line);
      const forwards: boolean = line.first === corner;
      path += (first ? '' : 'L') + pathOf(line)[forwards ? 0 : 1];
      corner = forwards ? line.last : line.first;
      line = corner === start.first ? undefined : ends.get(corner)!.find(next => !used.has(next));
    }
    path += 'z';
  }
  return path;
}
