import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId } from '../types.ts';
import { fill, plain, variant, type Said, type Values } from './placeText.ts';

export type MetKind = 'Border' | 'Empty' | 'River' | 'Bridge' | 'Pass' | 'Marsh' | 'Desert' | 'Ice' | 'Ruin';

/** Something on the way, so many days from the start of the road. */
export interface RoadMeeting { at: number; kind: MetKind; days?: number; id?: EntityId; from?: EntityId }
export interface RoadHalt { at: number; kind: string; name?: string }

/** The way of one trade route in the last year, from its first town to its second. */
export interface RoadLeg {
  id: EntityId;
  days: number;
  length: number;
  by: 'Land' | 'River' | 'Sea';
  surface?: 'Path' | 'Track' | 'Paved';
  crossing?: boolean;
  /** Days in winter, in percent of the usual. */
  winter: number;
  /** What closes it in winter: snow stops wheels, ice stops ships. */
  bar?: 'Snow' | 'Ice';
  met?: RoadMeeting[];
  halts?: RoadHalt[];
  beast?: string;
  waylaid?: number;
  waylaidEvent?: number;
}

export interface Inn { host: string; sign: string; note: string }
export interface RoadTown { id: EntityId; inns?: Inn[]; brigands?: number; plague?: number; lordId?: EntityId }

/** What the engine writes of this feature. Mirrors ExportTravel.cs. */
export interface ExportTravel {
  unitsPerDay: number;
  roads?: RoadLeg[];
  towns?: RoadTown[];
  /** Realms of which nothing is made up. */
  unsaid?: EntityId[];
}

export type Means = 'Foot' | 'Cart' | 'Horse';
export type SeasonOfRoad = 'Summer' | 'Winter';
export const MEANS: readonly Means[] = ['Foot', 'Cart', 'Horse'];
export const ROAD_SEASONS: readonly SeasonOfRoad[] = ['Summer', 'Winter'];

export interface Going { means: Means; season: SeasonOfRoad; dry?: boolean }

/** Days against those of somebody on foot. The chronicle has none of these: its travellers walk, or take a ship. */
const PACE: Record<Means, Record<'Path' | 'Track' | 'Paved', number>> = {
  Foot: { Path: 1, Track: 1, Paved: 1 },
  Cart: { Path: 1.5, Track: 1.15, Paved: 1 },
  Horse: { Path: 0.75, Track: 0.65, Paved: 0.6 },
};

/** The days of one road, or null when it is closed to this traveller. On foot in summer they are the engine's own. */
export function legDays(leg: RoadLeg, { means, season, dry }: Going): number | null {
  if (dry && leg.by === 'Sea') return null;
  const winter = season === 'Winter';
  if (winter && (leg.bar === 'Ice' || (leg.bar === 'Snow' && means === 'Cart'))) return null;
  const pace = leg.by === 'Land' ? PACE[means][leg.surface ?? 'Path'] : 1;
  return Math.max(1, Math.ceil(leg.days * pace * (winter ? leg.winter / 100 : 1) - 1e-9));
}

/** The two towns of a trade route. */
export type Ends = (route: EntityId) => { a: EntityId; b: EntityId } | undefined;

const indexOf = (id: EntityId) => Number(id.slice(id.indexOf(':') + 1));

export interface Step { leg: RoadLeg; from: EntityId; to: EntityId; days: number }

/** The roads as a network. Built once for a world, searched on demand. */
export class RoadNet {
  private readonly out = new Map<EntityId, { leg: RoadLeg; to: EntityId }[]>();
  /** At least the number of towns: the engine breaks a tie by the place of the town in the world's list. */
  private readonly size: number;

  constructor(travel: ExportTravel, ends: Ends, towns: number) {
    this.size = towns;
    for (const leg of travel.roads ?? []) {
      const both = ends(leg.id);
      if (!both) continue;
      this.add(both.a, leg, both.b);
      this.add(both.b, leg, both.a);
    }
  }

  private add(from: EntityId, leg: RoadLeg, to: EntityId) {
    const known = this.out.get(from);
    if (known) known.push({ leg, to });
    else this.out.set(from, [{ leg, to }]);
  }

  /** The roads that leave a town, the shortest walk first. */
  from(town: EntityId): { leg: RoadLeg; to: EntityId }[] {
    return [...(this.out.get(town) ?? [])].sort((a, b) => a.leg.days - b.leg.days || indexOf(a.to) - indexOf(b.to));
  }

  /** The quickest way, found as the engine finds the way of its own travellers. */
  way(from: EntityId, to: EntityId, going: Going): Step[] | null {
    const cost = new Map<EntityId, number>([[from, 0]]);
    const via = new Map<EntityId, Step>();
    const done = new Set<EntityId>();
    const open = new Heap();
    open.push(indexOf(from), from);
    for (let town = open.pop(); town !== undefined; town = open.pop()) {
      if (done.has(town)) continue;
      done.add(town);
      if (town === to) break;
      for (const { leg, to: next } of this.out.get(town) ?? []) {
        const days = done.has(next) ? null : legDays(leg, going);
        if (days === null) continue;
        const sum = cost.get(town)! + days;
        if (sum >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, sum);
        via.set(next, { leg, from: town, to: next, days });
        open.push(sum * this.size + indexOf(next), next);
      }
    }

    if (from === to || !via.has(to)) return null;
    const steps: Step[] = [];
    for (let at = to; at !== from; at = steps[0].from) steps.unshift(via.get(at)!);
    return steps;
  }
}

class Heap {
  private readonly items: { key: number; town: EntityId }[] = [];

  push(key: number, town: EntityId) {
    const { items } = this;
    let at = items.push({ key, town }) - 1;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (items[above].key <= items[at].key) break;
      [items[above], items[at]] = [items[at], items[above]];
      at = above;
    }
  }

  pop(): EntityId | undefined {
    const { items } = this;
    const top = items[0];
    const last = items.pop();
    if (!top || !last) return undefined;
    if (items.length > 0) {
      items[0] = last;
      for (let at = 0; ;) {
        let least = at;
        for (const below of [2 * at + 1, 2 * at + 2]) if (below < items.length && items[below].key < items[least].key) least = below;
        if (least === at) break;
        [items[least], items[at]] = [items[at], items[least]];
        at = least;
      }
    }
    return top.town;
  }
}

export const totalDays = (steps: readonly Step[]): number => steps.reduce((sum, step) => sum + step.days, 0);

/** What is met and where one sleeps on a road, in the order this traveller comes to them and by their own pace. */
export function onTheWay(step: Step, ends: Ends): { met: RoadMeeting[]; halts: RoadHalt[] } {
  const { leg, days } = step;
  const back = ends(leg.id)?.a !== step.from;
  const scale = days / leg.days;
  const when = (at: number, lasts = 0) => Math.min(days, Math.round((back ? leg.days - at - lasts : at) * scale));
  const met = (leg.met ?? []).map((one): RoadMeeting => ({
    ...one,
    at: when(one.at, one.days),
    days: one.days === undefined ? undefined : Math.max(1, Math.round(one.days * scale)),
    ...(one.kind === 'Border' && back ? { id: one.from, from: one.id } : {}),
  }));
  const halts = (leg.halts ?? []).map((one) => ({ ...one, at: when(one.at) }));
  if (back) {
    met.reverse();
    halts.reverse();
  }
  return { met: met.sort((a, b) => a.at - b.at), halts: halts.sort((a, b) => a.at - b.at) };
}

/** What the sentences need to know of a world. */
export interface RoadWorld {
  travel: ExportTravel;
  nameOf: (id: EntityId) => string;
  ends: Ends;
  realmOf: (townOrRegion: EntityId) => EntityId | undefined;
  /** The year a town was left. */
  leftIn: (town: EntityId) => number | undefined;
  /** Lines already used in this journey. */
  said?: Said;
  /** Wars that nobody has ended yet. */
  wars: { id: EntityId; attackers: EntityId[]; defenders: EntityId[] }[];
}

export interface RoadLine { at?: number; parts: LinkedPart[]; eventId?: number }

const say = (language: Language, key: string, values?: Record<string, string | number>) => translateIn(language, 'travel', key, values);

export function daysText(language: Language, n: number): string {
  return say(language, `page.days.${n === 1 ? 'one' : 'other'}`, { n });
}

export function byText(language: Language, leg: RoadLeg): string {
  if (leg.by === 'Land') return say(language, `by.Land.${leg.surface ?? 'Path'}`);
  return say(language, `by.${leg.by === 'Sea' && leg.crossing ? 'HighSea' : leg.by}`);
}

/** The road itself, and what winter does to it. */
export function roadText(language: Language, leg: RoadLeg, season: SeasonOfRoad, said?: Said): string {
  const kind = leg.by === 'Land' ? `Land.${leg.surface ?? 'Path'}` : leg.by === 'Sea' && leg.crossing ? 'HighSea' : leg.by;
  const road = variant(language, 'travel', `went.${kind}`, leg.id, undefined, said);
  if (season === 'Summer' && !leg.bar) return road;
  return `${road} ${say(language, `winter.${leg.bar ?? (leg.winter > 105 ? 'Slow' : 'Same')}`)}`;
}

export function metLines(language: Language, step: Step, world: RoadWorld): RoadLine[] {
  return onTheWay(step, world.ends).met.map((one) => {
    const values: Values = {
      id: one.id ? { id: one.id } : undefined,
      from: one.from ? { id: one.from } : undefined,
      days: one.days === undefined ? undefined : { name: daysText(language, one.days) },
      year: one.kind === 'Ruin' && one.id ? { name: String(world.leftIn(one.id) ?? '') } : undefined,
    };
    return { at: one.at, parts: fill(language, variant(language, 'travel', `met.${one.kind}`, `${step.leg.id}/${one.id}/${step.from}`, undefined, world.said), values, world.nameOf) };
  });
}

export function haltLines(language: Language, step: Step, world: RoadWorld): { at: number; text: string }[] {
  return onTheWay(step, world.ends).halts.map((one) => ({
    at: one.at,
    text: one.name
      ? plain(fill(language, say(language, `halt.${one.kind}`), { name: { name: one.name } }, world.nameOf), world.nameOf)
      : say(language, `plain.${one.kind}`),
  }));
}

/** Who asks for money on the way: a border, a bridge, and the lord of the town at the end. */
export function tollLines(language: Language, step: Step, world: RoadWorld): LinkedPart[][] {
  const { travel } = world;
  const asks = (realm: EntityId | undefined) => realm !== undefined && !travel.unsaid?.includes(realm);
  const lines: LinkedPart[][] = [];
  const add = (kind: string, of: string, values: Values) =>
    lines.push(fill(language, variant(language, 'travel', `toll.${kind}`, of, undefined, world.said), values, world.nameOf));
  let bridge = false;
  for (const one of onTheWay(step, world.ends).met) {
    if (one.kind === 'Border' && one.id && asks(one.id)) add('Border', `${step.leg.id}/${one.id}`, { id: { id: one.id } });
    else if (one.kind === 'Bridge' && !bridge && one.id && asks(world.realmOf(one.id))) {
      add('Bridge', step.leg.id, {});
      bridge = true;
    }
  }
  const lord = travel.towns?.find((one) => one.id === step.to)?.lordId;
  if (lord && asks(world.realmOf(step.to))) add('Gate', step.to, { town: { id: step.to }, lord: { id: lord } });
  return lines;
}

/** What to be afraid of on one road, each from something the world holds. */
export function fearLines(language: Language, step: Step, world: RoadWorld): RoadLine[] {
  const { leg } = step;
  const lines: RoadLine[] = [];
  const add = (line: string, values: Values, eventId?: number) => lines.push({ parts: fill(language, line, values, world.nameOf), eventId });
  const realms = new Set([step.from, step.to].map(world.realmOf));
  for (const one of leg.met ?? []) if (one.kind === 'Border') realms.add(one.id).add(one.from);
  for (const war of world.wars) {
    if ([...war.attackers, ...war.defenders].some((one) => realms.has(one))) add(say(language, 'fear.war'), { war: { id: war.id } });
  }
  for (const id of [step.from, step.to]) {
    const town = world.travel.towns?.find((one) => one.id === id);
    if (town?.brigands !== undefined) add(say(language, 'fear.brigands'), { town: { id } }, town.brigands);
    if (town?.plague !== undefined) add(say(language, 'fear.plague'), { town: { id } }, town.plague);
  }
  if (leg.waylaid) add(say(language, `fear.waylaid.${leg.waylaid === 1 ? 'one' : 'other'}`), { n: { name: String(leg.waylaid) } }, leg.waylaidEvent);
  if (leg.beast) {
    add(variant(language, 'travel', 'fear.beast', leg.id, undefined, world.said), { beast: { noun: translateIn(language, 'nature', `noun.${leg.beast}`) } });
  }
  return lines;
}

export function innName(language: Language, inn: Inn): string {
  return plain(fill(language, say(language, `sign.${inn.sign}`), { host: { name: inn.host } }, (id) => id), (id) => id);
}

export interface StageText {
  road: string;
  met: RoadLine[];
  halts: { at: number; text: string }[];
  tolls: LinkedPart[][];
  fears: RoadLine[];
}

/** Everything told on a journey, stage by stage, without saying the same thing twice while other words are left. */
export function journeyText(language: Language, steps: readonly Step[], world: RoadWorld, season: SeasonOfRoad): StageText[] {
  const telling: RoadWorld = { ...world, said: new Map() };
  return steps.map((step) => ({
    road: roadText(language, step.leg, season, telling.said),
    met: metLines(language, step, telling),
    halts: haltLines(language, step, telling),
    tolls: tollLines(language, step, telling),
    fears: fearLines(language, step, telling),
  }));
}
