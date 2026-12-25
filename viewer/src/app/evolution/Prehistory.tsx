import { stoneInheritance, type StoneInheritance } from './stoneInheritance.ts';
import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { useGlobeSession } from '../components/globeSession';
import { ShapeSwitch } from '../components/MapStage';
import { PlanetGlobe, type PlanetMarker, type PlanetPath } from './PlanetGlobe';
import {
  areaKm2,
  foodPotential,
  COLUMNS,
  ROWS,
  MILLENNIA,
  MIN_BAND,
  describe,
  emergence,
  habitats,
  mixed,
  stoneAge,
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
import { Farming } from './Farming';
import { Subsistence } from './Subsistence';
import { SkillTree } from './SkillTree';
import { CulturePanel, lossName } from './CulturePanel';
import type { PlanetTerrain } from './terrain.ts';
import './prehistory.css';

const layers = ['density', 'routes', 'culture', 'character', 'mixing', 'food', 'farming', 'skills', 'satellite'] as const;
type Layer = (typeof layers)[number];
type Panel = 'farming' | 'food' | 'skills' | 'culture' | 'events';
function rgb(id: number) {
  const angle = id * 2.39996 - 0.45;
  return [0, 2.094, 4.189].map((offset) => Math.round(169 + 82 * Math.cos(angle + offset)));
}
const colour = (id: number) => 'rgb(' + rgb(id).join(',') + ')';
// Scale to the next power of two so exceptionally dense settlements stay
// distinguishable. The legend updates with the selected snapshot.
function densityCeiling(cells: Habitat[], frame: Frame) {
  let max = 1;
  for (const [i, b] of frame.bands) max = Math.max(max, (100 * b.people) / areaKm2(cells[i]));
  return 2 ** Math.ceil(Math.log2(max));
}
function distribution(cells: Habitat[], frame: Frame, layer: Layer, skill: Skill, trait: Trait, ceiling: number) {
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

const switches = {
  iceAges: ['Ice ages', 'Glaciations'],
  depletion: ['Depletion', 'Épuisement'],
  character: ['Character', 'Caractères'],
  focus: ['Limited focus', 'Attention limitée'],
  agriculture: ['Farming', 'Agriculture'],
} as const;

const en = {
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
  culture: 'Culture',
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
  satellite: 'Satellite',
  'satellite-hint': 'The planet from space. Ice sheets and sea ice spread and melt with each ice age.',
  clouds: 'Clouds',
  drawing: 'Drawing the planet from space…',
  'no-picture': 'The picture from space could not be drawn.',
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
};
const french: typeof en = {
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
  culture: 'Culture',
  skills: 'Savoirs',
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
  satellite: 'Satellite',
  'satellite-hint':
    'La planète vue de l’espace. Les calottes et la banquise s’étendent puis fondent à chaque glaciation.',
  clouds: 'Nuages',
  drawing: 'La planète vue de l’espace se dessine…',
  'no-picture': 'L’image vue de l’espace n’a pas pu être dessinée.',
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
  onStartHistory?: (snapshot: StoneInheritance) => void;
}

export function Prehistory({ terrain, seed, eastWestPeriodic, note, onStartHistory, visible, settled = false }: Props) {
  const { language } = useLanguage();
  const l = language === 'fr' ? french : en;
  const fmt = new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format;
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format;
  const cells = useMemo(() => habitats(terrain, eastWestPeriodic), [terrain, eastWestPeriodic]);
  const life = useMemo(() => emergence(cells, seed), [cells, seed]);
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
  const [layer, setLayer] = useState<Layer>('density');
  const [clouds, setClouds] = useState(false);
  const fr = language === 'fr';
  const [panel, setPanel] = useState<Panel>('food');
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
  const last = extinct ? [...frame.lastLoss.values()].sort((a, b) => b.year - a.year)[0] : undefined;
  const markers: (PlanetMarker & { index: number })[] = [];
  const inspect = (i: number) => {
    setPlaying(false);
    setSelected(i);
    setFocus({ ...cells[i] });
  };
  if (stone || showHabitats) {
    cells.forEach(({ x, y }, i) => {
      const b = frame.bands.get(i);
      if (!b && !frame.lastLoss.has(i) && selected !== i && layer !== 'food' && layer !== 'routes') return;
      const origin = layer === 'farming' ? origins.get(i) : undefined;
      const home = i === life.origin;
      markers.push({
        x,
        y,
        index: i,
        color: origin !== undefined ? colour(origin) : b ? colour(b.culture) : '#a0acba',
        label: l.region + ' ' + (i + 1) + (home ? ' · ' + l.habitats : '') + (b ? '' : ' · 0'),
        radius:
          selected === i
            ? 6
            : origin !== undefined
              ? 3.5
              : home && layer !== 'farming'
                ? stone
                  ? 4
                  : 3 + 6 * life.learning[time]
                : 0,
        ring: selected === i || home,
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
    skills: fr ? 'Savoirs' : 'Skills',
    culture: 'Cultures',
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
          ? l.origin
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
                        else if (k === 'routes') setPanel('events');
                        else if (k === 'mixing' || k === 'character') setPanel('culture');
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
                {l.clouds}
              </label>
              {!space.surface && <span role="status">{space.failed ? l['no-picture'] : l.drawing}</span>}
            </div>
          )}
          {hint && <p className="he-prehistory-hint">{hint}</p>}
          {markers.length > 0 && (
            <select
              className="he-prehistory-place"
              value={-1}
              aria-label={l.place}
              onChange={(e) => {
                const i = Number(e.target.value);
                if (i >= 0) inspect(markers[i].index);
              }}
            >
              <option value={-1}>{l.place}</option>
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
              {(fr ? 'glace sur ' : 'ice on ') + percent(underIce) + (fr ? ' des terres' : ' of land')}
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
                    {l.region} {selected + 1} {life.origin === selected ? ' · ' + l.habitats : ''}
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
                        ? ' · Culture ' + (local.culture + 1)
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
              ) : (
                <p>{done ? l.ready : l.evolution}</p>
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
                        ? `Chaque siècle, les groupes migrent et échangent leurs savoirs. Sous ${MIN_BAND} personnes, la région se vide. Les terres trop chassées se reconstituent lentement. Une tradition peut se diviser si les échanges restent faibles et les pratiques divergent. L’histoire écrite commence avec six cités-États au plus, choisies parmi les plus grandes communautés agricoles.`
                        : `Each century, groups move and share skills. Below ${MIN_BAND} people, a region empties. Hunted land recovers slowly. Traditions can branch when contact stays weak and practices diverge. Recorded history opens with up to six city-states, chosen from the largest farming communities.`}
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
                    {elapsed} · {l.region} {life.origin + 1}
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
