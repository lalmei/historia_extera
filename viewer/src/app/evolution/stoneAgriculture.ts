import { areaKm2, CAMP_SIZE, type Band, type Contact, type Frame, type Habitat } from './stoneAgeModel.ts';
import { index as skill } from './stoneSkills.ts';

export interface Farm {
  stage: 'gathering' | 'management' | 'cultivation' | 'domestication' | 'farming';
  knowledge: number;
  selection: number;
  effort: number;
  origin?: number;
  from?: number;
  since?: number;
}

const unit = (v: number) => Math.max(0, Math.min(1, v));

// People/km² displaced at full field effort. Productive fisheries make the
// diversion of labour less attractive. Rainfed harvests proxy opportunity,
// with no claim that a suitable wild progenitor existed at a given site.
function forgone(c: Habitat) {
  return 0.14 * (c.wild ?? c.quality * 0.26) + 0.12 * (c.fish ?? 0);
}

// Net extra people fed, after subtracting the foraging opportunity cost.
// The first small plots have low yields and selection improves them gradually.
export function cropYield(c: Habitat, farm: Farm | undefined, year: number, seed: number) {
  if (farm?.origin === undefined || farm.stage === 'gathering' || farm.stage === 'management') return 0;
  const cycle = Math.sin(year / 2350 + c.y * 9 + (seed % 67)) * Math.cos(2 * Math.PI * c.x + year / 5300);
  const gross = (c.rainfed ?? 0) * (0.075 + 0.19 * farm.selection) * (1 + 0.4 * cycle);
  return areaKm2(c) * farm.effort * Math.max(0, gross - forgone(c));
}

// Visits can convey seed stock and methods. The strongest available teacher
// competes with local trials. Only last century's cultivators can teach, so
// discoveries cannot spread through a whole connected network in one tick.
function teachers(frame: Frame, previous: Map<number, Band>, moves: Contact[]) {
  const offers = new Map<number, { from: number; strength: number; source: Farm }>();
  function offer(from: number, to: number, strength: number) {
    const source = previous.get(from)?.farm;
    if (source?.origin === undefined || previous.get(to)?.farm?.origin !== undefined) return;
    if (strength > (offers.get(to)?.strength ?? 0)) offers.set(to, { from, strength, source });
  }
  for (const { from, to, strength } of frame.contacts) {
    offer(from, to, strength * 0.09);
    offer(to, from, strength * 0.09);
  }
  for (const { from, to, migrants } of moves) offer(from, to, unit(migrants / CAMP_SIZE));
  return offers;
}

export function cultivate(
  cells: Habitat[],
  frame: Frame,
  previous: Map<number, Band>,
  moves: Contact[],
  random: () => number,
  experimentation = 1,
) {
  const offers = teachers(frame, previous, moves);
  for (const [region, b] of frame.bands) {
    const c = cells[region],
      old = previous.get(region)?.farm;
    const year = frame.year,
      culture = b.culture;
    const fields = c.rainfed ?? 0;
    const benefit = unit((0.1 * fields - forgone(c)) / 0.08);
    const s = b.skills;
    const craft = s[skill.foraging] * Math.sqrt(s[skill.toolmaking] * s[skill.preservation]);
    const labour = unit(Math.sqrt(b.people / 400));
    const pressure = unit((1 - (frame.stocks.get(region)?.plants ?? 1)) * 6);
    // No rainfed layer on legacy archives leaves the local group foraging.
    if (!benefit || !craft) {
      if (old?.origin !== undefined)
        frame.events.push({ year, region, culture, kind: 'abandon', origin: old.origin });
      continue;
    }
    if (old?.origin === undefined) {
      const offer = offers.get(region);
      if (offer && random() < offer.strength * benefit * craft) {
        const { from, source } = offer;
        b.farm = {
          stage: 'cultivation',
          origin: source.origin,
          from,
          since: year,
          knowledge: Math.max(old?.knowledge ?? 0, source.knowledge * 0.8),
          selection: source.selection * 0.55,
          effort: 0.04,
        };
        frame.events.push({ year, region, culture, kind: 'adoption', from, origin: source.origin });
        continue;
      }
      // Gathering and managing stands build knowledge but add no crop yield.
      // Independent experiments require some local wild plant potential.
      const plants = unit(((c.wild ?? c.quality * 0.26) - (c.game ?? 0)) / 0.12);
      const chance = experimentation * 0.14 * plants * craft * labour * benefit * (0.2 + 0.8 * pressure);
      const trial = random() < chance;
      const known = old?.knowledge ?? 0;
      const knowledge = trial ? known + (1 - known) * (0.04 + 0.06 * random()) : known * 0.999;
      if (!knowledge) continue;
      if (knowledge >= 0.65 && trial) {
        const origin = frame.origins.push({ year, region, culture }) - 1;
        b.farm = { stage: 'cultivation', knowledge, selection: 0, effort: 0.04, origin, since: year };
        frame.events.push({ year, region, culture, kind: 'cultivation', origin });
      } else {
        const managed = knowledge >= 0.18 || old?.stage === 'management';
        b.farm = { stage: managed ? 'management' : 'gathering', knowledge, selection: 0, effort: 0 };
        if (managed && old?.stage !== 'management')
          frame.events.push({ year, region, culture, kind: 'management' });
      }
      continue;
    }
    // Selection and dependence are separate. A managed crop can remain a
    // small supplement even after sustained selection. Small communities
    // can lose cultivators and seed stocks before the practice takes hold.
    const persistence = labour * craft;
    const effort = unit(old.effort + 0.09 * (benefit * persistence - old.effort));
    if (effort < 0.01 || random() < 0.018 * (1 - persistence) * (1 - old.selection)) {
      frame.events.push({ year, region, culture, kind: 'abandon', origin: old.origin });
      continue;
    }
    const selection = old.selection + (1 - old.selection) * 0.12 * effort * (0.5 + random());
    const knowledge = old.knowledge + (1 - old.knowledge) * 0.1 * effort;
    const farm: Farm = { ...old, effort, selection, knowledge };
    if (old.stage === 'cultivation' && selection >= 0.6) farm.stage = 'domestication';
    else if (old.stage === 'domestication' && effort >= 0.5) farm.stage = 'farming';
    if (farm.stage !== old.stage && (farm.stage === 'domestication' || farm.stage === 'farming'))
      frame.events.push({ year, region, culture, kind: farm.stage, origin: farm.origin });
    b.farm = farm;
  }
}
