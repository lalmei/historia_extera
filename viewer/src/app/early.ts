import { originsOf } from './ancestry.ts';
import type { Land } from './planetMap.ts';
import type { World } from './store.ts';
import { buildGrid } from './territory.ts';
import { lifeIn, tribesIn } from './firstPeoples.ts';
import type { EarlyAnswer, EarlyGroup, EarlyMeeting, EarlyRaid, EarlyTie, EarlyTribe, MeetingKind, Origins, Region, WayOfLife } from './types.ts';

/**
 * Those who lived on the land before any realm took it, and beside the realms after that.
 *
 * A world whose engine followed them year by year has its own `groups` and `meetings`. Any other world only knows
 * who lived where when its history began. For those, this gives each place its groups and lets them live the way
 * its people did until a realm takes the ground. It is drawing only: the same file always gives the same groups,
 * and nothing is written into the history.
 */
export interface Early { groups: EarlyGroup[]; meetings: EarlyMeeting[]; tribes?: EarlyTribe[]; ties?: EarlyTie[]; raids?: EarlyRaid[]; answers?: EarlyAnswer[] }

/** A group in some year, where it is on the map in hundredths of its sides. */
export interface GroupAt { group: EarlyGroup; x: number; y: number; people: number; /** What it lives on that year. */ life: WayOfLife; tribe?: EarlyTribe }
export interface MeetingAt { meeting: EarlyMeeting; x: number; y: number; /** Whether people still come. */ held: boolean; guests: number; monument: boolean }

const PER_PLACE = 100;
const FEWEST = 12;
const CAMP = 45;
const MOST_GROUPS = 5;

/**
 * How many people of a place count in the chronicle. The first eras count everyone on the land, hundreds of thousands
 * of square kilometres at a time, and the chronicle counts the people of its towns. One rule brings the first to the
 * scale of the second, here and in the engine, so that the two can be added up.
 */
export function peopleOf(places: Origins['places']): number[] {
  const total = places.reduce((sum, { people }) => sum + people, 0);
  return places.map(({ people }) => Math.max(FEWEST, Math.floor((people * PER_PLACE * places.length + Math.floor(total / 2)) / Math.max(1, total))));
}

/** What the count of the first eras is worth in the chronicle's. */
export function chronicleShare(origins?: Origins): number | undefined {
  const total = origins?.places.reduce((sum, { people }) => sum + people, 0);
  return total ? peopleOf(origins!.places).reduce((sum, people) => sum + people, 0) / total : undefined;
}

/** The same number from 0 to 1 for the same thing, whatever else there is. */
function chance(...of: number[]): number {
  let h = 0x9e3779b1;
  for (const n of of) {
    h = Math.imul(h ^ (n + 0x7f4a7c15), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** How many camping grounds a group goes round, and for how many years it stays on one. */
const rounds: Record<WayOfLife, { grounds: number; least: number; more: number }> = {
  Gathering: { grounds: 4, least: 2, more: 4 },
  Herding: { grounds: 3, least: 7, more: 10 },
  Farming: { grounds: 2, least: 50, more: 70 },
};

/** Kilometres between two places in fractions of the map. */
export function apart(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = a.x - b.x;
  return Math.hypot((dx - Math.round(dx)) * 40030 * Math.sin((Math.PI * (a.z + b.z)) / 2), (a.z - b.z) * 20015);
}

const known = new WeakMap<World, Early | null>();

/** Null for a world whose peoples have no earlier eras. */
export function earlyOf(world: World): Early | null {
  let early = known.get(world);
  if (early === undefined) {
    const origins = originsOf(world);
    early = !origins?.places.length ? null
      : origins.groups ? { groups: origins.groups, meetings: origins.meetings ?? [], tribes: origins.tribes ?? [], ties: origins.ties ?? [], raids: origins.raids ?? [], answers: origins.answers ?? [] }
        : imagined(world, origins);
    known.set(world, early);
  }
  return early;
}

function imagined(world: World, origins: Origins): Early {
  const { world: land, regions, events, meta, authored } = world.export;
  const grid = buildGrid(land, regions);
  const at = (x: number, z: number) => grid.atPoint(x * 100, z * 100);
  const taken = new Map<string, { year: number; realm?: string }>();
  for (const event of events) {
    if (event.kind === 'RegionClaimed' && event.subject && !taken.has(event.subject)) taken.set(event.subject, { year: event.year, realm: event.object });
  }
  const end = authored?.ending?.year;
  const last = Math.min(meta.endYear, end ?? Infinity);

  const groups: EarlyGroup[] = [];
  const people = peopleOf(origins.places);
  origins.places.forEach((place, p) => {
    const { grounds, least, more } = rounds[place.life];
    const many = Math.min(MOST_GROUPS, Math.ceil(people[p] / CAMP));
    for (let g = 0; g < many; g++) {
      const id = groups.length;
      const sites = Array.from({ length: grounds }, (_, s) => ground(place, origins, at, [p, g, s]));
      const share = Math.floor(people[p] / many) + (g < people[p] % many ? 1 : 0);
      const group: EarlyGroup = { id, culture: place.culture, life: place.life, fromYear: meta.startYear, stays: [] };
      let year = meta.startYear;
      for (let k = 0; ; k++) {
        const site = sites[k % grounds];
        const owner = taken.get(at(site.x, site.z)?.id ?? '');
        // They move onto taken ground, or it is taken around them.
        if (owner && owner.year <= year && k > 0) { join(group, year, owner.realm); break; }
        // Good years and bad ones.
        group.stays.push({ year, ...site, people: Math.max(FEWEST, Math.round(share * (0.88 + 0.26 * chance(id, k, 3)))) });
        const next = year + least + Math.floor(more * chance(id, k, 4));
        if (owner && owner.year <= next) { join(group, Math.max(owner.year, year), owner.realm); break; }
        if (next > last) break;
        year = next;
      }
      if (end !== undefined && group.toYear === undefined) { group.toYear = end; group.end = 'Died'; }
      groups.push(group);
    }
  });
  return { groups, meetings: meetingsOf(groups, regions, land, meta.startYear, last) };
}

function join(group: EarlyGroup, year: number, realm?: string) {
  group.toYear = year;
  group.end = 'Joined';
  group.realm = realm;
}

/** The best of a few spots of a place: dry, by water if it can be, and fertile. */
function ground(place: Origins['places'][number], { cellX, cellZ }: Origins, at: (x: number, z: number) => Region | undefined, salt: number[]) {
  let best = { x: place.x, z: place.z }, most = -1;
  for (let t = 0; t < 6; t++) {
    const x = place.x + (chance(...salt, t, 1) - 0.5) * cellX * 0.94, z = Math.min(0.999, Math.max(0.001, place.z + (chance(...salt, t, 2) - 0.5) * cellZ * 0.94));
    const here = { x: x - Math.floor(x), z };
    const region = at(here.x, here.z);
    if (!region?.isLand) continue;
    const worth = 1 + region.fertility + (region.hasRiver ? 0.5 : 0) + 0.4 * chance(...salt, t, 5);
    if (worth > most) [best, most] = [here, worth];
  }
  return best;
}

/** How far people go to a meeting, and how far one is from the next, in kilometres. */
const JOURNEY = 430, BETWEEN = 640;

/** Where groups met: by water, on a pass, or between two peoples, within reach of several. */
function meetingsOf(groups: EarlyGroup[], regions: Region[], land: { minX: number; minZ: number; width: number; height: number }, start: number, last: number): EarlyMeeting[] {
  const homes = groups.map((group) => group.stays[0]);
  const heights = new Map(regions.map((region) => [region.id, region.meanHeight]));
  const spots = regions.flatMap((region, i) => {
    if (!region.isLand || region.habitability <= 0) return [];
    const here = { x: (region.minX + region.width / 2 - land.minX) / land.width, z: (region.minZ + region.height / 2 - land.minZ) / land.height };
    const guests = groups.flatMap((group, k) => (apart(here, homes[k]) < JOURNEY ? [group] : []));
    if (guests.length < 4) return [];
    const peoples = new Map<number, number>();
    for (const { culture } of guests) peoples.set(culture, (peoples.get(culture) ?? 0) + 1);
    const mixed = 1 - Math.max(...peoples.values()) / guests.length;
    // Lower than the country on most sides of it, and high all the same.
    const around = region.adjacent.map((id) => heights.get(id) ?? 0);
    const pass = region.meanHeight > 900 && around.filter((h) => h > region.meanHeight + 80).length >= 3;
    const kind: MeetingKind = region.hasRiver ? 'Ford' : region.isCoastal ? 'Shore' : pass ? 'Passage' : mixed > 0.35 ? 'Border' : 'Spring';
    const worth = { Ford: 1.6, Passage: 1.5, Shore: 1.2, Border: 1, Spring: 0.3 }[kind] + 1.4 * mixed + 0.05 * Math.min(12, guests.length) + region.fertility + 0.3 * chance(i, 11);
    return [{ ...here, kind, guests, worth }];
  }).sort((a, b) => b.worth - a.worth);

  const meetings: EarlyMeeting[] = [];
  for (const { x, z, kind, guests } of spots) {
    if (meetings.some((other) => apart(other, { x, z }) < BETWEEN)) continue;
    const id = meetings.length;
    // Held until fewer than two groups are free to come.
    const ends = guests.map(({ toYear }) => toYear ?? Infinity).sort((a, b) => b - a);
    const toYear = ends[1] <= last ? ends[1] : undefined;
    const season = { Ford: 'Summer', Passage: 'Autumn', Shore: chance(id, 12) < 0.5 ? 'Spring' : 'Autumn', Border: 'Summer', Spring: 'Spring' }[kind] as EarlyMeeting['season'];
    const meeting: EarlyMeeting = { id, kind, x, z, fromYear: start, toYear, season, groups: guests.map((group) => group.id) };
    // Some marked their place long before the record, and some while it runs.
    const [lot, when] = [chance(id, 13), chance(id, 14)];
    const year = lot < 0.4 ? start - 100 * Math.ceil(30 * when + 2) : lot < 0.75 ? start + 15 + Math.floor(260 * when) : undefined;
    if (year !== undefined && year < (toYear ?? Infinity)) {
      const kinds = kind === 'Passage' ? ['PaintedCave', 'CarvedRock'] : kind === 'Shore' ? ['Mound', 'StandingStones'] : ['StandingStones', 'Mound', 'CarvedRock'];
      meeting.monument = { kind: kinds[Math.floor(chance(id, 15) * kinds.length)] as NonNullable<EarlyMeeting['monument']>['kind'], year };
    }
    meetings.push(meeting);
  }
  return meetings;
}

/** Everyone who still lived for themselves in a year. */
export function groupsAt(early: Early, year: number): GroupAt[] {
  const tribes = tribesIn(early, year);
  return early.groups.flatMap((group) => {
    if (group.fromYear > year || (group.toYear !== undefined && group.toYear <= year)) return [];
    const { stays } = group;
    let [low, high] = [0, stays.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (stays[middle].year <= year) low = middle;
      else high = middle - 1;
    }
    const { x, z, people } = stays[low];
    return [{ group, x: x * 100, y: z * 100, people, life: lifeIn(group, year), tribe: tribes.get(group.id) }];
  });
}

export function meetingsAt(early: Early, year: number): MeetingAt[] {
  return early.meetings.flatMap((meeting) => {
    const { x, z, fromYear, toYear } = meeting;
    if (fromYear > year) return [];
    const held = toYear === undefined || toYear > year;
    const monument = meeting.monument !== undefined && meeting.monument.year <= year;
    if (!held && !monument) return [];
    const guests = held ? meeting.groups.filter((id) => {
      const group = early.groups[id];
      return group && group.fromYear <= year && (group.toYear === undefined || group.toYear > year);
    }).length : 0;
    return [{ meeting, x: x * 100, y: z * 100, held, guests, monument }];
  });
}

const PIXELS = 4096;
const dried = new WeakMap<World, WeakMap<Land, Promise<Map<string, { x: number; y: number }>>>>();
export const spot = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;

/** Dry ground of the finer map for every place that lies in its sea or lakes, by `spot`. */
export function drySpots(world: World, land: Land, early: Early): Promise<Map<string, { x: number; y: number }>> {
  const mine = dried.get(world) ?? dried.set(world, new WeakMap()).get(world)!;
  let found = mine.get(land);
  if (!found) mine.set(land, found = dry(land, early));
  return found;
}

async function dry(land: Land, early: Early) {
  const out = new Map<string, { x: number; y: number }>();
  const all = [...early.groups.flatMap(({ stays }) => stays), ...early.meetings];
  if (!all.length) return out;
  const margin = 12;
  const [west, east] = [Math.min(...all.map(({ x }) => x)), Math.max(...all.map(({ x }) => x))];
  const [north, south] = [Math.min(...all.map(({ z }) => z)), Math.max(...all.map(({ z }) => z))];
  const x0 = Math.floor(west * PIXELS) - margin, y0 = Math.max(0, Math.floor((north * PIXELS) / 2) - margin);
  const w = Math.min(PIXELS, Math.ceil(east * PIXELS) + margin - x0), h = Math.min(PIXELS / 2 - y0, Math.ceil((south * PIXELS) / 2) + margin - y0);
  const { sea, wat } = await land.dig({ W: PIXELS, x0, y0, w, h }, undefined, { order: 1 }) as { sea: Uint8Array; wat: Uint8Array };
  const wet = (c: number, r: number) => c < 0 || r < 0 || c >= w || r >= h || Boolean(sea[r * w + c] || wat[r * w + c]);
  for (const { x, z } of all) {
    const name = spot(x * 100, z * 100);
    if (out.has(name)) continue;
    const [c, r] = [Math.floor(x * PIXELS) - x0, Math.floor((z * PIXELS) / 2) - y0];
    if (!wet(c, r)) continue;
    const narrow = Math.max(0.05, Math.sin(Math.PI * z));
    let best = Infinity;
    for (let dr = -8; dr <= 8; dr++) {
      const reach = Math.min(40, Math.ceil(8 / narrow));
      for (let dc = -reach; dc <= reach; dc++) {
        const far = Math.hypot(dc * narrow, dr);
        if (far >= best || wet(c + dc, r + dr) || wet(c + dc + 1, r + dr) || wet(c + dc, r + dr + 1)) continue;
        best = far;
        out.set(name, { x: ((c + dc + x0 + 0.5) / PIXELS) * 100, y: ((r + dr + y0 + 0.5) / PIXELS) * 200 });
      }
    }
  }
  return out;
}

/** The colour of each culture. A daughter's is near her parent's, so that kin are seen to be kin. */
export function culturePalette(cultures: Origins['cultures']): (id: number) => string {
  const hues = new Map<number, number>();
  // A parent always comes before its daughters.
  for (const { id, parent } of cultures) {
    const from = parent === undefined || parent === null ? undefined : hues.get(parent);
    hues.set(id, from === undefined ? 30 + 137.508 * hues.size : from + (chance(id, 21) < 0.5 ? -1 : 1) * (18 + 30 * chance(id, 22)));
  }
  return (id) => `hsl(${Math.round((((hues.get(id) ?? 40) % 360) + 360) % 360)} ${48 + (id % 3) * 7}% ${54 + (id % 4) * 4}%)`;
}
