import { lean, trait } from './stoneCharacter.ts';
import { CAMP_SIZE, MIN_BAND, type Band, type Habitat } from './stoneAgeModel.ts';
import { MAX_SEA_KM, STRAIT_KM, type Route } from './stoneRoutes.ts';
import { index as skill, PREREQUISITE } from './stoneSkills.ts';

// A sampled world *always* has a route graph, even on a single sealed
// island. Only hand-built habitats without any raster use the old links.
export function connections(cells: Habitat[], i: number): Route[] {
  const c = cells[i];
  if (c.routes !== undefined) return c.routes;
  function link(to: number, sea: number): Route {
    const dest = cells[to];
    const h =
      Math.sin((Math.PI * (c.y - dest.y)) / 2) ** 2 +
      Math.sin(Math.PI * c.y) * Math.sin(Math.PI * dest.y) * Math.sin(Math.PI * (c.x - dest.x)) ** 2;
    const km = Math.max(1, sea, 12742 * Math.asin(Math.sqrt(Math.min(1, h))));
    const peak = Math.max(c.altitude ?? 0, dest.altitude ?? 0);
    return {
      to,
      km,
      peak,
      cost: km * (1 + (peak / 2400) ** 3) + sea * 2,
      sea,
      hop: sea,
      coastal: sea > 0,
      points: [
        [c.x, c.y],
        [dest.x, dest.y],
      ],
    };
  }
  const links = c.neighbors.map((j) => link(j, 0));
  if (c.coast) for (const j of c.straits) if (cells[j].coast) links.push(link(j, STRAIT_KM));
  return links;
}

// Knowing how to build a boat and steer it opens the straits. Range then grows
// with whichever of the two a community has mastered least.
export function seaRange(s: Float32Array): number {
  const least = Math.min(s[skill.watercraft], s[skill.navigation]);
  if (least < PREREQUISITE || s[skill.fishing] < PREREQUISITE) return 0;
  return STRAIT_KM + ((MAX_SEA_KM - STRAIT_KM) * (least - PREREQUISITE)) / (1 - PREREQUISITE);
}

// Land beyond a strait is out of sight, so few crews set out for it. The
// share who do falls by a factor of e for every further 120 km.
const OUT_OF_SIGHT_KM = 120;
const willing = (sea: number) => Math.exp((STRAIT_KM - sea) / OUT_OF_SIGHT_KM);

export function accessible(c: Habitat, s: Float32Array, r: Route): boolean {
  if (r.sea > 0 && (!r.coastal || r.hop > seaRange(s))) return false;
  // Low saddles are passable before high, exposed ranges. A long supply
  // chain also needs stored food and the ability to find game on the way.
  if (r.peak > 5400 || r.cost > 6200 || r.km > 2400) return false;
  if (
    (r.peak > 2600 || c.temperature < 0) &&
    (s[skill.fire] < PREREQUISITE || s[skill.shelter] < PREREQUISITE)
  )
    return false;
  if (r.peak > 4100 && s[skill.sewing] < PREREQUISITE) return false;
  if (r.cost > 1400 && (s[skill.preservation] < PREREQUISITE || s[skill.tracking] < PREREQUISITE))
    return false;
  return true;
}

export interface Journey {
  route: Route;
  sent: number;
  arrived: number;
  returned: number;
  deaths: number;
  expedition: boolean;
  reason: 'settled' | 'scout' | 'exposure' | 'shortage' | 'repelled';
  stops: number;
  /** Residents killed when the party took land by force. */
  casualties?: number;
}

// Usually one residential group at most leaves the community in a century.
// Hunger sends several, and can empty the region if somewhere has room for all.
// Exposure and temporary camps resolve inside the tick. A returned party
// rejoins the source, without creating another permanent population.
export function journey(
  cells: Habitat[],
  i: number,
  b: Band,
  crowding: number,
  shock: boolean,
  spare: (j: number) => number,
  random: () => number,
  exploration = 1,
  // Another people living there, whose land could be taken.
  rivals: (j: number) => { people: number; aggression: number } | undefined = () => undefined,
): Journey | undefined {
  const hunger = Math.max(0, Math.min(1, crowding - 1.15));
  if (b.people < (hunger > 0.3 ? MIN_BAND : 3 * MIN_BAND)) return;
  const c = cells[i],
    s = b.skills;
  const roaming = lean(b.character, 'wanderlust'),
    fierce = b.character[trait.aggression];
  const expedition =
    random() < exploration * Math.exp(1.8 * roaming) * (0.012 + 0.019 * s[skill.tracking] + 0.01 * s[skill.navigation]);
  const pressure =
    (0.045 + 0.22 * Math.min(3, crowding ** 2) + 0.045 * s[skill.tracking] + (shock ? 0.3 : 0)) *
    Math.exp(1.2 * roaming - 0.8 * lean(b.character, 'piety'));
  if (!expedition && random() >= pressure) return;

  let route: Route | undefined,
    room = 0,
    total = 0,
    rival: ReturnType<typeof rivals>;
  const party = Math.min(CAMP_SIZE, Math.floor(b.people * 0.35));
  for (const r of connections(cells, i)) {
    const remote = r.sea > 0 || r.km > 620 || r.cost > 900;
    if (remote !== expedition || !accessible(c, s, r)) continue;
    if (r.hop > STRAIT_KM && random() >= willing(r.hop) ** (1 - roaming)) continue;
    const available = spare(r.to);
    // Expeditions can scout a poor prospect or find a valley already full.
    let owner: typeof rival;
    if (!expedition && available < party) {
      // Fighting for full land is a last resort, and only the fierce try it.
      owner = crowding > 1 ? rivals(r.to) : undefined;
      if (!owner || random() >= 0.35 * fierce ** 2) continue;
    }
    const weight = Math.sqrt(Math.max(1, available)) / (1 + r.cost / 310);
    total += weight;
    if (random() * total < weight) {
      route = r;
      room = available;
      rival = owner;
    }
  }
  if (!route) return;

  const scout = expedition && random() < 0.32;
  let sent = scout ? Math.ceil(party * 0.2) : party;
  if (hunger && !scout && !rival) {
    if (hunger > 0.5 && room >= b.people) sent = b.people;
    else {
      const crowd = Math.min(b.people * (0.35 + 0.4 * hunger), CAMP_SIZE * (1 + 5 * hunger), room);
      sent = Math.max(sent, Math.floor(crowd));
      if (b.people - sent < MIN_BAND) sent = room >= b.people ? b.people : party;
    }
  }
  // More effort between restocking points means more opportunities to
  // lose supplies, turn back or die. Parameters are scenario assumptions.
  const provisions = 0.5 * s[skill.preservation] + 0.3 * s[skill.tracking] + 0.2 * s[skill.shelter];
  const legs = Math.ceil(route.cost / (160 + 120 * provisions));
  const risk = (0.045 - 0.024 * provisions) * (1 + 0.6 * roaming);
  let survivors = sent;
  for (let leg = 1; leg <= legs; leg++) {
    const boating =
      leg === legs && route.sea > 0 ? (route.sea / STRAIT_KM) * (0.24 - 0.14 * s[skill.navigation]) : 0;
    if (random() < risk + boating) {
      survivors -= Math.ceil(survivors * random() * 0.65);
      if (survivors < MIN_BAND || random() < 0.5)
        return {
          route,
          sent,
          arrived: 0,
          returned: survivors,
          deaths: sent - survivors,
          expedition,
          reason: 'exposure',
          stops: leg - 1,
        };
    }
  }
  if (rival) {
    // Residents know the ground and are more numerous. Winners share the region
    // with the survivors, whose crowding then pushes someone on.
    const strength = survivors * fierce,
      resistance = Math.min(3 * CAMP_SIZE, rival.people) * rival.aggression * 0.5;
    const won = random() * (strength + resistance) < strength;
    survivors -= Math.floor(survivors * (won ? 0.1 : 0.3) * random());
    if (won && survivors >= MIN_BAND)
      return {
        route,
        sent,
        arrived: survivors,
        returned: 0,
        deaths: sent - survivors,
        expedition,
        reason: 'settled',
        stops: legs - 1,
        casualties: Math.floor(rival.people * 0.15 * random()),
      };
    return {
      route,
      sent,
      arrived: 0,
      returned: survivors,
      deaths: sent - survivors,
      expedition,
      reason: 'repelled',
      stops: legs - 1,
    };
  }
  const reason = scout ? 'scout' : room < survivors ? 'shortage' : 'settled';
  const arrived = reason === 'settled' ? survivors : 0;
  return {
    route,
    sent,
    arrived,
    returned: survivors - arrived,
    deaths: sent - survivors,
    expedition,
    reason,
    stops: legs - 1,
  };
}
