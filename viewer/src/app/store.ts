import { normalizeExport, schemaVerdict, type SchemaVerdict } from './compat.ts';
import { buildTimeline, type Timeline } from './timeline.ts';
import {
  BIOME_ORDER,
  kindOf,
  type AnyEntity,
  type Battle,
  type Biome,
  type Civilization,
  type Craft,
  type Culture,
  type Dynasty,
  type EntityId,
  type ExportIndices,
  type Figure,
  type HistoryEvent,
  type HolySite,
  type Region,
  type Religion,
  type Artifact,
  type Series,
  type Settlement,
  type Undertaking,
  type Title,
  type TradeRoute,
  type War,
  type WorldExport,
} from './types.ts';
import { JsonSectionError } from './jsonSections.ts';
import { buildBynames, type Byname } from './namesakes.ts';
import { unpackRelief, type PlanetRaster } from './planetMap.ts';
import { readWorldJson } from './worldBody.ts';

/**
 * The loaded world, plus the lookup maps the views need.
 *
 * Built once on load. Every id-to-entity resolution in the app goes through a Map
 * here rather than an array scan, which is what makes cross-link navigation feel
 * instant when a history has tens of thousands of events.
 */
export interface World {
  export: WorldExport;
  /** The world as the file words it, set when names were translated. See `i18n/world.ts`. */
  written?: World;
  byId: Map<EntityId, AnyEntity>;
  /**
   * Event lookups by entity, by year, and by kind, built here rather than read from the file.
   *
   * The engine wrote these into the export up to schema 56 and no longer does: they are
   * reconstructible from `events` by one pass, they scaled with the chronicle, and the pass is
   * far cheaper than parsing the bytes they took up. They are built the same way for every
   * export, old or new, so an older file is not read differently — it just has a section in it
   * that nothing reads.
   */
  indices: ExportIndices;
  eventsFor: (id: EntityId) => HistoryEvent[];
  /** Every yearly measure recorded for one entity, in the order the engine sampled them. */
  seriesFor: (id: EntityId) => Series[];
  nameOf: (id: EntityId) => string;
  /**
   * What tells a figure apart from a contemporary of the same name and culture, or nothing for
   * someone who has no such namesake. Built on first use. See `buildBynames`.
   */
  bynameOf: (id: EntityId) => Byname | undefined;
  raster: DecodedRaster;
  /** The world as it stood in any year, replayed from the chronicle. */
  timeline: Timeline;
  /** One colour per realm, shared by every view that shows more than one. */
  colourOf: (id: EntityId) => string;
  /** Which schema wrote this file, and what it therefore cannot show. */
  schema: SchemaVerdict;
}

export interface DecodedRaster {
  resolution: number;
  minHeight: number;
  maxHeight: number;
  height: Uint8Array;
  biome: Uint8Array;
  flags: Uint8Array;
  biomeAt: (index: number) => Biome;
  /** The planet's own elevation, when the world was built on one. */
  relief?: PlanetRaster;
}

/**
 * Thrown for a file outside the readable range — too old, too new, or not an export at all.
 *
 * An export merely older than the current schema is not a mismatch and does not throw; it
 * loads, and `World.schema` carries what it will be missing. See `compat.ts`.
 */
export class SchemaMismatchError extends Error {
  readonly verdict: SchemaVerdict;

  constructor(verdict: SchemaVerdict) {
    super(verdict.summary);
    this.name = 'SchemaMismatchError';
    this.verdict = verdict;
  }
}

/**
 * Thrown when a world cannot be opened for a reason the reader can name: the file is not there,
 * is not a world export, or is larger than this browser can hold.
 *
 * The last is the one this exists for. A world past the heap's limit used to take the tab down
 * with it; the loader now counts the bytes as they arrive and stops while there is still a page
 * left to say why.
 */
export class WorldLoadError extends Error {
  readonly reason: 'missing' | 'malformed' | 'too-large';

  constructor(reason: WorldLoadError['reason'], message: string) {
    super(message);
    this.name = 'WorldLoadError';
    this.reason = reason;
  }
}

/**
 * V8 heap a world occupies per byte of its JSON, rounded up.
 *
 * Measured with `dev/measure-load.mjs` once the World is built: 1.3 for a 260 MB schema-55
 * file, 1.56 for a 53 MB schema-66 one (newer files write shorter numbers, so the same history
 * is fewer bytes for the same objects). Rounded to 2 for headroom, since the heap also has to
 * hold the page and whatever a view derives.
 */
const HEAP_PER_JSON_BYTE = 2;

/**
 * JSON bytes to attempt when the browser does not say how large its heap may grow.
 *
 * Only Chromium reports `performance.memory`. Elsewhere — Safari, the macOS app's WebKit view —
 * this is a guess, kept well above the largest world in the library (283 MB) and well below
 * where a 64-bit WebKit content process starts being killed for its memory.
 */
const FALLBACK_BYTE_BUDGET = 1024 * 1024 * 1024;

/** Top-level sections an export may carry that nothing in the viewer reads. */
const UNREAD_SECTIONS = [
  // Written up to schema 56 and rebuilt on load ever since (`buildIndices`). Skipped rather
  // than parsed and dropped: in a 260 MB world it is 9 MB of text and a quarter-million arrays.
  'indices',
];

/** How many bytes of JSON this browser can be expected to turn into a World. */
export function worldByteBudget(): number {
  const memory = (performance as Performance & { memory?: { jsHeapSizeLimit?: number } }).memory;
  const limit = memory?.jsHeapSizeLimit;
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return Math.floor(limit / HEAP_PER_JSON_BYTE);
  }
  return FALLBACK_BYTE_BUDGET;
}

/** How far opening a world has got. */
export interface LoadProgress {
  bytes: number;
  /** Bytes of JSON in all, where the server says. */
  total?: number;
  /** The part of the export being read, or `null` once it is all in and being indexed. */
  section: string | null;
}

/** Often enough to look alive, seldom enough not to slow the reading. */
const PROGRESS_MS = 100;

export async function loadWorld(
  url: string,
  byteBudget = worldByteBudget(),
  onProgress?: (progress: LoadProgress) => void,
): Promise<World> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new WorldLoadError(
      'missing',
      `Could not load ${url} (${response.status}). Generate a world first:\n` +
        `dotnet run --project src/HistoryEngine.Cli -- --seed 42`,
    );
  }

  // The declared length is a lower bound on the JSON (a gzipped body inflates to more), so a
  // file already past the budget can be refused before a byte of it is read.
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > byteBudget) {
    await response.body?.cancel().catch(() => {});
    throw tooLarge(url, declared, byteBudget);
  }

  const total = jsonLength(response, url);
  let bytes = 0;
  let reported = 0;

  let data: WorldExport;
  try {
    data = (await readWorldJson(response, {
      skip: UNREAD_SECTIONS,
      maxBytes: byteBudget,
      onTooLarge: (read) => tooLarge(url, read, byteBudget, true),
      onProgress: onProgress && ((read, section) => {
        bytes = read;
        const now = performance.now();
        if (now - reported < PROGRESS_MS) return;
        reported = now;
        onProgress({ bytes, total, section });
      }),
      // `schemaVersion` is the first key the engine writes, so a file from outside the
      // readable range is refused on its first few bytes rather than after its last.
      onSection: (key, value) => {
        if (key !== 'schemaVersion') return;
        const verdict = schemaVerdict(value as number);
        if (!verdict.readable) throw new SchemaMismatchError(verdict);
      },
    })) as unknown as WorldExport;
  } catch (error) {
    if (error instanceof JsonSectionError) {
      throw new WorldLoadError('malformed', `${url} is not a world export that can be read: ${error.message}.`);
    }
    // What a heap that has run out looks like, when it is caught at all.
    if (error instanceof RangeError && /string length|allocat|memory/i.test(error.message)) {
      throw tooLarge(url, null, byteBudget);
    }
    throw error;
  }
  performance.mark('world:parsed');

  // Refuse a file whose shape we cannot vouch for — a wrong chronicle is still worse than a
  // refused one. An older export inside the supported range is a different case: it is a
  // file with less in it, so it opens, and the view says which version wrote it.
  const verdict = schemaVerdict(data.schemaVersion);
  if (!verdict.readable) throw new SchemaMismatchError(verdict);

  if (onProgress) {
    onProgress({ bytes, total, section: null });
    // Indexing holds the thread, so let the page say so first.
    await new Promise((resolve) => setTimeout(resolve));
  }

  const world = buildWorld(data);
  performance.mark('world:built');
  return world;
}

/** How many bytes of JSON a response will turn out to be, when that can be known beforehand. */
function jsonLength(response: Response, url: string): number | undefined {
  const inflated = Number(response.headers.get('x-historia-inflated-length'));
  if (inflated > 0) return inflated;
  // A compressed body's length says nothing about what comes out of it.
  if (response.headers.get('content-encoding') || new URL(url, 'http://x').pathname.endsWith('.gz')) return undefined;
  return Number(response.headers.get('content-length')) || undefined;
}

function tooLarge(url: string, bytes: number | null, budget: number, atLeast = false): WorldLoadError {
  const mb = (n: number) => `${Math.round(n / (1024 * 1024)).toLocaleString('en')} MB`;
  const size = bytes === null ? 'too large' : `${atLeast ? 'at least ' : ''}${mb(bytes)}`;
  return new WorldLoadError(
    'too-large',
    `${url} is ${size} of history, and this browser can hold about ${mb(budget)} of it. ` +
      `The load was stopped before it could take the tab down with it.\n\n` +
      `A shorter history of the same seed opens (fewer --years), and so does this one in a ` +
      `browser that allows the page more memory.`,
  );
}

export function buildWorld(input: WorldExport): World {
  // An export is missing containers for two reasons — it predates the schema that added them,
  // or it is a current file whose empty ones the engine no longer writes. Filling them here
  // rather than in `loadWorld` means every caller that builds a world from a parsed export —
  // the tests included — reads the same shape the views were written against.
  const data = normalizeExport(input);
  const byId = new Map<EntityId, AnyEntity>();

  for (const collection of [
    data.regions,
    data.cultures,
    data.civilizations,
    data.dynasties,
    data.settlements,
    data.tradeRoutes,
    data.figures,
    data.wars,
    data.battles,
    data.religions,
    data.holySites,
    data.houses,
    data.artifacts,
  ] as AnyEntity[][]) {
    for (const entity of collection) byId.set(entity.id, entity);
  }

  const indices = buildIndices(data.events);

  const eventsFor = (id: EntityId): HistoryEvent[] => {
    const found = indices.eventsByEntity[id];
    if (!found) return [];
    return found.map((index) => data.events[index]);
  };

  // Bucketed once on load for the same reason the event index exists: an entity page should
  // cost a lookup, not a scan of every series in the world.
  const seriesByEntity = new Map<EntityId, Series[]>();
  for (const series of data.series ?? []) {
    const existing = seriesByEntity.get(series.entity);
    if (existing) existing.push(series);
    else seriesByEntity.set(series.entity, [series]);
  }

  const nameOf = (id: EntityId): string => {
    const entity = byId.get(id);
    if (entity && 'name' in entity) return entity.name;

    if (entity && kindOf(id) === 'rte') {
      const route = entity as TradeRoute;
      const a = byId.get(route.settlementAId);
      const b = byId.get(route.settlementBId);
      const nameA = a && 'name' in a ? a.name : route.settlementAId;
      const nameB = b && 'name' in b ? b.name : route.settlementBId;
      return `${nameA}–${nameB} route`;
    }

    // Unresolvable ids render as the id itself. A chronicle that throws is harder
    // to debug than one with an odd label in it.
    return id;
  };

  // Evenly spaced around the wheel by the golden angle, so neighbouring realms are unlikely to
  // land on neighbouring hues however many there are. Assigned once here rather than per view,
  // because a realm that is teal on the map and orange in a list is a realm you cannot follow.
  const colours = new Map<EntityId, string>();
  data.civilizations.forEach((civ, index) => {
    colours.set(civ.id, realmColour(index));
  });

  let bynames: Map<EntityId, Byname> | undefined;
  const bynameOf = (id: EntityId): Byname | undefined => {
    bynames ??= buildBynames(data.figures, nameOf, data.meta.endYear);
    return bynames.get(id);
  };

  return {
    export: data,
    byId,
    indices,
    eventsFor,
    seriesFor: (id) => seriesByEntity.get(id) ?? [],
    nameOf,
    bynameOf,
    raster: decodeRaster(data),
    timeline: buildTimeline(data),
    colourOf: (id) => colours.get(id) ?? 'var(--ink-faint)',
    schema: schemaVerdict(data.schemaVersion),
  };
}

/**
 * The three event lookups, in one pass over the chronicle.
 *
 * An event names an entity as its subject, its object, its location, or in `extra`, and may
 * name the same one twice — a battle whose subject is also its location. Each entity gets the
 * event once, which is what the engine's own index did, and the pages that read this expect.
 *
 * Measured on the largest world to hand (310,746 events, 30,443 entities): 272 ms, against
 * 2,996 ms to parse the file and 799 ms to read it. That ratio is the reason the engine stopped
 * writing this section out.
 */
function buildIndices(events: HistoryEvent[]): ExportIndices {
  const eventsByEntity: Record<EntityId, number[]> = {};
  const eventsByYear: Record<string, number[]> = {};
  const eventCountsByKind: Record<string, number> = {};

  for (let index = 0; index < events.length; index++) {
    const entry = events[index];

    const year = String(entry.year);
    (eventsByYear[year] ??= []).push(index);
    eventCountsByKind[entry.kind] = (eventCountsByKind[entry.kind] ?? 0) + 1;

    for (const id of [entry.subject, entry.object, entry.location]) {
      if (!id) continue;
      const bucket = (eventsByEntity[id] ??= []);
      if (bucket[bucket.length - 1] !== index) bucket.push(index);
    }

    for (const id of entry.extra ?? []) {
      const bucket = (eventsByEntity[id] ??= []);
      if (bucket[bucket.length - 1] !== index) bucket.push(index);
    }
  }

  return { eventsByEntity, eventsByYear, eventCountsByKind };
}

function decodeRaster(data: WorldExport): DecodedRaster {
  const { raster, relief } = data.world;

  const height = base64ToBytes(raster.height);
  const biome = base64ToBytes(raster.biome);
  const flags = base64ToBytes(raster.flags);

  return {
    resolution: raster.resolution,
    minHeight: raster.minHeight,
    maxHeight: raster.maxHeight,
    height,
    biome,
    flags,
    biomeAt: (index) => BIOME_ORDER[biome[index]] ?? 'Ocean',
    relief: relief && unpackRelief(
      relief.width, relief.height, base64ToBytes(relief.elevation), base64ToBytes(relief.lakes)),
  };
}

/** By the order realms were founded in, so a realm keeps its colour from the run to the reader. */
export function realmColour(index: number): string {
  return `hsl(${(index * 137.508) % 360} 62% 52%)`;
}

export function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------------------
// Typed accessors. The `byId` map is deliberately untyped-by-kind, so these
// narrow at the point of use and keep casts out of the views.
// ---------------------------------------------------------------------------

export function civOf(world: World, id: EntityId | undefined): Civilization | undefined {
  return id && kindOf(id) === 'civ' ? (world.byId.get(id) as Civilization) : undefined;
}

export function settlementOf(world: World, id: EntityId | undefined): Settlement | undefined {
  return id && kindOf(id) === 'set' ? (world.byId.get(id) as Settlement) : undefined;
}

export function tradeRouteOf(world: World, id: EntityId | undefined): TradeRoute | undefined {
  return id && kindOf(id) === 'rte' ? (world.byId.get(id) as TradeRoute) : undefined;
}

/** Every historical route touching one settlement, in founding order. */
export function tradeRoutesOf(world: World, settlementId: EntityId): TradeRoute[] {
  return world.export.tradeRoutes.filter(
    (route) => route.settlementAId === settlementId || route.settlementBId === settlementId,
  );
}

export function figureOf(world: World, id: EntityId | undefined): Figure | undefined {
  return id && kindOf(id) === 'fig' ? (world.byId.get(id) as Figure) : undefined;
}

export function regionOf(world: World, id: EntityId | undefined): Region | undefined {
  return id && kindOf(id) === 'reg' ? (world.byId.get(id) as Region) : undefined;
}

export function cultureOf(world: World, id: EntityId | undefined): Culture | undefined {
  return id && kindOf(id) === 'cul' ? (world.byId.get(id) as Culture) : undefined;
}

export function dynastyOf(world: World, id: EntityId | undefined): Dynasty | undefined {
  return id && kindOf(id) === 'dyn' ? (world.byId.get(id) as Dynasty) : undefined;
}

export function warOf(world: World, id: EntityId | undefined): War | undefined {
  return id && kindOf(id) === 'war' ? (world.byId.get(id) as War) : undefined;
}

/** Every battle of one war, in the order they were fought. */
export function battlesOf(world: World, war: War): Battle[] {
  const found: Battle[] = [];

  for (const id of war.battleIds) {
    const battle = world.byId.get(id) as Battle | undefined;
    if (battle) found.push(battle);
  }

  return found;
}

export function religionOf(world: World, id: EntityId | undefined): Religion | undefined {
  return id && kindOf(id) === 'rel' ? (world.byId.get(id) as Religion) : undefined;
}

export function holySiteOf(world: World, id: EntityId | undefined): HolySite | undefined {
  return id && kindOf(id) === 'hol' ? (world.byId.get(id) as HolySite) : undefined;
}

export function artifactOf(world: World, id: EntityId | undefined): Artifact | undefined {
  return id && kindOf(id) === 'art' ? (world.byId.get(id) as Artifact) : undefined;
}

/** Every artifact one settlement holds now, in the order they were made. */
export function treasuresOf(world: World, settlementId: EntityId): Artifact[] {
  return world.export.artifacts.filter((artifact) => artifact.holderId === settlementId);
}

/** One trade's guild in one town, and every master it is recorded as having had. */
export interface Guild {
  craft: Craft;
  /** Oldest mastery first. Never empty — a guild with no recorded master is not a guild here. */
  masteries: { title: Title; master: Figure }[];
}

/**
 * The guilds a town is recorded as having held, and who spoke for each.
 *
 * Derived rather than exported. The engine grants a mastery to a person, so a town's guilds are
 * the masteries whose scope is this town gathered by their trade — the same relation a
 * governorship has to its town, read the other way round. Ordering is by the year a trade first
 * had a master here, so the list reads as the order the town's companies appear in its record.
 *
 * Empty for every export before schema 58, which carried no mastery at all.
 */
export function guildsOf(world: World, settlementId: EntityId): Guild[] {
  const byCraft = new Map<Craft, { title: Title; master: Figure }[]>();

  for (const figure of world.export.figures) {
    for (const title of figure.titles) {
      if (title.kind !== 'GuildMaster') continue;
      if (title.scopeId !== settlementId) continue;
      if (!title.craft || title.craft === 'None') continue;

      const held = byCraft.get(title.craft) ?? [];
      held.push({ title, master: figure });
      byCraft.set(title.craft, held);
    }
  }

  const guilds: Guild[] = [];
  for (const [craft, masteries] of byCraft) {
    masteries.sort((a, b) => a.title.fromYear - b.title.fromYear);
    guilds.push({ craft, masteries });
  }

  return guilds.sort(
    (a, b) => a.masteries[0].title.fromYear - b.masteries[0].title.fromYear,
  );
}

/** Every artifact one person claims now, in the order they were made. */
export function treasuresOwnedBy(world: World, figureId: EntityId): Artifact[] {
  return world.export.artifacts.filter((artifact) => artifact.ownerId === figureId);
}

/**
 * Every surviving thing one craftsman made, oldest first.
 *
 * The other direction of `creatorId`: an object names its maker, and this is what lets the maker
 * name their objects back. Books are in it too: a tome's creator is its author, and writing one
 * is work as much as beating gold is.
 */
export function worksMadeBy(world: World, figureId: EntityId): Artifact[] {
  return world.export.artifacts.filter((artifact) => artifact.creatorId === figureId);
}

/**
 * Every book about this person, whoever wrote it, oldest first. A manual names whose knowledge it
 * holds as its subject, but it is about sieges, a craft or roads and not about them.
 */
export function booksAbout(world: World, figureId: EntityId): Artifact[] {
  return world.export.artifacts.filter(
    (artifact) => artifact.tomeContents?.subjectId === figureId && !artifact.tomeContents.teaches,
  );
}

/** Everybody who went looking for a lost thing, in the order they set out (schema 71). */
export function questsFor(world: World, artifactId: EntityId): { seeker: Figure; quest: Undertaking }[] {
  return world.export.figures
    .flatMap((seeker) => (seeker.undertakings ?? [])
      .filter((goal) => goal.kind === 'Quest' && goal.targetId === artifactId)
      .map((quest) => ({ seeker, quest })))
    .sort((a, b) => a.quest.startYear - b.quest.startYear);
}

/** Resolves a list of figure ids, dropping any that do not. */
export function figures(world: World, ids: EntityId[] | undefined): Figure[] {
  if (!ids) return [];

  const found: Figure[] = [];
  for (const id of ids) {
    const figure = figureOf(world, id);
    if (figure) found.push(figure);
  }

  return found;
}
