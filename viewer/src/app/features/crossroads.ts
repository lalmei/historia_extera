import type { EntityId } from '../types.ts';

/** The drawn way of one land road, from its first town to its second, in cells of the map's raster. */
export interface DrawnRoad { id: EntityId; a: EntityId; b: EntityId; cells: number[] }

export interface Site { id: EntityId; x: number; z: number; cell: number }

/** The raster the roads are drawn on. */
export interface Sheet {
  size: number;
  periodic: boolean;
  /** Where the middle of a cell is, in world units. */
  middle(cell: number): { x: number; z: number };
  wet(cell: number): boolean;
  /** How far from a road a town can lie and still be beside it, in world units. */
  beside: number;
  /** In world units, the short way round. */
  apart(a: { x: number; z: number }, b: { x: number; z: number }): number;
}

/** A place on a road where one can get on or off. */
export interface Spot {
  /** A town, or a crossing: see `isCrossing`. */
  node: string;
  /** How far along the road, from 0 at its first town to 1 at its second. */
  at: number;
  /** World units between the road and the town, when it only passes by. */
  off: number;
}

export interface Crossroads {
  spots: Map<EntityId, Spot[]>;
  /** Where each crossing lies. */
  places: Map<string, { x: number; z: number }>;
  /** In world units and as the crow flies, from one town or crossing to another. */
  apart(from: string, to: string): number;
}

export const isCrossing = (node: string): boolean => node.startsWith('x:');

/**
 * Where land roads meet, and which living towns they pass.
 *
 * Roads that share ground are joined where they part, not at every step of it. A town in a cell of a road, or in the
 * next one, can be reached from it; then the crossing is the town itself. Nothing is joined out on the water.
 */
export function crossroads(roads: readonly DrawnRoad[], towns: readonly Site[], sheet: Sheet): Crossroads {
  const { size } = sheet;
  const near = (a: number, b: number) => {
    const across = Math.abs((a % size) - (b % size));
    return Math.max(sheet.periodic ? Math.min(across, size - across) : across, Math.abs(Math.floor(a / size) - Math.floor(b / size)));
  };
  const users = new Map<number, Set<number>>();
  const slants = new Map<string, { road: number; at: number }[]>();
  const along = roads.map(({ cells }, road) => {
    let sum = 0;
    const far = [0];
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (users.has(cell)) users.get(cell)!.add(road);
      else users.set(cell, new Set([road]));
      if (i === 0) continue;
      const slant = cell % size !== cells[i - 1] % size && Math.floor(cell / size) !== Math.floor(cells[i - 1] / size);
      sum += slant ? Math.SQRT2 : 1;
      far.push(sum);
    }
    return far.map((one) => (sum > 0 ? one / sum : 0));
  });

  const homes = new Map<number, Site[]>();
  for (const town of towns) homes.set(town.cell, [...(homes.get(town.cell) ?? []), town]);
  const spots = roads.map(({ a, b }): Spot[] => [{ node: a, at: 0, off: 0 }, { node: b, at: 1, off: 0 }]);
  const places: Crossroads['places'] = new Map();
  const site = new Map(towns.map((one) => [one.id, one]));

  // Towns on the way or beside it, each at the place where the road comes closest.
  roads.forEach(({ a, b, cells }, road) => {
    const best = new Map<EntityId, Spot>();
    cells.forEach((cell, i) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const col = (cell % size) + dx;
          const beside = (Math.floor(cell / size) + dy) * size + (sheet.periodic ? (col + size) % size : col);
          for (const town of homes.get(beside) ?? []) {
            if (town.id === a || town.id === b || near(town.cell, cell) > 1) continue;
            const end = i === 0 ? site.get(a) : i === cells.length - 1 ? site.get(b) : undefined;
            const from = end ?? sheet.middle(cell);
            const off = !end && town.cell === cell ? 0 : sheet.apart(from, town);
            if (off > sheet.beside) continue;
            const known = best.get(town.id);
            if (!known || off < known.off) best.set(town.id, { node: town.id, at: along[road][i], off });
          }
        }
      }
    });
    spots[road].push(...best.values());
  });

  // Where a road parts from one it shared the ground with.
  roads.forEach(({ cells }) => {
    cells.forEach((cell, i) => {
      const here = users.get(cell)!;
      if (here.size < 2 || homes.has(cell) || sheet.wet(cell) || places.has(`x:${cell}`)) return;
      const parts = [cells[i - 1], cells[i + 1]].some((next) => next !== undefined && [...here].some((one) => !users.get(next)!.has(one)));
      if (!parts) return;
      places.set(`x:${cell}`, sheet.middle(cell));
      for (const one of here) spots[one].push({ node: `x:${cell}`, at: along[one][roads[one].cells.indexOf(cell)], off: 0 });
    });
  });

  // Two roads can also cross at the corner between four cells, and share none.
  roads.forEach(({ cells }, road) => {
    for (let i = 1; i < cells.length; i++) {
      const [from, to] = [cells[i - 1], cells[i]];
      if (from % size === to % size || Math.floor(from / size) === Math.floor(to / size)) continue;
      const key = pair(from, to);
      slants.set(key, [...(slants.get(key) ?? []), { road, at: (along[road][i - 1] + along[road][i]) / 2 }]);
    }
  });
  for (const [key, ones] of slants) {
    const [from, to] = key.split('/').map(Number);
    const other = pair(Math.floor(from / size) * size + (to % size), Math.floor(to / size) * size + (from % size));
    const others = slants.get(other);
    if (!others || key > other || [from, to].some(sheet.wet)) continue;
    places.set(`x:${key}`, sheet.middle(from));
    for (const one of [...ones, ...others]) spots[one.road].push({ node: `x:${key}`, at: one.at, off: 0 });
  }

  const placed = (node: string) => places.get(node) ?? site.get(node);
  const apart = (from: string, to: string) => {
    const [a, b] = [placed(from), placed(to)];
    return a && b ? sheet.apart(a, b) : 0;
  };
  return { apart, places, spots: new Map(roads.map(({ id }, i) => [id, spots[i].sort((x, y) => x.at - y.at || (x.node < y.node ? -1 : 1))])) };
}

const pair = (a: number, b: number) => (a < b ? `${a}/${b}` : `${b}/${a}`);
