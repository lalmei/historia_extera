import { DisasterEpisode } from '../components/DisasterEpisode';
import type { DisasterLives } from '../disasterLives';
import type React from 'react';
import '../evolution/planet-globe.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { loreLabel } from '../i18n/lore.ts';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import { NarratedEvent } from '../components/EventList';
import { EntityLink } from '../components/common';
import { useGlobeSession } from '../components/globeSession';
import { GlobeViewport, type Relief } from '../components/GlobeViewport';
import { evolutionText } from '../evolution/labels';
import { QUALITIES, keepQuality, savedQuality, type Drawing, type Quality } from '../quality.ts';
import { MapStage, ReliefControls, ShapeSwitch } from '../components/MapStage';
import { useMapSurface } from '../components/useMapSurface';
import { MapLayer, MapViewport, type OverlayScale } from '../components/MapViewport';
import { WaysOnMap } from '../components/WaysOnMap';
import { WornLand, WornLandKey } from '../components/WornLand';
import TownsOnMap, { type MapTown, type Shown } from '../components/TownsOnMap';
import TownsInRelief from '../components/TownsInRelief';
import CampsInRelief, { type CampOnMap } from '../components/CampsInRelief';
import { NomadsOnMap } from '../components/Nomads';
import { HordesOnMap } from '../components/Hordes';
import { EarlyMarks, EarlyPatches } from '../components/EarlyOnMap';
import { culturePalette, drySpots, earlyOf, groupsAt, meetingsAt, spot, type GroupAt, type MeetingAt } from '../early.ts';
import { century, originsOf } from '../ancestry.ts';
import { chiefIn, tradesIn } from '../firstPeoples.ts';
import { techniques, type Skill } from '../evolution/stoneSkills.ts';
import { townWidths, widthsInRelief } from '../town/onMap.ts';
import { labelFill, type MapNames } from '../mapLabels';
import { realmPlaces, type RealmName } from '../realmLabels';
import { wallsByTown } from '../walls';
import { YearsAfter } from '../components/YearsAfter';
import { useYearPlayback, YearScrubber } from '../components/YearScrubber';
import { ClimateOfYear } from './Climate';
import { endingOf } from '../ending.ts';
import { decayOf } from '../features/decay.ts';
import { landLine, stateName } from '../features/ruinText.ts';
import {
  housesOnMap,
  landmarkMarks,
  libraryMarks,
  waterMarks,
  wallsStanding,
  waterLabel,
  type HouseMark,
  type HouseOnMap,
  type LibraryMark,
} from '../mapLayers';
import { HOUSE_KIND_LABELS } from '../houseOfLetters';
import { regionalBattles } from '../planetMap';
import { navigate, yearHref } from '../router';
import { markerDistanceSquared, settlementRadius, type Point } from '../mapView';
import type { GroundLayer } from '../terrainCanvas';
import { settlementOf, type World } from '../store';
import { seenAt } from '../mooring.ts';
import { SEASONED } from '../ways.ts';
import { provinceAt, realmShapes, squaresOf } from '../borders';
import { overlordsAt } from '../vassals';
import { riverPaths } from '../mapDetail';
import { buildGrid, buildRealms } from '../territory';
import type { Standing } from '../timeline';
import {
  SITE_LABELS,
  type Battle,
  type Civilization,
  type EntityId,
  type HolySite,
  type Region,
  type Settlement,
} from '../types';

/** The same historical positions, paths and year controls drive both projections. */
type Colouring = 'realm' | 'faith' | 'culture';

type TownIcon = { settlement: Settlement; mx: number; my: number };

type Hover =
  | { kind: 'battle'; battle: Battle }
  | { kind: 'settlement'; standing: Standing }
  | { kind: 'ruin'; settlement: Settlement }
  | { kind: 'holy-site'; site: HolySite }
  | { kind: 'harbour'; settlement: Settlement }
  | { kind: 'landmark'; settlement: Settlement }
  | { kind: 'library'; mark: LibraryMark }
  | { kind: 'house'; mark: HouseMark }
  | { kind: 'group'; at: GroupAt }
  | { kind: 'meeting'; at: MeetingAt }
  | { kind: 'region'; region: Region; owner?: EntityId };

/** One drawn stroke in map units. A wrapped link needs two of them. */
type Stroke = { x1: number; y1: number; x2: number; y2: number };

/**
 * The stroke or strokes that join two points, taking the seam when the world wraps.
 *
 * A link between a town at the eastern edge and one at the western edge is a short hop in a
 * periodic world and the simulation has always treated it as one. Drawn naively it is a line
 * clean across the map — visually the single longest connection in the world, and the only
 * reading that is certainly false. Crossing the seam splits it in two: out through one edge,
 * back in through the other, at the latitude the link actually crosses.
 */
function link(from: Stroke, periodic: boolean): Stroke[] {
  const dx = from.x2 - from.x1;
  if (!periodic || Math.abs(dx) <= 50) return [from];

  // The short way round leaves through the nearer edge: east when the naive line ran west.
  const wrapped = from.x1 + (dx > 0 ? dx - 100 : dx + 100);
  const exit = wrapped < 0 ? 0 : 100;
  const crossing = (exit - from.x1) / (wrapped - from.x1);
  const y = from.y1 + (from.y2 - from.y1) * crossing;

  // A town sitting exactly on the seam leaves the map at the point it starts, so one half has
  // no length. Dropped rather than drawn: a round cap on a zero-length line is a stray dot on
  // the edge of the world.
  return [
    { x1: from.x1, y1: from.y1, x2: exit, y2: y },
    { x1: exit === 0 ? 100 : 0, y1: y, x2: from.x2, y2: from.y2 },
  ].filter((stroke) => stroke.x1 !== stroke.x2 || stroke.y1 !== stroke.y2);
}

/** What a year shows before the reader asks for the rest of it. */
const YEAR_EVENTS = 3;
const noWidths: ReadonlyMap<string, number> = new Map();
const noCamps: ReadonlySet<string> = new Set();
/** How wide a line is in the relief when the whole country is in sight. */
const FAR_LINES = 0.0589;

export function WorldMap({
  world, source, initialYear, episode, active,
}: {
  world: World; source: string; initialYear?: number; episode?: DisasterLives;
  /** False while the page shows the planet or its prehistory instead. */
  active: boolean;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);
  const { raster, export: data, timeline } = world;
  const { startYear, endYear } = data.meta;
  const periodic = data.world.eastWestPeriodic;

  const grid = useMemo(() => buildGrid(data.world, data.regions), [data.world, data.regions]);
  const squares = useMemo(() => squaresOf(data.world, grid, timeline.everHeld, data.settlements), [data, grid, timeline]);
  const { round: globe, setRound: setGlobe } = useGlobeSession();
  const [failed, setFailed] = useState(false);
  const [solid, setSolid] = useState(false);
  const [relief, setRelief] = useState<Relief>({ height: 10, hour: 10, clouds: true });
  // Each remembers its own: countries are for reading a map, and the view from space is for flying.
  const [layers, setLayers] = useState<{ map: GroundLayer; relief: GroundLayer }>({ map: 'biome', relief: 'satellite' });
  const layer = solid ? layers.relief : layers.map;
  const [quality, setQuality] = useState<Quality>(savedQuality);
  const [drawing, setDrawing] = useState<Drawing>();
  const { base, state, borders, ways } = useMapSurface(world, source, layer, squares, solid);
  const round = globe || solid;
  const Viewport = round ? GlobeViewport : MapViewport;
  const [target, setTarget] = useState<Point & { battle: Battle }>();
  const [showBattles, setShowBattles] = useState(true);
  const [colouring, setColouring] = useState<Colouring>('realm');
  const [showRivers, setShowRivers] = useState(true);
  const [showWaterways, setShowWaterways] = useState(true);
  const [showRoads, setShowRoads] = useState(true);
  const [showSettlements, setShowSettlements] = useState(true);
  const [showRuins, setShowRuins] = useState(true);
  const [showHolySites, setShowHolySites] = useState(true);
  const [showEarly, setShowEarly] = useState(true);
  const [camped, setCamped] = useState(noCamps);
  const [showTerritory, setShowTerritory] = useState(true);
  const [showRealmNames, setShowRealmNames] = useState(true);
  const [showHarbours, setShowHarbours] = useState(true);
  const [showHouses, setShowHouses] = useState(true);
  const [showWalls, setShowWalls] = useState(true);
  const [showTownPlans, setShowTownPlans] = useState(true);
  // Towns drawn with their streets, which need neither a dot nor a square of walls.
  const [shown, setShown] = useState<Shown>(() => new Map());
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [showLibraries, setShowLibraries] = useState(true);
  const [showWornLand, setShowWornLand] = useState(false);
  const nomads = data.features?.nomads?.camps;
  const [showNomads, setShowNomads] = useState(true);
  const [quarter, setQuarter] = useState(2);
  const { year, setYear, playing, setPlaying } = useYearPlayback(initialYear ?? endYear, endYear, active);
  // How long after its last year the abandoned part of the world is looked at.
  const decay = decayOf(data);
  const wild = !!decay?.reclaim && year === endYear;
  const [chosenAfter, setAfter] = useState(0);
  const after = wild ? chosenAfter : 0;
  // Nobody is left to keep a border once the world has ended.
  const claim = endingOf(world) ? Math.max(0, 1 - after / 50) : 1;
  const [focus, setFocus] = useState<EntityId | null>(null);
  const [hovered, setHovered] = useState<Hover | null>(null);
  const flatFallback = useCallback(() => {
    setFailed(true);
    setGlobe(false);
    setSolid(false);
    setHovered(null);
  }, [setGlobe]);
  useEffect(() => setHovered(null), [year, globe, solid]);

  const rivers = useMemo(() => riverPaths(data.world), [data.world]);
  const order = useMemo(() => data.civilizations.map((civ) => civ.id), [data.civilizations]);

  // A second wheel for faiths, offset from the realm hues so the two colourings are never
  // mistaken for each other at a glance.
  const faithColours = useMemo(() => {
    const colours = new Map<EntityId, string>();
    data.religions.forEach((faith, index) => {
      colours.set(faith.id, `hsl(${(40 + index * 137.508) % 360} 55% 58%)`);
    });
    return colours;
  }, [data.religions]);

  // The export tracks ownership over time and a culture per realm, not the
  // ethnicity of individual residents. A conquest changes the governing culture.
  const cultures = useMemo(() => new Map(data.cultures.map((culture, i) =>
    [culture.id, { ...culture, colour: `hsl(${(205 + i * 137.508) % 360} 76% 61%)` }])),
    [data.cultures]);
  const cultureOf = useMemo(() => new Map(data.civilizations.map(civ =>
    [civ.id, cultures.get(civ.cultureId)])), [cultures, data.civilizations]);
  const colourOf = (id: EntityId) => colouring === 'culture'
    ? cultureOf.get(id)?.colour ?? 'rgb(150 150 150)' : world.colourOf(id);

  const owners = useMemo(() => timeline.ownersAt(year), [timeline, year]);
  const realms = useMemo(() => buildRealms(grid, owners, order), [grid, owners, order]);
  // The squares themselves only show when the ground cannot be drawn.
  const overlords = useMemo(() => overlordsAt(world, year), [world, year]);
  const shapes = useMemo(() => borders ? realmShapes(borders, grid, owners, order) : borders === null ? realms : [],
    [borders, realms, grid, owners, order]);
  const places = useMemo(() => realmPlaces(grid, owners), [grid, owners]);
  const standing = useMemo(() => timeline.settlementsAt(year), [timeline, year]);
  // Paint smaller settlements last so a nearby city cannot cover them.
  const dots = useMemo(
    () => [...standing].sort((a, b) => settlementRadius[b.tier] - settlementRadius[a.tier]),
    [standing],
  );
  const independentHolySites = useMemo(
    () => data.holySites.filter((site) => !site.settlementId && site.foundedYear <= year),
    [data.holySites, year],
  );

  /**
   * Towns that stood in this year and do not any more.
   *
   * They used to leave the map the year they emptied, which quietly made every abandonment
   * invisible — a frontier that was settled and then given up reads exactly like one nobody
   * ever reached. A ruin is also the only way back to that settlement's page from the map.
   */
  const ruins = useMemo(
    () =>
      data.settlements.filter(
        (settlement) =>
          settlement.abandonedYear !== undefined && settlement.abandonedYear <= year,
      ),
    [data.settlements, year],
  );

  const harbours = useMemo(
    () => waterMarks(standing, data.world, raster),
    [standing, data.world, raster],
  );
  const landmarks = useMemo(
    () => landmarkMarks(standing, data.world),
    [standing, data.world],
  );
  const libraries = useMemo(() => libraryMarks(world, year), [world, year]);
  const land = data.features?.land;
  const wallYears = useMemo(() => wallsByTown(data.events, data.settlements), [data]);
  const walls = useMemo(
    () => wallsStanding(standing, year, wallYears),
    [standing, year, wallYears],
  );
  const houses = useMemo(() => housesOnMap(world, year, focus), [world, year, focus]);
  const ownerOf = useMemo(() => {
    const owners = new Map<EntityId, EntityId>();
    for (const entry of standing) owners.set(entry.settlement.id, entry.civilizationId);
    return (settlementId: EntityId, fallback: EntityId) => owners.get(settlementId) ?? fallback;
  }, [standing]);

  /**
   * Each route's traffic in the selected year, from the yearly series.
   *
   * The export's own `traffic` field is the final year's, and drawing an early map with it
   * would leak the future into the past — which is why these lines were a constant width until
   * the engine began sampling. A route with no series (an older file) simply has no width to
   * vary and falls back to the flat stroke.
   */
  const trafficAt = useMemo(() => {
    const now = new Map<EntityId, number>();

    for (const route of data.tradeRoutes) {
      const series = world.seriesFor(route.id).find((one) => one.metric === 'traffic');
      if (!series) continue;

      const index = year - series.fromYear;
      if (index >= 0 && index < series.values.length) now.set(route.id, series.values[index]);
    }

    return now;
  }, [data.tradeRoutes, world, year]);

  const battlePoint = (battle: Battle) => {
    const region = world.byId.get(battle.regionId) as Region | undefined;
    return region && {
      battle,
      x: region.minX + region.width / 2,
      z: region.minZ + region.height / 2,
    };
  };
  const battles = useMemo(
    () => showBattles
      ? regionalBattles(timeline.battlesIn(year), target?.battle.id).map(battlePoint).filter(point => !!point)
      : [],
    [timeline, year, world, showBattles, target],
  );
  const battleList = useMemo(() => [...data.battles].sort((a, b) => a.year - b.year || a.day - b.day), [data.battles]);

  // Those who lived on the land before the realms, and beside them. The finer ground moves them out of its waters.
  const early = useMemo(() => earlyOf(world), [world]);
  const cultureHue = useMemo(() => culturePalette(originsOf(world)?.cultures ?? []), [world]);
  const patched = (lines: number) => (solid ? Math.round(Math.min(1, Math.max(0, lines / FAR_LINES - 0.25)) * 5) / 5 : Math.min(1, 0.45 + 1.5 * lines));
  const [dry, setDry] = useState<ReadonlyMap<string, Point>>(() => new Map());
  useEffect(() => {
    if (!early || !base.land) return;
    let stopped = false;
    drySpots(world, base.land, early).then((found) => { if (!stopped) setDry(found); }, console.error);
    return () => { stopped = true; };
  }, [world, early, base.land]);
  const [free, meetings] = useMemo(() => {
    if (!early) return [[], []];
    const landed = <T extends Point>(one: T): T => ({ ...one, ...dry.get(spot(one.x, one.y)) });
    return [groupsAt(early, year).map(landed), meetingsAt(early, year).map(landed)];
  }, [early, year, dry]);
  const freePeople = useMemo(() => free.reduce((sum, { people }) => sum + people, 0), [free]);
  const camps = useMemo<CampOnMap[]>(() => (!showEarly ? [] : [
    ...free.map(({ group, x, y, people, life }) => ({ id: `group-${group.id}`, x, y, plan: { life, people, seed: group.id } })),
    ...meetings.map(({ meeting, x, y, held, guests, monument }) => ({ id: `meeting-${meeting.id}`, x, y,
      plan: { life: 'Gathering' as const, people: 0, seed: meeting.id, guests: held ? guests : 0, monument: monument ? meeting.monument!.kind : undefined } })),
  ]), [showEarly, free, meetings]);

  const population = useMemo(() => standing.reduce((sum, { settlement }) => {
    const series = world.seriesFor(settlement.id).find(entry => entry.metric === 'population');
    return sum + (series?.values[year - series.fromYear] ?? 0);
  }, 0), [world, standing, year]);

  const yearEvents = useMemo(() => {
    const found = world.indices.eventsByYear[String(year)] ?? [];
    return found
      .map((index) => data.events[index])
      // Ordinary life among the first peoples is all there is to tell of the years before the realms.
      .filter((event) => event.significance !== 'Routine' || event.kind.startsWith('Early'))
      // The few shown first are the ones that mattered most. The sort keeps their order otherwise.
      .sort((a, b) => Number(b.significance === 'Notable') - Number(a.significance === 'Notable')
        || Number(a.kind.startsWith('Early')) - Number(b.kind.startsWith('Early')));
  }, [data, world, year]);
  const line = (event: (typeof yearEvents)[number]) => (
    <li key={event.id} className="text-xs leading-relaxed">
      <NarratedEvent world={world} event={event} />
    </li>
  );

  const toWorld = (value: number, axis: 'x' | 'z') =>
    axis === 'x'
      ? ((value - data.world.minX) / data.world.width) * 100
      : ((value - data.world.minZ) / data.world.height) * 100;

  // A port is drawn on the shore of the map, and so is all that belongs to it.
  const townPoint = (town: { x: number; z: number }) => {
    const { x, z } = seenAt(world, town);
    return { x: toWorld(x, 'x'), y: toWorld(z, 'z') };
  };

  // Repeat icons in screen space, so the flag or harbour beside a settlement
  // stays the same size and distance from it all the way to the horizon.
  const place = (point: Point, scale: OverlayScale, mark?: TownIcon) => {
    const p = scale.projection ? scale.projection.project(point) : point;
    if (!p || !mark) return p;
    const [dx, dy] = [mark.mx - point.x, mark.my - point.y];
    // Beside a town that is drawn, an icon stands at its edge.
    const away = scale.symbols + (shown.get(mark.settlement.id) ?? 0) / (Math.hypot(dx, dy) || 1);
    return { x: p.x + dx * away, y: p.y + dy * away };
  };

  const townTransform = (town: { x: number; z: number }, scale: OverlayScale, angle = 0) => {
    const point = townPoint(town);
    const p = place(point, scale);
    return p ? `translate(${p.x} ${p.y}) scale(${scale.symbols}) rotate(${angle}) translate(${-point.x} ${-point.y})` : 'scale(0)';
  };

  /** For a glyph that is drawn at its own offset already. */
  const markTransform = (mark: TownIcon, scale: OverlayScale) => {
    const point = townPoint(mark.settlement);
    const p = place(point, scale, mark);
    return p ? `translate(${p.x} ${p.y}) scale(${scale.symbols}) translate(${-mark.mx} ${-mark.my})` : 'scale(0)';
  };

  const iconTransform = (mark: TownIcon, scale: OverlayScale) => {
    const p = place(townPoint(mark.settlement), scale, mark);
    return p ? `translate(${p.x} ${p.y}) scale(${scale.symbols})` : 'scale(0)';
  };

  /**
   * What lies under the cursor, resolved from the pointer position rather than from per-shape
   * handlers: a settlement dot sits on top of its own region, and two overlapping sets of
   * mouse handlers fight over which one is "hovered".
   *
   * <b>Nearest wins, across all three kinds of marker.</b> Taking each kind in turn and stopping
   * at the first hit inside its radius sounds equivalent and is not: the pick radii are several
   * times the size of the marks, so whichever kind is tested first swallows everything near it.
   * Ruins are the case that proves it — a town is usually abandoned in a district with other
   * towns in it, so every ruin on the map sits within a dot's radius and none of them could be
   * hovered or clicked at all. Ties go to the living, by the order these are considered.
   */
  const probe = (point: Point, scale: OverlayScale): Hover | null => {
    const within: { hover: Hover; distance: number }[] = [];

    const considerMap = (hover: Hover, x: number, y: number, radius: number) => {
      const distance = markerDistanceSquared({ x, y }, point, periodic && !scale.projection);
      if (distance <= (radius * scale.hit) ** 2) within.push({ hover, distance });
    };
    const consider = (hover: Hover, worldX: number, worldZ: number, radius: number) => {
      const p = place(townPoint({ x: worldX, z: worldZ }), scale);
      if (p) considerMap(hover, p.x, p.y, radius);
    };

    const considerIcon = (hover: Hover, mark: TownIcon, radius: number) => {
      const position = place(townPoint(mark.settlement), scale, mark);
      if (position) considerMap(hover, position.x, position.y, radius);
    };

    const considerTown = (hover: Hover, town: Settlement) => {
      const reach = shown.get(town.id);
      const p = reach && place(townPoint(town), scale);
      if (!p) return;
      const distance = markerDistanceSquared(p, point, periodic && !scale.projection);
      // Marks on the town come first: they are small, and the town is everywhere around them.
      if (distance <= reach ** 2) within.push({ hover, distance: Math.max(distance, scale.hit ** 2) });
    };

    if (showSettlements) {
      for (const entry of standing) {
        considerTown({ kind: 'settlement', standing: entry }, entry.settlement);
        consider({ kind: 'settlement', standing: entry }, entry.settlement.x, entry.settlement.z, 1.6);
      }
    }

    if (showRuins) {
      for (const settlement of ruins) {
        considerTown({ kind: 'ruin', settlement }, settlement);
        consider({ kind: 'ruin', settlement }, settlement.x, settlement.z, 1.4);
      }
    }

    if (showHolySites) {
      for (const site of independentHolySites) {
        consider({ kind: 'holy-site', site }, site.x, site.z, 1.5);
      }
    }

    if (showHarbours) {
      for (const mark of harbours) {
        considerIcon({ kind: 'harbour', settlement: mark.settlement }, mark, 1.35);
      }
    }

    if (showLandmarks) {
      for (const mark of landmarks) {
        considerIcon({ kind: 'landmark', settlement: mark.settlement }, mark, 1.2);
      }
    }

    if (showLibraries) {
      for (const mark of libraries) considerIcon({ kind: 'library', mark }, mark, 1.2);
    }

    if (showHouses) {
      for (const house of houses) {
        for (const mark of house.marks) {
          considerIcon({ kind: 'house', mark }, mark, 1.45);
        }
      }
    }

    if (showEarly) {
      const near = (hover: Hover, point: Point, radius: number) => {
        const p = place(point, scale);
        if (p) considerMap(hover, p.x, p.y, radius);
      };
      for (const at of meetings) near({ kind: 'meeting', at }, at, 1.4);
      for (const at of free) near({ kind: 'group', at }, at, 1.1);
    }

    for (const { battle, x, z } of battles) consider({ kind: 'battle', battle }, x, z, 1.9);

    if (within.length > 0) {
      let nearest = within[0];
      for (const candidate of within) {
        if (candidate.distance < nearest.distance) nearest = candidate;
      }

      return nearest.hover;
    }

    const ground = scale.projection ? scale.projection.ground(point.x, point.y) : point;
    const region = ground && (borders ? provinceAt(borders, grid, ground.x, ground.y) : grid.atPoint(ground.x, ground.y));
    return region ? { kind: 'region', region, owner: owners.get(region.id) } : null;
  };

  const click = (hovered: Hover | null) => {
    if (!hovered) return;

    if (hovered.kind === 'battle') {
      navigate(`/${hovered.battle.id}`);
      return;
    }

    if (hovered.kind === 'settlement') {
      navigate(`/${hovered.standing.settlement.id}`);
      return;
    }

    if (hovered.kind === 'ruin') {
      navigate(`/${hovered.settlement.id}`);
      return;
    }

    if (hovered.kind === 'holy-site') {
      navigate(`/${hovered.site.id}`);
      return;
    }

    if (hovered.kind === 'harbour' || hovered.kind === 'landmark') {
      navigate(`/${hovered.settlement.id}`);
      return;
    }

    if (hovered.kind === 'library') {
      navigate(`/${hovered.mark.house.id}`);
      return;
    }

    if (hovered.kind === 'house') {
      navigate(`/${hovered.mark.house.id}`);
      return;
    }

    if (hovered.kind === 'group' || hovered.kind === 'meeting') return;

    // Clicking bare ground focuses whoever holds it, and clicking the sea clears the focus —
    // which is the gesture people try first and otherwise does nothing at all.
    setFocus(hovered.owner && hovered.owner !== focus ? hovered.owner : null);
  };

  const dimmed = (civilizationId: EntityId) => focus !== null && focus !== civilizationId;
  const focused = focus ? data.civilizations.find((civ) => civ.id === focus) : undefined;
  const episodePlace = episode?.event.year === year ? settlementOf(world, episode.event.subject) : undefined;
  const centre = episodePlace ?? battles[0] ?? standing.find(entry => entry.isCapital)?.settlement
    ?? standing[0]?.settlement ?? data.settlements[0];
  const episodeRoute = yearHref('map', year, episode?.event.id);

  const names = useMemo<MapNames | undefined>(() => {
    if (!showSettlements) return;
    const obstacles: MapNames['obstacles'] = [];
    const reserveIcon = (mark: TownIcon) =>
      obstacles.push({ ...townPoint(mark.settlement), offset: mark, radius: 1.2, away: shown.get(mark.settlement.id) });
    if (showHarbours) harbours.forEach(reserveIcon);
    if (showLandmarks) landmarks.forEach(reserveIcon);
    if (showLibraries) libraries.forEach(reserveIcon);
    if (showHouses) houses.forEach((house) => house.marks.forEach(reserveIcon));
    if (showRuins) ruins.forEach((ruin) => obstacles.push({ ...townPoint(ruin), radius: 0.7 }));
    if (showHolySites) independentHolySites.forEach((site) => obstacles.push({ ...townPoint(site), radius: 0.8 }));
    for (const battle of battles) obstacles.push({ ...townPoint(battle), radius: 2.1 });
    if (episodePlace) obstacles.push({ ...townPoint(episodePlace), radius: 2.7 });

    return {
      towns: standing.map((entry) => ({
        ...townPoint(entry.settlement),
        id: entry.settlement.id,
        name: entry.settlement.name,
        tier: entry.tier,
        capital: entry.isCapital,
        faded: dimmed(entry.civilizationId),
        drawn: shown.get(entry.settlement.id),
      })),
      obstacles,
    };
  }, [
    data.world, standing, focus, showSettlements, showHarbours, harbours, showLandmarks, landmarks,
    showLibraries, libraries, showHouses, houses, showRuins, ruins, showHolySites, independentHolySites, battles, episodePlace, shown, ways,
  ]);

  const [widths, inRelief] = useMemo(() => {
    const all = data.settlements.map((town) => ({ id: town.id, peak: town.peakPopulation, ...townPoint(town) }));
    return [townWidths(all, periodic), widthsInRelief(all)];
  }, [data, periodic, ways]);
  const planned = useMemo<MapTown[]>(() => {
    if (!showTownPlans) return [];
    const of = (settlement: Settlement) => ({ settlement, ...townPoint(settlement), width: widths.get(settlement.id)! });
    return [
      ...(showRuins ? ruins.map((settlement) => ({ ...of(settlement), faded: false })) : []),
      ...(showSettlements ? dots.map((entry) => ({
        ...of(entry.settlement), colour: colourOf(entry.civilizationId), faded: dimmed(entry.civilizationId),
      })) : []),
    ];
  }, [showTownPlans, showRuins, ruins, showSettlements, dots, widths, colouring, focus, world, ways]);

  const realmNames = useMemo<RealmName[] | undefined>(() => {
    if (!showRealmNames || claim === 0) return;
    const living = new Map(timeline.realmsAt(year).map((civ) => [civ.id, civ.name]));
    return places.flatMap((place) => {
      const name = living.get(place.id);
      // A culture or faith colour would claim the hue for something else, so names go plain.
      const colour = colouring === 'realm'
        ? `color-mix(in srgb, ${world.colourOf(place.id)} 45%, ${labelFill})` : labelFill;
      return name ? [{ ...place, name, colour, faded: dimmed(place.id) }] : [];
    });
  }, [showRealmNames, claim === 0, places, timeline, year, world, colouring, focus]);
  const waysAt = (lines: number, project?: (point: Point) => Point | null) => (
    <WaysOnMap
      world={world}
      ways={ways}
      year={year}
      traffic={trafficAt}
      land={showRoads}
      water={showWaterways}
      lines={lines}
      project={project}
      after={after}
    />
  );
  const groupLine = ({ group, people, tribe }: GroupAt) => {
    const partner = early && tradesIn(early, group.id, year);
    const origins = originsOf(world);
    const place = origins?.cultures.find(({ id }) => id === group.culture);
    const skill = place && techniques[place.skill as Skill]?.[language === 'fr' ? 'fr' : 'en'];
    return [
      tr('groupSize', { people }),
      tribe && tr('ofTribe', { tribe: tribe.name, chief: chiefIn(tribe, year) }),
      partner && tr('tradesWith', { town: world.nameOf(partner) }),
      place && tr('peopleSince', { years: century(place.before + year - startYear).toLocaleString(numberLocale(language)) }),
      skill && tr('knownFor', { skill: skill.toLocaleLowerCase(language) }),
    ].filter(Boolean).join(' · ');
  };
  const meetingLine = ({ meeting, held, guests }: MeetingAt) => [
    tr(`meeting${meeting.kind}`),
    held ? tr('groupsMeet', { groups: guests, season: tr(`season${meeting.season}`) }) : tr('nobodyComes', { year: meeting.toYear }),
    meeting.monument && meeting.monument.year <= year && (meeting.monument.year < startYear ? tr('beforeRecord') : tr('raisedIn', { year: meeting.monument.year })),
  ].filter(Boolean).join(' · ');
  const toggleFocus = (id: EntityId) => setFocus(id === focus ? null : id);

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col lg:flex-row">
      <h1 className="sr-only">{tr('map')}</h1>
      <MapStage round={round}>
          <ReliefControls on={solid} relief={relief} onRelief={setRelief} cloudy={layer === 'satellite'}
            onChange={on => { setFailed(false); setSolid(on); }} />
          <Viewport
            key={solid ? 'relief' : globe ? 'globe' : 'flat'}
            relief={solid ? { ...relief, clouds: relief.clouds && layer === 'satellite' } : undefined}
            quality={quality}
            onDrawing={setDrawing}
            base={base}
            target={showBattles && target?.battle.year === year ? target : undefined}
            initialFocus={centre ? townPoint(centre) : { x: 50, y: 50 }}
            active={active}
            onFailure={flatFallback}
            periodic={periodic}
            names={names}
            realmNames={realmNames}
            onHover={(point, scale) => setHovered(point && probe(point, scale))}
            onSelect={(point, scale) => click(probe(point, scale))}
            onSelectRealm={toggleFocus}
            towns={(view) => (
              <>
                {view.relief && early && <CampsInRelief camps={camps} view={view.relief} onShown={setCamped} />}
                {!solid && view.globe && waysAt(view.globe.lines, view.globe.project)}
                {view.relief
                  ? <TownsInRelief world={world} towns={planned} ways={ways} widths={showTownPlans ? inRelief : noWidths} year={year} after={after} view={view.relief} onShown={setShown} />
                  : !solid && <TownsOnMap world={world} towns={planned} year={year + after} view={view} onShown={setShown} />}
              </>
            )}
            yearControls={
              <><YearScrubber
                year={year}
                startYear={startYear}
                endYear={endYear}
                playing={playing}
                onYear={(next) => {
                  setPlaying(false);
                  setYear(next);
                }}
                onPlay={() => {
                  if (year >= endYear) setYear(startYear);
                  setPlaying(!playing);
                }}
              />
              {wild && <YearsAfter after={after} most={decay.mostYears} onAfter={setAfter} />}
              <ClimateOfYear world={world} year={year} /></>
            }
            ground={lines => (
              <>
                  {showEarly && free.length > 0 && patched(lines) > 0 && (
                    <EarlyPatches groups={free} wide={0.55} high={1.1} colourOf={cultureHue} strength={patched(lines)} />
                  )}
                  {showTerritory &&
                    shapes.map((realm) => (
                      <path
                        key={`fill-${realm.civilizationId}`}
                        d={realm.fill}
                        fillRule="evenodd"
                        fill={colourOf(realm.civilizationId)}
                        fillOpacity={(dimmed(realm.civilizationId) ? 0.1 : 0.3) * claim}
                      />
                    ))}

                  {showWornLand && land && <WornLand land={land} year={year} grid={grid} borders={borders} />}

                  {showNomads && nomads && claim > 0 && (
                    <NomadsOnMap
                      world={world} year={year} quarter={quarter} lines={lines}
                      colourOf={(camp) => colourOf((world.byId.get(camp.townId) as Settlement).civilizationId)}
                    />
                  )}

                  {showNomads && claim > 0 && <HordesOnMap world={world} year={year} lines={lines} />}

                  {showRivers &&
                    rivers.map((reach, index) => (
                      <path
                        key={index}
                        d={reach.path}
                        fill="none"
                        stroke="rgb(46 110 170)"
                        strokeWidth={(0.14 + Math.sqrt(reach.strength) * 0.5) * lines}
                        strokeLinecap="round"
                        strokeOpacity={0.9}
                      />
                    ))}

                  {/* Borders over the rivers: a frontier that follows a river is the interesting
                      case, and underneath the water it is the one you cannot see. */}
                  {showTerritory &&
                    shapes.map((realm) => (
                      <path
                        key={`border-${realm.civilizationId}`}
                        d={realm.border}
                        fill="none"
                        stroke={colourOf(realm.civilizationId)}
                        strokeWidth={(focus === realm.civilizationId ? 0.62 : 0.34) * lines}
                        strokeOpacity={(dimmed(realm.civilizationId) ? 0.35 : 1) * claim}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ))}

                  {/* A vassal keeps its own colour, with its overlord's threaded through the border. */}
                  {showTerritory && colouring === 'realm' &&
                    shapes.map((realm) => overlords.has(realm.civilizationId) && (
                      <path
                        key={`oath-${realm.civilizationId}`}
                        d={realm.border}
                        fill="none"
                        stroke={world.colourOf(overlords.get(realm.civilizationId)!)}
                        strokeWidth={0.34 * lines}
                        strokeOpacity={dimmed(realm.civilizationId) ? 0.35 : 1}
                        strokeDasharray={`${1.1 * lines} ${1.1 * lines}`}
                      />
                    ))}

                  {(solid || !globe) && waysAt(lines)}

                  {/* A ruling house that does not sit where it rose: the line is the distance
                      between blood and the throne, and is the interesting case. Same wrap as
                      trade, because a house whose homeland is across the seam is a neighbour. */}
                  {showHouses &&
                    houses.map((entry) => {
                      if (!entry.link) return null;
                      const faded = dimmed(entry.civId);

                      return link(
                        {
                          x1: townPoint(entry.link.from).x,
                          y1: townPoint(entry.link.from).y,
                          x2: townPoint(entry.link.to).x,
                          y2: townPoint(entry.link.to).y,
                        },
                        periodic,
                      ).map((stroke, index) => (
                        <line
                          key={`${entry.house.id}-home-${index}`}
                          x1={stroke.x1}
                          y1={stroke.y1}
                          x2={stroke.x2}
                          y2={stroke.y2}
                          stroke={world.colourOf(entry.civId)}
                          strokeWidth={0.22 * lines}
                          strokeDasharray={`${0.7 * lines} ${0.55 * lines}`}
                          strokeLinecap="round"
                          strokeOpacity={faded ? 0.18 : 0.45}
                          className="pointer-events-none"
                        />
                      ));
                    })}
              </>
            )}
          >
            {scale => (
                <MapLayer periodic={periodic && !round}>
                  {showEarly && early && <EarlyMarks groups={free} meetings={meetings} scale={scale} hidden={camped} colourOf={cultureHue} />}
                  {/* Ruins, under the living dots. A mark rather than a circle, so an empty place can
                      never be read as an inhabited one at a glance, and in plain ink rather than a
                      realm colour, because a ruin belongs to nobody. */}
                  {showRuins &&
                    ruins.filter(({ id }) => !shown.has(id)).map((settlement) => {
                      const x = townPoint(settlement).x;
                      const y = townPoint(settlement).y;
                      const arm = 0.52;
                      const state = decay?.townIn(settlement.id, year + after)?.houses;

                      return (
                        <g
                          key={settlement.id}
                          transform={townTransform(settlement, scale)}
                          className="pointer-events-none"
                          stroke="rgb(152 146 138)"
                          strokeWidth={0.24}
                          strokeLinecap="round"
                          strokeOpacity={state === 'Footings' || state === 'Mound' ? 0.6 : 0.9}
                        >
                          <title>
                            {tr('ruinTitle', { name: settlement.name, year: settlement.abandonedYear })}
                          </title>
                          {/* Empty houses first, then the cross of a ruin, and in the end a low mound. */}
                          {state === 'Whole' ? (
                            <rect x={x - arm * 0.8} y={y - arm * 0.8} width={arm * 1.6} height={arm * 1.6} fill="none" />
                          ) : state === 'Mound' ? (
                            <path d={`M${x - arm} ${y + arm * 0.4}A${arm} ${arm} 0 0 1 ${x + arm} ${y + arm * 0.4}Z`} fill="none" />
                          ) : (
                            <>
                              <line x1={x - arm} y1={y - arm} x2={x + arm} y2={y + arm} />
                              <line x1={x - arm} y1={y + arm} x2={x + arm} y2={y - arm} />
                            </>
                          )}
                        </g>
                      );
                    })}

                  {showSettlements &&
                    dots.filter(({ settlement }) => !shown.has(settlement.id)).map((entry) => (
                      <circle
                        key={entry.settlement.id}
                        transform={townTransform(entry.settlement, scale)}
                        cx={townPoint(entry.settlement).x}
                        cy={townPoint(entry.settlement).y}
                        r={settlementRadius[entry.tier]}
                        fill={
                          colouring === 'faith'
                            ? entry.religionId
                              ? faithColours.get(entry.religionId) ?? 'rgb(150 150 150)'
                              : 'rgb(120 120 124)'
                            : colourOf(entry.civilizationId)
                        }
                        fillOpacity={dimmed(entry.civilizationId) ? 0.35 : 1}
                        stroke="rgba(12,12,12,0.75)"
                        strokeWidth={entry.isCapital ? 0.3 : 0.14}
                        strokeOpacity={dimmed(entry.civilizationId) ? 0.35 : 1}
                      />
                    ))}

                  {showWalls &&
                    walls.filter(({ settlement }) => !shown.has(settlement.id)).map((entry) => {
                      const x = townPoint(entry.settlement).x;
                      const y = townPoint(entry.settlement).y;
                      const r = settlementRadius[entry.tier] + 0.38;
                      return (
                        <rect
                          key={`wall-${entry.settlement.id}`}
                          transform={townTransform(entry.settlement, scale)}
                          x={x - r}
                          y={y - r}
                          width={r * 2}
                          height={r * 2}
                          fill="none"
                          stroke="rgb(72 68 62)"
                          strokeWidth={0.2}
                          strokeOpacity={dimmed(entry.civilizationId) ? 0.3 : 0.9}
                          className="pointer-events-none"
                        />
                      );
                    })}

                  {showHarbours &&
                    harbours.map((mark) => {
                      const Icon = mark.water === 'sea' ? AnchorMark : WaveMark;
                      return (
                        <Icon
                          key={mark.settlement.id}
                          transform={iconTransform(mark, scale)}
                          faded={dimmed(ownerOf(mark.settlement.id, mark.settlement.civilizationId))}
                        />
                      );
                    })}

                  {showLandmarks &&
                    landmarks.map((mark) => {
                      const Icon = mark.site === 'Mine' ? MineMark : PassMark;
                      return (
                        <Icon
                          key={mark.settlement.id}
                          transform={iconTransform(mark, scale)}
                          faded={dimmed(ownerOf(mark.settlement.id, mark.settlement.civilizationId))}
                        />
                      );
                    })}

                  {showLibraries &&
                    libraries.map((mark) => (
                      <BookMark
                        key={mark.house.id}
                        transform={iconTransform(mark, scale)}
                        faded={dimmed(ownerOf(mark.settlement.id, mark.settlement.civilizationId))}
                      />
                    ))}

                  {showHouses &&
                    houses.map((entry) => (
                      <g key={`house-${entry.house.id}-${entry.civId}`}>
                        {entry.marks.map((mark) => (
                          <g key={`${mark.role}-${mark.settlement.id}`} transform={markTransform(mark, scale)}>
                            <HouseGlyph
                              mark={mark}
                              colour={world.colourOf(entry.civId)}
                              faded={dimmed(entry.civId)}
                            />
                          </g>
                        ))}
                      </g>
                    ))}

                  {showHolySites &&
                    independentHolySites.map((site) => {
                      const x = townPoint(site).x;
                      const y = townPoint(site).y;
                      return (
                        <rect
                          key={site.id}
                          x={x - 0.48}
                          y={y - 0.48}
                          width={0.96}
                          height={0.96}
                          rx={0.1}
                          fill={faithColours.get(site.religionId) ?? 'rgb(238 204 112)'}
                          stroke="rgba(12,12,12,0.85)"
                          strokeWidth={0.18}
                          transform={townTransform(site, scale, 45)}
                          className="pointer-events-none"
                        />
                      );
                    })}

                  {/* Battles fought this year. Only ever a handful, and they are the reason to
                      scrub to a particular year at all. */}
                  {battles.map((mark) => (
                    <g key={mark.battle.id} role="img" aria-label={mark.battle.name}
                      className="pointer-events-none" transform={townTransform(mark, scale)}>
                      <circle
                        cx={townPoint(mark).x}
                        cy={townPoint(mark).y}
                        r={1.9}
                        fill="none"
                        stroke="rgb(255 72 55)"
                        strokeWidth={0.42}
                        strokeOpacity={0.9}
                      />
                      <circle
                        cx={townPoint(mark).x}
                        cy={townPoint(mark).y}
                        r={0.5}
                        fill="rgb(214 96 84)"
                      />
                    </g>
                  ))}
                  {episodePlace && (
                    <g
                      transform={townTransform(episodePlace, scale)}
                      className="pointer-events-none"
                      role="img"
                      aria-label={translateIn(language, 'episode', 'mapMarker', { place: episodePlace.name, year })}
                    >
                      <g transform={`translate(${townPoint(episodePlace).x} ${townPoint(episodePlace).y})`}>
                        <circle r={2.2} fill="none" stroke="var(--canvas)" strokeWidth={1} />
                        <circle r={2.2} fill="none" stroke="var(--accent)" strokeWidth={0.55} />
                        <circle r={0.65} fill="var(--accent)" stroke="var(--canvas)" strokeWidth={0.25} />
                      </g>
                    </g>
                  )}
                </MapLayer>
            )}
          </Viewport>

          {hovered && (
            <div className="pointer-events-none absolute top-2 left-2 z-10 max-w-[min(85%,20rem)] rounded border border-[var(--rule)] bg-[var(--input)] px-2.5 py-1.5 text-xs">
              {hovered.kind === 'battle' ? (
                <div className="text-sm font-medium">{hovered.battle.name} · {year}</div>
              ) : hovered.kind === 'settlement' ? (
                <>
                  <div className="text-sm font-medium">{hovered.standing.settlement.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {hovered.standing.isCapital ? `${tr('seatOf')} ` : ''}
                    {loreLabel(language, hovered.standing.tier)} · {world.nameOf(hovered.standing.civilizationId)}
                    {cultureOf.get(hovered.standing.civilizationId) &&
                      ` · ${cultureOf.get(hovered.standing.civilizationId)?.name}`}
                    {hovered.standing.religionId &&
                      ` · ${world.nameOf(hovered.standing.religionId)}`}
                  </div>
                </>
              ) : hovered.kind === 'ruin' ? (
                <>
                  <div className="text-sm font-medium">{hovered.settlement.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {tr('ruins')} · {tr('abandonedIn', { year: hovered.settlement.abandonedYear })} · {tr('once')}
                    {' '}{hovered.settlement.peakPopulation.toLocaleString(numberLocale(language))} {tr('people')}
                  </div>
                  <RuinLine world={world} town={hovered.settlement} year={year + after} land={after > 0} />
                </>
              ) : hovered.kind === 'holy-site' ? (
                <>
                  <div className="text-sm font-medium">{hovered.site.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {loreLabel(language, hovered.site.kind)} · {world.nameOf(hovered.site.religionId)} · {tr('independentSite')}
                  </div>
                </>
              ) : hovered.kind === 'harbour' ? (
                <>
                  <div className="text-sm font-medium">{hovered.settlement.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {loreLabel(language, hovered.settlement.site === 'Harbour'
                      ? 'Harbour'
                      : hovered.settlement.site)}
                    {' · '}
                    {loreLabel(language, waterLabel(hovered.settlement.site))}
                  </div>
                </>
              ) : hovered.kind === 'landmark' ? (
                <>
                  <div className="text-sm font-medium">{hovered.settlement.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {loreLabel(language, SITE_LABELS[hovered.settlement.site])}
                  </div>
                </>
              ) : hovered.kind === 'library' ? (
                <>
                  <div className="text-sm font-medium">{hovered.mark.house.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {translateIn(language, 'housesOfLetters', HOUSE_KIND_LABELS[hovered.mark.house.kind])}
                    {' · '}
                    {hovered.mark.settlement.name}
                    {' · '}
                    {translateIn(language, 'housesOfLetters', 'founded in {year}', { year: hovered.mark.house.foundedYear })}
                  </div>
                </>
              ) : hovered.kind === 'house' ? (
                <>
                  <div className="text-sm font-medium">{hovered.mark.house.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {houseHover(hovered.mark, world, language)}
                  </div>
                </>
              ) : hovered.kind === 'group' ? (
                <>
                  <div className="text-sm font-medium">{tr(`group${hovered.at.life}`)}</div>
                  <div className="text-[var(--ink-faint)]">{groupLine(hovered.at)}</div>
                </>
              ) : hovered.kind === 'meeting' ? (
                <>
                  <div className="text-sm font-medium">
                    {hovered.at.monument ? tr(`monument${hovered.at.meeting.monument!.kind}`) : tr('meetingPlace')}
                  </div>
                  <div className="text-[var(--ink-faint)]">{meetingLine(hovered.at)}</div>
                </>
              ) : (
                <>
                  <div className="text-sm font-medium">{hovered.region.name}</div>
                  <div className="text-[var(--ink-faint)]">
                    {loreLabel(language, hovered.region.biome)} ·{' '}
                    {hovered.owner ? world.nameOf(hovered.owner) : tr('unclaimed')}
                    {hovered.owner && cultureOf.get(hovered.owner) && ` · ${cultureOf.get(hovered.owner)?.name}`}
                  </div>
                  <WildLine world={world} region={hovered.region} year={year + after} />
                </>
              )}
            </div>
          )}
      </MapStage>

      <aside className="he-map-inspector flex max-h-[30vh] w-full shrink-0 flex-col overflow-y-auto border-t border-[var(--rule)] bg-[var(--surface-container-low)] sm:max-h-[42vh] lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l">
        {episode && (
          <section className="border-b border-[var(--rule)] px-4 py-3">
            <h2 className="he-label mb-2">{translateIn(language, 'episode', 'turningPoint')}</h2>
            <DisasterEpisode world={world} event={episode.event} view="map" currentYear={year} backToMap={episodeRoute} />
          </section>
        )}
        <div className="border-b border-[var(--rule)] px-4 py-3">
          <div className="he-label">{tr('layers')}</div>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {data.world.width.toLocaleString(numberLocale(language))} × {data.world.height.toLocaleString(numberLocale(language))} {tr('units')}
            {periodic ? ` · ${tr('eastWestJoined')}` : ''}
          </p>
          <p className="he-data mt-0.5 text-[11px] text-[var(--ink-faint)]">
            {realms.length}{' '}
            {tr(realms.length === 1 ? 'realm.one' : 'realm.other')} · {standing.length} {tr('settlements')}
            {ruins.length > 0 ? ` · ${ruins.length} ${tr('ruins')}` : ''}
          </p>
        </div>

        <div className="space-y-4 px-4 py-4 text-sm">
          <section>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="he-label">{tr('theYear', { year })}</div>
              {episode?.event.year !== year && (
                <a
                  href={yearHref('timeline', year, episode?.event.id)}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    window.history.replaceState(window.history.state, '', episodeRoute);
                  }}
                  className="text-xs text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]"
                >
                  {tr('openYearTimeline')}
                </a>
              )}
            </div>
            <p className="mb-2 text-xs text-[var(--ink-soft)]">
              {evolutionText(language)('census', {
                towns: standing.length,
                people: population.toLocaleString(language),
              })}
            </p>
            {early && (
              <p className="mb-2 text-xs text-[var(--ink-soft)]">
                {tr('freePeople', { groups: free.length.toLocaleString(numberLocale(language)), people: freePeople.toLocaleString(numberLocale(language)) })}
                <br />
                {tr('allPeople', { people: (population + freePeople).toLocaleString(numberLocale(language)) })}
              </p>
            )}
            {yearEvents.length === 0 ? (
              <p className="text-xs text-[var(--ink-faint)]">{tr('nothingRecorded')}</p>
            ) : (
              <>
                <ol className="space-y-1">{yearEvents.slice(0, YEAR_EVENTS).map(line)}</ol>
                {yearEvents.length > YEAR_EVENTS && (
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer text-[var(--primary)]">
                      {tr('moreEvents', { count: yearEvents.length - YEAR_EVENTS })}
                    </summary>
                    <ol className="mt-1 space-y-1">{yearEvents.slice(YEAR_EVENTS).map(line)}</ol>
                  </details>
                )}
              </>
            )}
          </section>

          <section>
            <div className="mb-3">
              <ShapeSwitch round={globe} onChange={round => { setFailed(false); setSolid(false); setGlobe(round); }} />
            </div>
            {failed && <p role="status" className="mb-2 text-xs">{tr('globeUnavailable')}</p>}
            <div className="he-label mb-2">{tr('terrain')}</div>
            <select
              aria-label={tr('terrain')}
              value={layer}
              onChange={event => setLayers({ ...layers, [solid ? 'relief' : 'map']: event.target.value as GroundLayer })}
              className="w-full rounded border border-[var(--rule)] bg-[var(--surface-container-high)] px-2 py-1.5 text-sm"
            >
              <option value="biome">{tr('biome')}</option>
              <option value="satellite">{tr('satellite')}</option>
              <option value="planet">{tr('planet')}</option>
              <option value="height">{tr('elevation')}</option>
              <option value="habitability">{tr('habitability')}</option>
            </select>
            {layer === 'planet' && state !== 'ready' && (
              <p role="status" className="mt-2 text-xs text-[var(--ink-soft)]">
                {tr(state === 'loading' ? 'planetLoading' : 'planetUnavailable')}
              </p>
            )}
            {round && (
              <>
                <label className="mt-3 flex items-center justify-between gap-2">
                  <span className="he-label">{tr('quality')}</span>
                  <select value={quality}
                    onChange={event => { const next = event.target.value as Quality; setQuality(next); keepQuality(next); }}
                    className="rounded border border-[var(--rule)] bg-[var(--surface-container-high)] px-2 py-1 text-sm">
                    {QUALITIES.map(level => (
                      <option key={level} value={level}>
                        {level === 'auto' && drawing && quality === 'auto'
                          ? tr('qualityFound', { level: tr(`quality-${drawing.level}`) }) : tr(`quality-${level}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {drawing?.card && (
                  <p className="mt-1 text-xs text-[var(--ink-faint)]">
                    {tr('drawnBy', { card: drawing.card })}{drawing.weak && ` ${tr('drawnByWeak')}`}
                  </p>
                )}
              </>
            )}
          </section>

          <section>
            <div className="he-label mb-2">{tr('mapColours')}</div>
            <div className="he-planet-switch" role="group" aria-label={tr('mapColours')}>
              {(['realm', 'culture', 'faith'] as const).map(mode => (
                <button type="button" className="flex-1" key={mode} aria-pressed={colouring === mode}
                  onClick={() => setColouring(mode)}>
                  {tr(`colour.${mode}`)}
                </button>
              ))}
            </div>
            {colouring === 'culture' && (
              <div className="mt-2 space-y-1 text-xs">
                <p className="text-[var(--ink-soft)]">{tr('cultureNote')}</p>
                {[...cultures.values()].filter(culture =>
                  standing.some(entry => cultureOf.get(entry.civilizationId) === culture)
                  || realms.some(realm => cultureOf.get(realm.civilizationId) === culture)
                ).map(culture => (
                  <a key={culture.id} href={`#/${culture.id}`} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: culture.colour }} />
                    {culture.name}
                  </a>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="he-label mb-2">{tr('overlays')}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <Toggle label={tr('territory')} on={showTerritory} onChange={setShowTerritory} />
              <Toggle label={tr('realmNames')} on={showRealmNames} onChange={setShowRealmNames} />
              <Toggle label={tr('rivers')} on={showRivers} onChange={setShowRivers} />
              <Toggle label={tr('settlements')} on={showSettlements} onChange={setShowSettlements} />
              <Toggle label={tr('townPlans')} on={showTownPlans} onChange={setShowTownPlans} />
              <Toggle label={tr('ruins')} on={showRuins} onChange={setShowRuins} />
              {early && <Toggle label={tr('firstPeoples')} on={showEarly} onChange={setShowEarly} />}
              <Toggle label={tr('holySites')} on={showHolySites} onChange={setShowHolySites} />
              <Toggle label={tr('harbours')} on={showHarbours} onChange={setShowHarbours} />
              <Toggle label={tr('walls')} on={showWalls} onChange={setShowWalls} />
              <Toggle label={tr('landmarks')} on={showLandmarks} onChange={setShowLandmarks} />
              <Toggle label={tr('libraries')} on={showLibraries} onChange={setShowLibraries} />
              <Toggle label={tr('houses')} on={showHouses} onChange={setShowHouses} />
              <Toggle label={tr('waterways')} on={showWaterways} onChange={setShowWaterways} />
              <Toggle label={tr('battles')} on={showBattles} onChange={setShowBattles} />
              <Toggle label={tr('roads')} on={showRoads} onChange={setShowRoads} />
              {land && <Toggle label={translateIn(language, 'land', 'layer')} on={showWornLand} onChange={setShowWornLand} />}
              {nomads && <Toggle label={translateIn(language, 'nomads', 'layer')} on={showNomads} onChange={setShowNomads} />}
            </div>
            {nomads && showNomads && (
              <select
                className="mt-3 w-full rounded border border-[var(--rule)] bg-[var(--surface-container-high)] px-2 py-1.5 text-sm"
                aria-label={translateIn(language, 'nomads', 'quarter')}
                value={quarter}
                onChange={(event) => setQuarter(Number(event.target.value))}
              >
                {[0, 1, 2, 3].map((one) => (
                  <option key={one} value={one}>{translateIn(language, 'nomads', 'inQuarter', { from: one * 90 + 1, to: (one + 1) * 90 })}</option>
                ))}
              </select>
            )}
            {showBattles && (battleList.length > 0 ? (
              <select
                className="mt-3 w-full rounded border border-[var(--rule)] bg-[var(--surface-container-high)] px-2 py-1.5 text-sm"
                aria-label={tr('goToBattle')}
                value={target?.battle.year === year ? target.battle.id : ''}
                onChange={event => {
                  const battle = battleList.find(item => item.id === event.target.value);
                  const point = battle && battlePoint(battle);
                  if (!point) return;
                  setPlaying(false);
                  setYear(point.battle.year);
                  setTarget({ ...townPoint(point), battle: point.battle });
                }}
              >
                <option value="" disabled>{tr('goToBattle')}</option>
                {battleList.map(battle => (
                  <option value={battle.id} key={battle.id}>{battle.year} · {battle.name}</option>
                ))}
              </select>
            ) : <p className="mt-2 text-xs text-[var(--ink-faint)]">{tr('noBattles')}</p>)}
            {showHarbours && (
              <p className="mt-2 text-xs text-[var(--ink-faint)]">
                {tr('harbourNote')}
              </p>
            )}
            {showHouses && (
              <p className="mt-2 text-xs text-[var(--ink-faint)]">
                {tr('houseNote')}{houses.some((house) => house.hasResidenceFallback) && <> {tr('houseResidenceFallback')}</>}
              </p>
            )}
            {showWaterways && (
              <p className="mt-2 text-xs text-[var(--ink-faint)]">
                {tr('tradeNote', { year, years: SEASONED })}
              </p>
            )}
            {showRoads && (
              <p className="mt-2 text-xs text-[var(--ink-faint)]">
                {tr('roadNote')}
              </p>
            )}
            {showWornLand && land && <WornLandKey />}
          </section>

          <section>
            <div className="he-label mb-2">{tr('key')}</div>
            <MarkerKey
              settlements={showSettlements}
              ruins={showRuins && ruins.length > 0}
              holySites={showHolySites && independentHolySites.length > 0}
              battles={battles.length > 0}
              harbours={showHarbours && harbours.some((mark) => mark.water === 'sea')}
              riversides={showHarbours && harbours.some((mark) => mark.water === 'river')}
              walls={showWalls && walls.length > 0}
              mines={showLandmarks && landmarks.some((mark) => mark.site === 'Mine')}
              passes={showLandmarks && landmarks.some((mark) => mark.site === 'Pass')}
              libraries={showLibraries && libraries.length > 0}
              houses={showHouses && houses.length > 0}
            />
          </section>

          <RealmKey
            world={world}
            year={year}
            focus={focus}
            onFocus={toggleFocus}
          />

          {showHouses && (
            <HouseKey
              world={world}
              year={year}
              houses={houses}
              focus={focus}
              onFocus={toggleFocus}
            />
          )}

          {colouring === 'faith' && (
            <FaithKey world={world} year={year} colours={faithColours} />
          )}

          {focused && (
            <section>
              <div className="he-label mb-2">{tr('realmInYear', { name: focused.name, year })}</div>
              <RealmCard world={world} civ={focused} year={year} />
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

/**
 * What the marks on the map mean.
 *
 * Shape carries meaning here and colour carries identity — a dot is a place with people in it,
 * a cross is one that had them — so the shapes need saying once. Drawn from the same primitives
 * as the map itself rather than described in words, and each entry appears only while that
 * layer is on and has something in it.
 */
function MarkerKey({
  settlements,
  ruins,
  holySites,
  battles,
  harbours,
  riversides,
  walls,
  mines,
  passes,
  libraries,
  houses,
}: {
  settlements: boolean;
  ruins: boolean;
  holySites: boolean;
  battles: boolean;
  harbours: boolean;
  riversides: boolean;
  walls: boolean;
  mines: boolean;
  passes: boolean;
  libraries: boolean;
  houses: boolean;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);
  const marks: { label: string; glyph: React.ReactNode }[] = [];

  if (settlements) {
    marks.push({
      label: tr('marker.settlement'),
      glyph: (
        <>
          <circle cx={4} cy={8} r={1.6} fill="var(--ink-soft)" />
          <circle cx={10} cy={8} r={3} fill="var(--ink-soft)" />
        </>
      ),
    });
  }

  if (ruins) {
    marks.push({
      label: tr('marker.abandoned'),
      glyph: (
        <g stroke="rgb(152 146 138)" strokeWidth={1.6} strokeLinecap="round">
          <line x1={4} y1={5} x2={10} y2={11} />
          <line x1={4} y1={11} x2={10} y2={5} />
        </g>
      ),
    });
  }

  if (holySites) {
    marks.push({
      label: tr('marker.holySite'),
      glyph: (
        <rect
          x={4}
          y={5}
          width={6}
          height={6}
          rx={0.6}
          fill="rgb(238 204 112)"
          transform="rotate(45 7 8)"
        />
      ),
    });
  }

  if (harbours) {
    marks.push({
      label: tr('marker.harbour'),
      glyph: (
        <g
          transform="translate(7 8) scale(0.55)"
          fill="none"
          stroke="rgb(214 232 244)"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx={0} cy={-5.2} r={1.5} />
          <line x1={0} y1={-3.6} x2={0} y2={5.2} />
          <line x1={-3.2} y1={-1.6} x2={3.2} y2={-1.6} />
          <path d="M-4.4 2.2 Q 0 7.4 4.4 2.2" />
        </g>
      ),
    });
  }

  if (riversides) {
    marks.push({
      label: tr('marker.riverLanding'),
      glyph: (
        <g fill="none" stroke="rgb(168 206 230)" strokeWidth={1.4} strokeLinecap="round">
          <path d="M2.5 6.5c1.2 1.4 2.4 1.4 3.6 0s2.4-1.4 3.6 0" />
          <path d="M2.5 10c1.2 1.4 2.4 1.4 3.6 0s2.4-1.4 3.6 0" />
        </g>
      ),
    });
  }

  if (walls) {
    marks.push({
      label: tr('marker.walledTown'),
      glyph: (
        <rect
          x={3.5}
          y={4.5}
          width={7}
          height={7}
          fill="none"
          stroke="rgb(72 68 62)"
          strokeWidth={1.4}
        />
      ),
    });
  }

  if (mines) {
    marks.push({
      label: tr('marker.mine'),
      glyph: (
        <g stroke="rgb(168 150 118)" strokeWidth={1.5} strokeLinecap="round">
          <line x1={3.5} y1={11} x2={10.5} y2={5} />
          <line x1={10.5} y1={11} x2={3.5} y2={5} />
        </g>
      ),
    });
  }

  if (passes) {
    marks.push({
      label: tr('marker.pass'),
      glyph: (
        <path
          d="M2 12 L5 6 L7 9 L9 5 L12 12"
          fill="none"
          stroke="rgb(148 146 148)"
          strokeWidth={1.4}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ),
    });
  }

  if (libraries) {
    marks.push({
      label: tr('marker.library'),
      glyph: (
        <path
          d="M7 5.5 C5.5 4.5 4 4.2 2 4.2 V11 C4 11 5.5 11.3 7 12.3 C8.5 11.3 10 11 12 11 V4.2 C10 4.2 8.5 4.5 7 5.5 V12.3"
          fill="none"
          stroke="rgb(150 122 78)"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
      ),
    });
  }

  if (houses) {
    marks.push({
      label: tr('marker.houseRules'),
      glyph: (
        <g>
          <line x1={5} y1={13} x2={5} y2={4} stroke="var(--ink-soft)" strokeWidth={1.3} />
          <path d="M5 4 L11 6.5 L5 9Z" fill="var(--ink-soft)" />
        </g>
      ),
    });
    marks.push({
      label: tr('marker.houseRose'),
      glyph: (
        <g fill="none" stroke="var(--ink-soft)" strokeWidth={1.3} strokeLinejoin="round">
          <path d="M3.5 9.5 L7 6 L10.5 9.5 V13 H3.5Z" />
        </g>
      ),
    });
  }

  if (battles) {
    marks.push({
      label: tr('marker.battle'),
      glyph: (
        <>
          <circle cx={7} cy={8} r={4} fill="none" stroke="rgb(214 96 84)" strokeWidth={1.2} />
          <circle cx={7} cy={8} r={1.1} fill="rgb(214 96 84)" />
        </>
      ),
    });
  }

  if (marks.length === 0) {
    return <p className="text-xs text-[var(--ink-faint)]">{tr('nothingOnLayers')}</p>;
  }

  return (
    <div className="flex flex-col gap-1.5 text-xs text-[var(--ink-faint)]">
      {marks.map((mark) => (
        <span key={mark.label} className="flex items-center gap-1.5">
          <svg viewBox="0 0 14 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
            {mark.glyph}
          </svg>
          {mark.label}
        </span>
      ))}
    </div>
  );
}

type IconProps = { transform: string; faded: boolean };

function AnchorMark({ transform, faded }: IconProps) {
  const { language } = useLanguage();
  const opacity = faded ? 0.35 : 0.95;
  const parts = (
    <>
      <circle cx={0} cy={-0.48} r={0.16} />
      <line x1={0} y1={-0.32} x2={0} y2={0.52} />
      <line x1={-0.32} y1={-0.12} x2={0.32} y2={-0.12} />
      <path d="M-0.48 0.18 Q 0 0.72 0.48 0.18" />
    </>
  );

  return (
    <g
      transform={transform}
      className="pointer-events-none"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
    >
      <title>{translateIn(language, 'worldMap', 'marker.harbour')}</title>
      <g stroke="rgba(12, 22, 34, 0.8)" strokeWidth={0.4}>
        {parts}
      </g>
      <g stroke="rgb(236 246 252)" strokeWidth={0.2}>
        {parts}
      </g>
    </g>
  );
}

function WaveMark({ transform, faded }: IconProps) {
  const { language } = useLanguage();
  const opacity = faded ? 0.3 : 0.9;
  const parts = (
    <>
      <path d="M-0.55 -0.18 C -0.2 0.12, 0.2 0.12, 0.55 -0.18" />
      <path d="M-0.55 0.18 C -0.2 0.48, 0.2 0.48, 0.55 0.18" />
    </>
  );

  return (
    <g
      transform={transform}
      className="pointer-events-none"
      fill="none"
      strokeLinecap="round"
      opacity={opacity}
    >
      <title>{translateIn(language, 'worldMap', 'marker.riverLanding')}</title>
      <g stroke="rgba(12, 22, 34, 0.75)" strokeWidth={0.38}>
        {parts}
      </g>
      <g stroke="rgb(186 220 240)" strokeWidth={0.2}>
        {parts}
      </g>
    </g>
  );
}

function MineMark({ transform, faded }: IconProps) {
  const { language } = useLanguage();
  const opacity = faded ? 0.3 : 0.92;
  const parts = (
    <>
      <line x1={-0.48} y1={0.38} x2={0.48} y2={-0.42} />
      <line x1={0.48} y1={0.38} x2={-0.48} y2={-0.42} />
    </>
  );

  return (
    <g
      transform={transform}
      className="pointer-events-none"
      strokeLinecap="round"
      opacity={opacity}
    >
      <title>{translateIn(language, 'worldMap', 'marker.mine')}</title>
      <g stroke="rgba(12, 12, 12, 0.8)" strokeWidth={0.4}>
        {parts}
      </g>
      <g stroke="rgb(210 188 132)" strokeWidth={0.22}>
        {parts}
      </g>
    </g>
  );
}

function PassMark({ transform, faded }: IconProps) {
  const { language } = useLanguage();
  const opacity = faded ? 0.3 : 0.9;
  const parts = <path d="M-0.7 0.45 L-0.28 -0.35 L0 -0.02 L0.28 -0.4 L0.7 0.45" />;

  return (
    <g
      transform={transform}
      className="pointer-events-none"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={opacity}
    >
      <title>{translateIn(language, 'worldMap', 'marker.pass')}</title>
      <g stroke="rgba(12, 12, 12, 0.8)" strokeWidth={0.4}>
        {parts}
      </g>
      <g stroke="rgb(226 224 220)" strokeWidth={0.22}>
        {parts}
      </g>
    </g>
  );
}

function BookMark({ transform, faded }: IconProps) {
  const { language } = useLanguage();
  const book = 'M0 -0.28 C -0.2 -0.44 -0.42 -0.48 -0.68 -0.48 V 0.36 C -0.42 0.36 -0.2 0.4 0 0.56'
    + ' C 0.2 0.4 0.42 0.36 0.68 0.36 V -0.48 C 0.42 -0.48 0.2 -0.44 0 -0.28 V 0.56';

  return (
    <g
      transform={transform}
      className="pointer-events-none"
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={faded ? 0.3 : 0.95}
    >
      <title>{translateIn(language, 'worldMap', 'marker.library')}</title>
      <path d={book} fill="rgb(246 238 216)" stroke="rgba(12, 12, 12, 0.85)" strokeWidth={0.38} />
      <path d={book} fill="none" stroke="rgb(150 104 48)" strokeWidth={0.16} />
    </g>
  );
}

function HouseGlyph({
  mark,
  colour,
  faded,
}: {
  mark: HouseMark;
  colour: string;
  faded: boolean;
}) {
  const opacity = faded ? 0.28 : 1;
  const { mx: x, my: y, role } = mark;

  if (role === 'seat') {
    const flag = `M ${x} ${y - 0.15} L ${x + 1.05} ${y + 0.28} L ${x} ${y + 0.7} Z`;
    return (
      <g className="pointer-events-none" opacity={opacity}>
        <line
          x1={x}
          y1={y + 1.15}
          x2={x}
          y2={y - 0.15}
          stroke="rgba(12,12,12,0.85)"
          strokeWidth={0.34}
          strokeLinecap="round"
        />
        <line
          x1={x}
          y1={y + 1.15}
          x2={x}
          y2={y - 0.15}
          stroke={colour}
          strokeWidth={0.2}
          strokeLinecap="round"
        />
        <path d={flag} fill={colour} stroke="rgba(12,12,12,0.85)" strokeWidth={0.16} strokeLinejoin="round" />
      </g>
    );
  }

  const size = role === 'home' ? 0.55 : 0.42;
  const house = `M ${x - size} ${y} L ${x} ${y - size * 0.9} L ${x + size} ${y} V ${y + size * 0.85} H ${x - size} Z`;
  return (
    <g
      className="pointer-events-none"
      fill={role === 'home' ? colour : 'var(--canvas)'}
      stroke="rgba(12,12,12,0.85)"
      strokeWidth={0.16}
      strokeLinejoin="round"
      opacity={opacity}
    >
      <path d={house} />
      <path d={house} fill="none" stroke={colour} strokeWidth={0.18} />
    </g>
  );
}

function houseHover(mark: HouseMark, world: World, language: string): string {
  const town = mark.settlement.name;
  const realm = world.nameOf(mark.civId);

  if (mark.role === 'seat') {
    return translateIn(language, 'worldMap', 'houseSeat', { realm, town });
  }

  if (mark.role === 'home') {
    const livingKey = mark.living === 1 ? 'houseHomeLiving.one' : 'houseHomeLiving.other';
    return translateIn(language, 'worldMap', mark.living > 0 ? livingKey : 'houseHome', {
      town,
      count: mark.living,
    });
  }

  return translateIn(
    language,
    'worldMap',
    mark.living === 1 ? 'houseAtTown.one' : 'houseAtTown.other',
    { count: mark.living, town },
  );
}

function HouseKey({
  world,
  year,
  houses,
  focus,
  onFocus,
}: {
  world: World;
  year: number;
  houses: HouseOnMap[];
  focus: EntityId | null;
  onFocus: (id: EntityId) => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);

  return (
    <section>
      <div className="he-label mb-2">{tr('housesInYear', { year })}</div>
      {houses.length === 0 ? (
        <p className="text-xs text-[var(--ink-faint)]">{tr('noHouseOnThrone')}</p>
      ) : (
        <div className="flex flex-col gap-1 text-xs">
          {houses.map((entry) => (
            <button
              key={`${entry.house.id}-${entry.civId}`}
              type="button"
              onClick={() => onFocus(entry.civId)}
              title={
                entry.seat
                  ? tr('houseRulesFrom', { house: entry.house.name, town: entry.seat.name })
                  : entry.house.name
              }
              className={`inline-flex items-center gap-1.5 text-left hover:text-[var(--accent)] ${
                focus && focus !== entry.civId ? 'opacity-45' : ''
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0"
                style={{
                  background: world.colourOf(entry.civId),
                  clipPath: 'polygon(0 0, 100% 40%, 0 80%)',
                }}
              />
              <span className="min-w-0 truncate">{entry.house.name}</span>
              <span className="he-data ml-auto truncate text-[var(--ink-faint)]">
                {world.nameOf(entry.civId)}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * The realms, with the land each held in the selected year.
 *
 * Doubles as the focus control: clicking a realm dims the rest of the map, which is the only
 * way to follow one realm's frontier through a run in which eight of them are moving.
 */
function RealmKey({
  world,
  year,
  focus,
  onFocus,
}: {
  world: World;
  year: number;
  focus: EntityId | null;
  onFocus: (id: EntityId) => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);
  const { timeline } = world;
  const overlords = useMemo(() => overlordsAt(world, year), [world, year]);

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between">
        <div className="he-label">{tr('realms')}</div>
        {focus && (
          <button
            type="button"
            onClick={() => onFocus(focus)}
            className="text-xs text-[var(--ink-faint)] hover:text-[var(--accent)]"
          >
            {tr('clearFocus')}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1 text-xs">
        {world.export.civilizations.map((civ) => {
          const extent = timeline.extentAt(civ.id, year);
          const yet = civ.foundedYear > year;
          const gone = civ.endedYear !== undefined && civ.endedYear < year;
          const overlord = overlords.get(civ.id);

          return (
            <button
              key={civ.id}
              type="button"
              onClick={() => onFocus(civ.id)}
              title={
                yet
                  ? tr('foundedIn', { year: civ.foundedYear })
                  : gone
                    ? tr('endedIn', { year: civ.endedYear ?? '' })
                    : tr(extent === 1 ? 'regionInYear.one' : 'regionInYear.other', {
                      count: extent,
                      year,
                    }) + (overlord ? ` · ${tr('vassalOf', { name: world.nameOf(overlord) })}` : '')
              }
              className={`inline-flex items-center gap-1.5 text-left ${
                focus && focus !== civ.id ? 'opacity-45' : ''
              } ${yet || gone ? 'text-[var(--ink-faint)]' : ''} hover:text-[var(--accent)]`}
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  background: yet || gone ? 'transparent' : world.colourOf(civ.id),
                  border: yet || gone ? `1px solid ${world.colourOf(civ.id)}`
                    : overlord ? `2px dashed ${world.colourOf(overlord)}` : undefined,
                }}
              />
              <span className={`min-w-0 truncate ${gone ? 'line-through' : ''}`}>{civ.name}</span>
              {!yet && !gone && (
                <span className="he-data ml-auto text-[var(--ink-faint)]">{extent}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The faiths with a congregation in the selected year.
 *
 * Only the ones actually being followed then — a world's whole list of faiths includes those
 * preached two centuries later and those forgotten a century before, and neither belongs in a
 * key to what is on the map now.
 */
function FaithKey({
  world,
  year,
  colours,
}: {
  world: World;
  year: number;
  colours: Map<EntityId, string>;
}) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);
  const followed = world.export.religions
    .map((faith) => ({ faith, following: world.timeline.followingAt(faith.id, year) }))
    .filter((entry) => entry.following > 0)
    .sort((a, b) => b.following - a.following);

  return (
    <section>
      <div className="he-label mb-2">{tr('faiths')}</div>

      {followed.length === 0 ? (
        <p className="text-xs text-[var(--ink-faint)]">
          {tr('noFaithPreached')}
        </p>
      ) : (
        <div className="flex flex-col gap-1 text-xs">
          {followed.map(({ faith, following }) => (
            <a
              key={faith.id}
              href={`#/${faith.id}`}
              className="inline-flex items-center gap-1.5 hover:text-[var(--accent)]"
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: colours.get(faith.id) }}
              />
              <span className="min-w-0 truncate">{faith.name}</span>
              <span className="he-data ml-auto text-[var(--ink-faint)]">{following}</span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

/** What one realm was, in one year: who ruled it, what it held, what it was fighting. */
function RealmCard({ world, civ, year }: { world: World; civ: Civilization; year: number }) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Readonly<Record<string, string | number | undefined>>) =>
    translateIn(language, 'worldMap', key, values);
  const { timeline } = world;

  const ruler = timeline.rulerAt(civ.id, year);
  const capital = timeline.capitalAt(civ.id, year);
  const extent = timeline.extentAt(civ.id, year);
  const wars = timeline.warsIn(year).filter(
    (war) => war.attackers.includes(civ.id) || war.defenders.includes(civ.id),
  );

  if (civ.foundedYear > year) {
    return (
      <p className="text-sm text-[var(--ink-faint)]">
        {tr('notYetFounded')} — <EntityLink world={world} id={civ.id} /> {tr('risesIn', { year: civ.foundedYear })}.
      </p>
    );
  }

  if (civ.endedYear !== undefined && civ.endedYear < year) {
    return (
      <p className="text-sm text-[var(--ink-faint)]">
        <EntityLink world={world} id={civ.id} /> {tr('endedIn', { year: civ.endedYear ?? '' })}.
      </p>
    );
  }

  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <span>
          <span className="text-[var(--ink-faint)]">{tr('ruler')} </span>
          {ruler ? <EntityLink world={world} id={ruler} /> : <span>{tr('emptyThrone')}</span>}
        </span>
        <span>
          <span className="text-[var(--ink-faint)]">{tr('seat')} </span>
          <EntityLink world={world} id={capital} />
        </span>
        <span className="tabular-nums">
          <span className="text-[var(--ink-faint)]">{tr('held')} </span>
          {tr(extent === 1 ? 'regionCount.one' : 'regionCount.other', { count: extent })}
        </span>
      </div>

      {wars.length > 0 && (
        <div>
          <span className="text-[var(--ink-faint)]">{tr('atWar')} </span>
          {wars.map((war, index) => (
            <span key={war.id}>
              {index > 0 && ', '}
              <EntityLink world={world} id={war.id} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
        className="accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}

/** The state of an abandoned town under its name, and the country around it when the reader looks beyond the history. */
function RuinLine({ world, town, year, land }: { world: World; town: Settlement; year: number; land: boolean }) {
  const { language } = useLanguage();
  const decay = decayOf(world.export);
  const state = decay?.townIn(town.id, year);
  if (!state) return null;
  const wild = decay!.landOf(town.regionId);
  return (
    <div className="text-[var(--ink-faint)]">
      {[
        `${translateIn(language, 'ruins', 'partHouses')} ${stateName(state.houses, language)}`,
        state.walls && `${translateIn(language, 'ruins', 'partWalls')} ${stateName(state.walls, language)}`,
        land && wild && decay!.left(town.id) && landLine(wild, year - town.abandonedYear!, language),
        decay!.silted(town.id, year) && translateIn(language, 'reclaim', 'silted'),
      ].filter(Boolean).join(' · ')}
    </div>
  );
}

/** What has become of a region that everybody has left. */
function WildLine({ world, region, year }: { world: World; region: Region; year: number }) {
  const { language } = useLanguage();
  const decay = decayOf(world.export);
  const since = decay?.emptySince(region.id);
  const land = decay?.landOf(region.id);
  if (since === undefined || !land || year < since) return null;
  return <div className="text-[var(--ink-faint)]">{translateIn(language, 'reclaim', 'wild')} · {landLine(land, year - since, language)}</div>;
}
