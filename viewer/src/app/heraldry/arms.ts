import type {
  Civilization,
  Culture,
  Dynasty,
  EntityId,
  HistoryEvent,
  Settlement,
  SettlementSpecialization,
  SiteCharacter,
} from '../types.ts';
import { figureNames, type FigureName } from './charges.ts';
import { streamFor, type Stream } from './random.ts';
import {
  divisionNames,
  edgeNames,
  patternNames,
  shieldNames,
  takesEdge,
  type BandName,
  type DivisionName,
  type EdgeName,
  type PatternName,
  type ShieldName,
} from './shapes.ts';

/**
 * Which rules drew the arms. Changing a rule, a list or its order changes shields that readers have
 * already seen, so raise this with any such change and say so in `docs/dev/decision-log.md`.
 */
export const ARMS_RULES = 1;

const metals = ['argent', 'or'] as const;
const colours = ['azure', 'gules', 'sable', 'vert', 'purpure'] as const;
export const tinctures = [...metals, ...colours] as const;
export type Tincture = (typeof tinctures)[number];

export const isMetal = (tincture: Tincture): boolean => (metals as readonly string[]).includes(tincture);
const facing = (tincture: Tincture): readonly Tincture[] => isMetal(tincture) ? colours : metals;

export type Field =
  | { kind: 'plain'; of: readonly [Tincture] }
  | { kind: 'divided'; by: DivisionName; edge?: EdgeName; of: readonly [Tincture, Tincture] }
  | { kind: 'patterned'; by: PatternName; of: readonly [Tincture, Tincture] };

/** One figure, repeated. `counterchanged` takes on each part of the field the colour of the other. */
export interface Bearing {
  figure: FigureName;
  count: 1 | 2 | 3 | 4;
  tincture: Tincture | 'counterchanged';
}

export interface Band {
  name: BandName;
  edge?: EdgeName;
  tincture: Tincture;
  /** What lies on the band itself. */
  bearing?: Bearing;
}

/**
 * A coat of arms, as plain data. The drawing and the words are both made from this and from nothing
 * else, so arms written by an author in this form can take the place of the computed ones.
 */
export interface Arms {
  rules: number;
  shield: ShieldName;
  field: Field;
  bands: readonly Band[];
  /** What lies on the field. */
  bearing?: Bearing;
  /** Stands over the shield of a capital. */
  crowned?: true;
}

/** The part of a world the arms are read from. */
export interface HeraldicWorld {
  export: {
    meta: { seed: number };
    cultures: readonly Pick<Culture, 'id'>[];
    civilizations: readonly Pick<Civilization, 'id' | 'cultureId'>[];
    dynasties: readonly Pick<Dynasty, 'id' | 'cultureId'>[];
    settlements: readonly Pick<Settlement,
      'id' | 'civilizationId' | 'foundedBy' | 'specialization' | 'site' | 'isCapital' | 'isFortified'>[];
    events: readonly Pick<HistoryEvent, 'kind' | 'object' | 'location'>[];
  };
}

/** What a town is known for, or failing that what its ground was chosen for. */
const tradeFigures: Record<Exclude<SettlementSpecialization, 'None'>, FigureName> = {
  Farming: 'wheat',
  Pastoral: 'ram',
  Fishing: 'fish',
  Mining: 'picks',
  Trade: 'scales',
  Crafts: 'hammer',
  Shrine: 'flame',
  Military: 'sword',
};
const siteFigures: Partial<Record<Exclude<SiteCharacter, 'Plain'>, FigureName>> = {
  Riverside: 'wave',
  Confluence: 'twoWaves',
  Estuary: 'waveStar',
  Harbour: 'anchor',
  Coastal: 'anchor',
  Pass: 'mountain',
  Mine: 'picks',
};

/** Figures that would say something about a town are kept for towns. */
const speaking = new Set<FigureName>([...Object.values(tradeFigures), ...Object.values(siteFigures)]);
const emblems: readonly FigureName[] = ['tree', 'key', 'crown', 'horn', 'wolf', 'bird', 'ship', 'tower'];
const shapesOnly = figureNames.filter((name) => !speaking.has(name) && !emblems.includes(name));

const figureOf = (stream: Stream): FigureName => stream.pick(stream.chance(55) ? emblems : shapesOnly);
const edgeOf = (stream: Stream, name: BandName | DivisionName, times: number): { edge?: EdgeName } =>
  takesEdge(name) && stream.chance(times) ? { edge: stream.pick(edgeNames) } : {};
const other = <T>(stream: Stream, items: readonly T[], not: T): T =>
  stream.pick(items.filter((item) => item !== not));

function twoTinctures(stream: Stream): [Tincture, Tincture] {
  const pair: [Tincture, Tincture] = [stream.pick(metals), stream.pick(colours)];
  return stream.chance(50) ? pair : [pair[1], pair[0]];
}

type Design = Pick<Arms, 'field' | 'bands' | 'bearing'>;

/** Divisions broad enough for one figure to stay legible when its colours change over it. */
const halved: readonly DivisionName[] = ['perPale', 'perPale', 'perFess', 'perFess', 'perBend', 'perBendSinister', 'perCross'];

/** One large figure, and at most one plain band beside it: a flag's worth of drawing. */
function realmDesign(stream: Stream): Design {
  const figure = figureOf(stream);
  const [first, second] = twoTinctures(stream);
  if (stream.chance(35)) {
    const by = stream.pick(halved);
    return {
      field: { kind: 'divided', by, ...edgeOf(stream, by, 20), of: [first, second] },
      bands: [],
      bearing: { figure, count: 1, tincture: 'counterchanged' },
    };
  }

  const design: Design = {
    field: { kind: 'plain', of: [first] },
    bands: [],
    bearing: { figure, count: 1, tincture: second },
  };
  if (stream.chance(50)) return design;
  const name = stream.pick(['chief', 'base'] as const);
  return { ...design, bands: [{ name, ...edgeOf(stream, name, 50), tincture: stream.pick(facing(first)) }] };
}

/** Bands with figures on or around them, or a pattern: never the single figure of a realm. */
function houseDesign(stream: Stream): Design {
  const figure = figureOf(stream);
  const [first, second] = twoTinctures(stream);
  const plain: Field = { kind: 'plain', of: [first] };

  if (stream.chance(20)) {
    return { field: plain, bands: [], bearing: { figure, count: 3, tincture: second } };
  }

  if (stream.chance(35)) {
    const over = stream.pick(colours);
    const composed: Field = stream.chance(75)
      ? { kind: 'patterned', ...patternOf(stream) }
      : { kind: 'divided', by: stream.pick(divisionNames.filter((name) => !halved.includes(name))), of: [first, second] };
    const name = stream.pick(['chief', 'fess', 'pale'] as const);
    const tincture = composed.of.includes(over) ? other(stream, colours, over) : over;
    return {
      field: composed,
      bands: [{
        name, ...edgeOf(stream, name, 25), tincture,
        bearing: { figure, count: stream.chance(60) ? 3 : 1, tincture: stream.pick(metals) },
      }],
    };
  }

  const name = stream.pick([
    'fess', 'fess', 'chevron', 'chevron', 'bend', 'bendSinister', 'pale', 'cross', 'saltire', 'pall', 'pile',
  ] as const);
  const charged = name === 'pile' ||
    (name === 'fess' || name === 'bend' || name === 'pale') && stream.chance(45);
  const line = { name, ...edgeOf(stream, name, 40), tincture: second };
  if (charged) {
    const count = name === 'pile' ? 1 : 3;
    return { field: plain, bands: [{ ...line, bearing: { figure, count, tincture: stream.pick(facing(second)) } }] };
  }
  return {
    field: plain,
    bands: [line],
    bearing: { figure, count: around[name], tincture: stream.pick(facing(first)) },
  };
}

const around = {
  fess: 3, chevron: 3, pall: 3, bend: 2, bendSinister: 2, pale: 2, cross: 4, saltire: 4, pile: 2,
} as const;

function patternOf(stream: Stream): { by: PatternName; of: [Tincture, Tincture] } {
  const by = stream.pick(patternNames);
  // Two furs have one pair of colours each. A pair of another kind has another name.
  if (by === 'ermine') return { by, of: ['argent', 'sable'] };
  if (by === 'vair') return { by, of: ['argent', 'azure'] };
  return { by, of: twoTinctures(stream) };
}

/** The colour a realm is known by, and the one its towns carry. Metals are too few to tell realms apart. */
export function mainTincture(arms: Arms): Tincture {
  const seen = [
    ...arms.field.of,
    ...(arms.bearing && arms.bearing.tincture !== 'counterchanged' ? [arms.bearing.tincture] : []),
    ...arms.bands.map((band) => band.tincture),
  ];
  return seen.find((tincture) => !isMetal(tincture)) ?? seen[0];
}

/** What a reader tells two realms apart by: the field and the figure on it. */
export const armsKey = (arms: Design): string =>
  JSON.stringify([arms.field, arms.bearing?.figure, arms.bearing?.tincture]);

/** The old arms in other colours, each metal kept a metal and each colour a colour, with one mark more. */
function variantOf(parent: Arms, stream: Stream): Design {
  const shiftMetal = stream.chance(50);
  const turn = 1 + stream.below(colours.length - 1);
  const recolour = (tincture: Tincture): Tincture => isMetal(tincture)
    ? metals[(metals.indexOf(tincture as never) + (shiftMetal ? 1 : 0)) % metals.length]
    : colours[(colours.indexOf(tincture as never) + turn) % colours.length];
  const repaint = (bearing: Bearing): Bearing => bearing.tincture === 'counterchanged'
    ? bearing
    : { ...bearing, tincture: recolour(bearing.tincture) };

  const field = { ...parent.field, of: parent.field.of.map(recolour) } as unknown as Field;
  const kept = parent.bands.map((band) => ({
    ...band,
    tincture: recolour(band.tincture),
    ...(band.bearing ? { bearing: repaint(band.bearing) } : {}),
  }));

  // A second revolt within the first takes the other mark, so the line of descent stays readable.
  const marked = kept.some((band) => band.name === 'bordure');
  const under = marked ? kept.find((band) => band.name === 'chief')?.tincture ?? field.of[0] : field.of[0];
  const mark: Band = marked
    ? { name: 'label', tincture: other(stream, facing(under), field.of[1]!) }
    : { name: 'bordure', tincture: other(stream, facing(under), field.of[1]!) };
  return {
    field,
    bands: [...kept.filter((band) => band.name !== 'label'), mark],
    ...(parent.bearing ? { bearing: repaint(parent.bearing) } : {}),
  };
}

const known = new WeakMap<object, ReadonlyMap<EntityId, Arms>>();

/** The arms of an entity, or none for a kind that bears no arms. */
export function armsOf(world: HeraldicWorld, id: EntityId | undefined): Arms | undefined {
  if (!id) return undefined;
  // The civilizations stay the same list whatever the language of the page, and the world does not.
  const at = world.export.civilizations;
  let all = known.get(at);
  if (!all) {
    all = armsOfWorld(world);
    known.set(at, all);
  }
  return all.get(id);
}

/**
 * Every shield of a world at once, realms before the towns that carry their colour.
 *
 * Entities are taken in the order the file lists them, which is the order they came to be. Each
 * realm avoids only those before it, so one more realm at the end changes nobody else's arms.
 */
export function armsOfWorld({ export: data }: HeraldicWorld): ReadonlyMap<EntityId, Arms> {
  const arms = new Map<EntityId, Arms>();
  const seed = data.meta.seed;

  const outlines = new Map<EntityId, ShieldName>();
  const free = new Set(shieldNames);
  for (const culture of data.cultures) {
    if (free.size === 0) shieldNames.forEach((name) => free.add(name));
    const outline = streamFor(seed, `${culture.id}/shield`).pick([...free]);
    free.delete(outline);
    outlines.set(culture.id, outline);
  }
  const outlineOf = (culture: EntityId | undefined): ShieldName => outlines.get(culture ?? '') ?? 'heater';

  // The new realm is where the revolt took place, and the old one what it left.
  const cameFrom = new Map<EntityId, EntityId>();
  for (const event of data.events) {
    if (event.kind === 'RevoltSeceded' && event.object && event.location) cameFrom.set(event.location, event.object);
  }

  const taken = new Set<string>();
  const figuresTaken = new Set<FigureName>();
  const coloursTaken = new Map<Tincture, number>();
  const cultureOf = new Map<EntityId, EntityId>();

  for (const realm of data.civilizations) {
    cultureOf.set(realm.id, realm.cultureId);
    const stream = streamFor(seed, realm.id);
    const parent = arms.get(cameFrom.get(realm.id) ?? '');

    let best: Arms | undefined;
    let least = Infinity;
    for (let attempt = 0; attempt < 48 && least > 0; attempt++) {
      const design = parent && attempt < 40 ? variantOf(parent, stream) : realmDesign(stream);
      const candidate: Arms = { rules: ARMS_RULES, shield: outlineOf(realm.cultureId), ...design };
      if (taken.has(armsKey(candidate))) continue;
      const likeness = (coloursTaken.get(mainTincture(candidate)) ?? 0) * 2 +
        (!parent && figuresTaken.has(candidate.bearing!.figure) ? 3 : 0);
      if (likeness < least) [best, least] = [candidate, likeness];
      if (parent) break;
    }

    // Forty-eight draws among thousands have never all been taken, and a shield is owed regardless.
    const chosen = best ?? { rules: ARMS_RULES, shield: outlineOf(realm.cultureId), ...realmDesign(stream) };
    taken.add(armsKey(chosen));
    figuresTaken.add(chosen.bearing!.figure);
    const main = mainTincture(chosen);
    coloursTaken.set(main, (coloursTaken.get(main) ?? 0) + 1);
    arms.set(realm.id, chosen);
  }

  const housesTaken = new Set<string>();
  for (const house of data.dynasties) {
    const stream = streamFor(seed, house.id);
    let design = houseDesign(stream);
    for (let attempt = 0; attempt < 24 && housesTaken.has(JSON.stringify(design)); attempt++) {
      design = houseDesign(stream);
    }
    housesTaken.add(JSON.stringify(design));
    arms.set(house.id, { rules: ARMS_RULES, shield: outlineOf(house.cultureId), ...design });
  }

  for (const town of data.settlements) {
    // A file without its founder still says who holds the town now.
    const founder = town.foundedBy && arms.has(town.foundedBy) ? town.foundedBy : town.civilizationId;
    const patron = arms.get(founder);
    const chief = patron ? mainTincture(patron) : 'azure';
    const stream = streamFor(seed, town.id);
    const ground = stream.pick(facing(chief));

    const figure = town.specialization !== 'None'
      ? tradeFigures[town.specialization]
      : town.site !== 'Plain' && siteFigures[town.site]
        ? siteFigures[town.site]
        : town.isFortified ? 'tower' : stream.pick(shapesOnly);
    const count = stream.pick([1, 1, 2, 3] as const);

    arms.set(town.id, {
      rules: ARMS_RULES,
      shield: outlineOf(cultureOf.get(founder)),
      field: { kind: 'plain', of: [ground] },
      bands: [{ name: 'chief', ...edgeOf(stream, 'chief', 50), tincture: chief }],
      bearing: { figure: figure ?? 'tower', count, tincture: stream.pick(facing(ground)) },
      ...(town.isCapital ? { crowned: true as const } : {}),
    });
  }

  return arms;
}
