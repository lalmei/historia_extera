import { CAMP_SIZE, culture, distanceKm, type Band, type Contact, type Frame, type Habitat } from './stoneAgeModel.ts';
import { CHARACTER, lean, mutate } from './stoneCharacter.ts';
import { accessible, connections } from './stoneMigration.ts';
import { gather, TOGETHER } from './stoneGatherings.ts';
import { BASIC, canPractice, PREREQUISITE, SKILLS } from './stoneSkills.ts';
import { CUSTOM_KINDS, EMPHASES, leanings, renew, unlike } from './traditions.ts';

// Traits are learned emphases (traditions.ts), distinct from proficiency. Neighbours can know how
// to fish equally well but depend on fish very differently. Coefficients are hypotheses per century.
function adapt(c: Habitat, b: Band, random: () => number) {
  const target = leanings(c, b);
  const prior = b.traits ?? target;
  b.traits = prior.map((x, k) =>
    Math.min(1, Math.max(0, x + 0.08 * (target[k] - x) + 0.04 * (random() - 0.5))),
  );
}

// Unlike lives keep neighbours apart: hunters of the heights and fishers of the shore trade and
// teach, but winter and marry among their own. Beyond this they are not counted as one community.
const KINDRED = 0.3;
// Farther from its homeland than this, a tradition is no longer kept up by visits, even through a
// chain of neighbours who each understand the next.
const REACH_KM = 2200;

// A contact is a two-way teaching relationship. Either party can visit, but
// someone must be equipped for the route. Remember past visits with fading
// weight. Lose the tie immediately if the path closes or a community empties.
function network(cells: Habitat[], frame: Frame, moves: Contact[], random: () => number, rate: number) {
  const key = (i: number, j: number) => Math.min(i, j) * cells.length + Math.max(i, j);
  const past = new Map<number, number>();
  for (const e of frame.contacts) past.set(key(e.from, e.to), e.strength);
  const edges = new Map<number, Contact>();
  for (const move of moves) {
    if (!frame.bands.has(move.from) || !frame.bands.has(move.to)) continue;
    const id = key(move.from, move.to);
    const edge = edges.get(id);
    if (edge) edge.migrants += move.migrants;
    else edges.set(id, { ...move, strength: 0.78 * (past.get(id) ?? 0) + 0.22 });
  }
  // Count the cheaper of alternative routings just once per pair.
  const costs = new Map<number, number>();
  for (const [i, b] of frame.bands) {
    for (const r of connections(cells, i)) {
      if (!frame.bands.has(r.to)) continue;
      const id = key(i, r.to);
      if (edges.has(id) || r.cost >= (costs.get(id) ?? Infinity)) continue;
      if (accessible(cells[i], b.skills, r)) costs.set(id, r.cost);
    }
  }
  // Those who meet at a gathering know each other, even when neither lives next to the other.
  const met = new Set<number>();
  for (const { members } of frame.gatherings ?? []) {
    for (const [n, a] of members.entries()) for (const b of members.slice(n + 1)) {
      const id = key(a, b);
      met.add(id);
      if (!edges.has(id) && !costs.has(id)) costs.set(id, 1100);
    }
  }
  for (const [id, cost] of costs) {
    const from = Math.floor(id / cells.length),
      to = id % cells.length;
    const size = Math.min(frame.bands.get(from)!.people, frame.bands.get(to)!.people);
    const hosts = [frame.bands.get(from)!.character, frame.bands.get(to)!.character];
    const welcome = hosts.reduce((n, h) => n + lean(h, 'trade') - 0.6 * lean(h, 'aggression'), 1);
    const call = rate * Math.max(0, welcome) * Math.exp(-cost / 540) * Math.min(1, Math.sqrt(size / 100));
    const visit = random() < call + (met.has(id) ? rate * TOGETHER : 0);
    const strength = 0.78 * (past.get(id) ?? 0) + (visit ? 0.22 : 0);
    if (strength > 0.025) edges.set(id, { from, to, strength, migrants: 0 });
  }
  frame.contacts = [...edges.values()];
}

interface Circle {
  kin: number[];
  outside: Map<number, number>;
  weight: number;
  lessons: Float32Array;
  traits: number[];
  character: number[];
}

function exchange(frame: Frame) {
  const circles = new Map<number, Circle>();
  for (const i of frame.bands.keys()) {
    circles.set(i, {
      kin: [],
      outside: new Map(),
      weight: 0,
      lessons: new Float32Array(SKILLS.length),
      traits: EMPHASES.map(() => 0),
      character: CHARACTER.map(() => 0),
    });
  }
  function visit(i: number, j: number, weight: number) {
    const guest = frame.bands.get(j)!,
      host = frame.bands.get(i)!,
      circle = circles.get(i)!;
    circle.weight += weight;
    if (host.culture !== guest.culture) {
      circle.outside.set(guest.culture, (circle.outside.get(guest.culture) ?? 0) + weight);
    } else if (weight >= 0.32 && unlike(host.traits!, guest.traits!) < KINDRED) circle.kin.push(j);
    for (let k = 0; k < circle.lessons.length; k++)
      if (guest.skills[k] >= PREREQUISITE && canPractice(host.skills, k)) {
        // A master can only teach a passing interest as far as the basics.
        const reach = BASIC + (1 - BASIC) * (host.focus?.[k] ?? 1);
        circle.lessons[k] += weight * Math.max(0, Math.min(reach, guest.skills[k]) - host.skills[k]);
      }
    for (let k = 0; k < circle.traits.length; k++)
      circle.traits[k] += weight * (guest.traits![k] - host.traits![k]);
    // Manners rub off within a people far more than between peoples.
    const close = host.culture === guest.culture ? weight : 0.2 * weight;
    for (let k = 0; k < circle.character.length; k++)
      circle.character[k] += close * (guest.character[k] - host.character[k]);
  }
  for (const e of frame.contacts) {
    visit(e.from, e.to, e.strength);
    visit(e.to, e.from, e.strength);
  }
  // Apply simultaneously so a visitor cannot relay a stranger's lesson
  // through an entire continent in one tick. Intermarriage changes only
  // affiliation, never population. Keep the existing minority if present.
  for (const [i, circle] of circles) {
    const b = frame.bands.get(i)!;
    const norm = 1 / (1 + circle.weight);
    for (let k = 0; k < circle.lessons.length; k++) b.skills[k] += 0.12 * norm * circle.lessons[k];
    for (let k = 0; k < circle.traits.length; k++) b.traits![k] += 0.08 * norm * circle.traits[k];
    b.character = b.character.map((x, k) => x + 0.04 * norm * circle.character[k]);
    let partner: number | undefined,
      weight = 0;
    for (const [id, w] of circle.outside) {
      if (w > weight) {
        partner = id;
        weight = w;
      }
    }
    if (partner !== undefined) {
      if (!b.share) b.minority = partner;
      b.share += (0.5 - b.share) * 0.09 * norm * (circle.outside.get(b.minority) ?? 0);
    }
    if (b.people * b.share < 1) {
      b.share = 0;
      b.minority = b.culture;
    }
    if (partner === undefined) {
      b.remote = 0;
      b.partner = undefined;
      continue;
    }
    const familiarity = b.minority === partner ? b.share : 0;
    const exposure = norm * weight * (0.7 + familiarity);
    b.remote = (b.partner === partner ? 0.93 * (b.remote ?? 0) : 0) + 0.07 * exposure;
    b.partner = partner;
  }
  return circles;
}

interface Region {
  parent: number;
  centre: number;
  members: number[];
  mass: number;
  skills: Float32Array;
  traits: number[];
  character: number[];
}

// Find communities connected by sustained ties within each tradition.
// Sparse visits still convey skills; a single migration cannot erase a divide.
function territories(cells: Habitat[], frame: Frame, circles: Map<number, Circle>) {
  const seen = new Set<number>();
  const cores = new Map<number, Region>();
  const parts: Region[] = [];
  // Begin at the homelands still held, so that the line falls around them and does not wander.
  const starts = new Set<number>();
  for (const { id, region } of frame.cultures) if (frame.bands.get(region)?.culture === id) starts.add(region);
  for (const region of frame.bands.keys()) starts.add(region);
  for (const start of starts) {
    if (seen.has(start)) continue;
    const first = frame.bands.get(start)!;
    const parent = first.culture;
    const part: Region = {
      parent,
      centre: start,
      members: [start],
      mass: 0,
      skills: new Float32Array(SKILLS.length),
      traits: EMPHASES.map(() => 0),
      character: CHARACTER.map(() => 0),
    };
    seen.add(start);
    for (const i of part.members) {
      const b = frame.bands.get(i)!;
      if (b.people > frame.bands.get(part.centre)!.people) part.centre = i;
      part.mass += b.people;
      for (let k = 0; k < part.skills.length; k++) part.skills[k] += b.people * b.skills[k];
      for (let k = 0; k < part.traits.length; k++) part.traits[k] += b.people * b.traits![k];
      for (let k = 0; k < part.character.length; k++) part.character[k] += b.people * b.character[k];
      for (const j of circles.get(i)!.kin) {
        if (seen.has(j) || distanceKm(cells[start], cells[j]) > REACH_KM) continue;
        seen.add(j);
        part.members.push(j);
      }
    }
    for (let k = 0; k < part.skills.length; k++) part.skills[k] /= part.mass;
    for (let k = 0; k < part.traits.length; k++) part.traits[k] /= part.mass;
    for (let k = 0; k < part.character.length; k++) part.character[k] /= part.mass;
    parts.push(part);
    if (part.mass > (cores.get(parent)?.mass ?? 0)) cores.set(parent, part);
  }
  return { cores, parts };
}

// How far apart detached groups must live before they are different peoples.
const SEPARATE = 0.12;

function diverge(
  cells: Habitat[], frame: Frame, circles: Map<number, Circle>, random: () => number, characterful: boolean,
) {
  const { cores, parts } = territories(cells, frame, circles);
  for (const part of parts) {
    const core = cores.get(part.parent)!;
    // Evidence accumulates only while detached and practising differently.
    // Short interruptions and reconnection do not redraw cultural boundaries.
    let difference = 0;
    for (let k = 0; k < part.skills.length; k++)
      difference += Math.abs(part.skills[k] - core.skills[k]) / part.skills.length;
    let emphasis = 0;
    for (let k = 0; k < part.traits.length; k++)
      emphasis = Math.max(emphasis, Math.abs(part.traits[k] - core.traits[k]));
    // Dissent in one residential camp is weaker evidence of a shared regional
    // tradition than independent practice in several camps. Pool the evidence
    // with one camp-equivalent of prior continuity, without a size cutoff.
    let temper = 0;
    for (let k = 0; k < part.character.length; k++)
      temper += Math.abs(part.character[k] - core.character[k]) / part.character.length;
    const distinct =
      (((difference + emphasis + temper) * part.mass) / (part.mass + CAMP_SIZE)) *
      Math.exp(-0.8 * lean(part.character, 'piety'));
    let evidence = 0;
    for (const i of part.members) {
      const b = frame.bands.get(i)!;
      b.isolated = part === core ? 0.6 * b.isolated : 0.965 * b.isolated + 0.035 * distinct;
      evidence += b.isolated * b.people;
    }
    if (part === core || evidence / part.mass < SEPARATE) continue;
    const child = culture(
      frame.cultures.length,
      part.parent,
      frame.year,
      part.centre,
      part.skills,
      frame.cultures[part.parent],
      characterful ? mutate(part.character, random) : part.character,
      cells[part.centre],
      part.traits,
    );
    frame.cultures.push(child);
    frame.events.push({
      year: frame.year,
      region: part.centre,
      kind: 'split',
      culture: child.id,
      skill: child.specialty,
    });
    for (const i of part.members) {
      const b = frame.bands.get(i)!;
      b.culture = child.id;
      b.isolated = b.remote = 0;
      b.partner = undefined;
      if (!b.share) b.minority = child.id;
    }
  }
}

// Absorption needs sustained majority exposure to one larger tradition across
// the group. A border village alone cannot assimilate a continental culture.
function assimilate(frame: Frame) {
  const totals = new Map<number, number>();
  const pressure = new Map<number, Map<number, number>>();
  for (const b of frame.bands.values()) {
    totals.set(b.culture, (totals.get(b.culture) ?? 0) + b.people);
    if (b.partner === undefined || !b.remote) continue;
    let targets = pressure.get(b.culture);
    if (!targets) pressure.set(b.culture, (targets = new Map()));
    targets.set(b.partner, (targets.get(b.partner) ?? 0) + b.remote * b.people);
  }
  const absorbed = new Map<number, number>();
  for (const [id, targets] of pressure) {
    const mass = totals.get(id)!;
    let strongest = 0.4 * mass * (1 + 0.6 * lean(frame.cultures[id].character, 'tradition'));
    for (const [target, weight] of targets) {
      if (weight > strongest && (totals.get(target) ?? 0) > mass) {
        absorbed.set(id, target);
        strongest = weight;
      }
    }
  }
  if (!absorbed.size) return;
  // Simultaneous decisions can form a chain. Strictly increasing population
  // ensures termination. Resolve all memberships without rewriting ancestry.
  for (const [id, target] of absorbed) {
    let into = target;
    while (absorbed.has(into)) into = absorbed.get(into)!;
    absorbed.set(id, into);
    const region = [...frame.bands].find(([, b]) => b.culture === id)![0];
    frame.events.push({ year: frame.year, region, kind: 'merge', culture: id, into });
  }
  for (const b of frame.bands.values()) {
    if (absorbed.has(b.culture) || (b.partner !== undefined && absorbed.has(b.partner))) {
      b.culture = absorbed.get(b.culture) ?? b.culture;
      b.isolated = b.remote = 0;
      b.partner = undefined;
    }
    b.minority = absorbed.get(b.minority) ?? b.minority;
    if (b.culture === b.minority) b.share = 0;
  }
}

// A people's ways change while it stays the same people, and pass between peoples who meet.
function customs(cells: Habitat[], frame: Frame) {
  const homes = new Map<number, number>();
  for (const [i, b] of frame.bands) {
    const at = homes.get(b.culture);
    if (at === undefined || b.people > frame.bands.get(at)!.people) homes.set(b.culture, i);
  }
  const met = new Map<number, Set<number>>();
  for (const { from, to } of frame.contacts) {
    const a = frame.bands.get(from)!.culture, b = frame.bands.get(to)!.culture;
    if (a === b) continue;
    for (const [one, other] of [[a, b], [b, a]]) {
      if (!met.has(one)) met.set(one, new Set());
      met.get(one)!.add(other);
    }
  }
  const before = frame.cultures.slice();
  for (const [id, region] of homes) {
    const { customs: held } = before[id];
    if (!held) continue;
    const neighbours = [...(met.get(id) ?? [])].flatMap((other) => before[other].customs ?? []);
    const next = renew(cells[region], frame.bands.get(region)!.skills, id, frame.year, held, neighbours);
    if (!next) continue;
    // A new record: earlier millennia keep the old one.
    frame.cultures[id] = { ...before[id], customs: next };
    const kind = CUSTOM_KINDS.find((one) => next[one] !== held[one])!;
    frame.events.push({ year: frame.year, region, kind: 'custom', culture: id, custom: next[kind] });
  }
}

export function evolveCultures(
  cells: Habitat[],
  frame: Frame,
  moves: Contact[],
  random: () => number,
  exchangeRate = 1,
  characterful = true,
  gatherings = true,
) {
  for (const [i, b] of frame.bands) adapt(cells[i], b, random);
  if (gatherings) gather(cells, frame);
  network(cells, frame, moves, random, exchangeRate);
  const circles = exchange(frame);
  diverge(cells, frame, circles, random, characterful);
  assimilate(frame);
  customs(cells, frame);
}
