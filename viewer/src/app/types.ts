import type { ExportFeatures } from './features/index.ts';
/**
 * Mirrors HistoryEngine.Serialization.WorldExport.
 *
 * Hand-written rather than generated, for now. Generating these from the C# model is a small
 * job worth doing once the schema stops moving.
 *
 * These types describe the export the engine writes *now*. A field an older schema does not
 * carry is declared optional here, which is what makes the compiler ask the views what to do
 * about a world recorded before it existed; `compat.ts` owns the range of versions the viewer
 * will open and fills in the containers an older file is missing.
 */

/** The schema the current engine writes. `compat.ts` has the oldest one the viewer reads. */
export const SCHEMA_VERSION = 95;

/**
 * Whether an event carries the history or merely records a life.
 *
 * Better than three quarters of a run's events are ordinary births, deaths, marriages
 * and consort appointments, which is why this exists: the wars and schisms were never
 * missing from the chronicle, they were outnumbered four to one.
 */
export type Significance = 'Notable' | 'Routine';

/** `"civ:3"`, `"fig:1204"` — readable, greppable, and directly usable as a route. */
export type EntityId = string;

export type EntityKind =
  | 'cul'
  | 'civ'
  | 'set'
  | 'fig'
  | 'dyn'
  | 'war'
  | 'bat'
  | 'reg'
  | 'art'
  | 'rel'
  | 'rte'
  | 'hol'
  | 'lib';

export interface WorldExport {
  features?: ExportFeatures;
  prehistory?: {
    census: import('./evolution/stoneInheritance.ts').StoneInheritance;
    cultures: { lineage: number; id: EntityId }[];
    settlements: { region: number; id: EntityId; tier: SettlementTier }[];
  };
  schemaVersion: number;
  meta: ExportMeta;
  world: ExportWorld;
  regions: Region[];
  cultures: Culture[];
  civilizations: Civilization[];
  dynasties: Dynasty[];
  settlements: Settlement[];
  tradeRoutes: TradeRoute[];
  figures: Figure[];
  wars: War[];
  battles: Battle[];
  religions: Religion[];
  holySites: HolySite[];
  /** Libraries and universities. Empty in exports before schema 73. */
  houses: HouseOfLetters[];
  artifacts: Artifact[];
  events: HistoryEvent[];
  /** Dated changes in what each realm held. Absent before schema 53. */
  claimTransitions?: ClaimTransition[];
  claimStandings?: ClaimStandingChange[];
  series: Series[];
  narration: Record<string, string>;
  /** What an author wrote or asked for. Absent from a world made without a pack. */
  authored?: Authored;
}

/**
 * What a world owes to the pack it was made from.
 *
 * Anything in neither list was made up by the engine. That is worth saying to a reader: it is raw
 * material for the author, never part of the history they wrote.
 */
export interface Authored {
  name?: string;
  peoples: AuthoredPeople[];
  schedule: Instruction[];
  /** Entities the author named. */
  canon: EntityId[];
  /** Events that are a written fact, by event id. */
  canonEvents: number[];
  /** Entities that exist because the author asked for them. */
  scheduled: EntityId[];
  /** Events that are an instruction carried out, by event id. */
  scheduledEvents: number[];
  /** Only when the pack says what was there before. */
  origins?: Origins;
  /** The day the author ends the world, in its last year (schema 76). */
  ending?: { name: string; text: string; year: number };
  /** The author's words for the trades they renamed or added (schema 77). */
  tradeNames?: TradeNames;
}

/** By trade id. Either language may be missing. */
export type TradeNames = Readonly<Record<string, { en?: string; fr?: string }>>;

export interface AuthoredPeople {
  /** Its id in the pack. */
  id: string;
  name: string;
  civilizationId?: EntityId;
  cultureId?: EntityId;
  /** The author marked its text as not final. */
  provisional: boolean;
  eras: AuthoredEra[];
  facts: AuthoredFact[];
}

/** Its last year belongs to the next era. Years may fall before the first of the run. */
export interface AuthoredEra {
  id: string;
  title: string;
  fromYear: number;
  toYear: number;
  /** `Minor` when the engine was to add small things only. */
  invent: 'Free' | 'Minor';
}

export interface AuthoredFact {
  id: string;
  kind: string;
  /** Absent when the fact holds for the whole run. */
  fromYear?: number;
  toYear?: number;
  name?: string;
  text?: string;
  /** What a `Never` rules out. */
  what: string[];
  with?: string;
  verdict: 'Kept' | 'Shown' | 'OutsideTheRun' | 'Contradicted';
  /** The person, town or war the fact is about. */
  about?: EntityId;
  /** Taken over from an earlier world, rather than written in the history. */
  adopted: boolean;
}

export interface Instruction {
  id: string;
  do: string;
  people: string;
  with?: string;
  fromYear: number;
  toYear: number;
  level?: number;
  text?: string;
  done: boolean;
  outcome: string;
  warId?: EntityId;
  over?: CasusBelli;
  /** The new temper, only as far as the author gave it. */
  values?: Partial<Record<Temper, number>>;
  /** The author's own reminder. */
  note?: string;
  /** Taken over from an earlier world, so kept in a file of its own. */
  adopted?: boolean;
}

export type Temper = 'aggression' | 'expansionism' | 'piety' | 'tradition' | 'mercantile' | 'learning';

export type WayOfLife = 'Gathering' | 'Herding' | 'Farming';

export interface AncientCulture {
  id: number;
  parent?: number;
  before: number;
  x: number;
  z: number;
  skill: string;
}

/**
 * The eras before the first year, from a pack that has some. `before` and `since` count years back
 * from the first year of the run; `x` and `z` go from 0 to 1 across the map.
 */
export interface Origins {
  eras: { id: string; from: number; to: number }[];
  cellX: number;
  cellZ: number;
  cultures: AncientCulture[];
  places: {
    x: number;
    z: number;
    people: number;
    villages: number;
    life: WayOfLife;
    culture: number;
    since: number;
  }[];
  hearths: { practice: 'crops' | 'herds'; before: number; culture: number; x: number; z: number }[];
  /** The written peoples in the pack's order, then the small realms. */
  descents: {
    people?: string;
    civilizationId: EntityId;
    /** Its homeland was empty: its ancestors came from the nearest people. */
    came: boolean;
    life: WayOfLife;
    since: number;
    /** Culture ids, latest first. */
    line: number[];
  }[];
  /** Two descents, by index, and how long ago they parted. Absent: no common ancestor. */
  kin: { one: number; other: number; before?: number }[];
  absorbed: { culture: number; realm: EntityId; year: number; life: WayOfLife; since: number }[];
  /** Year by year, in a world made with early centuries. */
  groups?: EarlyGroup[];
  meetings?: EarlyMeeting[];
  /** Only in a world made with `first-peoples`, and only when some were formed. */
  tribes?: EarlyTribe[];
  /** Only in a world made with `contact`. */
  ties?: EarlyTie[];
  /** Only in a world made with `raids`, as are the answers. */
  raids?: EarlyRaid[];
  answers?: EarlyAnswer[];
}

/** People who lived together on land no realm held. Places are in fractions of the map. */
export interface EarlyGroup {
  id: number;
  parent?: number;
  culture: number;
  life: WayOfLife;
  fromYear: number;
  /** The first year without it. */
  toYear?: number;
  end?: 'Joined' | 'Merged' | 'Died' | 'Split' | 'Left' | 'Settled';
  realm?: EntityId;
  /** The group that took it in. This and the next three only in a world made with `first-peoples`. */
  into?: number;
  /** Why it merged, died out or left. */
  cause?: 'Hunger' | 'HardYear' | 'Quarrel' | 'Alone' | 'Realm' | 'Ending';
  temper?: 'Open' | 'Cautious' | 'Apart';
  /** Oldest first. */
  lessons?: { year: number; skill: 'Herds' | 'Crops' | 'Remedies'; lost: boolean; group?: number; town?: EntityId }[];
  /** Those who fled a town and came to live with it. In its first year: those it was made of. */
  guests?: { year: number; town: EntityId; people: number }[];
  /** The town it moved into. */
  home?: EntityId;
  /** Each lasts until the next. */
  stays: { year: number; x: number; z: number; people: number }[];
}

/** A tribe went against a town. Without `took` it was driven off. */
export interface EarlyRaid {
  year: number;
  tribe: number;
  town: EntityId;
  realm: EntityId;
  took?: string;
  townLost: number;
  tribeLost: number;
  walled: boolean;
  garrison: boolean;
  /** Its people left the town for good. */
  givenUp: boolean;
}

/** What a realm did about a tribe that raids it. */
export interface EarlyAnswer {
  year: number;
  tribe: number;
  realm: EntityId;
  town: EntityId;
  reply: 'Walls' | 'Hunt' | 'Tribute' | 'Peace';
  /** The first year a tribute or a peace no longer held. */
  until?: number;
  tribeLost: number;
}

/** A group that traded with a town, and how many people married either way. */
export interface EarlyTie {
  group: number;
  town: EntityId;
  fromYear: number;
  /** The first year without it. */
  toYear?: number;
  intoTown: number;
  intoGroup: number;
}

/** Groups that joined under a name and a chief when a realm drew near. */
export interface EarlyTribe {
  id: number;
  name: string;
  culture: number;
  realm: EntityId;
  fromYear: number;
  /** The first year without it. */
  toYear?: number;
  end?: 'Joined' | 'Parted' | 'Died' | 'Left';
  chiefs: { name: string; fromYear: number; toYear?: number }[];
  members: { group: number; fromYear: number; toYear?: number }[];
}

export type MeetingKind = 'Ford' | 'Shore' | 'Passage' | 'Border' | 'Spring';
export type MonumentKind = 'StandingStones' | 'PaintedCave' | 'Mound' | 'CarvedRock';

/** Where groups came together, in one season of the year. */
export interface EarlyMeeting {
  id: number;
  kind: MeetingKind;
  x: number;
  z: number;
  fromYear: number;
  toYear?: number;
  season: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  groups: number[];
  /** The year can be before the history begins. */
  monument?: { kind: MonumentKind; year: number };
}

/** How a measure should be read: a headcount, or a dial in [0, 1]. */
export type MeasureUnit = 'Count' | 'Fraction';

/**
 * One measure of one entity, sampled once a year.
 *
 * The entity records elsewhere in this file report where the run ended — a realm's population,
 * its weariness, the values it was last governed by. None of them can say whether it got there
 * by growing steadily or by being halved twice and clawing its way back, which is usually the
 * interesting half. These carry the shape.
 *
 * Self-describing on purpose: `group` says which measures belong on one set of charts and
 * `unit` says what the axis means, so the viewer can plot a measure it has never heard of.
 */
export interface Series {
  entity: EntityId;
  metric: string;
  /** Measures sharing a group are drawn together. Empty means it stands alone. */
  group: string;
  unit: MeasureUnit;
  /** The year `values` begins — not necessarily the year the world does. */
  fromYear: number;
  values: number[];
}

export interface ExportMeta {
  /** Schema 62: rerun eligibility, independent of filenames. */
  generation?: {
    version: number;
    initialCivilizations: number;
    /** Present when journeys and marches followed the ground. */
    realWays?: boolean;
    /** Present when the engine followed the people outside the realms year by year. */
    earlyCenturies?: boolean;
    /** The optional features this world has, by the names `--with` takes (schema 78). */
    features?: string[];
    /** How hard bad seasons are, when it is not the usual 100 (schema 89). */
    seasonHarshness?: number;
    /** How fast villages grow by births alone, in thousandths a year, when it is not the usual 20 (schema 91). */
    naturalGrowth?: number;
    terrainSource: string;
    unsupportedReason?: string;
  };
  seed: number;
  configHash: string;
  systemOrderHash: string;
  systemOrder: string[];
  engineVersion: string;
  narrationSyntaxVersion: number;
  startYear: number;
  endYear: number;
  yearsSimulated: number;
  eventCount: number;
  terrainSampling: {
    simulationSamples: number;
    rasterSamples: number;
    estimatedGameSecondsSimulation: number;
    estimatedGameSecondsRaster: number;
  };
}

export type WorldKind = 'Planet' | 'Moon';

export const WORLD_KIND_LABELS: Record<WorldKind, string> = {
  Planet: 'Planet',
  Moon: 'Moon',
};

export type StarSpectralClass = 'M' | 'K' | 'G' | 'F';

export const STAR_CLASS_LABELS: Record<StarSpectralClass, string> = {
  M: 'M-type (red dwarf)',
  K: 'K-type (orange dwarf)',
  G: 'G-type (Sun-like)',
  F: 'F-type (yellow-white)',
};

export type CompanionRole =
  | 'InnerRocky'
  | 'ShepherdGiant'
  | 'OuterIceGiant'
  | 'OuterGasGiant'
  | 'HostGiant';

export const COMPANION_ROLE_LABELS: Record<CompanionRole, string> = {
  InnerRocky: 'Inner rocky',
  ShepherdGiant: 'Shepherd giant',
  OuterIceGiant: 'Outer ice giant',
  OuterGasGiant: 'Outer gas giant',
  HostGiant: 'Host giant',
};

export type RingComposition = 'Ice' | 'RockAndDust' | 'Soot';

/** A colour in linear 0-1 channels, as the engine rolls it. */
export interface ExportTint {
  r: number;
  g: number;
  b: number;
}

export interface ExportPlanetRing {
  innerRadiusPlanetRadii: number;
  outerRadiusPlanetRadii: number;
  opticalDepth: number;
  /** Widest gap, swept clear by a resonance. Zero when the ring has no division worth drawing. */
  divisionRadiusPlanetRadii: number;
  composition: RingComposition;
  compositionLabel: string;
  tint: ExportTint;
}

export interface ExportPlanetStorm {
  name: string;
  latitudeDeg: number;
  longitudeSpanDeg: number;
  latitudeSpanDeg: number;
  ageYears: number;
  tint: ExportTint;
}

/** How a giant reads from a distance: tilt, banding, storm, and the ring in its equatorial plane. */
export interface ExportGiantAppearance {
  obliquityDeg: number;
  retrograde: boolean;
  rotationPeriodHours: number;
  ascendingNodeDeg: number;
  bandCount: number;
  bandLight: ExportTint;
  bandDark: ExportTint;
  storm?: ExportPlanetStorm;
  ring?: ExportPlanetRing;
  /** 0 edge-on, 1 fully open, averaged over an orbit. */
  ringOpenness: number;
  /** Magnitudes the ring adds, as a negative number. Zero without a ring. */
  ringBrightnessBoostMagnitudes: number;
}

export interface ExportCompanionPlanet {
  role: CompanionRole;
  roleLabel: string;
  semiMajorAxisAu: number;
  massEarth: number;
  radiusEarth: number;
  orbitalPeriodDays: number;
  appearance?: ExportGiantAppearance;
  moons: ExportSystemMoon[];
}

/** Where the world's spin axis points inside its galaxy. */
export interface ExportCelestialOrientation {
  poleGalacticLongitudeRad: number;
  poleGalacticLatitudeRad: number;
  rightAscensionOriginRollRad: number;
  /**
   * Angle to the nearer galactic pole, 0-90 degrees; Earth's is about 63. It is equally the
   * inclination of the galactic plane to the celestial equator, so it says whether the band of
   * light holds its altitude through the night or is carried across the sky. It is not an angle
   * to a horizon, and the export has no observer or time with which to compute one.
   */
  poleTiltFromGalacticPoleDeg: number;
}

/**
 * What the pole's tilt means for a night, which is the part of it a reader can picture.
 *
 * The tilt is the angle between the world's spin axis and the galaxy's own, so it is equally the
 * angle between the celestial equator and the band of light. Near 0° the two coincide: the sky
 * turns within the band, and the band stays where it is however long anyone watches. Near 90° the
 * axis lies in the band, and a night's turning carries it right across the sky.
 *
 * Deliberately a description and not an angle. An angle to a horizon needs an observer, a
 * geographic latitude and a sidereal time, and the export carries none of the three.
 */
export function bandMotion(poleTiltDeg: number): string {
  if (poleTiltDeg < 25) return 'the band holds its place through the night';
  if (poleTiltDeg < 65) return 'the night swings the band across the sky';
  return 'the night carries the band from pole to pole';
}

export interface ExportComet {
  index: number;
  perihelionAu: number;
  aphelionAu: number;
  eccentricity: number;
  inclinationDeg: number;
  argumentOfPeriapsisRad: number;
  orbitalPeriodDays: number;
  nucleusRadiusKm: number;
  massEarth: number;
}

export interface ExportSystemMoon {
  index: number;
  /** The moon's name, or its numeral when it has none. */
  name: string;
  orbitalDistanceEarthRadii: number;
  massEarth: number;
  radiusEarth: number;
  dayLengthDays: number;
  habitable: boolean;
}

export interface ExportCosmologyCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export type GalaxyMorphology = 'UnbarredSpiral' | 'BarredSpiral' | 'Elliptical';

export interface ExportGalacticLocation {
  galactocentricRadiusKpc: number;
  azimuthRad: number;
  heightPc: number;
  metallicityFeH: number;
  inSpiralArm: boolean;
  localStellarDensityRelativeToSolar: number;
  supernovaRateRelativeToSolar: number;
}

export interface ExportGalaxy {
  morphology: GalaxyMorphology;
  stellarMassSolar: number;
  diskScaleLengthKpc: number;
  thinDiskScaleHeightPc: number;
  bulgeToDiskMass: number;
  solarAnalogMetallicityFeH: number;
  metallicityGradientDexPerKpc: number;
  metallicityScatterDex: number;
  spiralArmCount: number;
  spiralPitchDeg: number;
  innerHabitableRadiusKpc: number;
  outerHabitableRadiusKpc: number;
  sersicIndex: number;
  axisRatio: number;
  metallicityReferenceRadiusKpc: number;
  location: ExportGalacticLocation;
  canHostIronCore: boolean;
  canHostOres: boolean;
}

/** Host-star and habitable-body physics derived from the seed, plus the host galaxy. */
export interface ExportCosmology {
  galaxy: ExportGalaxy;
  starClass: StarSpectralClass;
  starMassSolar: number;
  starRadiusSolar: number;
  luminositySolar: number;
  starLifespanGyr: number;
  habitableZoneInnerAu: number;
  habitableZoneOuterAu: number;
  orbitalDistanceAu: number;
  orbitalPeriodDays: number;
  worldMassEarth: number;
  worldRadiusEarth: number;
  meanDensityEarth: number;
  bulkIronMassFraction: number;
  coreMassFraction: number;
  surfaceGravityG: number;
  escapeVelocityKmS: number;
  bondAlbedo: number;
  greenhouseDeltaC: number;
  equilibriumTempK: number;
  surfaceTempK: number;
  parentGiantMassEarth?: number;
  moonOrbitalDistanceEarthRadii?: number;
  moonDayLengthDays?: number;
  rocheLimitEarthRadii?: number;
  snowLineAu: number;
  companions: ExportCompanionPlanet[];
  moons: ExportSystemMoon[];
  habitableMoonIndex?: number;
  /** Moons of the history world itself, when it is a planet rather than a moon. */
  homeMoons: ExportSystemMoon[];
  orientation: ExportCelestialOrientation;
  comets: ExportComet[];
  /** Every return the chronicle would carry, from the rolled orbits. */
  apparitions: Apparition[];
  isHabitable: boolean;
  checks: ExportCosmologyCheck[];
}

export type FormationStageKind =
  | 'Disk'
  | 'Planetesimals'
  | 'Embryos'
  | 'HostGiant'
  | 'MoonCloud'
  | 'GiantImpact'
  | 'HomeMoons'
  | 'MagmaOcean'
  | 'FirstRain'
  | 'Bombardment'
  | 'Continents'
  | 'Life'
  | 'Oxygen'
  | 'Supercontinent'
  | 'ComplexLife';

/** One stage of how the world formed, dated in millions of years from the birth of its star. */
export interface FormationStage {
  kind: FormationStageKind;
  startMyr: number;
  durationMyr: number;
  /** The body the stage is about, where it is about one. */
  massEarth?: number;
  count?: number;
}

/** What a seed says about its world before anything is simulated. */
export interface WorldBirth {
  name: string;
  kind: WorldKind;
  designation: string;
  parentName?: string;
  formation: FormationStage[];
  /** Where its night sky comes from. */
  galaxy: ExportGalaxy;
  star: BirthStar;
  /** For a moon, the giant it circles. */
  home: Orbit;
  neighbours?: Orbit[];
  /** The world's own moons. */
  moons?: BirthMoon[];
}

export interface BirthStar {
  class: StarSpectralClass;
  radiusSolar: number;
  luminositySolar: number;
}

export interface BirthMoon {
  orbitalDistanceEarthRadii: number;
  massEarth: number;
}

export interface Orbit {
  semiMajorAxisAu: number;
  massEarth: number;
  /** Given for the neighbours. */
  radiusEarth?: number;
}

export interface ExportWorld {
  /** The world's own proper name: the planet, or the moon this history is set on. */
  name: string;
  kind: WorldKind;
  /**
   * How the world is spoken of — "The planet Borion", "The 3rd moon of Endor".
   * Unique to the seed; the seed itself stays on `meta` for reproduction.
   */
  designation: string;
  /** The planet a moon orbits. Absent when the world is itself a planet. */
  parentName?: string;
  /** 1-based index among the parent's moons. Absent for planets. */
  moonIndex?: number;
  /** Star-system physics for this habitable body. */
  cosmology: ExportCosmology;
  minX: number;
  minZ: number;
  width: number;
  height: number;
  regionSize: number;
  terrainStride: number;
  /**
   * Whether the east and west edges are the same meridian.
   *
   * Carried because it cannot be inferred and everything drawn from coordinates is wrong
   * without it: the simulation measures distance the short way round, so two towns either side
   * of the seam are neighbours, and a map that has not been told draws the link between them
   * clean across the world.
   */
  eastWestPeriodic: boolean;
  capabilities: string;
  raster: ExportRaster;
  rivers: ExportRiver[];
  /** Only on a world built on a whole planet, by an engine that exports it. */
  relief?: ExportRelief;
  /** Absent from exports older than the formation account. */
  formation?: FormationStage[];
}

/**
 * One reach of a river, in world coordinates, with normalised drainage for line width.
 *
 * Vectors rather than a raster plane: at the terrain lattice's 256-unit stride a
 * per-cell river flag paints a block that reads as a lake, not a watercourse.
 */
export interface ExportRiver {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  strength: number;
}

/**
 * Raw byte planes, base64-encoded — not an image.
 *
 * The engine deliberately ships unpainted data so the viewer owns the colour ramp
 * and can theme it, which a baked PNG would prevent.
 */
export interface ExportRaster {
  resolution: number;
  minHeight: number;
  maxHeight: number;
  height: string;
  biome: string;
  flags: string;
}

/**
 * A planet's elevation in metres, as steps from the cell to the west: every low byte, then every
 * high byte. Below zero is sea. `lakes` has one bit a cell, lowest first.
 */
export interface ExportRelief {
  width: number;
  height: number;
  elevation: string;
  lakes: string;
}

export const FLAG_RIVER = 1;
export const FLAG_COAST = 2;

export type Biome =
  | 'Ocean'
  | 'Lake'
  | 'Glacier'
  | 'Tundra'
  | 'Taiga'
  | 'TemperateForest'
  | 'Grassland'
  | 'Steppe'
  | 'Desert'
  | 'Savanna'
  | 'TropicalForest'
  | 'Wetland'
  | 'Alpine';

/** Index in this array is the numeric Biome value in the raster's biome plane. */
export const BIOME_ORDER: Biome[] = [
  'Ocean',
  'Lake',
  'Glacier',
  'Tundra',
  'Taiga',
  'TemperateForest',
  'Grassland',
  'Steppe',
  'Desert',
  'Savanna',
  'TropicalForest',
  'Wetland',
  'Alpine',
];

export interface Region {
  id: EntityId;
  name: string;
  minX: number;
  minZ: number;
  width: number;
  height: number;
  biome: Biome;
  fertility: number;
  habitability: number;
  meanHeight: number;
  isLand: boolean;
  hasRiver: boolean;
  isCoastal: boolean;
  owner?: EntityId;
  adjacent: EntityId[];
}

export type GovernmentForm =
  | 'Chiefdom'
  | 'Monarchy'
  | 'Theocracy'
  | 'Oligarchy'
  | 'Republic';

/** How a house decides who inherits. Each is a different walk of the same family tree. */
export type SuccessionLaw =
  | 'Agnatic'
  | 'MalePreference'
  | 'Absolute'
  | 'Seniority'
  | 'Elective'
  | 'Adoptive';

export const SUCCESSION_LABELS: Record<SuccessionLaw, string> = {
  Agnatic: 'Male line only',
  MalePreference: 'Male-preference primogeniture',
  Absolute: 'Primogeniture',
  Seniority: 'Seniority — eldest of the house',
  Elective: 'Election',
  Adoptive: 'Adoption — the heir the ruler chose',
};

export interface Culture {
  id: EntityId;
  name: string;
  government: GovernmentForm;
  rulerTitle: string;
  successionLaw: SuccessionLaw;
  /** Years a ruler serves before standing down, or 0 if the office is held for life. */
  termYears: number;
  aggression: number;
  expansionism: number;
  piety: number;
  tradition: number;
  mercantile: number;
  learning: number;
  lexicon: Lexicon;
}

/** The six dials, as a culture holds them or as a realm is governed by them. */
export interface Values {
  aggression: number;
  expansionism: number;
  piety: number;
  tradition: number;
  mercantile: number;
  learning: number;
}

/**
 * How a recent past sat on a realm or a place at the end of the run.
 *
 * Weariness and grievance are separate on purpose and pull opposite ways: being beaten
 * exhausts, being humiliated angers. Grievance also fades far more slowly.
 */
export interface Fortunes {
  weariness: number;
  calamity: number;
  triumph: number;
  grievance: number;
}

/**
 * What a figure was before the chronicle started following them.
 *
 * Empty for anyone born into the record — a dynast's origin is their house, a consort's the
 * marriage that brought them in, and both are already recorded in more detail. It carries
 * information only for people the engine raised out of the ordinary population, who would
 * otherwise have no life behind them at all: an office filling a seat it could not fill from
 * the court, or a craft levied because something was being made and the town's craftsmen had
 * never been written down. `Guild` is the second of those.
 */
export type FigureOrigin = 'Unrecorded' | 'Soldiery' | 'Clergy' | 'Townsfolk' | 'Guild' | 'Merchant';

export const ORIGIN_LABELS: Record<FigureOrigin, string> = {
  Unrecorded: '',
  Soldiery: 'Risen from the ranks',
  Clergy: 'Risen through the temple',
  Townsfolk: 'Raised from the town',
  Guild: 'Risen through a guild',
  Merchant: 'Risen through a merchant house',
};

export type CareerFamily = 'Arms' | 'Faith' | 'TradeCraft' | 'LettersOffice';

export const CAREER_FAMILY_LABELS: Record<CareerFamily, string> = {
  Arms: 'arms',
  Faith: 'the faith',
  TradeCraft: 'trade and craft',
  LettersOffice: 'letters and office',
};

export interface FigureBackground {
  introducedYear: number;
  originSettlementId: EntityId;
  careerFamily: CareerFamily;
  institutionId?: EntityId;
  sponsorId?: EntityId;
  mentorId?: EntityId;
}

/**
 * How a recorded person spends their life.
 *
 * Empty (`None`) until majority. Raised notables arrive with the career their office
 * implies; children of a recorded household choose from their disposition.
 */
export type Occupation =
  | 'None'
  | 'Soldiery'
  | 'Clergy'
  | 'Guild'
  | 'Merchant'
  | 'Court'
  | 'Official'
  | 'Scribe'
  | 'Miner'
  | 'Fisher'
  | 'Farmer'
  | 'Shepherd';

/**
 * The trade a guildsman practises.
 *
 * Beside the occupation rather than inside it: the offices read the occupation, and a mason
 * and a smith are the same answer to a guild-master's seat. Decided by the place somebody
 * lived in when they came of age, and kept for life — a mason who later sat as governor is
 * still a mason.
 */
export type Craft =
  | 'None'
  | 'Smith'
  | 'Armourer'
  | 'Goldsmith'
  | 'Mason'
  | 'Carpenter'
  | 'Shipwright'
  | 'Sailor'
  | 'Weaver'
  | 'Dyer'
  | 'Tanner'
  | 'Potter'
  | 'CharcoalBurner'
  | 'Glassblower'
  | 'Cooper'
  | 'Wheelwright'
  | 'Miller'
  | 'Baker'
  | 'Brewer'
  | 'Salter'
  | 'Bookbinder'
  | 'Apothecary';

export const CRAFT_LABELS: Record<Craft, string> = {
  None: 'Guild',
  Smith: 'Smith',
  Armourer: 'Armourer',
  Goldsmith: 'Goldsmith',
  Mason: 'Mason',
  Carpenter: 'Carpenter',
  Shipwright: 'Shipwright',
  Sailor: 'Sailor',
  Weaver: 'Weaver',
  Dyer: 'Dyer',
  Tanner: 'Tanner',
  Potter: 'Potter',
  CharcoalBurner: 'Charcoal burner',
  Glassblower: 'Glassblower',
  Cooper: 'Cooper',
  Wheelwright: 'Wheelwright',
  Miller: 'Miller',
  Baker: 'Baker',
  Brewer: 'Brewer',
  Salter: 'Salter',
  Bookbinder: 'Bookbinder',
  Apothecary: 'Apothecary',
};

export const OCCUPATION_LABELS: Record<Occupation, string> = {
  None: 'Not yet of age',
  Soldiery: 'Soldiery',
  Clergy: 'Clergy',
  Guild: 'Guild',
  Merchant: 'Merchant',
  Court: 'Court',
  Official: 'In office',
  Scribe: 'Scribe',
  Miner: 'Miner',
  Fisher: 'Fisher',
  Farmer: 'Farmer',
  Shepherd: 'Shepherd',
};

/**
 * One person's own inclinations, on the same dials their culture has.
 *
 * Present on every figure, not only those who governed — the brother who would have been a
 * very different king is exactly what a reader of a family tree wants to be able to see.
 */
export interface Disposition {
  aggression: number;
  expansionism: number;
  piety: number;
  tradition: number;
  mercantile: number;
  learning: number;
  /** How much this person insists on deciding things themselves. */
  centralism: number;
  /**
   * Follower at zero, rebel at one. How far they let their culture govern their
   * choices — occupation, and the decisions they make once in office.
   *
   * Added after v21, so a figure in an older export has a disposition without one.
   */
  independence?: number;
}

/**
 * A culture's naming language, as described by the engine.
 *
 * The engine ships the corpus blend, sound shifts, and a few example names rather than
 * the trained Markov tables — what answers "why do this culture's names look like
 * that" is the recipe, not the weights.
 */
export interface Lexicon {
  sources: { family: string; weight: number }[];
  soundShifts: string[];
  sampleNames: string[];
  samplePlaces: string[];
}

export interface Civilization {
  id: EntityId;
  name: string;
  cultureId: EntityId;
  foundedYear: number;
  endedYear?: number;
  capitalId?: EntityId;
  currentRulerId?: EntityId;
  rulingDynastyId?: EntityId;
  /** Set only while a minor holds the throne. */
  regentId?: EntityId;
  /** The realm's faith: whatever its seat of government follows. */
  stateReligionId?: EntityId;
  rulerSinceYear: number;
  population: number;
  peakPopulation: number;
  /** What the realm had lately been through, as of the last simulated year. */
  fortunes: Fortunes;
  /**
   * The dials it was actually governed by in that year: its culture moved toward whoever
   * governed, then shifted by its recent past. Compare against its culture's own values —
   * the gap is the reign.
   */
  effectiveValues: Values;
  rulerIds: EntityId[];
  settlementIds: EntityId[];
  territoryRegionIds: EntityId[];
  relations: Relation[];
  allies: Alliance[];
}

/**
 * One realm's standing opinion of another, in [-1, 1].
 *
 * Directed: this is what *this* realm thinks, and the other side's entry usually differs.
 * A peace costs the beaten realm far more goodwill than the realm that beat it, and that
 * difference is what sends a loser back for its province a generation later.
 */
export interface Relation {
  civilizationId: EntityId;
  opinion: number;
  /** Set while a peace treaty still forbids war between the two. */
  truceUntilYear?: number;
}

export interface Alliance {
  civilizationId: EntityId;
  sinceYear: number;
}

/** Why a war was declared. Each one is reached by a different route in the engine. */
export type CasusBelli =
  | 'Unknown'
  | 'BorderDispute'
  | 'Conquest'
  | 'DynasticClaim'
  | 'Revanche'
  | 'RelicClaim'
  | 'ReligiousWar'
  | 'Homage';

export const CAUSE_LABELS: Record<CasusBelli, string> = {
  Unknown: 'No stated cause',
  BorderDispute: 'Border dispute',
  Conquest: 'Conquest',
  DynasticClaim: 'Dynastic claim',
  Revanche: 'Revanche',
  RelicClaim: 'Relic claim',
  ReligiousWar: 'Religious war',
  Homage: 'Refused tribute',
};

export type WarOutcome =
  | 'Ongoing'
  | 'AggressorVictory'
  | 'DefenderVictory'
  | 'Stalemate';

export const OUTCOME_LABELS: Record<WarOutcome, string> = {
  Ongoing: 'Still being fought',
  AggressorVictory: 'Won by the aggressor',
  DefenderVictory: 'Won by the defender',
  Stalemate: 'Fought to exhaustion',
};

/**
 * A war, its coalitions, and what it cost.
 *
 * `name` is composed by the engine from the places and houses it was fought over —
 * "Second War of Bergajarvi", "War of the Lykos Succession" — rather than drawn from a
 * naming language, because nobody names a war in advance.
 */
export interface War {
  id: EntityId;
  name: string;
  cause: CasusBelli;
  /** The particular sacred object sought in a relic claim. */
  claimedRelicId?: EntityId;
  /** The two state faiths when a religious war was declared. */
  aggressorReligionId?: EntityId;
  defenderReligionId?: EntityId;
  outcome: WarOutcome;
  startYear: number;
  endYear?: number;
  aggressorId: EntityId;
  defenderId: EntityId;
  /** Principal first, then whoever answered the call to arms. */
  attackers: EntityId[];
  defenders: EntityId[];
  battleIds: EntityId[];
  cededRegionIds: EntityId[];
  attackerLosses: number;
  defenderLosses: number;
}

/**
 * One engagement, named for where it was fought.
 *
 * A siege is a battle with `wasSiege` set, not a kind of its own. `settlementId` is
 * present whenever a settlement stood on the ground, siege or not — a field battle
 * outside an unwalled village is still a battle for that village.
 */
export interface Battle {
  id: EntityId;
  name: string;
  warId: EntityId;
  year: number;
  day: number;
  endYear?: number;
  endDay?: number;
  regionId: EntityId;
  settlementId?: EntityId;
  wasSiege: boolean;
  siegeOutcome: SiegeOutcome;
  attackerId: EntityId;
  defenderId: EntityId;
  victorId: EntityId;
  /** The ruler who led in person, absent if the army went without them. */
  attackerCommanderId?: EntityId;
  defenderCommanderId?: EntityId;
  attackerStrength: number;
  defenderStrength: number;
  attackerLosses: number;
  defenderLosses: number;
  sacked: boolean;
}

export type SiegeOutcome = 'NotSiege' | 'Ongoing' | 'Carried' | 'Relieved' | 'Lifted';

/**
 * A faith, and the settlements that follow it.
 *
 * `settlementIds` is the congregation at the end of the run, so a faith that once held a
 * continent and now holds one valley lists one valley — `peakSettlements` is what says so.
 * Its whole rise and fall replays from the adoption events, the same way territory does.
 */
/** A faith in the words of the author of its people. */
export interface FaithCanon {
  gods: { name: string; title?: string; text?: string }[];
  beliefs: { title: string; text: string }[];
  /** The one faith of its people from first to last, and nobody else's. */
  only: boolean;
  priests: boolean;
  /** The ruler is the high priest. */
  rulerLeads: boolean;
}

export interface Religion {
  id: EntityId;
  name: string;
  cultureId: EntityId;
  /** Whoever preached it first, if the chronicle knows. */
  founderId?: EntityId;
  originSettlementId: EntityId;
  /** The faith it broke away from, if it did. */
  parentId?: EntityId;
  foundedYear: number;
  endedYear?: number;
  /** How hard it presses outwards, in [0, 1]. */
  fervour: number;
  character: FaithCharacter;
  /** What its author wrote of it. Absent from a faith the engine made up (schema 76). */
  canon?: FaithCanon;
  peakSettlements: number;
  settlementIds: EntityId[];
}

export type DeityStructure = 'Monotheistic' | 'Polytheistic' | 'Pantheistic' | 'Animistic';
export type Afterlife = 'None' | 'Ancestral' | 'Judgement' | 'Rebirth' | 'Union';
export type SoulDoctrine = 'MortalBreath' | 'ImmortalSpark' | 'WorldSpirit' | 'Transmigrating';
export type AuthorityType = 'Hierarchical' | 'Decentralized' | 'Monastic';
export type ClergyAdmission = 'Open' | 'MaleOnly' | 'FemaleOnly' | 'Bloodline';
export type WealthPractice = 'Tithes' | 'Landed' | 'Mendicant';
export type DogmaEmphasis = 'Honour' | 'Mercy' | 'Purity' | 'Knowledge' | 'Dominion' | 'Hospitality'
  | 'Power' | 'Justice' | 'Warfare' | 'Wealth';
export type PrayerCadence = 'Seasonal' | 'Weekly' | 'Daily';
export type DietaryRule = 'None' | 'Fasting' | 'TabooFlesh' | 'TabooIntoxicants';
export type DressCode = 'None' | 'Modest' | 'ClericalColour' | 'SacredMarks';
export type FestivalSeason = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export const DEITY_LABELS: Record<DeityStructure, string> = {
  Monotheistic: 'Monotheistic',
  Polytheistic: 'Polytheistic',
  Pantheistic: 'Pantheistic',
  Animistic: 'Animistic',
};

export const AFTERLIFE_LABELS: Record<Afterlife, string> = {
  None: 'No afterlife',
  Ancestral: 'Ancestral',
  Judgement: 'Judged',
  Rebirth: 'Rebirth',
  Union: 'Union with the divine',
};

export const SOUL_LABELS: Record<SoulDoctrine, string> = {
  MortalBreath: 'A mortal breath',
  ImmortalSpark: 'An immortal spark',
  WorldSpirit: 'A world-spirit',
  Transmigrating: 'Transmigrating',
};

export const AUTHORITY_LABELS: Record<AuthorityType, string> = {
  Hierarchical: 'Hierarchical',
  Decentralized: 'Decentralized',
  Monastic: 'Monastic',
};

export const CLERGY_LABELS: Record<ClergyAdmission, string> = {
  Open: 'Open',
  MaleOnly: 'Men only',
  FemaleOnly: 'Women only',
  Bloodline: 'Sacred bloodline',
};

export const WEALTH_LABELS: Record<WealthPractice, string> = {
  Tithes: 'Tithes',
  Landed: 'Landed',
  Mendicant: 'Mendicant',
};

export const DOGMA_LABELS: Record<DogmaEmphasis, string> = {
  Honour: 'Honour',
  Mercy: 'Mercy',
  Purity: 'Purity',
  Knowledge: 'Knowledge',
  Dominion: 'Dominion',
  Hospitality: 'Hospitality',
  Power: 'Power',
  Justice: 'Justice',
  Warfare: 'Warfare',
  Wealth: 'Wealth',
};

export const PRAYER_LABELS: Record<PrayerCadence, string> = {
  Seasonal: 'Seasonal',
  Weekly: 'Weekly',
  Daily: 'Daily',
};

export const DIET_LABELS: Record<DietaryRule, string> = {
  None: 'None',
  Fasting: 'Fasting',
  TabooFlesh: 'Taboo on flesh',
  TabooIntoxicants: 'Taboo on intoxicants',
};

export const DRESS_LABELS: Record<DressCode, string> = {
  None: 'None',
  Modest: 'Modest dress',
  ClericalColour: 'Clerical colour',
  SacredMarks: 'Sacred marks',
};

export const FESTIVAL_LABELS: Record<FestivalSeason, string> = {
  Spring: 'Spring',
  Summer: 'Summer',
  Autumn: 'Autumn',
  Winter: 'Winter',
};

export interface FaithCharacter {
  deity: DeityStructure;
  afterlife: Afterlife;
  soul: SoulDoctrine;
  authority: AuthorityType;
  clergy: ClergyAdmission;
  celibateClergy: boolean;
  wealth: WealthPractice;
  dogma: DogmaEmphasis;
  prayer: PrayerCadence;
  diet: DietaryRule;
  dress: DressCode;
  festival: FestivalSeason;
  fervour: number;
  zealotry: number;
  tolerance: number;
  schismProneness: number;
  syncretism: number;
}

export type HolySiteKind = 'Shrine' | 'Temple' | 'Church' | 'Monastery' | 'Sanctuary';

export const HOLY_SITE_LABELS: Record<HolySiteKind, string> = {
  Shrine: 'Shrine',
  Temple: 'Temple',
  Church: 'Church',
  Monastery: 'Monastery',
  Sanctuary: 'Sanctuary',
};

export type SacredTradition = 'Nordic' | 'Classical' | 'Steppe' | 'Forest';

export const SACRED_TRADITION_LABELS: Record<SacredTradition, string> = {
  Nordic: 'Nordic & elemental',
  Classical: 'Sun-drenched & classical',
  Steppe: 'Steppe & silk-road',
  Forest: 'Deep forest & river',
};

export type HolySiteDedicationKind =
  | 'God'
  | 'AncientGod'
  | 'NatureSpirit'
  | 'CosmicForce'
  | 'DivineConcept'
  | 'AncestralKing'
  | 'LivingKing'
  | 'Martyr'
  | 'Saint'
  | 'Sage';

export const HOLY_SITE_DEDICATION_LABELS: Record<HolySiteDedicationKind, string> = {
  God: 'God',
  AncientGod: 'Ancient god',
  NatureSpirit: 'Nature spirit',
  CosmicForce: 'Cosmic force',
  DivineConcept: 'Divine concept',
  AncestralKing: 'Ancestral ruler',
  LivingKing: 'Living ruler',
  Martyr: 'Martyr',
  Saint: 'Saint',
  Sage: 'Sage',
};

export type HolySiteScale = 'Small' | 'Medium' | 'Large';

/** How a holy place looks and what is done there, fixed at founding. */
export interface HolySiteDescription {
  tradition: SacredTradition;
  dedicationKind: HolySiteDedicationKind;
  dedication: string;
  style: string;
  atmosphere: string;
  scale: HolySiteScale;
  capacity: string;
  hasStatue: boolean;
  focalPoint: string;
  offering: string;
  dedicateeId?: EntityId;
  /** The chronicle event whose recorded deed the dedication cites. */
  dedicateeEventId?: number;
  /** `dedication` is an author's own text, and all there is to say (schema 76). */
  byAuthor?: boolean;
}

/** A place of worship, either within a settlement or at an independent map coordinate. */
export interface HolySite {
  id: EntityId;
  name: string;
  kind: HolySiteKind;
  religionId: EntityId;
  regionId: EntityId;
  /** Present only when the site stands inside this settlement. */
  settlementId?: EntityId;
  x: number;
  z: number;
  foundedYear: number;
  /** Added at schema 45. Absent in every earlier export — see `compat.ts`. */
  description?: HolySiteDescription;
}

export type HouseOfLettersKind = 'MonasteryLibrary' | 'Library' | 'University';

/** `Raised` when a greater house of the same town took it in. */
export type HouseOfLettersEnd = 'Destroyed' | 'Abandoned' | 'Raised';

/**
 * A place founded to keep books, and at the greatest kind to teach from them (#241; schema 73).
 *
 * Not to be taken for a ruling house, which is a `Dynasty`.
 */
export interface HouseOfLetters {
  id: EntityId;
  name: string;
  kind: HouseOfLettersKind;
  settlementId: EntityId;
  regionId: EntityId;
  patronId: EntityId;
  /** The monastery whose library it is. Absent for the other kinds. */
  holySiteId?: EntityId;
  /** The lesser house it took in. */
  formerId?: EntityId;
  foundedYear: number;
  /** Absent, like the two below, while it stands. */
  endYear?: number;
  ending?: HouseOfLettersEnd;
  endCause?: string;
  /** Whole sentences, fixed at founding and holding no names, so each has a translation. */
  description: { tradition: SacredTradition; building: string; shelves: string; atmosphere: string };
}

/**
 * `Armor` is produced from #255 on, `Clothing` from #261 on; older exports simply never contain
 * them.
 */
export type ArtifactKind =
  | 'Regalia'
  | 'Weapon'
  | 'Relic'
  | 'Tome'
  | 'Idol'
  | 'Jewel'
  | 'Armor'
  | 'Clothing';

export const ARTIFACT_LABELS: Record<ArtifactKind, string> = {
  Regalia: 'Regalia',
  Weapon: 'Weapon',
  Relic: 'Relic',
  Tome: 'Book',
  Idol: 'Idol',
  Jewel: 'Jewel',
  Armor: 'Armour',
  Clothing: 'Garment',
};

export type TomeContentKind =
  | 'Biography'
  | 'Campaign'
  | 'ReligiousRite'
  | 'ReligiousTeaching'
  | 'Annals'
  | 'ArtifactHistory'
  | 'Cosmology'
  | 'Dedication'
  | 'RealmChronicle'
  | 'Itinerary'
  | 'SiegeManual'
  | 'CraftManual'
  | 'RouteBook'
  | 'Legend';

export const TOME_CONTENT_LABELS: Record<TomeContentKind, string> = {
  Biography: 'Life',
  Campaign: 'Campaign account',
  ReligiousRite: 'Book of rites',
  ReligiousTeaching: 'Religious teaching',
  Annals: 'Local annals',
  ArtifactHistory: 'Artifact history',
  Cosmology: 'Account of the heavens',
  Dedication: 'Dedication',
  RealmChronicle: 'Chronicle of the realm',
  Itinerary: 'Itinerary',
  SiegeManual: 'Siege manual',
  CraftManual: 'Craft manual',
  RouteBook: 'Route book',
  Legend: 'Legend',
};

export interface TomeSection {
  heading: string;
  text: string;
  /** People, places, wars and other entities named by the passage. */
  references: EntityId[];
  /** Year this passage was entered; later continuations keep earlier ones. */
  year?: number;
  /** What happened in the years it covers, told or not, oldest first (schema 94). Only in annals and realm chronicles. */
  entries?: TomeEntry[];
  /** The reading of the sky it gives (schema 95). Only in an account of the heavens. */
  claim?: ClaimRef;
}

export type TomeEntryKind =
  | 'War' | 'Reign' | 'House' | 'Deposed' | 'Seat' | 'Faith' | 'Revolt' | 'Plague'
  | 'Famine' | 'Disaster' | 'Fire' | 'Sack' | 'Siege' | 'Levy' | 'Homage' | 'Alliance'
  | 'Horde' | 'Town' | 'Growth' | 'Walls' | 'Lord' | 'Letters' | 'Road' | 'Abandoned'
  | 'Fallen';

/** One thing annals or a realm chronicle tell, or could have told (schema 94). */
export interface TomeEntry {
  kind: TomeEntryKind;
  /** The war, person, town, realm, faith or house it is about. */
  aboutId: EntityId;
  /** When it happened, whatever year the book gives. */
  year: number;
  /** The last year of a hunger or a sickness that lasted longer. */
  until?: number;
  towns?: number;
  dead?: number;
  /** Where the text of the passage tells it, and under which year. Absent where it is left out. */
  told?: { year: number; from: number; length: number };
}

/** What became of a lost thing (#229): only one left behind can ever be found. */
export type LossFate = 'Destroyed' | 'LeftBehind' | 'Taken';

/** A settlement copy made from an exemplar already circulating elsewhere. */
export interface TomeCopy {
  year: number;
  settlementId: EntityId;
  sourceSettlementId: EntityId;
  /**
   * When the town holding it stopped having it. Absent while it survives, and always absent
   * before schema 54, where a copy once made was kept for ever.
   */
  lostYear?: number;
  /** What ended it — a sack, an abandonment, a fire. Absent while it survives. */
  lostCause?: string;
  /** What became of it. Absent while it survives, and in exports before schema 71. */
  lostFate?: LossFate;
  /** True for a lost copy found again and brought here from `sourceSettlementId` (schema 71). */
  recovered?: boolean;
  /** The house of letters that keeps it, or that it was lost with (schema 73). */
  houseId?: EntityId;
  /**
   * True for a gilded and painted copy, a treasure rather than a working text (#273). Absent for
   * a plain one, and always absent in exports before schema 68.
   */
  illuminated?: boolean;
}

/** How the writer of a life came by it. Says nothing about whether it is true. */
export type LifeBasis = 'Witness' | 'Record' | 'Hearsay';

/** What a manual teaches, and what in its author's record it rests on. */
export interface TomeTeaching {
  /** The craft, for a handbook of one. Absent for sieges and roads. */
  craft?: Craft;
  /** The sieges stood at, the works made or the roads traded on. */
  grounds: EntityId[];
}

/** The few facts one account of a life gives, as sentences of the book (schema 75). */
export interface LifeTold {
  /** The year this account gives for the turn, which need not be the chronicle's. */
  turnYear?: number;
  turn?: string;
  motive?: string;
  companionId?: EntityId;
  ending?: string;
}

/** One thing a book has wrong, and why. */
export interface TomeSlip {
  kind: 'Year' | 'Number' | 'Culprit' | 'Motive' | 'Omission' | 'Person';
  cause: 'Memory' | 'Copying' | 'Retelling' | 'Loyalty';
  /** What it is wrong about: a battle, a war, a person, a town, a realm. */
  aboutId: EntityId;
  /** Only for `Person` (schema 93): who the book names in the place of `aboutId`. */
  givenToId?: EntityId;
}

/** Contents fixed when the tome was made; later history never rewrites them. */
export interface TomeContents {
  kind: TomeContentKind;
  subjectId: EntityId;
  /** The war for a campaign account. */
  contextId?: EntityId;
  /** Maximum additional settlement copies chosen when the work was written. */
  copyLimit?: number;
  /**
   * The claims this work set down. Absent before schema 53, and empty on the kinds of work a
   * reading is never entered in.
   */
  carries?: ClaimRef[];
  /** Historical copying records; absent in exports made before circulation was modelled. */
  copies?: TomeCopy[];
  /** On a biography since schema 71, a campaign account since 80, and annals, realm chronicles and
   * itineraries since 93. */
  basis?: LifeBasis;
  /** What a book with a `basis` has wrong, and why (schema 80). No panel shows it as a verdict. */
  slips?: TomeSlip[];
  /** What happened to the town or the realm after the last passage (schema 94). Only on annals and realm chronicles. */
  after?: TomeEntry[];
  /** Only on a manual (schema 72). */
  teaches?: TomeTeaching;
  /** Where the scribe who wrote it stood that year, and the house they had a post in (schema 74). */
  authorTitle?: string;
  authorHouseId?: EntityId;
  /** Only on a biography and a legend (schema 75). */
  told?: LifeTold;
  /** The works a legend was made from (schema 75). */
  sources?: EntityId[];
  sections: TomeSection[];
}

/** Where an artifact was, who claimed it, from a given year, and how it got there. */
export interface Provenance {
  year: number;
  /** Absent for the entry that records it being lost. */
  settlementId?: EntityId;
  /** Absent while it sat in a treasury, or once lost. */
  ownerId?: EntityId;
  how: string;
  /** What became of it, on the entry that records a loss. Absent before schema 71. */
  fate?: LossFate;
  /** The house of letters it was lost with, on such a loss and no other entry (schema 73). */
  houseId?: EntityId;
}

/**
 * A made thing, and everywhere it has been.
 *
 * Kept at a settlement and often claimed by a person, so it can be sacked with a town,
 * inherited with a throne, or given as a gift — which is what makes `provenance` a way of
 * reading both the map and a line of rulers.
 */
export interface Artifact {
  id: EntityId;
  name: string;
  kind: ArtifactKind;
  /**
   * The craftsman who made it, when the origin settlement held one of the trade. Absent for most
   * objects, which is the honest record: most things were made by people nobody wrote down. For a
   * book this is its author, which is a different model — see `tomeContents`.
   */
  creatorId?: EntityId;
  /** Whoever commissioned it. Distinct from `ownerId`, which is who claims it now. */
  patronId?: EntityId;
  originSettlementId: EntityId;
  /** The faith it is sacred to, for relics and idols. */
  religionId?: EntityId;
  /** Present only for books, codices, chronicles and testaments. */
  tomeContents?: TomeContents;
  /** The house of letters that keeps the original now (schema 73). */
  houseId?: EntityId;
  createdYear: number;
  /** The settlement keeping it now. Absent once it is lost. */
  holderId?: EntityId;
  /** The person who claims it now. Absent in a treasury, or once lost. */
  ownerId?: EntityId;
  lostYear?: number;
  provenance: Provenance[];
  /** True for a garment whose cloth was dyed (#262; schema 68); absent otherwise and in older exports. */
  dyed?: boolean;
}

/**
 * A ruling house.
 *
 * `memberIds` is blood only — consorts keep whatever house they were born into and are
 * reachable through their spouses. Without that distinction a house can never die out,
 * and dying out is the most interesting thing a house can do.
 */
export interface Dynasty {
  id: EntityId;
  name: string;
  cultureId: EntityId;
  foundedYear: number;
  endedYear?: number;
  founderId: EntityId;
  originCivilizationId?: EntityId;
  rulerIds: EntityId[];
  memberIds: EntityId[];
}

export type SettlementTier = 'Hamlet' | 'Village' | 'Town' | 'City';

export const TIER_ORDER: SettlementTier[] = ['Hamlet', 'Village', 'Town', 'City'];

/** What a settlement is chiefly known for. `None` means it is still a hamlet. */
export type SettlementSpecialization =
  | 'None'
  | 'Farming'
  | 'Pastoral'
  | 'Fishing'
  | 'Mining'
  | 'Trade'
  | 'Crafts'
  | 'Shrine'
  | 'Military';

export const SPECIALIZATION_LABELS: Record<SettlementSpecialization, string> = {
  None: '—',
  Farming: 'Farming',
  Pastoral: 'Herding',
  Fishing: 'Fishing',
  Mining: 'Mining',
  Trade: 'Trade',
  Crafts: 'Craftwork',
  Shrine: 'Pilgrimage',
  Military: 'Military',
};

/**
 * What a settlement's ground was chosen for.
 *
 * Recorded at founding and never revised: it is a fact about a decision, not about the present.
 * A harbour whose bay silted up over three centuries of chronicle was still founded for the
 * harbour, and that is what explains where it is.
 */
export type SiteCharacter =
  | 'Plain'
  | 'Riverside'
  | 'Confluence'
  | 'Estuary'
  | 'Harbour'
  | 'Coastal'
  | 'Pass'
  | 'Mine'
  | 'Strategic';

export const SITE_LABELS: Record<SiteCharacter, string> = {
  Plain: 'Open ground',
  Riverside: 'On the river',
  Confluence: 'At the meeting of two rivers',
  Estuary: 'Where the river meets the sea',
  Harbour: 'On sheltered water',
  Coastal: 'On the coast',
  Pass: 'Astride the pass',
  // A noun phrase rather than a place, like the Plain case in EntityPages: the others answer
  // "built here for" with where the town stands, and this one answers it with what it came for.
  Mine: 'The ore under it',
  Strategic: 'The country it commands',
};

export interface Settlement {
  id: EntityId;
  name: string;
  civilizationId: EntityId;
  foundedBy?: EntityId;
  regionId: EntityId;
  x: number;
  z: number;
  tier: SettlementTier;
  specialization: SettlementSpecialization;
  specializedYear?: number;
  population: number;
  peakPopulation: number;
  foundedYear: number;
  abandonedYear?: number;
  /** Consecutive years below half the peak population. A dying settlement. */
  yearsDepressed: number;
  isCapital: boolean;
  isFortified: boolean;
  /** The faith followed here, or absent while the place keeps its own counsel. */
  religionId?: EntityId;
  convertedYear?: number;
  /** What the ground was chosen for. */
  site: SiteCharacter;
  /**
   * What the last years left here, as of the last simulated year. The same four
   * decaying measures a realm carries; the year-by-year track is in the series.
   */
  fortunes: Fortunes;
  /**
   * What was feeding the place when the chronicle closed. Absent for abandoned settlements,
   * and for any export written before schema 15.
   */
  support?: Support;
  /** Dated population-step observations, present only if trade craft supply changed. */
  craftSupplyChanges?: CraftSupplyChange[];
  /**
   * The learned crafts the town held, in order of arrival. Empty for a town that never held one,
   * and empty too in an export written before schema 70, which `practices.ts` tells apart.
   */
  practices: PracticeHolding[];
  /** What its people lived by, through the years. Absent in an export written before schema 77. */
  trades?: TownTradeSpan[];
  /** The year on its ground. Absent in an export written before schema 79. */
  year?: TownSeasons;
}

/** How warm each season is where a town stands, from the first day of the year. */
export interface TownSeasons {
  warmth: number[];
  /** What each season is called there. Absent in the tropics, and in a calendar that has not four. */
  seasons?: string[];
  /** The seasons it really has and the day each begins, in order. Before the first one it is the last. Since schema 86. */
  parts?: { from: number; season: LocalSeason }[];
}

export type LocalSeason = 'Winter' | 'Spring' | 'Summer' | 'Autumn' | 'Thaw' | 'Rains' | 'Dry';

/** The kind of work a trade belongs to. */
export type TradeFamily =
  | 'Fields' | 'Herds' | 'Wood' | 'Building' | 'Mines' | 'Metal' | 'Fire' | 'Cloth' | 'Leather' | 'Table' | 'Care' | 'Letters'
  | 'Roads' | 'Water' | 'Civic';

/** One trade of a town. The engine works these out; nothing in the history follows from them. */
export interface TownTradeSpan {
  trade: string;
  family: TradeFamily;
  /** Counted in households that live off the country, not in shops. */
  onTheLand: boolean;
  /** Year and count by turns. A count of 0 is the year it was gone. */
  steps: number[];
}

/** How a town came to hold a learned craft. */
export type PracticeOrigin = 'Founding' | 'Carried' | 'Followed' | 'Arose' | 'Neighbours';

/** Why a town stopped holding one. */
export type PracticeLoss = 'Abandoned' | 'Sacked' | 'Decline';

/**
 * One stretch of years in which a town held a learned craft. A craft lost and learned again is
 * two of these.
 */
export interface PracticeHolding {
  craft: Craft;
  sinceYear: number;
  origin: PracticeOrigin;
  /** The person who brought it, where one is named. */
  carrierId?: EntityId;
  /** The town it came from, where the record knows. */
  fromSettlementId?: EntityId;
  /** Absent while the craft is held. */
  lostYear?: number;
  loss?: PracticeLoss;
}

export interface CraftSupplyChange {
  year: number;
  specialization: SettlementSpecialization;
  initialShortage: boolean;
  unavailable?: Craft[];
  becameUnavailable?: Craft[];
  becameAvailable?: Craft[];
  /** Carrying capacity contributed by trade under the year's actual craft supply. */
  tradeSupport: number;
  /** Trade contribution with prior supply that same year, or full supply on initial shortage. */
  tradeSupportWithoutChange: number;
}

/** Where the greater part of a settlement's living comes from. */
export type SupportSource = 'Land' | 'Trade' | 'Site';

/**
 * Carrying capacity, itemised — the answer to "why is this place this size".
 *
 * The three parts are in people and sum to `capacity`. `landShare` is how much of the
 * surrounding country the settlement keeps rather than ceding to a larger neighbour, so a
 * small number beside good ground is the whole explanation for a village that never grew.
 */
export interface Support {
  capacity: number;
  fromSite: number;
  fromLand: number;
  fromTrade: number;
  /** What it gives up to feed others, in people (schema 90). */
  sent?: number;
  /** 0–1. One means nothing else is near enough to compete for the fields. */
  landShare: number;
  /** Summed live traffic of every trade route reaching the settlement. */
  routeTraffic: number;
  principal: SupportSource;
}

/** The transport corridor a route relies on. Coastal routes are sailed and carry no road. */
export type TradeRouteMode = 'Overland' | 'River' | 'Coastal';

export type TradeRouteStatus = 'Active' | 'Prosperous' | 'Declining' | 'Closed';

/** A worn way, or one engineered with cuttings and bridges. */
export type RoadGrade = 'Track' | 'Paved';

/**
 * The physical way a route takes over the ground.
 *
 * `points` is a flat `[x, z, x, z, …]` run from one settlement to the other, with a vertex only
 * where the way turns — so a road over open country has two points and one threading a range has
 * a dozen. `length` is measured along it and therefore exceeds the straight-line distance by what
 * the ground cost.
 *
 * Present only on land routes whose traffic earned one, which is a minority of the network.
 */
export interface Road {
  grade: RoadGrade;
  /** The year the first way was cut. Survives an upgrade, so it is what a replay reads. */
  builtYear: number;
  /** The year the way was bridged and paved, if it ever was. */
  pavedYear?: number;
  length: number;
  points: number[];
}

/** A durable commercial link, and the road under it once traffic paid for one. */
export interface TradeRoute {
  id: EntityId;
  settlementAId: EntityId;
  settlementBId: EntityId;
  mode: TradeRouteMode;
  status: TradeRouteStatus;
  foundedYear: number;
  endedYear?: number;
  /** Current traffic in [0, 1]. Closed routes have zero current traffic. */
  traffic: number;
  /** Highest traffic sustained during the route's life. */
  peakTraffic: number;
  /** The road, if this link ever earned one. Absent on most routes and on every coastal one. */
  road?: Road;
  /** The ways its traffic took, oldest first. Only in a world generated with real ways. */
  ways?: RouteWay[];
}

/** One way a route's traffic took, from `since` until the next in the list. A road, once built, replaces it. */
export interface RouteWay {
  since: number;
  kind: 'Land' | 'River' | 'Coast' | 'HighSea';
  length: number;
}

export type DeathCause =
  | 'Unknown'
  | 'OldAge'
  | 'Illness'
  | 'Battle'
  | 'Assassination'
  | 'Accident'
  | 'Execution'
  | 'Childbirth'
  | 'Plague'
  | 'Disaster'
  | 'Poisoning'
  | 'Duel'
  /** Drowned or wrecked on a passage by sea (schema 67). */
  | 'LostAtSea'
  /** On the day the author ends the world (schema 76). */
  | 'WorldEnded';

export type FigureFate = 'Died' | 'AtSea' | 'Unknown' | 'Survived';

export const FATE_LABELS: Record<FigureFate, string> = {
  Died: 'Died that day',
  AtSea: 'Reached a boat; nothing more is known',
  Unknown: 'Nobody knows',
  Survived: 'Survived',
};

export const DEATH_LABELS: Record<DeathCause, string> = {
  Unknown: 'unknown causes',
  OldAge: 'old age',
  Illness: 'illness',
  Battle: 'wounds taken in battle',
  Assassination: 'assassination',
  Accident: 'misadventure',
  Execution: 'execution',
  Childbirth: 'childbed',
  Plague: 'plague',
  Disaster: 'a disaster',
  Poisoning: 'poisoning',
  Duel: 'a quarrel settled with steel',
  LostAtSea: 'the sea',
  WorldEnded: 'the end of the world',
};

export type Sex = 'Female' | 'Male';

/**
 * The offices a figure can hold.
 *
 * Branch on this, never on `Title.title`. The title text is culture flavour — one realm's
 * Marshal is another's Strategos — and identifying a reign by comparing it worked only
 * while the crown and the regency were the only offices in existence.
 */
export type OfficeKind =
  | 'Ruler'
  | 'Regent'
  | 'Consort'
  | 'Marshal'
  | 'HighPriest'
  | 'Governor'
  | 'GuildMaster';

export const OFFICE_LABELS: Record<OfficeKind, string> = {
  Ruler: 'Ruler',
  Regent: 'Regent',
  Consort: 'Consort',
  Marshal: 'Marshal',
  HighPriest: 'High priest',
  Governor: 'Governor',
  GuildMaster: 'Guild master',
};

export interface Title {
  kind: OfficeKind;
  title: string;
  civilizationId: EntityId;
  fromYear: number;
  toYear?: number;
  /** The settlement or faith held over, where the office is over one. */
  scopeId?: EntityId;
  /** Whoever granted it. Absent when the body chose its own. */
  grantedBy?: EntityId;
  /** How they came by it, in prose: "by the king's mandate". */
  claim?: string;
  /**
   * The trade a guild mastery is over. Absent on every other office.
   *
   * A town's weavers and its smiths are two bodies, so two masteries of one town differ in
   * this and in nothing else — `scopeId` is the same settlement for both. Schema 58 and later;
   * before it no export carried a mastery at all.
   */
  craft?: Craft;
}

/**
 * A standing inside a trade: bound, free of it, or keeping a shop.
 *
 * Ordered, and a working life only ever moves up the list. Beside the craft rather than inside
 * it — the craft says which trade, this says what somebody is in it — and not a measure of
 * ability: a master is somebody a company admitted, which is the only fact the record kept.
 */
export type CraftGrade = 'None' | 'Apprentice' | 'Journeyman' | 'Master';

export const CRAFT_GRADE_LABELS: Record<CraftGrade, string> = {
  None: 'Not of a trade',
  Apprentice: 'Apprentice',
  Journeyman: 'Journeyman',
  Master: 'Master',
};

/** The sea kept its own ladder, and the engine words it the same way (#260). */
export const SAILOR_GRADE_LABELS: Record<CraftGrade, string> = {
  None: 'Not of a trade',
  Apprentice: "Ship's boy",
  Journeyman: 'Mariner',
  Master: 'Master mariner',
};

/**
 * One stage of a working life, and the year it was reached.
 *
 * No `toYear`: a grade is not laid down — a man admitted master and later crowned is a master
 * still — so the current stage is the last entry, which is why a figure carries no separate
 * current-grade field for the two to disagree over.
 *
 * The town, not the realm: a company is a town body, and a mastery is admitted by the men of
 * one place.
 */
export interface CraftStep {
  grade: CraftGrade;
  /** The town whose trade admitted them. Absent where the record has no place for the stage. */
  settlementId?: EntityId;
  year: number;
  /** Why they were advanced: "by the admission of the Weavers of Aldenmoor". */
  claim?: string;
}

/**
 * A grade in a realm's army, below the marshal's seat and above nothing.
 *
 * Ordered: a career only ever moves up the list. What a realm actually calls each rung is
 * on the step itself, because one people's Captain is another's Taxiarch.
 */
export type MilitaryRank =
  | 'None'
  | 'Recruit'
  | 'Soldier'
  | 'FileLeader'
  | 'Captain'
  | 'Commander';

export const RANK_LABELS: Record<MilitaryRank, string> = {
  None: 'Not of the army',
  Recruit: 'Recruit',
  Soldier: 'Of the line',
  FileLeader: 'File leader',
  Captain: 'Captain',
  Commander: 'Commander',
};

/**
 * One rung of a military career, and the year it was reached.
 *
 * No `toYear`: a rank is not laid down. The current rung is the last entry, which is why a
 * figure carries no separate current-rank field for the two to disagree over.
 */
export interface RankStep {
  rank: MilitaryRank;
  /** What the realm called this rung, in its own vocabulary. */
  title: string;
  civilizationId: EntityId;
  year: number;
  /** Why they were raised, in prose: "for service at the Battle of Ashfen". */
  claim?: string;
}

/** A standing in the world of letters, lowest first. The upper three are posts in a house (#242). */
export type LettersRung = 'None' | 'Copyist' | 'Secretary' | 'Keeper' | 'Master' | 'Rector';

/** One stage of a scribe's career. Unlike a rank, a post can be lost, and the next step is then lower. */
export interface LettersStep {
  rung: LettersRung;
  /** What the realm called it. */
  title: string;
  /** The library or university the post was in. */
  houseId?: EntityId;
  fromYear: number;
  /** At their death if nothing ended it before. */
  toYear?: number;
  /** How a post was lost, in prose. */
  cause?: string;
}

export type CampaignRole = 'Commanded' | 'Fought' | 'Ruled' | 'EnduredSiege';

export type CampaignFate = 'Unresolved' | 'ReturnedUnharmed' | 'Wounded' | 'Killed';

export const CAMPAIGN_ROLE_LABELS: Record<CampaignRole, string> = {
  Commanded: 'Commanded',
  Fought: 'Took the field',
  Ruled: 'Led the realm',
  EnduredSiege: 'Endured the siege',
};

export interface Campaign {
  warId: EntityId;
  /** Absent when they led the realm through a war rather than standing in a battle. */
  battleId?: EntityId;
  /** The realm they stood with. */
  sideId: EntityId;
  year: number;
  role: CampaignRole;
  /** Absent while the war or siege is still open, and after a stalemate. */
  triumphant?: boolean;
  fate: CampaignFate;
  renownGained: number;
  traumatized: boolean;
  deserted: boolean;
  promotionYear?: number;
}

export type JourneyKind =
  | 'Visit'
  | 'Trade'
  | 'Pilgrimage'
  | 'Mission'
  | 'Wandering'
  | 'Campaign'
  /** A sailor's season along a coastal passage (schema 67). */
  | 'Voyage'
  /** A master mason called to a built work away from home (#257; schema 68). */
  | 'Works'
  /** One leg of a search for something left behind (#229; schema 71). */
  | 'Quest';

export const JOURNEY_KIND_LABELS: Record<JourneyKind, string> = {
  Visit: 'Visit',
  Trade: 'Trade',
  Pilgrimage: 'Pilgrimage',
  Mission: 'Mission',
  Wandering: 'Wander-years',
  Campaign: 'March to war',
  Voyage: 'At sea',
  Works: 'Called to the works',
  Quest: 'Search',
};

/** How a journey ended. Most end the dull way; the other two are why the road is worth drawing. */
export type JourneyOutcome = 'Returned' | 'Waylaid' | 'Lost' | 'Stayed';

export const JOURNEY_OUTCOME_LABELS: Record<JourneyOutcome, string> = {
  Returned: '',
  Waylaid: 'waylaid',
  Lost: 'never returned',
  Stayed: 'stayed',
};

export interface Journey {
  kind: JourneyKind;
  year: number;
  day: number;
  fromSettlementId: EntityId;
  toSettlementId: EntityId;
  /** The route, holy site or host realm that made the journey make sense. */
  viaId?: EntityId;
  /** Planned outward-and-return time, derived from the way that existed on departure. */
  durationDays: number;
  /** Absent on worlds exported before schema 30, where every journey ended well. */
  outcome?: JourneyOutcome;
  /** The home reached after the trip; absent when the traveller did not return. */
  returnSettlementId?: EntityId;
  /** Dated return, or arrival for somebody who stayed; absent when the traveller was lost. */
  returnYear?: number;
  returnDay?: number;
  /**
   * The routes actually crossed, in travel order. Present only for a way of more than one route —
   * a direct trip already has its ends in `fromSettlementId`/`toSettlementId`, and a journey with
   * no itinerary at all fell back to the straight line between them, which names no route.
   */
  routeIds?: EntityId[];
  /** Every settlement the way passes through, endpoints included. One longer than `routeIds`. */
  settlementIds?: EntityId[];
}

export type BondKind =
  | 'Kin'
  | 'Spouse'
  | 'Parent'
  | 'Child'
  | 'Patron'
  | 'Client'
  | 'Mentor'
  | 'Apprentice'
  | 'Companion'
  | 'Rival'
  | 'Enemy'
  | 'CoConspirator'
  | 'Sibling'
  | 'Friend'
  | 'Lover'
  | 'Guardian'
  | 'Ward'
  | 'Betrayer';

export const BOND_LABELS: Record<BondKind, string> = {
  Kin: 'Kin',
  Spouse: 'Spouse',
  Parent: 'Parent',
  Child: 'Child',
  Patron: 'Patron',
  Client: 'Client',
  Mentor: 'Mentor',
  Apprentice: 'Apprentice',
  Companion: 'Companion in arms',
  Rival: 'Rival',
  Enemy: 'Enemy',
  CoConspirator: 'Co-conspirator',
  Sibling: 'Sibling',
  Friend: 'Friend',
  Lover: 'Lover',
  Guardian: 'Guardian',
  Ward: 'Ward',
  Betrayer: 'Turned on them',
};

const OTHER_SIDE: Partial<Record<BondKind, BondKind>> = {
  Parent: 'Child',
  Child: 'Parent',
  Patron: 'Client',
  Client: 'Patron',
  Mentor: 'Apprentice',
  Apprentice: 'Mentor',
  Guardian: 'Ward',
  Ward: 'Guardian',
};

/**
 * What the other person is to the one holding the bond.
 *
 * The engine records each directional kind as the holder's own role: a mother's bond to her son
 * carries `Parent`, an apprentice's bond to their master carries `Apprentice`. A page that lists
 * people beside a figure means the reverse — "Volos, parent" — so every label shown next to the
 * other person goes through here. `Betrayer` is the exception the engine already writes from the
 * other side ("this person turned on the holder"), and symmetric kinds read the same either way.
 */
export function otherRole(kind: BondKind): BondKind {
  return OTHER_SIDE[kind] ?? kind;
}

/** The label for a bond kind, read as what the other person is to the holder. */
export function bondRoleLabel(kind: BondKind): string {
  return BOND_LABELS[otherRole(kind)];
}

export type BondCause =
  | 'Unknown'
  | 'Kinship'
  | 'Marriage'
  | 'Parenthood'
  | 'Patronage'
  | 'Mentorship'
  | 'SharedCampaign'
  | 'Bereavement'
  | 'Conflict'
  | 'Conspiracy'
  | 'Undertaking'
  | 'Guardianship'
  | 'Friendship'
  | 'Betrayal'
  | 'Courtship';

export interface FigureBond {
  otherId: EntityId;
  kinds: BondKind[];
  sinceYear: number;
  lastChangedYear: number;
  lastCause: BondCause;
  originEventKind: string;
  originEntityId?: EntityId;
  originLocationId?: EntityId;
  lastEventKind: string;
  lastEntityId?: EntityId;
  lastLocationId?: EntityId;
  affection: number;
  trust: number;
  obligation: number;
  fear: number;
  grievance: number;
  /**
   * How it stood at the end of each earlier year that changed it, oldest first. Empty for one that
   * never changed after its first year, and for any export written before schema 71. Read it
   * through `bondAt`, which tells the two apart.
   */
  earlier: BondState[];
}

/** A relationship as it stood from `year` until the next state. A reading left out is zero. */
export interface BondState {
  year: number;
  kinds: BondKind[];
  cause: BondCause;
  sourceKind: string;
  sourceEntityId?: EntityId;
  affection?: number;
  trust?: number;
  obligation?: number;
  fear?: number;
  grievance?: number;
}

export type MemoryKind =
  | 'Bereavement'
  | 'Injury'
  | 'Triumph'
  | 'Defeat'
  | 'Humiliation'
  | 'Gratitude'
  | 'Mentorship'
  | 'Rivalry'
  | 'Ambition'
  | 'Betrayal'
  | 'Marriage'
  | 'Parenthood'
  | 'Journey'
  | 'Conspiracy'
  | 'Wonder'
  | 'Siege'
  | 'Hardship'
  | 'Friendship'
  | 'Courtship'
  | 'Heartbreak';

export const MEMORY_LABELS: Record<MemoryKind, string> = {
  Bereavement: 'Bereavement',
  Injury: 'Wound',
  Triumph: 'Triumph',
  Defeat: 'Defeat',
  Humiliation: 'Humiliation',
  Gratitude: 'Debt of gratitude',
  Mentorship: 'Mentorship',
  Rivalry: 'Rivalry',
  Ambition: 'Ambition',
  Betrayal: 'Betrayal',
  Marriage: 'Marriage',
  Parenthood: 'Parenthood',
  Journey: 'Journey',
  Conspiracy: 'Conspiracy',
  Wonder: 'Wonder',
  Siege: 'Siege endured',
  Hardship: 'Lived through it',
  Friendship: 'Friendship',
  Courtship: 'Courtship',
  Heartbreak: 'Heartbreak',
};

export type ResidenceReason =
  | 'Birth'
  | 'Marriage'
  | 'Posting'
  | 'Recall'
  | 'Accession'
  | 'Regency'
  | 'RealmChangedHands'
  | 'Flight'
  | 'Settled'
  | 'Household';

export const RESIDENCE_REASON_LABELS: Record<ResidenceReason, string> = {
  Birth: 'born there',
  Marriage: 'on marrying',
  Posting: 'to take up the governorship',
  Recall: 'recalled to court',
  Accession: 'on taking the throne',
  Regency: 'to govern for the heir',
  RealmChangedHands: 'after the realm changed hands',
  Flight: 'after the town was abandoned',
  Settled: 'having stayed on after a journey',
  Household: 'with the household',
};

/**
 * One period of living somewhere. Ordered, so the last entry at or before a year
 * is where the figure lived in that year — which is what lets a page tell a move
 * from a trip.
 */
export interface Residence {
  settlementId: EntityId;
  fromYear: number;
  reason: ResidenceReason;
}

export type GuardianshipEnd = 'Ongoing' | 'Majority' | 'GuardianDied' | 'WardDied';

export interface Guardianship {
  guardianId: EntityId;
  wardId: EntityId;
  startYear: number;
  endYear?: number;
  end: GuardianshipEnd;
  causeKind: string;
  causeEntityId?: EntityId;
  locationId?: EntityId;
}

export interface Mentorship {
  mentorId: EntityId;
  apprenticeId: EntityId;
  startYear: number;
  careerFamily: CareerFamily;
  locationId?: EntityId;
}

export interface SalientMemory {
  kind: MemoryKind;
  valence: 'Negative' | 'Neutral' | 'Positive';
  year: number;
  lastReinforcedYear: number;
  sourceKind: string;
  aboutId?: EntityId;
  locationId?: EntityId;
  /** Effective strength at the export's end year. */
  intensity: number;
  /** Whether this memory still contributes to derived feelings and decisions. */
  active: boolean;
}

export interface Feelings {
  grief: number;
  fear: number;
  anger: number;
  pride: number;
  loyalty: number;
}

export type InjurySeverity = 'Minor' | 'Serious' | 'Grievous';

export interface FigureInjury {
  /** The battle that did it, or the person who did it in a quarrel. */
  causeId: EntityId;
  sourceKind: string;
  year: number;
  severity: InjurySeverity;
  recoveryYear: number;
  travelRestrictedYears?: number[];
  delayedDepartures?: { year: number; undertakingId: number; destinationId: EntityId; viaId?: EntityId }[];
  permanent: boolean;
  detail: string;
}

export type UndertakingKind =
  | 'TradeVenture'
  | 'Pilgrimage'
  | 'MissionaryCircuit'
  | 'Embassy'
  | 'Revenge'
  | 'Commission'
  | 'Composition'
  | 'Masterpiece'
  | 'Quest'
  /** Founding a house of letters (#241; schema 73). */
  | 'Founding';

/** What one step of a search was. `Start` is what the seeker knew before leaving. */
export type QuestLeg = 'Start' | 'Ask' | 'Read' | 'Go' | 'Search';

export type UndertakingState = 'Active' | 'Succeeded' | 'Failed' | 'Abandoned';

export interface UndertakingStep {
  year: number;
  sourceKind: string;
  placeId?: EntityId;
  subjectId?: EntityId;
  outcome: string;
  /** Present on the steps of a `Quest` and on no other (schema 71). */
  leg?: QuestLeg;
  /** The place this step says the lost thing was kept. Absent when it taught nothing. */
  leadId?: EntityId;
}

export interface Undertaking {
  id: number;
  kind: UndertakingKind;
  state: UndertakingState;
  startYear: number;
  endYear?: number;
  outcome?: string;
  objective: string;
  targetId?: EntityId;
  destinationId?: EntityId;
  viaId?: EntityId;
  progress: number;
  requiredProgress: number;
  motive: MemoryKind;
  motiveEntityId?: EntityId;
  motiveSourceKind: string;
  deadlineYear: number;
  lastProgressYear: number;
  sponsorId?: EntityId;
  requiredOffice?: OfficeKind;
  participantIds: EntityId[];
  steps: UndertakingStep[];
  /** The object or book it ended in. Absent until then, and in exports before schema 70. */
  productId?: EntityId;
}

export type ApparitionGrade = 'Faint' | 'Notable' | 'Great';

export const APPARITION_LABELS: Record<ApparitionGrade, string> = {
  Faint: 'a faint comet',
  Notable: 'a comet',
  Great: 'a great comet',
};

/** One return of a comet, from the orbit the seed rolled — the sky's own schedule. */
export interface Apparition {
  cometIndex: number;
  year: number;
  grade: ApparitionGrade;
}

/**
 * One sighting a named person wrote down. `interval` is what their own realm's register
 * let them derive, which is not always the comet's true period.
 */
export interface SkyObservation {
  cometIndex: number;
  year: number;
  realmId?: EntityId;
  settlementId?: EntityId;
  priorYear?: number;
  interval?: number;
  grade: ApparitionGrade;
}

export type ClaimRegister = 'Mythic' | 'Measured';

export type ClaimVerdict =
  | 'Standing'
  | 'Confirmed'
  | 'Refuted'
  | 'Untested'
  | 'NotTestable';

export const CLAIM_VERDICT_LABELS: Record<ClaimVerdict, string> = {
  Standing: 'Awaiting the year they named',
  Confirmed: 'The sky bore them out',
  Refuted: 'The sky did not',
  Untested: 'The year they named lies beyond the record',
  NotTestable: 'Not a thing the sky could answer',
};

/**
 * What a claim is about, addressably, so every claim made about one quantity can be gathered.
 *
 * One member, because there is one quantity the world holds that anybody in it has an
 * observation path to. Practice and doctrine are separate records and will not appear here.
 */
export type ClaimSubjectKind = 'CometPeriod';

/** The unit a measured claim is stated in. */
export type ClaimUnit = 'None' | 'Years';

/**
 * A number somebody stated about the world.
 *
 * The true value is deliberately not here — it stays with the orbit in the exported cosmology,
 * so a world carries one truth. Error is derived by whoever renders it, and is never stored,
 * summed, or attached to a person or a people as a score.
 */
export interface ClaimQuantity {
  unit: ClaimUnit;
  value: number;
}

/** Names one claim across the world: whose it is, and which of theirs. */
export interface ClaimRef {
  claimantId: EntityId;
  claimId: number;
}

/** What became of a claim in one realm. */
export type ClaimTransitionKind = 'Acquired' | 'Lost';

/** What was holding a claim up when it arrived, or when it stopped. */
export type ClaimCarrierKind = 'Claimant' | 'Text';

/**
 * One dated change in what a realm held, and what carried it.
 *
 * Transitions rather than a snapshot per year: the state at a year folds out of these, the way
 * territory folds out of transfers. Every one names a carrier, because a claim in a realm nothing
 * carried it to is the failure this record exists to make impossible.
 */
export interface ClaimTransition {
  claimantId: EntityId;
  claimId: number;
  realmId?: EntityId;
  year: number;
  kind: ClaimTransitionKind;
  carrier: ClaimCarrierKind;
  carrierId?: EntityId;
  settlementId?: EntityId;
  /** Recorded at the transition; absent before schema 63. */
  cause?: string;
}

/**
 * How a realm stands to a reading it holds.
 *
 * Presence and standing are two facts. A realm that received a book and shelved it is not one
 * that teaches out of it, and neither state is a statement about whether the reading is true.
 */
export type ClaimStanding = 'Received' | 'Taught' | 'Disputed' | 'SetAside';

/**
 * How a realm's standing reads in a line about it.
 *
 * Plainly descriptive on purpose: none of these is a compliment or a failing, and a realm that
 * set a reading aside is not behind a realm that teaches it.
 */
export const CLAIM_STANDING_LABELS: Record<ClaimStanding, string> = {
  Received: 'had it',
  Taught: 'taught it',
  Disputed: 'argued with it',
  SetAside: 'set it aside',
};

/**
 * One dated change in how a realm stood to a reading it held.
 *
 * A standing begins at `Received` with the acquisition that put the reading in the realm and ends
 * with the loss that took it away, so a realm's disposition at a year folds out of the two streams
 * together. Never derived from a verdict, and never to be rendered as if it were: a refuted
 * reading may be taught for centuries, and a confirmed one set aside.
 */
export interface ClaimStandingChange {
  claimantId: EntityId;
  claimId: number;
  realmId?: EntityId;
  year: number;
  from: ClaimStanding;
  to: ClaimStanding;
  /** Why it moved, in the terms the change is in. Never a threshold or a number. */
  cause: string;
}

/**
 * What one person said about the world, and what became of the saying.
 *
 * `verdict` is how the claim stands to measurable reality in the year the world answered it. It
 * says nothing about whether anyone stopped holding it, and must never be rendered as if it did.
 *
 * `cometIndex` and `intervalYears` are the comet-shaped view of `subject` and `quantity`, kept
 * because every export written against schema 51 or earlier addresses a claim that way.
 */
export interface Claim {
  id: number;
  /** Absent on an export older than schema 52, where every claim is a comet period. */
  subject?: ClaimSubjectKind;
  subjectIndex?: number;
  cometIndex: number;
  year: number;
  realmId?: EntityId;
  register: ClaimRegister;
  reading: string;
  restsOnYears: number[];
  /** Absent where the claimant stated no number. Every mythic reading is one of those. */
  quantity?: ClaimQuantity;
  intervalYears: number;
  predictedYear?: number;
  verdict: ClaimVerdict;
  settledYear?: number;
  claimantSawTheAnswer: boolean;
}

export type DisputeCause =
  | 'OfficeRevoked'
  | 'SuccessionPassedOver'
  | 'KinMurdered'
  | 'Accusation'
  | 'PassedOverForOffice';

export type DisputeStage = 'Grudge' | 'Insult' | 'Accusation' | 'Challenge';

export type DisputeOutcome =
  | 'Open'
  | 'Reconciled'
  | 'Settled'
  | 'Wounded'
  | 'Killed'
  | 'Lapsed';

export const DISPUTE_CAUSE_LABELS: Record<DisputeCause, string> = {
  OfficeRevoked: 'Over an office taken from them',
  SuccessionPassedOver: 'Over a succession they lost',
  KinMurdered: 'Over the murder of their kin',
  Accusation: 'Over an accusation',
  PassedOverForOffice: 'Over a post they were passed over for',
};

export const DISPUTE_STAGE_LABELS: Record<DisputeStage, string> = {
  Grudge: 'A grudge held',
  Insult: 'Insults exchanged',
  Accusation: 'A charge laid',
  Challenge: 'Satisfaction demanded',
};

export const DISPUTE_OUTCOME_LABELS: Record<DisputeOutcome, string> = {
  Open: 'Unresolved',
  Reconciled: 'Reconciled',
  Settled: 'Judged',
  Wounded: 'Blood drawn',
  Killed: 'Ended in death',
  Lapsed: 'Never answered',
};

export type AffinityOrigin =
  | 'SharedResidence'
  | 'SharedCampaign'
  | 'SharedService';

export type AffinityStage =
  | 'Acquaintance'
  | 'Kindness'
  | 'Confidence'
  | 'Friendship'
  | 'Lover';

export type AffinityOutcome =
  | 'Open'
  | 'Cooled'
  | 'Parted'
  | 'Betrayed'
  | 'Lapsed'
  | 'Wed'
  | 'Overridden';

export const AFFINITY_ORIGIN_LABELS: Record<AffinityOrigin, string> = {
  SharedResidence: 'From a town they shared',
  SharedCampaign: 'From having stood in the same line',
  SharedService: 'From the service they shared',
};

export const AFFINITY_STAGE_LABELS: Record<AffinityStage, string> = {
  Acquaintance: 'Known to each other',
  Kindness: 'A good turn done',
  Confidence: 'A confidence given',
  Friendship: 'Friends',
  Lover: 'Lovers',
};

export const AFFINITY_OUTCOME_LABELS: Record<AffinityOutcome, string> = {
  Open: 'Standing',
  Cooled: 'Went cold',
  Parted: 'Parted by distance',
  Betrayed: 'Ended in betrayal',
  Lapsed: 'Ended in death',
  Wed: 'Became their marriage',
  Overridden: 'Overtaken by a marriage elsewhere',
};

export type BetrayalTie = 'Friendship' | 'Marriage';

export type BetrayalCause = 'Grievance' | 'Quarrel' | 'Design';

export const BETRAYAL_TIE_LABELS: Record<BetrayalTie, string> = {
  Friendship: 'A friendship',
  Marriage: 'A marriage',
};

/**
 * The wrong the record already held when somebody turned, in the engine's own reading.
 *
 * Written as what it was rather than as a motive, because that is all the engine knows: it asked
 * whether the record held a reason and these are the three answers it accepts.
 */
export const BETRAYAL_CAUSE_LABELS: Record<BetrayalCause, string> = {
  Grievance: 'A wrong they held against them',
  Quarrel: 'The quarrel between them',
  Design: 'A design on their life',
};

export type PlotObjective = 'Assassinate' | 'Depose';

export type PlotCause =
  | 'SuccessionPassedOver'
  | 'OfficeRevoked'
  | 'KinMurdered'
  | 'QuarrelBeyondReach';

export type PlotPhase = 'Gathering' | 'Access' | 'Ready';

export type PlotOutcome =
  | 'Ongoing'
  | 'Abandoned'
  | 'Exposed'
  | 'Betrayed'
  | 'Failed'
  | 'Succeeded';

export type PlotTie =
  | 'ObligationToLeader'
  | 'TrustInLeader'
  | 'GrievanceAgainstTarget'
  | 'Ambition'
  | 'Household';

export const PLOT_OBJECTIVE_LABELS: Record<PlotObjective, string> = {
  Assassinate: 'To kill the ruler',
  Depose: 'To unseat the ruler',
};

export const PLOT_CAUSE_LABELS: Record<PlotCause, string> = {
  SuccessionPassedOver: 'Over a succession they lost',
  OfficeRevoked: 'Over an office taken from them',
  KinMurdered: 'Over the murder of their kin',
  QuarrelBeyondReach: 'Over a quarrel they could not answer',
};

export const PLOT_PHASE_LABELS: Record<PlotPhase, string> = {
  Gathering: 'Gathering support',
  Access: 'Seeking a way in',
  Ready: 'Ready to move',
};

export const PLOT_OUTCOME_LABELS: Record<PlotOutcome, string> = {
  Ongoing: 'Still unfolding',
  Abandoned: 'Came to nothing',
  Exposed: 'Exposed',
  Betrayed: 'Betrayed from within',
  Failed: 'Attempted and failed',
  Succeeded: 'Succeeded',
};

export const PLOT_TIE_LABELS: Record<PlotTie, string> = {
  ObligationToLeader: 'for what they owed its leader',
  TrustInLeader: 'out of trust in its leader',
  GrievanceAgainstTarget: 'for their own grievance',
  Ambition: 'with a claim of their own',
  Household: 'through their household, unknowing',
};

export interface PlotMember {
  figureId: EntityId;
  joinedYear: number;
  tie: PlotTie;
  /** False for someone whose access was used without their knowing what it was for. */
  witting: boolean;
}

export interface PlotAct {
  year: number;
  sourceKind: string;
  phase: PlotPhase;
  actorId?: EntityId;
  detail: string;
  /** Whether this was public in the year it happened. Most acts are not. */
  known: boolean;
}

/**
 * One conspiracy, carried by its leader, everyone who knowingly joined it, and its target once
 * the plot became public.
 *
 * The engine keeps the whole truth; `publicYear` is the year the world learned of it, and is
 * absent where the world never did. A viewer must not present a secret act as something a
 * contemporary knew — that is what `publicYear` and each act's `known` flag are for.
 */
export interface Plot {
  id: number;
  leaderId: EntityId;
  targetId: EntityId;
  realmId?: EntityId;
  /** The side from which this figure page reads the shared plot facts. */
  viewpoint: 'Leader' | 'Member' | 'Target';
  objective: PlotObjective;
  cause: PlotCause;
  sourceKind: string;
  sourceEntityId?: EntityId;
  placeId?: EntityId;
  phase: PlotPhase;
  outcome: PlotOutcome;
  resolution?: string;
  betrayerId?: EntityId;
  startYear: number;
  endYear?: number;
  publicYear?: number;
  progress: number;
  requiredProgress: number;
  secrecy: number;
  suspicion: number;
  access: number;
  members: PlotMember[];
  acts: PlotAct[];
}

export interface DisputeAct {
  year: number;
  sourceKind: string;
  stage: DisputeStage;
  actorId?: EntityId;
  detail: string;
}

/**
 * One quarrel. Both parties carry the same record; `opened` says which side this page is,
 * so the viewer can say "was challenged by" where the other page says "challenged".
 */
export interface Dispute {
  id: number;
  otherId: EntityId;
  opened: boolean;
  cause: DisputeCause;
  sourceKind: string;
  sourceEntityId?: EntityId;
  placeId?: EntityId;
  stage: DisputeStage;
  outcome: DisputeOutcome;
  resolution?: string;
  arbiterId?: EntityId;
  startYear: number;
  endYear?: number;
  lastActionYear: number;
  acts: DisputeAct[];
}

export interface AffinityAct {
  year: number;
  sourceKind: string;
  stage: AffinityStage;
  actorId?: EntityId;
  detail: string;
}

/**
 * One friendship. Both parties carry the same record; `sought` says which side this page is,
 * so the viewer can say "was sought out by" where the other page says "sought out".
 *
 * `betrayerId` is present only where one of the two turned, and is the only field that tells
 * the betrayer's page from the betrayed one.
 */
export interface Affinity {
  id: number;
  otherId: EntityId;
  sought: boolean;
  origin: AffinityOrigin;
  sourceKind: string;
  sourceEntityId?: EntityId;
  placeId?: EntityId;
  stage: AffinityStage;
  outcome: AffinityOutcome;
  resolution?: string;
  betrayerId?: EntityId;
  startYear: number;
  endYear?: number;
  lastActionYear: number;
  acts: AffinityAct[];
}

/**
 * One betrayal, from either kind of tie. Both parties carry the same record; `turned` says which
 * side this page is, so the viewer can say "turned on" where the other page says "was turned on
 * by". The two entity ids are absolute, so the direction reads correctly without the flag.
 *
 * A `Friendship` betrayal also closed an `Affinity` between the same two people in the same year,
 * and that record holds the acts leading up to it. A `Marriage` has no such record and was not
 * ended by it — there is no divorce in this engine.
 */
export interface Betrayal {
  id: number;
  betrayerId: EntityId;
  betrayedId: EntityId;
  otherId: EntityId;
  turned: boolean;
  tie: BetrayalTie;
  cause: BetrayalCause;
  sourceKind: string;
  placeId?: EntityId;
  year: number;
}

/**
 * One person, with enough of the family tree attached to draw it.
 *
 * `name` is the styled name the chronicle uses, regnal numeral included — the engine
 * numbers rulers who share a name with a predecessor in the same realm, because at this
 * milestone's figure counts a line of succession is otherwise unreadable.
 */
export interface Figure {
  id: EntityId;
  name: string;
  sex: Sex;
  civilizationId: EntityId;
  cultureId: EntityId;
  /** The faith they hold. Absent if none has reached them. Distinct from their town's. */
  religionId?: EntityId;
  /** The house this figure belongs to by blood. Absent for someone married in from outside. */
  dynastyId?: EntityId;
  birthYear: number;
  deathYear?: number;
  deathCause: DeathCause;
  /** Specific form of the cause when known, such as a named plague or a flood. */
  deathDetail?: string;
  /** How they came out of the last day, when they did not die in it (schema 76). */
  fate?: FigureFate;
  /** The byname posterity gave them at death — "the Pious". Schema 64+. */
  epithet?: string;
  birthSettlementId?: EntityId;
  /**
   * Where they actually live, when that is finer than a realm. Set for a governor, who
   * lives in the town they govern — which is what exposes them to what happens there.
   */
  residenceSettlementId?: EntityId;
  residences: Residence[];
  /** What they were before the record began following them. See ORIGIN_LABELS. */
  origin: FigureOrigin;
  /** Facts known in the year an already-grown person entered the record. */
  background?: FigureBackground;
  /**
   * How they spend their life, once of age. See OCCUPATION_LABELS.
   *
   * Optional because exports older than the occupation model do not carry one, and a
   * default would claim a trade the record never assigned. See `compat.ts`.
   */
  occupation?: Occupation;
  /**
   * The trade, for a guildsman. See CRAFT_LABELS.
   *
   * Optional because exports written before crafts existed carry none, and absent — never
   * 'None' — for everyone who was never in a guild. See `compat.ts`.
   */
  craft?: Craft;
  /** The narrower trade they kept within the craft, if any (schema 77). See `trades.ts`. */
  specialty?: string;
  /**
   * Stages of the trade they reached, oldest first. Empty for everyone who never took a craft,
   * and empty — not absent — in exports written before schema 59: a container the loader
   * supplies, which is a list this world has nothing in rather than a fact it knows. See
   * `compat.ts`.
   */
  grades: CraftStep[];
  /** Absent in exports written before figures had one. Never defaulted — see `compat.ts`. */
  disposition?: Disposition;
  titles: Title[];
  /**
   * Rungs of an army they were raised to, oldest first. Empty for everyone who never took
   * to arms, and empty — not absent — in exports written before ranks existed: a container
   * the loader supplies, which is a list this world has nothing in rather than a fact it
   * knows. See `compat.ts`.
   */
  service: RankStep[];
  /** Their career as a scribe, oldest first. Empty for everyone else, and before schema 74. */
  letters: LettersStep[];
  /** Wars and engagements they stood in, in the order they were recorded. */
  campaigns: Campaign[];
  /** Trips they made and returned from. Distinct from where they live. */
  journeys: Journey[];
  /** Persistent directed relationships, one per other recorded figure. */
  bonds: FigureBond[];
  /** The bounded experiences still formative at the export's end. */
  memories: SalientMemory[];
  /** Absent in exports written before figures had one. Never defaulted — see `compat.ts`. */
  feelings?: Feelings;
  injuries: FigureInjury[];
  undertakings: Undertaking[];
  disputes: Dispute[];
  /** Friendships they made. Absent in exports written before schema 48 — see `compat.ts`. */
  affinities?: Affinity[];
  /**
   * Times they turned on somebody they were tied to, or were turned on, from either kind of tie.
   * Absent in exports written before schema 51 — see `compat.ts`.
   */
  betrayals?: Betrayal[];
  /** Conspiracies they led, knowingly joined, or learned had targeted them. */
  plots: Plot[];
  guardianships: Guardianship[];
  mentorships: Mentorship[];
  observations: SkyObservation[];
  claims: Claim[];
  motherId?: EntityId;
  fatherId?: EntityId;
  childIds: EntityId[];
  /** Every marriage in order. A widowed figure who remarried keeps both. */
  spouseIds: EntityId[];
}

export interface HistoryEvent {
  id: number;
  year: number;
  /**
   * Day within the year. Zero for everything an annual system records, which is most of
   * it: read it only where a finer date would actually be shown, and keep filtering and
   * indexing on `year`, which is what they have always used.
   */
  day: number;
  /** An estimate of the day, for an event dated by its year alone. Never a fact. Since schema 87. */
  likelyDay?: number;
  kind: string;
  /**
   * Whether this belongs to the narrative spine or to the vital register.
   *
   * The chronicle hides `Routine` by default and entity pages never do: a person's
   * own page is built from the events that mention them, so suppressing their birth
   * there would leave someone who appears in the world fully grown. It is a display
   * decision about the world's history, not a claim that the fact is unimportant.
   */
  significance: Significance;
  subject?: EntityId;
  object?: EntityId;
  location?: EntityId;
  extra?: EntityId[];
  data?: Record<string, string>;
}

/**
 * Denormalised lookups, built on load rather than read from the file.
 *
 * Values are indices into `events`. Without them, every entity page would scan the whole
 * event list on each navigation — fine at a thousand events, visibly slow at the three
 * hundred thousand the largest worlds carry.
 *
 * The engine used to write these into the export, and up to schema 56 they are still in the
 * file; `buildWorld` builds them itself either way. One pass over the parsed chronicle
 * measured at 272 ms on a 310,746-event world, against 3.0 s to parse the file it arrived in
 * and 0.8 s to read it off disk — so carrying them cost more to read than rebuilding them
 * costs to compute, and they scaled with the chronicle.
 */
export interface ExportIndices {
  eventsByEntity: Record<EntityId, number[]>;
  eventsByYear: Record<string, number[]>;
  eventCountsByKind: Record<string, number>;
}

export type AnyEntity =
  | Region
  | Culture
  | Civilization
  | Dynasty
  | Settlement
  | Figure
  | War
  | Battle
  | Religion
  | HolySite
  | HouseOfLetters
  | Artifact
  | TradeRoute;

export function kindOf(id: EntityId): EntityKind {
  return id.slice(0, id.indexOf(':')) as EntityKind;
}

export const KIND_LABELS: Record<string, string> = {
  cul: 'Culture',
  civ: 'Civilization',
  set: 'Settlement',
  fig: 'Figure',
  dyn: 'Dynasty',
  war: 'War',
  bat: 'Battle',
  reg: 'Region',
  art: 'Artifact',
  rel: 'Religion',
  rte: 'Trade route',
  hol: 'Holy site',
  lib: 'House of letters',
};
