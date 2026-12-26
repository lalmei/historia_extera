import type { World } from './store.ts';
import type {
  Artifact, EntityId, HistoryEvent, HouseOfLetters, HouseOfLettersEnd, HouseOfLettersKind, LossFate,
} from './types.ts';

/** Keys of the `housesOfLetters` catalogue, as every label in this file is. */
export const HOUSE_KIND_LABELS: Record<HouseOfLettersKind, string> = {
  MonasteryLibrary: 'Monastery library',
  Library: 'Library',
  University: 'University',
};

export const HOUSE_END_LABELS: Record<HouseOfLettersEnd, string> = {
  Destroyed: 'Destroyed in {year}',
  Abandoned: 'Abandoned in {year}',
  Raised: 'Raised to a greater house in {year}',
};

/** Absent from every export before schema 73. */
export const HOUSES_SINCE = 73;

/** Every house a town has had, oldest first. */
export function housesIn(world: World, town: EntityId): HouseOfLetters[] {
  return world.export.houses.filter((house) => house.settlementId === town);
}

/** The greater house that took this one in, if one did. */
export function successorOf(world: World, house: HouseOfLetters): HouseOfLetters | undefined {
  return world.export.houses.find((one) => one.formerId === house.id);
}

export function isStanding(house: HouseOfLetters, year: number): boolean {
  return house.foundedYear <= year && (house.endYear === undefined || house.endYear > year);
}

export interface KeptWork {
  work: Artifact;
  /** Whether the house has the original. It may have a copy beside it. */
  original: boolean;
}

export interface LostWork {
  work: Artifact;
  original: boolean;
  fate?: LossFate;
}

interface Shelf {
  kept: KeptWork[];
  lost: LostWork[];
}

const shelves = new WeakMap<World, Map<EntityId, Shelf>>();

/** What a house keeps now and what was lost with it, each work once and in the order they were written. */
export function shelfOf(world: World, house: EntityId): Shelf {
  let all = shelves.get(world);
  if (!all) {
    all = readShelves(world);
    shelves.set(world, all);
  }
  return all.get(house) ?? { kept: [], lost: [] };
}

function readShelves(world: World): Map<EntityId, Shelf> {
  const found = new Map<EntityId, Shelf>();
  const shelf = (id: EntityId): Shelf => {
    let one = found.get(id);
    if (!one) found.set(id, one = { kept: [], lost: [] });
    return one;
  };

  for (const work of world.export.artifacts) {
    if (work.houseId) shelf(work.houseId).kept.push({ work, original: true });
    for (const entry of work.provenance) {
      if (entry.houseId) shelf(entry.houseId).lost.push({ work, original: true, fate: entry.fate });
    }

    for (const copy of work.tomeContents?.copies ?? []) {
      if (!copy.houseId) continue;
      const one = shelf(copy.houseId);
      if (copy.lostYear === undefined) {
        if (one.kept.at(-1)?.work !== work) one.kept.push({ work, original: false });
      } else if (one.lost.at(-1)?.work !== work) {
        one.lost.push({ work, original: false, fate: copy.lostFate });
      }
    }
  }

  return found;
}

/** The works a line about a lost house is also about, which its sentence names only the first of. */
export function worksLostIn(event: HistoryEvent): EntityId[] {
  if (event.kind !== 'HouseOfLettersLost') return [];
  return (event.extra ?? []).filter((id) => id.startsWith('art:'));
}
