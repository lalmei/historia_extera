import {
  century, COLUMNS, emergence, found, habitats, MILLENNIA, ROWS, type Frame, type Habitat,
} from './stoneAgeModel.ts';
import { SKILLS } from './stoneSkills.ts';
import {
  beginFarming, farmingCentury, FARMING_CENTURIES, lifeOf, villages, type Life, type Practice,
} from './farmingModel.ts';
import type { PlanetTerrain } from './terrain.ts';

/** The part of the planet a history is played on, in fractions of its width and height. */
export interface Window {
  west: number;
  north: number;
  width: number;
  height: number;
  /** Turned half round, as the maps cut from the southern hemisphere are. */
  turned: boolean;
}

export interface OriginCulture {
  id: number;
  parent: number | null;
  /** Years before the history begins. */
  before: number;
  x: number;
  z: number;
  /** What it did better than those it came from. */
  skill: string;
}
export interface OriginPlace {
  x: number;
  z: number;
  people: number;
  villages: number;
  life: Life;
  culture: number;
  /** Years before the history begins since when people have lived here without a break. */
  since: number;
}
/** What the first eras hand over to the history: who lives where when it begins, and whom they come from. */
export interface Origins {
  format: 1;
  seed: number;
  planet: string;
  eras: { id: 'firstPeople' | 'farming'; from: number; to: number }[];
  /** Size of one place, in fractions of the map. */
  cell: { x: number; z: number };
  cultures: OriginCulture[];
  places: OriginPlace[];
  hearths: { practice: Practice; before: number; culture: number; x: number; z: number }[];
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export function inWindow(at: Window, cell: { x: number; y: number }): { x: number; z: number } | null {
  const x = ((((cell.x - at.west) % 1) + 1) % 1) / at.width;
  const z = (cell.y - at.north) / at.height;
  if (x >= 1 || z < 0 || z >= 1) return null;
  return at.turned ? { x: round(1 - x), z: round(1 - z) } : { x: round(x), z: round(z) };
}

function occupy(since: Map<number, number>, frame: Frame) {
  for (const region of [...since.keys()]) if (!frame.bands.has(region)) since.delete(region);
  for (const region of frame.bands.keys()) if (!since.has(region)) since.set(region, frame.year);
}

/** Runs the first two eras. The first people appear inside the window. */
export function findOrigins(
  terrain: PlanetTerrain,
  window: Window,
  seed: number,
  planet: string,
  stoneCenturies = MILLENNIA * 10,
): Origins {
  if (!terrain.farming || !terrain.food) throw new Error('this planet was saved without its yields');
  const cells: Habitat[] = habitats(terrain, true);
  const here = (cell: Habitat) => inWindow(window, cell) !== null;
  const cradle = emergence(cells, seed, here);
  if (cradle.origin < 0) throw new Error('nobody could live in this part of the planet');

  const since = new Map<number, number>();
  const stone = found(cradle);
  occupy(since, stone);
  for (let i = 0; i < stoneCenturies; i++) {
    stone.events = [];
    century(cells, stone, seed, { agriculture: false });
    occupy(since, stone);
  }
  const age = beginFarming(stone);
  for (let i = 0; i < FARMING_CENTURIES; i++) {
    age.frame.events = [];
    farmingCentury(cells, age, seed);
    occupy(since, age.frame);
  }

  const { frame, began } = age;
  const before = (year: number) => frame.year - year;
  const places: OriginPlace[] = [];
  const kept = new Set<number>();
  const keep = (id: number) => {
    for (let at: number | null = id; at !== null && !kept.has(at); at = frame.cultures[at].parent) kept.add(at);
  };
  for (const [region, band] of [...frame.bands].sort((a, b) => a[0] - b[0])) {
    const at = inWindow(window, cells[region]);
    if (!at) continue;
    keep(band.culture);
    places.push({
      ...at,
      people: band.people,
      villages: villages(cells, age, region),
      life: lifeOf(cells, age, region, seed),
      culture: band.culture,
      since: before(since.get(region)!),
    });
  }
  const hearths = [];
  for (const hearth of age.hearths) {
    const at = inWindow(window, cells[hearth.region]);
    if (!at) continue;
    keep(hearth.culture);
    hearths.push({ practice: hearth.practice, before: before(hearth.year), culture: hearth.culture, ...at });
  }
  // An ancestor may have lived outside the map; it is then placed at its nearest edge.
  const edge = (value: number) => Math.max(0, Math.min(1, value));
  const cultures = [...kept].sort((a, b) => a - b).map((id) => {
    const { parent, year, region, specialty } = frame.cultures[id];
    const cell = cells[region];
    const across = ((((cell.x - window.west) % 1) + 1) % 1) / window.width;
    const loose = {
      x: edge(across > (1 + 1 / window.width) / 2 ? 0 : across),
      z: edge((cell.y - window.north) / window.height),
    };
    const at = inWindow(window, cell)
      ?? (window.turned ? { x: round(1 - loose.x), z: round(1 - loose.z) } : { x: round(loose.x), z: round(loose.z) });
    return { id, parent, before: before(year), ...at, skill: SKILLS[specialty] };
  });
  return {
    format: 1,
    seed,
    planet,
    eras: [
      { id: 'firstPeople', from: before(0), to: before(began) },
      { id: 'farming', from: before(began), to: 0 },
    ],
    cell: { x: round(1 / COLUMNS / window.width), z: round(1 / ROWS / window.height) },
    cultures,
    places,
    hearths,
  };
}

