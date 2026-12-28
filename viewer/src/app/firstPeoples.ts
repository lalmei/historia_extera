import type { Early, GroupAt } from './early.ts';
import type { EarlyAnswer, EarlyGroup, EarlyRaid, EarlyTie, EarlyTribe, EntityId, WayOfLife } from './types.ts';

const TAUGHT: Partial<Record<string, WayOfLife>> = { Herds: 'Herding', Crops: 'Farming' };

/** What a group lived on in a year: its first way of life, unless it learned another or lost it. */
export function lifeIn({ life, lessons }: EarlyGroup, year: number): WayOfLife {
  let now = life;
  for (const { year: when, skill, lost } of lessons ?? []) {
    if (when > year) break;
    now = TAUGHT[skill] ? (lost ? 'Gathering' : TAUGHT[skill]!) : now;
  }
  return now;
}

const stands = ({ fromYear, toYear }: { fromYear: number; toYear?: number }, year: number) => fromYear <= year && (toYear === undefined || toYear > year);

/** The tribe each group was in, by the group's id. */
export function tribesIn({ tribes = [] }: Early, year: number): ReadonlyMap<number, EarlyTribe> {
  const found = new Map<number, EarlyTribe>();
  for (const tribe of tribes) {
    if (!stands(tribe, year)) continue;
    for (const member of tribe.members) if (stands(member, year)) found.set(member.group, tribe);
  }
  return found;
}

export const chiefIn = ({ chiefs }: EarlyTribe, year: number): string | undefined => chiefs.findLast((chief) => stands(chief, year))?.name;

export interface TribeAt { tribe: EarlyTribe; x: number; y: number; groups: number; people: number }

/** Where to write the name of each tribe: on the group nearest to the middle of its country. */
export function tribesAt(groups: readonly GroupAt[]): TribeAt[] {
  const found = new Map<EarlyTribe, GroupAt[]>();
  for (const one of groups) if (one.tribe) found.set(one.tribe, [...(found.get(one.tribe) ?? []), one]);
  return [...found].map(([tribe, all]) => {
    const from = all[0];
    // Counted from its first group, so that a tribe on the seam of a round world has its middle there and not across it.
    const step = (one: GroupAt) => { const d = one.x - from.x; return d - 100 * Math.round(d / 100); };
    const x = all.reduce((sum, one) => sum + step(one), 0) / all.length, y = all.reduce((sum, one) => sum + one.y, 0) / all.length;
    const middle = all.reduce((best, one) => (Math.hypot(step(one) - x, one.y - y) < Math.hypot(step(best) - x, best.y - y) ? one : best));
    return { tribe, x: middle.x, y: middle.y, groups: all.length, people: all.reduce((sum, one) => sum + one.people, 0) };
  });
}

/** What became of everybody, once each: by how it ended, or by how it lives at the end. */
export interface Fates { all: number; joined: number; merged: number; split: number; died: number; left: number; settled: number; tribe: number; learned: number; same: number }

export function fatesOf({ groups, tribes = [] }: Early): Fates {
  const inTribe = new Set(tribes.filter(({ toYear }) => toYear === undefined).flatMap(({ members }) => members.filter((one) => one.toYear === undefined).map(({ group }) => group)));
  const fates: Fates = { all: groups.length, joined: 0, merged: 0, split: 0, died: 0, left: 0, settled: 0, tribe: 0, learned: 0, same: 0 };
  for (const { id, end, lessons } of groups) {
    if (end) fates[({ Joined: 'joined', Merged: 'merged', Split: 'split', Died: 'died', Left: 'left', Settled: 'settled' } as const)[end]]++;
    else if (inTribe.has(id)) fates.tribe++;
    else if (lessons?.length) fates.learned++;
    else fates.same++;
  }
  return fates;
}

/** The groups that a town traded with, the longest trade first. */
export const tiesOf = ({ ties = [] }: Early, town: EntityId, last: number): EarlyTie[] =>
  ties.filter((one) => one.town === town).sort((a, b) => ((b.toYear ?? last) - b.fromYear) - ((a.toYear ?? last) - a.fromYear) || a.group - b.group);

export const tradesIn = ({ ties = [] }: Early, group: number, year: number): EntityId | undefined =>
  ties.find((one) => one.group === group && stands(one, year))?.town;

/** What became of the people of a dead town who took to the wild: they joined a group, or made groups of their own. */
export function refugeFor({ groups }: Early, town: EntityId): { joined: boolean; people: number; groups: number } | undefined {
  const found = groups.flatMap((group) => (group.guests ?? []).filter((one) => one.town === town).map((guest) => ({ group, guest })));
  if (found.length === 0) return undefined;
  return {
    joined: found.some(({ group, guest }) => guest !== group.guests![0] || guest.year !== group.fromYear || group.parent !== undefined),
    people: found.reduce((sum, { guest }) => sum + guest.people, 0), groups: found.length,
  };
}

/** The raids on a town, oldest first, each with what its realm did about it. */
export const raidsOn = ({ raids = [], answers = [] }: Early, town: EntityId): { raid: EarlyRaid; answer?: EarlyAnswer }[] =>
  raids.filter((one) => one.town === town).map((raid) => ({
    raid, answer: answers.find((one) => one.town === town && one.tribe === raid.tribe && one.year === raid.year),
  }));
