import type { World } from './store.ts';
import type { AncientCulture, Origins } from './types.ts';

export type Descent = Origins['descents'][number];

export const originsOf = (world: World): Origins | undefined => world.export.authored?.origins;

export function descentOf(origins: Origins, people: string): Descent | undefined {
  return origins.descents.find((one) => one.people === people);
}

/** What to call a descent: its people, its realm, or nothing when neither came to be. */
export function descentName(world: World, one: Descent): string | undefined {
  const people = world.export.authored?.peoples.find((known) => known.id === one.people);
  return people?.name ?? (one.civilizationId ? world.nameOf(one.civilizationId) : undefined);
}

/** The cultures a people comes from, the first people first. */
export function lineage(origins: Origins, one: Descent): AncientCulture[] {
  const known = new Map(origins.cultures.map((culture) => [culture.id, culture]));
  return one.line.map((id) => known.get(id)).filter((culture) => culture !== undefined).reverse();
}

export interface Relative {
  descent: Descent;
  /** Years before the history when they parted. Absent: no common ancestor. */
  before?: number;
}

/** Everyone a people can be compared with, nearest kin first. */
export function relatives(origins: Origins, one: Descent): Relative[] {
  const at = origins.descents.indexOf(one);
  return origins.kin
    .filter((kin) => kin.one === at || kin.other === at)
    .map((kin) => ({ descent: origins.descents[kin.one === at ? kin.other : kin.one], before: kin.before }))
    .sort((a, b) => (a.before ?? Infinity) - (b.before ?? Infinity));
}

/** The first eras go by centuries, so their dates are given to the century. */
export const century = (years: number) => Math.round(years / 100) * 100;
