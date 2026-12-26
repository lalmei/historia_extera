import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId } from '../types.ts';
import { isCrossing, type Crossroads, type Spot } from './crossroads.ts';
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

/** A stretch along one road, between two towns or places where roads meet. */
export interface Step {
  leg: RoadLeg;
  /** A town, or a crossing: see `isCrossing`. */
  from: string;
  to: string;
  days: number;
  /** How far along the road one gets on and off, from 0 at its first town to 1 at its second. A whole road is 0 and 1. */
  start: number;
  end: number;
}

export const isWhole = (step: Step): boolean => Math.abs(step.end - step.start) === 1;

/** Units a day on a paved road, against those on any other. The engine's own number. */
const PAVED = 1.25;
/** Of two ways that take as long, the one that changes road less in the open. */
const CHANGE = 0.01;

/** A way along one road from one of its spots to another. */
interface Hop { road: number; from: Spot; to: Spot; straight: number }

/** How far a town is from another, by the quickest way. */
export interface Reach { days: number; stages: number; water: boolean }

/** The roads as a network. Built once for a world, searched on demand. */
export class RoadNet {
  private readonly out = new Map<EntityId, { leg: RoadLeg; to: EntityId }[]>();
  /** At least the number of towns: the engine breaks a tie by the place of the town in the world's list. */
  private readonly size: number;
  private readonly legs: { leg: RoadLeg; ends: { a: EntityId; b: EntityId } }[] = [];
  private readonly pace: number;
  private readonly draw?: () => Crossroads;
  private open?: { hops: Map<string, Hop[]>; places: Crossroads['places'] };

  /** `draw` finds where the roads meet. It is asked once, at the first search. */
  constructor(travel: ExportTravel, ends: Ends, towns: number, draw?: () => Crossroads) {
    this.size = towns;
    this.pace = travel.unitsPerDay;
    this.draw = draw;
    for (const leg of travel.roads ?? []) {
      const both = ends(leg.id);
      if (!both) continue;
      this.legs.push({ leg, ends: both });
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

  /** Where a crossing lies. */
  placeOf(node: string): { x: number; z: number } | undefined {
    return this.open?.places.get(node);
  }

  /** The quickest way. Roads are changed out in the open only where that saves a day or more. */
  way(from: EntityId, to: EntityId, going: Going): Step[] | null {
    const usual = this.byTowns(from, to, going);
    const across = this.draw && from !== to ? this.byCrossings(from, to, going) : null;
    return across && (!usual || totalDays(across) < totalDays(usual)) ? across : usual;
  }

  /** Every town that one can get to, with what `way` would take. Nearly as quick to find as one way, since the search is the same. */
  reach(from: EntityId, going: Going): Map<EntityId, Reach> {
    const usual = this.spread(from, going);
    const across = this.draw ? this.spreadAcross(from, going) : undefined;
    const found = new Map<EntityId, Reach>();
    for (const to of new Set([...usual.keys(), ...(across?.via.keys() ?? [])])) {
      if (to === from || isCrossing(to)) continue;
      const one = this.whole(usual, from, to);
      const two = across && this.parts(across, from, to);
      const best = two && (!one || totalDays(two) < totalDays(one)) ? two : one;
      if (best) found.set(to, { days: totalDays(best), stages: best.length, water: best.some(({ leg }) => leg.by !== 'Land') });
    }
    return found;
  }

  /** From town to town by whole roads, found as the engine finds the way of its own travellers. */
  byTowns(from: EntityId, to: EntityId, going: Going): Step[] | null {
    return this.whole(this.spread(from, going, to), from, to);
  }

  /** The last road to each town on the quickest way there, for every town or until `to` is found. */
  private spread(from: EntityId, going: Going, to?: EntityId): Map<EntityId, Step> {
    const cost = new Map<EntityId, number>([[from, 0]]);
    const via = new Map<EntityId, Step>();
    const done = new Set<EntityId>();
    const open = new Heap<EntityId>();
    open.push(indexOf(from), from);
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      const town = next.item;
      if (done.has(town)) continue;
      done.add(town);
      if (town === to) break;
      for (const { leg, to: beyond } of this.out.get(town) ?? []) {
        const days = done.has(beyond) ? null : legDays(leg, going);
        if (days === null) continue;
        const sum = cost.get(town)! + days;
        if (sum >= (cost.get(beyond) ?? Infinity)) continue;
        cost.set(beyond, sum);
        via.set(beyond, { leg, from: town, to: beyond, days, start: 0, end: 1 });
        open.push(sum * this.size + indexOf(beyond), beyond);
      }
    }
    return via;
  }

  private whole(via: Map<EntityId, Step>, from: EntityId, to: EntityId): Step[] | null {
    if (from === to || !via.has(to)) return null;
    const steps: Step[] = [];
    for (let at = to; at !== from; at = steps[0].from) steps.unshift(via.get(at)!);
    return steps.map((step) => (this.legs.find(({ leg }) => leg === step.leg)!.ends.a === step.from ? step : { ...step, start: 1, end: 0 }));
  }

  private crossed() {
    if (this.open) return this.open;
    const { spots, places, apart } = this.draw!();
    const hops = new Map<string, Hop[]>();
    this.legs.forEach(({ leg, ends: { a, b } }, road) => {
      const along = spots.get(leg.id) ?? [{ node: a, at: 0, off: 0 }, { node: b, at: 1, off: 0 }];
      for (const from of along) {
        const known = hops.get(from.node) ?? [];
        for (const to of along) if (to.at !== from.at) known.push({ road, from, to, straight: apart(from.node, to.node) });
        hops.set(from.node, known);
      }
    });
    this.open = { hops, places };
    return this.open;
  }

  /** The same, where one may also change where roads meet, and get off at a town that a road passes. */
  private byCrossings(from: EntityId, to: EntityId, going: Going): Step[] | null {
    return this.parts(this.spreadAcross(from, going, to), from, to);
  }

  private spreadAcross(from: EntityId, going: Going, to?: EntityId): { via: Map<string, Hop>; daysOf: (hop: Hop) => number } {
    const { hops } = this.crossed();
    const whole = this.legs.map(({ leg }) => legDays(leg, going));
    const aside = (spot: Spot) => (spot.off / this.pace) * PACE[going.means].Path;
    // A part of a road takes its share of the days. The drawn line is rough, so it never takes less than the straight line would.
    const daysOf = ({ road, from: on, to: off, straight }: Hop) => {
      const { leg } = this.legs[road];
      const long = Math.abs(off.at - on.at);
      if (long === 1 && on.off + off.off === 0) return whole[road]!;
      const least = (straight / (this.pace * (leg.surface === 'Paved' ? PAVED : 1))) * (whole[road]! / leg.days);
      return Math.max(1, Math.ceil(Math.max(whole[road]! * long + aside(on) + aside(off), least) - 1e-6));
    };
    const cost = new Map<string, number>([[from, 0]]);
    const via = new Map<string, Hop>();
    const done = new Set<string>();
    const open = new Heap<string>();
    open.push(0, from);
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      const node = next.item;
      if (done.has(node)) continue;
      done.add(node);
      if (node === to) break;
      const sum = cost.get(node)! + (isCrossing(node) ? CHANGE : 0);
      for (const hop of hops.get(node) ?? []) {
        if (whole[hop.road] === null || done.has(hop.to.node)) continue;
        const then = sum + daysOf(hop);
        if (then >= (cost.get(hop.to.node) ?? Infinity) - 1e-9) continue;
        cost.set(hop.to.node, then);
        via.set(hop.to.node, hop);
        open.push(then, hop.to.node);
      }
    }
    return { via, daysOf };
  }

  private parts({ via, daysOf }: { via: Map<string, Hop>; daysOf: (hop: Hop) => number }, from: EntityId, to: EntityId): Step[] | null {
    if (!via.has(to)) return null;

    const steps: Step[] = [];
    for (let at: string = to; at !== from; at = steps[0].from) {
      const hop = via.get(at)!;
      steps.unshift({ leg: this.legs[hop.road].leg, from: hop.from.node, to: hop.to.node, days: daysOf(hop), start: hop.from.at, end: hop.to.at });
    }
    return steps;
  }
}

class Heap<T> {
  private readonly items: { key: number; item: T }[] = [];

  push(key: number, item: T) {
    const { items } = this;
    let at = items.push({ key, item }) - 1;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (items[above].key <= items[at].key) break;
      [items[above], items[at]] = [items[at], items[above]];
      at = above;
    }
  }

  pop(): { key: number; item: T } | undefined {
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
    return top;
  }
}

export const totalDays = (steps: readonly Step[]): number => steps.reduce((sum, step) => sum + step.days, 0);

/** What is met and where one sleeps on the part of a road that is travelled, in the order and at the pace of this traveller. */
export function onTheWay(step: Step): { met: RoadMeeting[]; halts: RoadHalt[] } {
  const { leg, days } = step;
  const back = step.end < step.start;
  const [low, high] = [Math.min(step.start, step.end) * leg.days, Math.max(step.start, step.end) * leg.days];
  if (high <= low) return { met: [], halts: [] };
  const scale = days / (high - low);
  const when = (at: number, lasts = 0) => Math.min(days, Math.round((back ? high - at - lasts : at - low) * scale));
  const met = (leg.met ?? []).flatMap((one): RoadMeeting[] => {
    const at = Math.max(one.at, low);
    const lasts = one.days === undefined ? undefined : Math.min(one.at + one.days, high) - at;
    if (lasts === undefined ? one.at < low || one.at > high : lasts < 0.5) return [];
    return [{
      ...one,
      at: when(at, lasts),
      days: lasts === undefined ? undefined : Math.max(1, Math.round(lasts * scale)),
      ...(one.kind === 'Border' && back ? { id: one.from, from: one.id } : {}),
    }];
  });
  const halts = (leg.halts ?? []).filter((one) => one.at > low && one.at < high).map((one) => ({ ...one, at: when(one.at) }));
  if (back) {
    met.reverse();
    halts.reverse();
  }
  return { met: met.sort((a, b) => a.at - b.at), halts: halts.sort((a, b) => a.at - b.at) };
}

/** Whose land the travelled part of a road runs through. */
function realmsOn(step: Step, world: RoadWorld): Set<EntityId | undefined> {
  const ends = world.ends(step.leg.id);
  const [low, high] = [Math.min(step.start, step.end) * step.leg.days, Math.max(step.start, step.end) * step.leg.days];
  const found = new Set<EntityId | undefined>();
  let since = 0;
  let realm = ends && world.realmOf(ends.a);
  for (const one of (step.leg.met ?? []).filter(({ kind }) => kind === 'Border')) {
    if (since <= high && one.at >= low) found.add(realm);
    [since, realm] = [one.at, one.id];
  }
  if (since <= high) found.add(realm);
  for (const end of [step.from, step.to]) if (!isCrossing(end)) found.add(world.realmOf(end));
  return found;
}

/** What the sentences need to know of a world. */
export interface RoadWorld {
  travel: ExportTravel;
  nameOf: (id: EntityId) => string;
  ends: Ends;
  realmOf: (townOrRegion: EntityId) => EntityId | undefined;
  /** The year a town was left. */
  leftIn: (town: EntityId) => number | undefined;
  /** Whether a beast lives along the part travelled. Without it, none is named on a part of a road. */
  livesOn?: (beast: string, step: Step) => boolean;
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
  return onTheWay(step).met.map((one) => {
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
  return onTheWay(step).halts.map((one) => ({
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
  for (const one of onTheWay(step).met) {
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
  const realms = realmsOn(step, world);
  for (const war of world.wars) {
    if ([...war.attackers, ...war.defenders].some((one) => realms.has(one))) add(say(language, 'fear.war'), { war: { id: war.id } });
  }
  for (const id of [step.from, step.to]) {
    const town = world.travel.towns?.find((one) => one.id === id);
    if (town?.brigands !== undefined) add(say(language, 'fear.brigands'), { town: { id } }, town.brigands);
    if (town?.plague !== undefined) add(say(language, 'fear.plague'), { town: { id } }, town.plague);
  }
  if (leg.waylaid) add(say(language, `fear.waylaid.${leg.waylaid === 1 ? 'one' : 'other'}`), { n: { name: String(leg.waylaid) } }, leg.waylaidEvent);
  if (leg.beast && (isWhole(step) || world.livesOn?.(leg.beast, step))) {
    add(variant(language, 'travel', 'fear.beast', leg.id, undefined, world.said), { beast: { noun: translateIn(language, 'nature', `noun.${leg.beast}`) } });
  }
  return lines;
}

export function innName(language: Language, inn: Inn): string {
  return plain(fill(language, say(language, `sign.${inn.sign}`), { host: { name: inn.host } }, (id) => id), (id) => id);
}

export interface StageText {
  road: string;
  /** Where one gets on this road or off it, when that is not at its end. */
  turns: LinkedPart[][];
  met: RoadLine[];
  halts: { at: number; text: string }[];
  tolls: LinkedPart[][];
  fears: RoadLine[];
}

/** The two towns of a road, the one behind the traveller first. */
function toward(step: Step, world: RoadWorld): Values {
  const ends = world.ends(step.leg.id)!;
  const [a, b] = step.end < step.start ? [ends.b, ends.a] : [ends.a, ends.b];
  return { a: { id: a }, b: { id: b } };
}

function turnLines(language: Language, step: Step, next: Step | undefined, world: RoadWorld): LinkedPart[][] {
  const lines: LinkedPart[][] = [];
  const add = (key: string, values: Values) => lines.push(fill(language, say(language, `turn.${key}`), values, world.nameOf));
  const own = toward(step, world);
  const { a, b } = world.ends(step.leg.id)!;
  const isEnd = (node: string) => node === a || node === b;
  if (isCrossing(step.from)) add('follow', own);
  else if (!isEnd(step.from)) add('join', { ...own, town: { id: step.from } });
  if (isCrossing(step.to)) {
    if (next) add('leave', toward(next, world));
  } else if (!isEnd(step.to)) add('stop', { ...own, town: { id: step.to } });
  return lines;
}

/** Everything told on a journey, stage by stage, without saying the same thing twice while other words are left. */
export function journeyText(language: Language, steps: readonly Step[], world: RoadWorld, season: SeasonOfRoad): StageText[] {
  const telling: RoadWorld = { ...world, said: new Map() };
  return steps.map((step, i) => ({
    road: roadText(language, step.leg, season, telling.said),
    turns: turnLines(language, step, steps[i + 1], world),
    met: metLines(language, step, telling),
    halts: haltLines(language, step, telling),
    tolls: tollLines(language, step, telling),
    fears: fearLines(language, step, telling),
  }));
}
