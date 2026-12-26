import type { Culture, Frame, Habitat } from './stoneAgeModel.ts';
import { accessible, connections } from './stoneMigration.ts';
import { index as skill } from './stoneSkills.ts';

// Bands that live within reach of each other come together for a season, where there is food for all of them or where
// their countries meet. There they trade, marry and teach. The figures are hypotheses, like those of the exchange itself.

export type GatheringPlace = 'shore' | 'lake' | 'border' | 'hunt' | 'valley';
export type StoneMonument = 'cave' | 'stones' | 'mound' | 'rock';
export interface Gathering {
  /** Where it is held. */
  region: number;
  since: number;
  place: GatheringPlace;
  /** The regions people come from, the host among them. */
  members: number[];
}
export interface Monument { region: number; year: number; kind: StoneMonument; culture: Culture['id'] }

/** The farthest anyone walks to one, as the cost of the way, and the fewest people and countries worth a feast. */
const WALK = 900;
const COMPANY = 120;
const COUNTRIES = 3;
/** How much likelier those who met are to go on visiting. */
export const TOGETHER = 0.3;
/** A place held in honour this long may be marked for good. About half of them ever are. */
const HONOUR = 2000;

/** Finds this century's gatherings from the last one's, and marks the old ones. */
export function gather(cells: Habitat[], frame: Frame) {
  const before = new Map((frame.gatherings ?? []).map((one) => [one.region, one]));
  const plans = [];
  for (const [region, host] of frame.bands) {
    const cell = cells[region];
    const members = [region], peoples = new Set([host.culture]);
    let people = host.people;
    for (const route of connections(cells, region)) {
      const guest = frame.bands.get(route.to);
      if (!guest || route.cost > WALK || members.includes(route.to) || !accessible(cell, host.skills, route)) continue;
      members.push(route.to);
      peoples.add(guest.culture);
      people += guest.people;
    }
    if (members.length < COUNTRIES || people < COMPANY) continue;
    const food = (cell.wild ?? 0.26 * cell.quality) + 1.6 * (cell.fish ?? (cell.coast || cell.lakeside ? 0.06 : 0));
    const worth = 0.12 * members.length + 2 * Math.min(0.5, food) + 0.25 * Math.min(4, peoples.size - 1) + (before.has(region) ? 0.8 : 0);
    plans.push({ region, members, worth, mixed: peoples.size > 2 });
  }
  plans.sort((a, b) => b.worth - a.worth || a.region - b.region);

  // Everyone goes to one of them, the best within reach.
  const going = new Set<number>();
  const held: Gathering[] = [];
  const monuments = (frame.monuments ?? []).slice();
  for (const plan of plans) {
    if (going.has(plan.region)) continue;
    const members = plan.members.filter((region) => !going.has(region));
    if (members.length < COUNTRIES) continue;
    for (const region of members) going.add(region);
    const cell = cells[plan.region], old = before.get(plan.region), { culture, skills } = frame.bands.get(plan.region)!;
    const place = old?.place ?? (cell.coast ? 'shore' : cell.lakeside ? 'lake' : plan.mixed ? 'border'
      : (cell.game ?? 0) > 0.45 * (cell.wild ?? 1) || cell.temperature < 6 ? 'hunt' : 'valley');
    const since = old?.since ?? frame.year;
    held.push({ region: plan.region, since, place, members });
    const age = frame.year - since;
    if (!old && !monuments.some(({ region }) => region === plan.region)) frame.events.push({ year: frame.year, region: plan.region, kind: 'gathering', culture });
    // One century in twelve or so, and always the same one for the same place.
    if (age >= HONOUR && Math.imul(plan.region + 1, 0x9e3779b1) >>> 0 < 0x7000_0000 && skills[skill.toolmaking] > 0.4 && !monuments.some(({ region }) => region === plan.region) && (age / 100 + plan.region * 7) % 12 < 1) {
      const kind: StoneMonument = (cell.altitude ?? 0) > 600 ? 'cave' : cell.rain < 450 ? 'rock' : cell.coast || cell.lakeside ? 'mound' : 'stones';
      monuments.push({ region: plan.region, year: frame.year, kind, culture });
      frame.events.push({ year: frame.year, region: plan.region, kind: 'monument', culture });
    }
  }
  frame.gatherings = held;
  frame.monuments = monuments;
}

export const placeText: Record<GatheringPlace, [string, string]> = {
  shore: ['On the shore, when the fish come in', 'Sur le rivage, quand le poisson arrive'],
  lake: ['By a lake, in the warm season', 'Au bord d’un lac, à la belle saison'],
  border: ['Where several peoples meet', 'Là où plusieurs peuples se croisent'],
  hunt: ['Where the herds pass', 'Sur le passage des troupeaux'],
  valley: ['In a rich valley, at harvest time', 'Dans une vallée riche, au temps des récoltes sauvages'],
};
export const monumentText: Record<StoneMonument, [string, string]> = {
  cave: ['Painted cave', 'Grotte peinte'],
  stones: ['Standing stones', 'Pierres dressées'],
  mound: ['Shell mound', 'Tertre de coquillages'],
  rock: ['Carved rock', 'Rocher gravé'],
};
