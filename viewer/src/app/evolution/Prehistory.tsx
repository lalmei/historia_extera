import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { PlanetGlobe, type PlanetMarker } from './PlanetGlobe';
import {
  COLUMNS,
  ROWS,
  FIRST_SKILL,
  MILLENNIA,
  SKILLS,
  STRIDE,
  TRADITIONS,
  describe,
  emergence,
  habitats,
  mixed,
  stoneAge,
  type Habitat,
} from './stoneAgeModel.ts';
import type { PlanetTerrain } from './terrain.ts';
import './prehistory.css';

const colors = ['#ffb45e', '#69d6ed', '#fb8495', '#b8acff', '#b9e57b'];
const palette = colors.map((color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
const layers = ['density', 'culture', 'skills', 'mixing'] as const;
type Layer = (typeof layers)[number];

function distribution(cells: Habitat[], state: Float64Array, layer: Layer) {
  const overlay = new ImageData(COLUMNS, ROWS);
  cells.forEach((cell, i) => {
    const a = i * STRIDE,
      n = state[a];
    if (n < 1) return;
    const p = 4 * (Math.floor(cell.y * ROWS) * COLUMNS + Math.floor(cell.x * COLUMNS));
    const strength = Math.min(1, Math.log10(n + 1) / 3.6);
    const alpha = 255 * (0.18 + 0.63 * strength);
    if (layer === 'density') {
      const density = Math.min(1, n / 2400);
      overlay.data.set(
        [255, 80 + 148 * density, 35 + 70 * density, 255 * (0.15 + 0.67 * Math.sqrt(density))],
        p,
      );
    } else if (layer === 'culture') {
      for (let k = 0; k < 3; k++) {
        let channel = 0;
        for (let j = 0; j < TRADITIONS; j++) channel += palette[j][k] * state[a + 1 + j];
        overlay.data[p + k] = channel;
      }
      overlay.data[p + 3] = alpha;
    } else if (layer === 'skills') {
      const b = a + FIRST_SKILL,
        v = (state[b] + state[b + 1] + state[b + 2]) / SKILLS.length;
      overlay.data.set([35 + 220 * v, 144 + 75 * v, 255 - 200 * v, alpha], p);
    } else {
      overlay.data.set(mixed(state, a) ? [230, 255, 250, alpha] : [50, 113, 160, alpha], p);
    }
  });
  return overlay;
}

const en = {
  learning: 'Learning across generations',
  intelligence: 'Evolution of intelligence',
  emergence: 'Intelligent life emerges',
  paused: 'Paused at emergence',
  evolution:
    'The groups in these habitats learn at different rates. The first to teach complex skills to their young will start a new era.',
  ready:
    'One group can pass complex skills to its young. Time has stopped. Begin the Stone Age when you’re ready.',
  stone: 'Stone Age',
  begin: 'Begin Stone Age',
  skip: 'Jump to emergence',
  start: 'Start Historia',
  density: 'Density',
  culture: 'Culture',
  skills: 'Skills',
  mixing: 'Mixing',
  terrain: 'Terrain',
  habitats: 'Habitats',
  people: 'People',
  occupied: 'Regions',
  shared: 'Mixed',
  groups: 'Habitats',
  elapsed: 'years elapsed',
  million: 'million years',
  origin: 'The circles show how far learning has progressed.',
  inspect: 'Select a region to inspect it.',
  empty: 'No suitable habitats',
  barren:
    'The learning model found no connected, habitable sites. Historia can still test its own settlement rules.',
  model: 'Experimental model',
  explanation:
    'Every century, people move between neighboring land regions and carry their skills with them. Contact helps groups learn. Foraging grows fastest where food is plentiful, toolmaking in hotter or colder places, and watercraft near oceans. The meter shows average proficiency.',
  'density-hint': 'Gold marks denser populations.',
  'culture-hint': 'Each color represents a tradition.',
  'skills-hint': 'Gold marks higher average skill.',
  'mixing-hint': 'White marks mixed regions.',
  mixed: 'In a mixed region, at least two traditions each account for 10% or more.',
  dispersal: 'As people spread, their skills and traditions travel with them.',
  foraging: 'Foraging',
  toolmaking: 'Toolmaking',
  watercraft: 'Watercraft',
  play: 'Play',
  pause: 'Pause',
  replay: 'Replay',
  speed: 'Speed',
  advance: 'Advance',
  years: 'years',
  step: 'Years per step',
  region: 'Region',
  all: 'Whole planet',
  close: 'Close',
  tradition: 'Tradition',
  perYear: 'mm/year',
  time: 'Elapsed time',
  back: 'Return to emergence',
};
const fr: typeof en = {
  learning: 'Apprentissage entre générations',
  intelligence: 'Évolution de l’intelligence',
  emergence: 'La vie intelligente apparaît',
  paused: 'Pause à l’émergence',
  evolution:
    'Chaque groupe apprend à son rythme. Le premier à transmettre des techniques complexes à ses petits ouvrira une nouvelle ère.',
  ready:
    'Un groupe transmet désormais des techniques complexes à ses petits. Le temps est suspendu. Vous pouvez commencer l’âge de pierre.',
  stone: 'Âge de pierre',
  begin: 'Commencer l’âge de pierre',
  skip: 'Aller à l’émergence',
  start: 'Lancer Historia',
  density: 'Densité',
  culture: 'Culture',
  skills: 'Savoirs',
  mixing: 'Échanges',
  terrain: 'Relief',
  habitats: 'Habitats',
  people: 'Population',
  occupied: 'Régions',
  shared: 'Mixtes',
  groups: 'Habitats',
  elapsed: 'ans écoulés',
  million: 'millions d’années',
  origin: 'Les cercles indiquent la progression de l’apprentissage.',
  inspect: 'Choisissez une région à examiner.',
  empty: 'Aucun habitat favorable',
  barren:
    'Le modèle d’apprentissage n’a trouvé aucun site habitable relié à ses voisins. Historia peut encore appliquer ses propres règles de peuplement.',
  model: 'Modèle expérimental',
  explanation:
    'Chaque siècle, les migrations entre régions terrestres voisines diffusent les savoirs. Les échanges favorisent l’apprentissage. La cueillette progresse davantage là où la nourriture abonde, la fabrication d’outils dans les climats chauds ou froids et la navigation près des océans. Les barres indiquent la maîtrise moyenne.',
  'density-hint': 'L’or marque les populations les plus denses.',
  'culture-hint': 'Chaque couleur représente une tradition.',
  'skills-hint': 'L’or marque une meilleure maîtrise moyenne.',
  'mixing-hint': 'Le blanc marque les régions mixtes.',
  mixed: 'Dans une région mixte, au moins deux traditions représentent chacune 10 % ou plus.',
  dispersal: 'Les populations diffusent leurs savoirs et leurs traditions au fil des migrations.',
  foraging: 'Cueillette',
  toolmaking: 'Fabrication d’outils',
  watercraft: 'Navigation',
  play: 'Lire',
  pause: 'Pause',
  replay: 'Rejouer',
  speed: 'Vitesse',
  advance: 'Avancer',
  years: 'ans',
  step: 'Années par étape',
  region: 'Région',
  all: 'Planète entière',
  close: 'Fermer',
  tradition: 'Tradition',
  perYear: 'mm/an',
  time: 'Temps écoulé',
  back: 'Retour à l’émergence',
};

interface Props {
  terrain: PlanetTerrain;
  seed: number;
  visible: boolean;
  eastWestPeriodic: boolean;
  onStartHistory: () => void;
}

export function Prehistory({ terrain, seed, eastWestPeriodic, onStartHistory, visible }: Props) {
  const { language } = useLanguage();
  const l = language === 'fr' ? fr : en;
  const fmt = new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format;
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format;
  const cells = useMemo(() => habitats(terrain, eastWestPeriodic), [terrain, eastWestPeriodic]);
  const life = useMemo(() => emergence(cells, seed), [cells, seed]);
  const age = useMemo(() => stoneAge(cells, life), [cells, life]);
  const [stone, setStone] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(
    () =>
      life.origins.length > 0 &&
      typeof window !== 'undefined' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [speed, setSpeed] = useState(1);
  const [step, setStep] = useState(1);
  const [layer, setLayer] = useState<Layer>('density');
  const [showHabitats, setShowHabitats] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const limit = stone ? MILLENNIA : life.learning.length - 1;
  const done = time === limit,
    empty = life.origins.length === 0;
  const state = age(stone ? time : 0);
  const summary = useMemo(() => describe(state), [state]);
  const overlay = useMemo(
    () => (stone ? distribution(cells, state, layer) : undefined),
    [cells, state, stone, layer],
  );
  const learning = life.learning[stone ? life.learning.length - 1 : time];
  const focus = life.origins[life.learning.at(-1)!.indexOf(1)];
  const initialFocus = cells[focus];
  const markers: (PlanetMarker & { index: number })[] = [];
  if (stone || showHabitats)
    cells.forEach(({ x, y }, i) => {
      if (state[i * STRIDE] < 1) return;
      const origin = life.origins.indexOf(i);
      markers.push({
        x,
        y,
        index: i,
        color: colors[origin] ?? '#ffffff',
        label: l.region + ' ' + (i + 1),
        radius: selected === i ? 5 : origin < 0 ? 0 : stone ? 4 : 3 + 6 * learning[origin],
        ring: selected === i || !stone || time === 0,
      });
    });
  const show = selected === null ? null : cells[selected];

  function seek(t: number) {
    setPlaying(false);
    setSelected(null);
    setTime(t);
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
  const elapsed = stone ? fmt(time * 1000) + ' ' + l.elapsed : fmt(time) + ' ' + l.million;
  const globe = (
    <PlanetGlobe
      terrain={terrain}
      markers={markers}
      initialFocus={initialFocus}
      overlay={overlay}
      onPick={(i) => {
        setPlaying(false);
        setSelected(markers[i].index);
      }}
      hint={empty ? '' : stone ? l[`${layer}-hint`] + ' ' + l.inspect : showHabitats ? l.origin : undefined}
    >
      {!empty && (
        <div className="he-planet-switch">
          {stone
            ? layers.map((k) => (
                <button key={k} type="button" aria-pressed={layer === k} onClick={() => setLayer(k)}>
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
    </PlanetGlobe>
  );

  return (
    <div className="he-prehistory">
      <div className="he-prehistory-main">
        <aside>
          <div className="he-label">{stone ? l.stone : done && !empty ? l.paused : l.model}</div>
          <h2 aria-live={done ? 'polite' : 'off'}>
            {empty ? l.empty : stone ? elapsed : done ? l.emergence : l.intelligence}
          </h2>
          {empty ? (
            <>
              <p>{l.barren}</p>
              <button className="he-btn-primary" type="button" onClick={onStartHistory}>
                {l.start} →
              </button>
            </>
          ) : (
            <>
              {show && selected !== null ? (
                <div className="he-prehistory-local">
                  <button type="button" className="he-btn-secondary" onClick={() => setSelected(null)}>
                    {l.all} ×
                  </button>
                  <b>
                    {l.region} {selected + 1}
                  </b>
                  <p>
                    {fmt(show.temperature)} °C · {fmt(show.rain)} {l.perYear}
                  </p>
                  {stone && (
                    <>
                      <strong>
                        {fmt(state[selected * STRIDE])} {l.people.toLocaleLowerCase(language)}
                      </strong>
                      <div className="he-prehistory-mix">
                        {life.origins.map((_, i) => {
                          const share = state[selected * STRIDE + i + 1];
                          return share >= 0.005 ? (
                            <span key={i} style={{ color: colors[i] }}>
                              {l.tradition} {i + 1} · {percent(share)}
                            </span>
                          ) : null;
                        })}
                      </div>
                    </>
                  )}
                </div>
              ) : stone ? (
                <>
                  <p>{summary.shared ? l.mixed : l.dispersal}</p>
                  <dl>
                    {[
                      [l.people, summary.people],
                      [l.occupied, summary.occupied],
                      [l.shared, summary.shared],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="he-label">{label}</dt>
                        <dd>{fmt(Number(value))}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p>{done ? l.ready : l.evolution}</p>
              )}
              {stone ? (
                SKILLS.map((k, j) =>
                  meter(
                    l[k],
                    selected === null ? summary.skills[j] : state[selected * STRIDE + FIRST_SKILL + j],
                  ),
                )
              ) : (
                <>
                  {meter(
                    l.learning,
                    selected === null ? Math.max(...learning) : learning[life.origins.indexOf(selected)],
                  )}
                  <small>
                    {elapsed} · {l.groups} {life.origins.length}
                  </small>
                </>
              )}
              {stone ? (
                <details>
                  <summary>{l.model}</summary>
                  <p>{l.explanation}</p>
                </details>
              ) : null}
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
                          {fmt(n * 1000)} {l.years}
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
                    <button
                      type="button"
                      className="he-btn-secondary"
                      disabled={time === 0}
                      onClick={onStartHistory}
                    >
                      {l.start} →
                    </button>
                  </>
                ) : done ? (
                  <button
                    type="button"
                    className="he-btn-primary"
                    onClick={() => {
                      seek(0);
                      setStone(true);
                    }}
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
        <div className="he-prehistory-view">{globe}</div>
      </div>
      {!empty && (
        <div className="he-prehistory-controls">
          <button
            type="button"
            className="he-btn-secondary"
            onClick={() => {
              if (done) setTime(0);
              setSelected(null);
              setPlaying(!playing || done);
            }}
          >
            {done ? l.replay : playing ? l.pause : l.play}
          </button>
          <label>
            <input
              type="range"
              min={0}
              max={limit}
              step={1}
              value={time}
              aria-label={l.time}
              aria-valuetext={elapsed}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span>0</span>
            <span>{stone ? fmt(limit * 1000) + ' ' + l.years : fmt(limit) + ' ' + l.million}</span>
          </label>
          <select aria-label={l.speed} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.5, 1, 2, 4].map((v) => (
              <option key={v} value={v}>
                {v === 0.5 ? '½' : v}×
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
