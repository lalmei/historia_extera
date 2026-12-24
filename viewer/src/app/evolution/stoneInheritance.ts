import { foodSupply, type Frame, type Habitat } from './stoneAgeModel.ts';
import { SKILLS } from './stoneSkills.ts';

/** Freeze the selected millennium, including lost ancestors and crop provenance.
 * Region and lineage references stay zero-based throughout the transfer. */
export function stoneInheritance(
  cells: Habitat[],
  age: (millennium: number) => Frame,
  millennium: number,
  seed: number,
  eastWestPeriodic: boolean,
) {
  const frame = age(millennium);
  if (!frame.bands.size) throw new Error('No surviving communities');
  const settled = new Map<number, number>();
  for (let m = 0; m <= millennium; m++) {
    for (const e of age(m).events) {
      if (e.kind === 'origin' || e.founded) settled.set(e.region, e.year);
    }
  }
  // Trigonometric functions can differ by an ulp between JS runtimes.
  // Stabilise derived capacity estimates without changing people or skills.
  const capacity = (v: number) => Math.round(v * 1e6) / 1e6;
  const communities = [...frame.bands]
    .sort(([a], [b]) => a - b)
    .map(([region, b]) => {
      const cell = cells[region];
      const { land, water, crops } = foodSupply(
        cell,
        b.skills,
        frame.year,
        seed,
        frame.stocks.get(region),
        b.farm,
      );
      return {
        region,
        x: cell.x,
        y: cell.y,
        settled: settled.get(region),
        people: b.people,
        culture: b.culture,
        minority: b.minority,
        share: b.share,
        skills: Array.from(b.skills),
        traits: b.traits?.slice(),
        farm: b.farm && { ...b.farm },
        land: capacity(land),
        water: capacity(water),
        crops: capacity(crops),
      };
    });
  return {
    version: 1,
    seed,
    eastWestPeriodic,
    year: frame.year,
    skillNames: [...SKILLS],
    cultures: frame.cultures.map((c) => ({ ...c, founding: Array.from(c.founding) })),
    origins: frame.origins.map((o) => ({ ...o })),
    communities,
  };
}

export type StoneInheritance = ReturnType<typeof stoneInheritance>;
