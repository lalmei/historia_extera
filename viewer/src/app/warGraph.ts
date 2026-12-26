import type { Civilization, EntityId, War } from './types.ts';

/**
 * Who fought whom: the facts and the geometry behind the war graph.
 *
 * Only the two main opponents of a war are linked. Allies are named by the export but every
 * battle is fought between the principals, so a line to an ally would show a fight that never
 * happened.
 */

/** Every war one realm declared on another, up to some year. */
export interface WarLink {
  key: string;
  attackerId: EntityId;
  defenderId: EntityId;
  /** In order of declaration. */
  wars: War[];
  /** Both sides' losses over those wars, each counted whole. */
  dead: number;
  /** One of the wars was being fought in the chosen year. */
  underWay: boolean;
  /** One of the wars has no recorded end. */
  unfinished: boolean;
}

export interface GraphRealms {
  /** The main opponents, in the order they stand around the circle. */
  circle: EntityId[];
  /** Realms that only ever answered an ally's call. */
  alliesOnly: EntityId[];
  /** Realms named in no war at all. */
  neverAtWar: EntityId[];
}

export const linkKey = (attackerId: EntityId, defenderId: EntityId) => `${attackerId}>${defenderId}`;

/** The arrows for the wars declared up to `year`. */
export function warLinks(wars: War[], year: number): WarLink[] {
  const links = new Map<string, WarLink>();
  const declared = wars
    .filter((war) => war.startYear <= year)
    .sort((a, b) => a.startYear - b.startYear);

  for (const war of declared) {
    const key = linkKey(war.aggressorId, war.defenderId);
    let link = links.get(key);
    if (!link) {
      link = {
        key,
        attackerId: war.aggressorId,
        defenderId: war.defenderId,
        wars: [],
        dead: 0,
        underWay: false,
        unfinished: false,
      };
      links.set(key, link);
    }

    link.wars.push(war);
    link.dead += war.attackerLosses + war.defenderLosses;
    link.underWay ||= war.endYear === undefined || war.endYear >= year;
    link.unfinished ||= war.endYear === undefined;
  }

  return [...links.values()];
}

/** How many of the wars declared up to `year` each realm took part in, as a principal or an ally. */
export function warsByRealm(wars: War[], year: number): Map<EntityId, number> {
  const counts = new Map<EntityId, number>();
  for (const war of wars) {
    if (war.startYear > year) continue;
    for (const id of new Set([war.aggressorId, war.defenderId, ...war.attackers, ...war.defenders])) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** How many different realms this one faced as a main opponent. */
export function opponentCount(wars: War[], id: EntityId): number {
  const opponents = new Set<EntityId>();
  for (const war of wars) {
    if (war.aggressorId === id) opponents.add(war.defenderId);
    if (war.defenderId === id) opponents.add(war.aggressorId);
  }
  return opponents.size;
}

/**
 * Where each realm belongs. Read from the whole history rather than one year of it, so nobody
 * moves while the years go by.
 */
export function graphRealms(civilizations: Pick<Civilization, 'id'>[], wars: War[]): GraphRealms {
  const principals = new Set(wars.flatMap((war) => [war.aggressorId, war.defenderId]));
  const named = new Set(wars.flatMap((war) => [...war.attackers, ...war.defenders]));
  const ids = civilizations.map((civ) => civ.id);

  return {
    circle: untangle(ids.filter((id) => principals.has(id)), pairsOf(wars)),
    alliesOnly: ids.filter((id) => named.has(id) && !principals.has(id)),
    neverAtWar: ids.filter((id) => !named.has(id) && !principals.has(id)),
  };
}

/** Each pair of main opponents once, whoever attacked. */
export function pairsOf(wars: War[]): [EntityId, EntityId][] {
  const pairs = new Map<string, [EntityId, EntityId]>();
  for (const { aggressorId, defenderId } of wars) {
    if (!pairs.has(linkKey(aggressorId, defenderId)) && !pairs.has(linkKey(defenderId, aggressorId))) {
      pairs.set(linkKey(aggressorId, defenderId), [aggressorId, defenderId]);
    }
  }
  return [...pairs.values()];
}

/** Whether two chords of the circle cross, given the places their ends stand at. */
function cross(a: number, b: number, c: number, d: number): boolean {
  // Two lines leaving the same realm meet at it, which is not a crossing.
  if (a === c || a === d || b === c || b === d) return false;
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return (c > low && c < high) !== (d > low && d < high);
}

export function countCrossings(order: EntityId[], pairs: [EntityId, EntityId][]): number {
  const place = new Map(order.map((id, index) => [id, index]));
  const chords = pairs.map(([a, b]) => [place.get(a)!, place.get(b)!]);
  let total = 0;
  for (let i = 0; i < chords.length; i++) {
    for (let j = i + 1; j < chords.length; j++) {
      if (cross(chords[i][0], chords[i][1], chords[j][0], chords[j][1])) total++;
    }
  }
  return total;
}

/**
 * Swaps two realms for as long as a swap removes a crossing.
 *
 * Nothing is drawn at random, so one world always gives one picture. A swap is made of steps
 * between neighbours, because a step only changes how the lines of those two realms cross each
 * other. Counting that is one walk around the circle, which keeps forty realms quick.
 */
export function untangle(order: EntityId[], pairs: [EntityId, EntityId][]): EntityId[] {
  const size = order.length;
  const index = new Map(order.map((id, at) => [id, at]));
  const linked = order.map(() => new Uint8Array(size));
  for (const [a, b] of pairs) {
    const from = index.get(a);
    const to = index.get(b);
    if (from === undefined || to === undefined || from === to) continue;
    linked[from][to] = linked[to][from] = 1;
  }

  /** Who stands at each place. */
  const standing = Uint16Array.from(order, (_, at) => at);

  /** Swaps the realms at `place` and the next one, and returns the change in crossings. */
  const step = (from: number) => {
    const place = from % size;
    const next = (place + 1) % size;
    const left = standing[place];
    const right = standing[next];
    const fromLeft = linked[left];
    const fromRight = linked[right];
    let leftLines = 0;
    let rightLines = 0;
    let shared = 0;
    let crossed = 0;
    for (let away = 2, at = place + 2; away < size; away++, at++) {
      if (at >= size) at -= size;
      const other = standing[at];
      // Clockwise from the two, a line from the right crosses every line from the left already met.
      if (fromRight[other]) {
        rightLines++;
        crossed += leftLines;
        shared += fromLeft[other];
      }
      leftLines += fromLeft[other];
    }
    standing[place] = right;
    standing[next] = left;
    // Two lines that crossed no longer do, and two that did not now do.
    return leftLines * rightLines - shared - 2 * crossed;
  };

  for (let improved = true; improved; ) {
    improved = false;
    for (let first = 0; first < size; first++) {
      for (let second = first + 1; second < size; second++) {
        // Whichever way round is shorter: both end in the same swap.
        const inside = second - first <= size / 2;
        const from = inside ? first : second;
        const to = inside ? second : first + size;
        let change = 0;
        for (let place = from; place < to; place++) change += step(place);
        for (let place = to - 2; place >= from; place--) change += step(place);
        if (change < 0) improved = true;
        else [standing[first], standing[second]] = [standing[second], standing[first]];
      }
    }
  }

  return Array.from(standing, (realm) => order[realm]);
}

const THINNEST = 1.5;
const THICKEST = 10;

/**
 * The width of an arrow that stands for `count` wars.
 *
 * Every further war adds the same amount. `most` is the largest count of the whole history, so
 * an arrow keeps its width for a given count whatever the year.
 */
export function linkWidth(count: number, most: number): number {
  const step = Math.min(1.6, (THICKEST - THINNEST) / Math.max(1, most - 1));
  return THINNEST + (count - 1) * step;
}

export interface Place {
  x: number;
  y: number;
  /** In radians, clockwise from three o'clock as SVG draws it. */
  angle: number;
}

/** Realms evenly spaced around the centre, the first at the top. */
export function circlePlaces(count: number, radius: number): Place[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, angle };
  });
}

export interface Arrow {
  /** The line, ending where the head begins. */
  line: string;
  /** The three points of the head. */
  head: string;
  /** Where the number of wars is written. */
  label: { x: number; y: number };
}

/**
 * An arrow between the edges of two dots.
 *
 * A curved arrow bends to its own left, so the two arrows of a pair that attacked each other
 * lie on either side of the straight line between them.
 */
export function arrowBetween(
  from: { x: number; y: number; r: number },
  to: { x: number; y: number; r: number },
  width: number,
  curved: boolean,
): Arrow {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = curved ? length * 0.2 : 0;
  const control = {
    x: (from.x + to.x) / 2 + (dy / length) * bend,
    y: (from.y + to.y) / 2 - (dx / length) * bend,
  };

  const start = towards(from, control, from.r + 2);
  const tip = towards(to, control, to.r + 2);
  // On a crowded circle two neighbours leave little room, and the head must not swallow the line.
  const room = Math.max(0, length - from.r - to.r - 4);
  const headLength = Math.min(6 + width * 1.2, room * 0.6);
  const halfHead = Math.min(3.5 + width * 0.8, headLength);
  const base = towards(to, control, to.r + 2 + headLength);
  const back = unit(tip, base);

  // Past the middle, so that arrows crossing at the centre do not write over each other.
  const t = 0.62;
  const s = 1 - t;

  return {
    line: `M${fixed(start.x)} ${fixed(start.y)}Q${fixed(control.x)} ${fixed(control.y)} ${fixed(base.x)} ${fixed(base.y)}`,
    head: [
      tip,
      { x: base.x - back.y * halfHead, y: base.y + back.x * halfHead },
      { x: base.x + back.y * halfHead, y: base.y - back.x * halfHead },
    ]
      .map((point) => `${fixed(point.x)},${fixed(point.y)}`)
      .join(' '),
    label: {
      x: s * s * start.x + 2 * s * t * control.x + t * t * base.x,
      y: s * s * start.y + 2 * s * t * control.y + t * t * base.y,
    },
  };
}

function unit(from: { x: number; y: number }, to: { x: number; y: number }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

function towards(from: { x: number; y: number }, to: { x: number; y: number }, distance: number) {
  const direction = unit(from, to);
  return { x: from.x + direction.x * distance, y: from.y + direction.y * distance };
}

function fixed(value: number): string {
  return value.toFixed(2);
}
