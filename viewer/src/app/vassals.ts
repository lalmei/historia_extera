import type { BannerCall, FreeCompany, Homage, HomageCause, HomageEnd } from './features/vassals.ts';
import type { World } from './store.ts';
import type { EntityId } from './types.ts';

export const HOMAGE_CAUSE_LABELS: Record<HomageCause, string> = {
  Beaten: 'after a defeat',
  Afraid: 'out of fear',
  Sheltered: 'for protection',
};

export const HOMAGE_END_LABELS: Record<HomageEnd, string> = {
  Freed: 'set free',
  Defied: 'broke away',
  Annexed: 'joined to its overlord’s realm',
  Wrested: 'taken by another overlord',
  OverlordGone: 'its overlord fell',
  VassalGone: 'its own realm fell',
};

export const STANDING_LABELS: Record<FreeCompany['standing'], string> = {
  Idle: 'Looking for work',
  Hired: 'In someone’s pay',
  Robbing: 'Robbing the roads',
  Gone: 'Broken up',
};

export function homagesOf(world: World): Homage[] {
  return world.export.features?.vassals?.homages ?? [];
}

export function companiesOf(world: World): FreeCompany[] {
  return world.export.features?.vassals?.companies ?? [];
}

/** Who each vassal of one year had sworn to. */
export function overlordsAt(world: World, year: number): Map<EntityId, EntityId> {
  const found = new Map<EntityId, EntityId>();
  for (const one of homagesOf(world)) {
    if (one.since <= year && (one.until === undefined || one.until > year)) found.set(one.vassalId, one.overlordId);
  }
  return found;
}

/** Every oath a realm swore or was sworn, oldest first. */
export function oathsOf(world: World, realm: EntityId): Homage[] {
  return homagesOf(world).filter((one) => one.vassalId === realm || one.overlordId === realm);
}

/** Companies raised in a realm or paid by it. */
export function companiesFor(world: World, realm: EntityId): FreeCompany[] {
  return companiesOf(world).filter((one) =>
    one.originId === realm || one.contracts?.some((work) => work.employerId === realm));
}

/** The realms that came to a war out of duty, and the companies that came for pay. */
export function helpersIn(world: World, war: EntityId): {
  calls: BannerCall[];
  hired: { company: FreeCompany; employerId: EntityId; unpaid: boolean }[];
} {
  return {
    calls: (world.export.features?.vassals?.calls ?? []).filter((one) => one.warId === war),
    hired: companiesOf(world).flatMap((company) => (company.contracts ?? [])
      .filter((work) => work.warId === war)
      .map(({ employerId, unpaid }) => ({ company, employerId, unpaid }))),
  };
}
