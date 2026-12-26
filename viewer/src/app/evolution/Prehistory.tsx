import { stoneInheritance, type StoneInheritance } from './stoneInheritance.ts';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { useGlobeSession } from '../components/globeSession';
import { ShapeSwitch } from '../components/MapStage';
import { PlanetGlobe, type PlanetMarker, type PlanetPath } from './PlanetGlobe';
import {
  areaKm2,
  camps,
  randomStream,
  foodPotential,
  COLUMNS,
  ROWS,
  MILLENNIA,
  MIN_BAND,
  describe,
  emergence,
  habitats,
  homelands,
  mixed,
  stoneAge,
  startAt,
  type Frame,
  type Habitat,
  type Options,
} from './stoneAgeModel.ts';
import { CHARACTER, characters, trait as traitIndex, type Trait } from './stoneCharacter.ts';
import { climate, cooling, GLOBAL_COOLING, glacialDepth, glaciations } from './stoneClimate.ts';
import { iceShare } from './satellite.ts';
import { useSatellite } from './useSatellite.ts';
import { recover } from './stoneEcology.ts';
import { techniques, index, type Skill } from './stoneSkills.ts';
import { EMPHASES, emphasisText, leading, traditionNames } from './traditions.ts';
import { evolutionText } from './labels';
import { Farming } from './Farming';
import { Subsistence } from './Subsistence';
import { SkillTree } from './SkillTree';
import { CulturePanel, lossName } from './CulturePanel';
import { distantHomes, regionsOf, type Homes } from './cradles.ts';
import type { PlanetTerrain } from './terrain.ts';
import './prehistory.css';

const layers = [
  'groups', 'density', 'routes', 'culture', 'emphasis', 'character', 'mixing', 'food', 'farming', 'skills', 'satellite',
] as const;
type Layer = (typeof layers)[number];
/** Where the first people appear. */
type Start = 'recorded' | 'best' | 'lands' | 'own';
type Panel = 'farming' | 'food' | 'skills' | 'culture' | 'events';
function rgb(id: number) {
  const angle = id * 2.39996 - 0.45;
  return [0, 2.094, 4.189].map((offset) => Math.round(169 + 82 * Math.cos(angle + offset)));
}
const colour = (id: number) => 'rgb(' + rgb(id).join(',') + ')';
// One colour for each kind of work, in the order of EMPHASES, told apart in shade as well as hue.
const WORK = [
  [126, 200, 92], [214, 94, 70], [64, 150, 232], [226, 232, 240], [196, 142, 82], [150, 138, 160], [36, 214, 196], [232, 128, 206],
] as const;
// Scale to the next power of two so exceptionally dense settlements stay
// distinguishable. The legend updates with the selected snapshot.
function densityCeiling(cells: Habitat[], frame: Frame) {
  let max = 1;
  for (const [i, b] of frame.bands) max = Math.max(max, (100 * b.people) / areaKm2(cells[i]));
  return 2 ** Math.ceil(Math.log2(max));
}
function distribution(cells: Habitat[], frame: Frame, layer: Layer, skill: Skill, trait: Trait, ceiling: number) {
  if (layer === 'groups') return campsOver(cells, frame);
  const overlay = new ImageData(COLUMNS, ROWS);
  if (layer === 'food') {
    for (const [i, cell] of cells.entries()) {
      const potential = foodPotential(cell),
        stock = recover(cell, frame.year, frame.stocks.get(i));
      const prey = Math.min(potential.wild, cell.game ?? 0);
      const wild = (potential.wild - prey) * stock.plants + prey * stock.game,
        fish = potential.fish * stock.fish;
      const p = 4 * (Math.floor(cell.y * ROWS) * COLUMNS + Math.floor(cell.x * COLUMNS));
      const total = wild + fish;
      if (!total) continue;
      const fraction = fish / total;
      overlay.data.set(
        [150 - 100 * fraction, 233, 85 + 170 * fraction, 55 + 180 * Math.min(1, total / 0.45)],
        p,
      );
    }
    return overlay;
  }
  for (const [i, b] of frame.bands) {
    const cell = cells[i];
    const p = 4 * (Math.floor(cell.y * ROWS) * COLUMNS + Math.floor(cell.x * COLUMNS));
    const density = Math.log1p((100 * b.people) / areaKm2(cell)) / Math.log1p(ceiling);
    if (layer === 'density')
      overlay.data.set([255, 65 + 165 * density, 45 + 85 * density, 105 + 145 * Math.sqrt(density)], p);
    else if (layer === 'routes') overlay.data.set([87, 158, 179, 110], p);
    else if (layer === 'farming') {
      const origin = b.farm?.origin;
      if (origin != null) overlay.data.set([...rgb(origin), 240], p);
      else overlay.data.set(b.farm?.stage === 'management' ? [223, 227, 174, 190] : [93, 133, 157, 155], p);
    } else if (layer === 'culture') {
      const a = rgb(b.culture),
        other = rgb(b.minority);
      overlay.data.set([...a.map((v, k) => v * (1 - b.share) + other[k] * b.share), 212], p);
    } else if (layer === 'emphasis') {
      if (b.traits) overlay.data.set([...WORK[leading(b.traits)], 205], p);
    } else if (layer === 'skills') {
      const v = b.skills[index[skill]];
      overlay.data.set([43 + 212 * v, 105 + 120 * v, 200 - 118 * v, 205], p);
    } else if (layer === 'character') {
      // Most peoples sit near the middle, so stretch the scale around it.
      const v = Math.max(-1, Math.min(1, 3 * (b.character[traitIndex[trait]] - 0.5)));
      const end = v > 0 ? [255, 176, 32] : [38, 112, 235];
      overlay.data.set([...end.map((c) => 222 + (c - 222) * Math.abs(v)), 225], p);
    } else overlay.data.set(mixed(b) ? [230, 255, 250, 225] : [50, 113, 160, 140], p);
  }
  // Ground too cold to live on, whoever holds it. The far north and south were
  // never habitable, so only regions lost to this ice age are marked.
  if (frame.cold)
    for (const [i, cell] of cells.entries()) {
      if (cell.temperature > -6 || frame.bands.has(i)) continue;
      const p = 4 * (Math.floor(cell.y * ROWS) * COLUMNS + Math.floor(cell.x * COLUMNS));
      overlay.data.set([232, 243, 255, 190], p);
    }
  return overlay;
}

const FINE = 12;
/** One dot for each residential camp, in the colour of its tradition. The dots of a region move from step to step. */
function campsOver(cells: Habitat[], frame: Frame) {
  const [w, h] = [COLUMNS * FINE, ROWS * FINE];
  const overlay = new ImageData(w, h);
  for (const [i, b] of frame.bands) {
    const cell = cells[i], [x0, y0] = [Math.floor(cell.x * COLUMNS) * FINE, Math.floor(cell.y * ROWS) * FINE];
    const random = randomStream(i * 7919 + frame.year);
    const many = Math.min(FINE * 2, camps(b.people)), others = Math.round(many * b.share);
    for (let k = 0; k < many; k++) {
      const x = x0 + Math.floor(random() * (FINE - 1)), y = y0 + Math.floor(random() * (FINE - 1));
      const [r, g, blue] = rgb(k < others ? b.minority : b.culture);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) overlay.data.set([r, g, blue, 255], 4 * ((y + dy) * w + x + dx));
    }
  }
  return overlay;
}

const switches = {
  iceAges: ['Ice ages', 'Glaciations'],
  depletion: ['Depletion', 'Épuisement'],
  character: ['Character', 'Caractères'],
  focus: ['Limited focus', 'Attention limitée'],
  agriculture: ['Farming', 'Agriculture'],
} as const;

const en = {
  groups: 'Groups',
  'groups-hint': 'Each dot is a camp of about 40 people, in the colour of its tradition. Rings mark gatherings, and white marks old monuments.',
  learning: 'Learning across generations',
  intelligence: 'Evolution of intelligence',
  emergence: 'Intelligent life emerges',
  paused: 'Paused at emergence',
  evolution:
    'The species evolves in one homeland. Here, a single population is learning to pass complex skills to its young.',
  ready:
    'One group can pass complex skills to its young. Play the Stone Age to follow its descendants across the planet.',
  stone: 'Stone Age',
  dawn: 'Emergence',
  stages: 'Part of prehistory',
  begin: 'Begin Stone Age',
  skip: 'Jump to emergence',
  start: 'Start Historia',
  density: 'Density',
  food: 'Food',
  'food-hint': 'Green shows plants and game, blue shows fish. Areas darken as people use them up.',
  culture: 'Traditions',
  emphasis: 'Specialties',
  'emphasis-hint': 'What people do most in each region.',
  skills: 'Skills',
  mixing: 'Mixing',
  terrain: 'Terrain',
  habitats: 'Homeland',
  people: 'People',
  occupied: 'Regions',
  shared: 'Mixed',
  elapsed: 'years elapsed',
  million: 'million years',
  origin: 'The ring marks the ancestral homeland.',
  inspect: 'Select a region to inspect it.',
  empty: 'No suitable habitat',
  barren: 'No community emerged here. Choose another planet to begin recorded history.',
  model: 'Experimental model',
  'density-hint': 'people per 100 km² · Red to gold, logarithmic scale.',
  routes: 'Routes',
  'routes-hint':
    'Pale lines trace founders. This step shows arrivals in gold and returns or failures in dashed coral.',
  farming: 'Farming',
  'farming-hint':
    'Dots mark independent origins. Shared colors trace transmission. Blue-gray shows foragers and cream shows plant management.',
  character: 'Character',
  'character-hint': 'Gold leans toward it, blue leans away, white is neutral.',
  'culture-hint': 'Each color represents a tradition.',
  'skills-hint': 'Gold marks greater proficiency.',
  'mixing-hint': 'White marks mixed regions.',
  mixed: 'In a mixed region, at least two traditions each account for 10% or more.',
  play: 'Play',
  pause: 'Pause',
  replay: 'Replay',
  speed: 'Speed',
  advance: 'Advance',
  step: 'Years per step',
  region: 'Region',
  all: 'Whole planet',
  perYear: 'mm/year',
  time: 'Elapsed time',
  layer: 'Map layer',
  place: 'Inspect location',
  homes: 'First people',
  placing: 'Add or remove a homeland',
  recorded: 'Where this world places them',
  best: 'In the best habitat',
  lands: 'On each distant land',
  own: 'Where I place them',
  'own-hint': 'Select a region to add a homeland there, or a homeland to remove it.',
  'origin-many': 'The rings mark the ancestral homelands.',
  'evolution-many':
    'The species evolves in several homelands. Here, each population learns by itself to pass complex skills to its young.',
  'ready-many':
    'Each group can pass complex skills to its young. Play the Stone Age to see their descendants spread, and perhaps meet.',
};
const french: typeof en = {
  groups: 'Groupes',
  'groups-hint': 'Chaque point est un campement d’environ 40 personnes, à la couleur de sa tradition. Les cercles marquent les rassemblements, et le blanc les monuments.',
  learning: 'Apprentissage entre générations',
  intelligence: 'Évolution de l’intelligence',
  emergence: 'La vie intelligente apparaît',
  paused: 'Pause à l’émergence',
  evolution:
    'L’espèce évolue dans un seul foyer. Cette population apprend à transmettre des techniques complexes à ses petits.',
  ready:
    'Un groupe transmet désormais des techniques complexes à ses petits. Lancez l’âge de pierre pour suivre ses descendants à travers la planète.',
  stone: 'Âge de pierre',
  dawn: 'Émergence',
  stages: 'Partie de la préhistoire',
  begin: 'Commencer l’âge de pierre',
  skip: 'Aller à l’émergence',
  start: 'Lancer Historia',
  density: 'Densité',
  food: 'Vivres',
  'food-hint':
    'Le vert indique les plantes et le gibier, le bleu le poisson. Les zones exploitées s’assombrissent.',
  culture: 'Traditions',
  emphasis: 'Spécialités',
  'emphasis-hint': 'Ce que l’on fait le plus dans chaque région.',
  skills: 'Savoir-faire',
  mixing: 'Échanges',
  terrain: 'Relief',
  habitats: 'Foyer',
  people: 'Population',
  occupied: 'Régions',
  shared: 'Mixtes',
  elapsed: 'ans écoulés',
  million: 'millions d’années',
  origin: 'Le cercle marque le foyer ancestral.',
  inspect: 'Choisissez une région à examiner.',
  empty: 'Aucun habitat favorable',
  barren:
    'Aucune communauté n’a émergé ici. Choisissez une autre planète pour commencer l’histoire écrite.',
  model: 'Modèle expérimental',
  'density-hint': 'personnes par 100 km² · Du rouge à l’or, échelle logarithmique.',
  routes: 'Trajets',
  'routes-hint':
    'Les lignes pâles retracent les fondations. Pour ce pas, arrivées en or, retours et échecs en pointillés corail.',
  farming: 'Agriculture',
  'farming-hint':
    'Les points marquent les foyers indépendants. Une couleur par origine, gris-bleu pour la cueillette, crème pour la gestion des plantes.',
  character: 'Caractère',
  'character-hint': 'L’or indique une forte tendance, le bleu une faible, le blanc un juste milieu.',
  'culture-hint': 'Chaque couleur représente une tradition.',
  'skills-hint': 'L’or marque une meilleure maîtrise.',
  'mixing-hint': 'Le blanc marque les régions mixtes.',
  mixed: 'Dans une région mixte, au moins deux traditions représentent chacune 10 % ou plus.',
  play: 'Lire',
  pause: 'Pause',
  replay: 'Rejouer',
  speed: 'Vitesse',
  advance: 'Avancer',
  step: 'Années par étape',
  region: 'Région',
  all: 'Planète entière',
  perYear: 'mm/an',
  time: 'Temps écoulé',
  layer: 'Couche de la carte',
  place: 'Examiner un lieu',
  homes: 'Premiers habitants',
  placing: 'Ajouter ou retirer un foyer',
  recorded: 'Là où ce monde les place',
  best: 'Dans le meilleur habitat',
  lands: 'Sur chaque terre éloignée',
  own: 'Là où je les place',
  'own-hint': 'Choisissez une région pour y ajouter un foyer, ou un foyer pour le retirer.',
  'origin-many': 'Les cercles marquent les foyers ancestraux.',
  'evolution-many':
    'L’espèce évolue dans plusieurs foyers. Chaque population apprend de son côté à transmettre des techniques complexes à ses petits.',
  'ready-many':
    'Chaque groupe transmet désormais des techniques complexes à ses petits. Lancez l’âge de pierre pour voir leurs descendants se répandre, et peut-être se rencontrer.',
};

const moves = () =>
  typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Props {
  terrain: PlanetTerrain;
  seed: number;
  visible: boolean;
  /** Open on the Stone Age, for a planet whose first people are no news to the reader. */
  settled?: boolean;
  eastWestPeriodic: boolean;
  /** How this simulation relates to the history already recorded on the planet. */
  note?: string;
  /** Where the recorded history says the first people lived. */
  homes?: Homes;
  /** What a head counted here is worth in the chronicle, which counts townspeople. */
  share?: number;
  onStartHistory?: (snapshot: StoneInheritance) => void;
}

export function Prehistory({ terrain, seed, eastWestPeriodic, note, homes, share, onStartHistory, visible, settled = false }: Props) {
  const { language } = useLanguage();
  const tr = evolutionText(language);
  const l = {
    ...(language === 'fr' ? french : en), satellite: tr('satellite'), 'satellite-hint': tr('satelliteHint'),
  };
  const fmt = new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format;
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format;
  const cells = useMemo(() => habitats(terrain, eastWestPeriodic), [terrain, eastWestPeriodic]);
  const recorded = useMemo(() => regionsOf(cells, homes), [cells, homes]);
  const [start, setStart] = useState<Start>(recorded.length ? 'recorded' : 'best');
  const [own, setOwn] = useState<number[]>([]);
  const life = useMemo(() => {
    if (start === 'recorded') return startAt(cells, seed, recorded);
    if (start === 'own') return startAt(cells, seed, own);
    if (start === 'lands') {
      return startAt(cells, seed, distantHomes(cells, terrain, eastWestPeriodic, seed, recorded));
    }
    return emergence(cells, seed);
  }, [cells, terrain, eastWestPeriodic, seed, start, recorded, own]);
  const cradles = homelands(life);
  const [options, setOptions] = useState<Options>({});
  const age = useMemo(() => stoneAge(cells, life, options), [cells, life, options]);
  const { round, setRound } = useGlobeSession();
  const [stone, setStone] = useState(settled && life.origin >= 0);
  // Each part keeps its own place, so that looking back at the other loses nothing.
  const [times, setTimes] = useState({ dawn: 0, stone: 0 });
  const part = stone ? 'stone' : 'dawn';
  const time = times[part];
  const setTime = (t: number) => setTimes((was) => ({ ...was, [part]: t }));
  const [playing, setPlaying] = useState(() => life.origin >= 0 && moves());
  const [speed, setSpeed] = useState(1);
  const [step, setStep] = useState(1);
  const [layer, setLayer] = useState<Layer>('groups');
  const [clouds, setClouds] = useState(false);
  const fr = language === 'fr';
  const [panel, setPanel] = useState<Panel>('events');
  const [skill, setSkill] = useState<Skill>('foraging');
  const [trait, setTrait] = useState<Trait>('aggression');
  const [focus, setFocus] = useState<Habitat>();
  const [showHabitats, setShowHabitats] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const limit = stone ? MILLENNIA : life.learning.length - 1;
  const frame = age(stone ? time : 0);
  const now = useMemo(() => climate(cells, frame.cold), [cells, frame.cold]);
  const ice = useMemo(() => {
    const ages = glaciations(life.seed);
    const depth = Array.from(
      { length: MILLENNIA + 1 },
      (_, k) => (options.iceAges ?? 1) * glacialDepth(ages, k * 1000),
    );
    return 'M0,20 ' + depth.map((d, k) => `L${k},${(20 - 18 * d).toFixed(1)}`).join(' ') + ' L100,20 Z';
  }, [life.seed, options.iceAges]);
  const history = useMemo(() => {
    if (!stone || (panel !== 'events' && layer !== 'routes') || time === 0) return frame;
    const events = [];
    for (let m = Math.max(1, time - step + 1); m <= time; m++) events.push(...age(m).events);
    return { ...frame, events };
  }, [stone, panel, layer, time, step, age, frame]);
  const foundations = useMemo(() => {
    if (!stone || layer !== 'routes') return [];
    const list = [];
    for (let m = 1; m <= time; m++)
      for (const e of age(m).events)
        if (e.founded && (selected === null || e.region === selected || e.from === selected)) list.push(e);
    return list;
  }, [stone, layer, selected, time, age]);
  const paths = useMemo(() => {
    if (layer !== 'routes') return;
    const lines: PlanetPath[] = [];
    for (const e of foundations) if (e.route) lines.push({ points: e.route.points, color: '#ccfbffe0' });
    for (const e of history.events) {
      if (!e.route || (selected !== null && selected !== e.region && selected !== e.from)) continue;
      lines.push({ points: e.route.points, color: e.migrants ? '#ffcf63' : '#ff897a', dashed: !e.migrants });
    }
    return lines;
  }, [layer, foundations, history, selected]);
  const gatherings = new Set(stone && layer === 'groups' ? frame.gatherings?.map(({ region }) => region) : []);
  const monuments = new Set(stone && layer === 'groups' ? frame.monuments?.map(({ region }) => region) : []);
  const origins = new Map(frame.origins.map((o, id) => [o.region, id]));
  const ceiling = densityCeiling(cells, frame);
  const empty = life.origin < 0;
  const extinct = stone && !frame.bands.size;
  const done = time === limit || extinct;
  const summary = useMemo(() => describe(frame), [frame]);
  const previous = stone && time > 0 ? age(time - 1) : null;
  const prevSummary = useMemo(() => previous && describe(previous), [previous]);
  const overlay = useMemo(
    () => (stone && layer !== 'satellite' ? distribution(now, frame, layer, skill, trait, ceiling) : undefined),
    [frame, now, stone, layer, skill, trait, ceiling],
  );
  const fromSpace = stone && layer === 'satellite';
  const space = useSatellite(terrain, fromSpace && visible, frame.cold, clouds, round);
  const underIce = useMemo(() => iceShare(terrain, frame.cold), [terrain, frame.cold]);
  const initialFocus = cells[life.origin];
  const show = selected === null ? null : cells[selected];
  const local = selected === null ? null : frame.bands.get(selected);
  const loss = selected === null ? undefined : frame.lastLoss.get(selected);
  const placing = start === 'own' && !stone;
  const last = extinct ? [...frame.lastLoss.values()].sort((a, b) => b.year - a.year)[0] : undefined;
  const markers: (PlanetMarker & { index: number })[] = [];
  const inspect = (i: number) => {
    setPlaying(false);
    setSelected(i);
    setFocus({ ...cells[i] });
  };
  // Another beginning is another prehistory: both parts are played again from their first step.
  const restart = (next: Start) => {
    if (next === 'own') {
      setOwn(cradles);
      setStone(false);
    }
    setStart(next);
    setTimes({ dawn: 0, stone: 0 });
    setSelected(null);
    setPlaying(false);
  };
  const place = (i: number) => {
    const rest = own.filter((home) => home !== i);
    if (!rest.length) return;
    setOwn(rest.length < own.length ? rest : [...own, i]);
    setTimes({ dawn: 0, stone: 0 });
    setPlaying(false);
  };
  if (stone || showHabitats) {
    cells.forEach(({ x, y }, i) => {
      const b = frame.bands.get(i);
      if (!b && !frame.lastLoss.has(i) && selected !== i && !placing && layer !== 'food' && layer !== 'routes') return;
      const origin = layer === 'farming' ? origins.get(i) : undefined;
      const home = cradles.includes(i);
      markers.push({
        x,
        y,
        index: i,
        color: monuments.has(i) ? '#f4efe4' : gatherings.has(i) ? '#ffcf63' : origin !== undefined ? colour(origin) : b ? colour(b.culture) : '#a0acba',
        label: l.region + ' ' + (i + 1) + (home ? ' · ' + l.habitats : '') + (b ? '' : ' · 0'),
        radius:
          selected === i
            ? 6
            : origin !== undefined
              ? 3.5
              : monuments.has(i)
                ? 3
              : gatherings.has(i)
                ? 1.8
              : home && layer !== 'farming'
                ? stone
                  ? 4
                  : 3 + 6 * life.learning[time]
                : 0,
        ring: selected === i || home || gatherings.has(i),
      });
    });
  }
  function seek(t: number) {
    setPlaying(false);
    setTime(t);
  }
  function open(next: boolean) {
    if (next === stone) return;
    setStone(next);
    setSelected(null);
    setFocus({ ...initialFocus });
    setPlaying(times[next ? 'stone' : 'dawn'] === 0 && moves());
  }
  function choose(k: Skill) {
    setSkill(k);
    setLayer('skills');
  }
  const labels = {
    farming: l.farming,
    food: fr ? 'Ressources' : 'Living',
    skills: fr ? 'Savoir-faire' : 'Skills',
    culture: 'Traditions',
    events: fr ? 'Événements' : 'Events',
  };
  function readPanel(k: Panel) {
    setPanel(k);
    if (k !== 'events') setLayer(k);
  }
  useEffect(() => {
    if (!playing || !visible) return;
    if (done) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(
      () => setTime(Math.min(limit, time + (stone ? step : 1))),
      (stone ? 1050 : 170) / speed,
    );
    return () => window.clearTimeout(timer);
  }, [time, playing, step, speed, stone, limit, done, visible]);
  function meter(label: string, value: number) {
    return (
      <label key={label} className="he-prehistory-skill">
        <span>{label}</span>
        <span>{percent(value)}</span>
        <progress value={value} max={1}>
          {percent(value)}
        </progress>
      </label>
    );
  }
  const elapsed = stone ? fmt(frame.year) + ' ' + l.elapsed : fmt(time) + ' ' + l.million;
  const hint = empty
      ? ''
      : stone
        ? (layer === 'skills' ? techniques[skill][fr ? 'fr' : 'en'] + ' · ' : '') +
          (layer === 'character' ? characters[trait].effect[fr ? 1 : 0] + ' ' : '') +
          (layer === 'density' ? '0–' + fmt(ceiling) + ' ' : '') +
          l[`${layer}-hint`] +
          ' ' +
          (layer === 'mixing' ? l.mixed : l.inspect)
        : showHabitats
          ? placing ? l['own-hint'] : cradles.length > 1 ? l['origin-many'] : l.origin
          : undefined;
  const playback = empty ? undefined : (
    <div className="he-map-scrubber space-y-1.5">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title={done ? l.replay : playing ? l.pause : l.play}
          aria-label={done ? l.replay : playing ? l.pause : l.play}
          className="inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs text-[var(--ink-soft)] hover:text-[var(--primary)]"
          onClick={() => {
            if (done) {
              setTime(0);
              setSelected(null);
              setFocus({ ...initialFocus });
            }
            setPlaying(!playing || done);
          }}
        >
          {done ? '↻' : playing ? '❚❚' : '▶'}
        </button>
        <div className="ml-1.5 min-w-0">
          <div className="he-label">{stone ? l.elapsed : l.million}</div>
          <div className="he-data text-lg leading-none">{fmt(stone ? frame.year : time)}</div>
        </div>
        <select className="ml-3" aria-label={l.speed} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          {[0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v === 0.5 ? '½' : v}×
            </option>
          ))}
        </select>
      </div>
      <div className="he-ice-track">
        {stone && options.iceAges !== 0 && (
          <svg
            className="he-ice"
            viewBox="0 0 100 20"
            preserveAspectRatio="none"
            role="img"
            aria-label={fr ? 'Froid des glaciations au fil du temps' : 'Depth of the ice ages over time'}
          >
            <path d={ice} />
            <line x1={time} x2={time} y1="0" y2="20" />
          </svg>
        )}
        <input
          type="range"
          className="w-full accent-[var(--accent)]"
          min={0}
          max={limit}
          step={1}
          value={time}
          aria-label={l.time}
          aria-valuetext={elapsed}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
    </div>
  );
  return (
    <div className="he-prehistory">
        <PlanetGlobe
          terrain={terrain}
          markers={markers}
          paths={paths}
          initialFocus={initialFocus}
          focus={focus}
          overlay={overlay}
          surface={fromSpace ? space.surface : undefined}
          active={visible}
          timeControls={playback}
          onPick={(i) => {
            if (placing) return place(markers[i].index);
            setPlaying(false);
            setSelected(markers[i].index);
          }}
        />
        <aside>
          <ShapeSwitch round={round} onChange={setRound} />
          {!empty && (
            <div className="he-planet-switch" role="group" aria-label={l.stages}>
              {[false, true].map((v) => (
                <button key={String(v)} type="button" className="flex-1" aria-pressed={stone === v} onClick={() => open(v)}>
                  {v ? l.stone : l.dawn}
                </button>
              ))}
            </div>
          )}
          {!empty && (
            <>
              <div className="he-label">{l.homes}</div>
              <select
                className="he-prehistory-place"
                aria-label={l.homes}
                value={start}
                onChange={(e) => restart(e.target.value as Start)}
              >
                {(['recorded', 'best', 'lands', 'own'] as const)
                  .filter((k) => k !== 'recorded' || recorded.length)
                  .map((k) => <option key={k} value={k}>{l[k]}</option>)}
              </select>
            </>
          )}
          {!empty && <div className="he-label">{l.layer}</div>}
          {!empty && (
            <div className="he-prehistory-layers" role="group" aria-label={l.layer}>
              {stone
                ? layers.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={layer === k}
                      onClick={() => {
                        setLayer(k);
                        if (k === 'food' || k === 'density') setPanel('food');
                        else if (k === 'routes' || k === 'groups') setPanel('events');
                        else if (k === 'mixing' || k === 'emphasis' || k === 'character') setPanel('culture');
                        else if (k !== 'satellite') setPanel(k);
                      }}
                    >
                      {l[k]}
                    </button>
                  ))
                : [true, false].map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      aria-pressed={showHabitats === v}
                      onClick={() => {
                        setShowHabitats(v);
                        setSelected(null);
                      }}
                    >
                      {v ? l.habitats : l.terrain}
                    </button>
                  ))}
            </div>
          )}
          {stone && layer === 'character' && (
            <select
              className="he-prehistory-place"
              value={trait}
              aria-label={l.character}
              onChange={(e) => setTrait(e.target.value as Trait)}
            >
              {CHARACTER.map((k) => (
                <option key={k} value={k}>
                  {characters[k].name[fr ? 1 : 0]}
                </option>
              ))}
            </select>
          )}
          {fromSpace && (
            <div className="he-switches">
              <label>
                <input type="checkbox" checked={clouds} onChange={(e) => setClouds(e.target.checked)} />
                {tr('clouds')}
              </label>
              {!space.surface && <span role="status">{tr(space.failed ? 'noPicture' : 'drawing')}</span>}
            </div>
          )}
          {hint && <p className="he-prehistory-hint">{hint}</p>}
          {stone && layer === 'emphasis' && (
            <ul className="he-work-legend">
              {EMPHASES.map((name, k) => (
                <li key={name}><i style={{ backgroundColor: 'rgb(' + WORK[k].join(',') + ')' }} />{emphasisText[name][fr ? 1 : 0]}</li>
              ))}
            </ul>
          )}
          {markers.length > 0 && (
            <select
              className="he-prehistory-place"
              value={-1}
              aria-label={placing ? l.placing : l.place}
              onChange={(e) => {
                const i = Number(e.target.value);
                if (i >= 0) (placing ? place : inspect)(markers[i].index);
              }}
            >
              <option value={-1}>{placing ? l.placing : l.place}</option>
              {markers.map((m, i) => (
                <option key={m.index} value={i}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
          <div className="he-label">{stone ? l.stone : done && !empty ? l.paused : l.model}</div>
          <h2 aria-live={done ? 'polite' : 'off'}>
            {empty ? l.empty : stone ? elapsed : done ? l.emergence : l.intelligence}
          </h2>
          {stone && !empty && (
            <p className="he-prehistory-climate">
              {frame.cold < 0.05
                ? fr
                  ? 'Période chaude'
                  : 'Warm period'
                : (fr ? 'Glaciation · ' : 'Ice age · ') +
                  new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(GLOBAL_COOLING * frame.cold) +
                  (fr ? ' °C de moins en moyenne' : ' °C colder on average')}
              {' · '}
              {tr('underIce', { share: percent(underIce) })}
            </p>
          )}
          {note && <p className="he-prehistory-note">{note}</p>}
          {empty ? (
            <p>{l.barren}</p>
          ) : (
            <>
              {show && selected !== null ? (
                <div className="he-prehistory-local">
                  <button type="button" className="he-btn-secondary" onClick={() => setSelected(null)}>
                    {l.all} ×
                  </button>
                  <b>
                    {l.region} {selected + 1} {cradles.includes(selected) ? ' · ' + l.habitats : ''}
                  </b>
                  <p>
                    {fmt(show.temperature - (stone ? cooling(show.y, frame.cold) : 0))} °C ·{' '}
                    {fmt(show.rain * (stone ? 1 - 0.3 * frame.cold : 1))} {l.perYear}
                    {show.coast
                      ? fr
                        ? ' · Côte'
                        : ' · Coast'
                      : show.lakeside
                        ? fr
                          ? ' · Lac'
                          : ' · Lakeshore'
                        : ''}
                  </p>
                  {stone && (
                    <small>
                      {fmt(local?.people ?? 0)} {fr ? 'personnes' : 'people'}
                      {local
                        ? ' · ' + traditionNames(frame.cultures)[local.culture]
                        : loss
                          ? ' · ' +
                            (fr ? 'Dépeuplée en ' : 'Abandoned in ') +
                            fmt(loss.year) +
                            ' · ' +
                            lossName(loss.kind, fr)
                          : ''}
                    </small>
                  )}
                </div>
              ) : stone ? (
                <>
                <dl>
                  {[
                    [l.people, summary.people],
                    [l.occupied, summary.occupied],
                    [labels.culture, summary.census.size],
                    [l.shared, summary.shared],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="he-label">{label}</dt>
                      <dd>{fmt(Number(value))}</dd>
                    </div>
                  ))}
                </dl>
                {share !== undefined && (
                  <p className="he-prehistory-note">
                    {fr
                      ? `Ce modèle compte tous ceux qui vivent sur la terre. À l’échelle de la chronique, qui compte les habitants des localités, cela fait environ ${fmt(Math.max(1, summary.people * share))}.`
                      : `This model counts everyone on the land. On the scale of the chronicle, which counts the people of its towns, that is about ${fmt(Math.max(1, summary.people * share))}.`}
                  </p>
                )}
                </>
              ) : (
                <p>{l[`${done ? 'ready' : 'evolution'}${cradles.length > 1 ? '-many' : ''}` as const]}</p>
              )}
              {stone ? (
                <>
                  {last && (
                    <p role="status">
                      {fr ? 'Dernier groupe disparu en ' : 'Last band lost in year '}
                      {fmt(last.year)} · {lossName(last.kind, fr)}.{' '}
                      {fr ? 'Remontez le temps pour suivre son histoire.' : 'Rewind to follow its history.'}
                    </p>
                  )}
                  <div className="he-reading-tabs">
                    {(['food', 'farming', 'culture', 'events', 'skills'] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={panel === k} onClick={() => readPanel(k)}>
                        {labels[k]}
                      </button>
                    ))}
                  </div>
                  <div key={panel + '-' + selected} className="he-reading">
                    {panel === 'food' ? (
                      <Subsistence cells={now} frame={frame} selected={selected} seed={seed} fr={fr} />
                    ) : panel === 'farming' ? (
                      <Farming
                        frame={frame}
                        cells={now}
                        selected={selected}
                        fr={fr}
                        focus={inspect}
                        colour={colour}
                      />
                    ) : panel === 'skills' ? (
                      selected !== null && !local ? (
                        <p>{fr ? 'Aucune population ici.' : 'No population here.'}</p>
                      ) : (
                        <SkillTree
                          skills={local?.skills ?? summary.skills}
                          cell={selected === null ? undefined : now[selected]}
                          fr={fr}
                          previous={
                            selected !== null ? previous?.bands.get(selected)?.skills : prevSummary?.skills
                          }
                          focus={local?.focus}
                          chosen={skill}
                          choose={choose}
                        />
                      )
                    ) : (
                      <CulturePanel
                        frame={history}
                        foundations={layer === 'routes' ? foundations : undefined}
                        span={step * 1000}
                        selected={selected}
                        fr={fr}
                        mode={panel}
                        colour={colour}
                        focus={inspect}
                      />
                    )}
                  </div>
                  <details className="he-experiment">
                    <summary>{l.model}</summary>
                    <p>
                      {fr
                        ? `Chaque siècle, les groupes migrent et échangent leurs savoir-faire. Sous ${MIN_BAND} personnes, la région se vide. Les terres trop chassées se reconstituent lentement. On apprend d’abord ce que l’on pratique le plus. Une tradition se divise si les échanges faiblissent, si la distance grandit ou si les modes de vie s’éloignent. Ses coutumes passent aux suivantes et changent avec le temps. L’histoire écrite commence avec six cités-États au plus, choisies parmi les plus grandes communautés agricoles.`
                        : `Each century, groups move and share skills. Below ${MIN_BAND} people, a region empties. Hunted land recovers slowly. People learn first what they do most. A tradition divides when contact weakens, distance grows or ways of life part. Its customs pass on, and change with time. Recorded history opens with up to six city-states, chosen from the largest farming communities.`}
                    </p>
                    <p>
                      {fr
                        ? 'Changez une seule cause à la fois. La préhistoire recommence sur la même planète.'
                        : 'Change one cause at a time. Prehistory runs again on the same planet.'}
                    </p>
                    <div className="he-switches">
                      {(Object.keys(switches) as (keyof typeof switches)[]).map((k) => (
                        <label key={k}>
                          <input
                            type="checkbox"
                            checked={options[k] !== false && options[k] !== 0}
                            onChange={(e) => {
                              const on = e.target.checked;
                              setOptions({ ...options, [k]: on ? undefined : k === 'iceAges' ? 0 : false });
                              setPlaying(false);
                            }}
                          />
                          {switches[k][fr ? 1 : 0]}
                        </label>
                      ))}
                    </div>
                    <div className="he-switches">
                      <label>
                        {fr ? 'Savoirs' : 'Skills'}
                        <select
                          value={options.pace ?? 1}
                          onChange={(e) => {
                            setOptions({ ...options, pace: Number(e.target.value) });
                            setPlaying(false);
                          }}
                        >
                          <option value={0.5}>{fr ? 'Lents' : 'Slow'}</option>
                          <option value={1}>Normal</option>
                          <option value={3}>{fr ? 'Rapides' : 'Fast'}</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        className="he-btn-secondary"
                        onClick={() => {
                          setOptions({ ...options, trial: (options.trial ?? 0) + 1 });
                          setPlaying(false);
                        }}
                      >
                        {fr ? 'Autre hasard' : 'New chance events'} · {(options.trial ?? 0) + 1}
                      </button>
                    </div>
                  </details>
                </>
              ) : (
                <>
                  {meter(l.learning, life.learning[time])}
                  <small>
                    {elapsed} · {l.region} {cradles.map((home) => home + 1).join(', ')}
                  </small>
                </>
              )}
              <div className="he-prehistory-actions">
                {stone ? (
                  <>
                    <select
                      aria-label={l.step}
                      value={step}
                      onChange={(e) => {
                        setStep(Number(e.target.value));
                        setPlaying(false);
                      }}
                    >
                      {[1, 5, 10].map((n) => (
                        <option key={n} value={n}>
                          {fmt(n * 1000)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="he-btn-primary"
                      disabled={done}
                      onClick={() => seek(Math.min(limit, time + step))}
                    >
                      {l.advance} →
                    </button>
                    {onStartHistory && (
                      <button
                        type="button"
                        className="he-btn-secondary"
                        disabled={time === 0 || extinct}
                        onClick={() => {
                          setPlaying(false);
                          onStartHistory(stoneInheritance(cells, age, time, seed, eastWestPeriodic));
                        }}
                      >
                        {l.start} →
                      </button>
                    )}
                  </>
                ) : done ? (
                  <button
                    type="button"
                    className="he-btn-primary"
                    onClick={() => open(true)}
                  >
                    {l.begin} →
                  </button>
                ) : (
                  <button type="button" className="he-btn-secondary" onClick={() => seek(limit)}>
                    {l.skip} →
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
    </div>
  );
}
