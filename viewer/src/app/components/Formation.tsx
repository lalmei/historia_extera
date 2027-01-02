import { useEffect, useMemo, useRef, useState } from 'react';
import { COSMIC_STAGES, COSMOS_PACE, FIRST_MINUTES, type CosmicStageKind } from '../cosmicStages';
import { tellCosmos } from '../cosmos';
import { beforePlates, tellFormation } from '../formation';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { FormationStageKind, WorldBirth } from '../types';
import { Panel } from './common';
import { CosmosCanvas } from './CosmosCanvas';
import { DustCanvas } from './DustCanvas';
import { dustSystem, STAGE_SECONDS } from './dustScene';
import './formation.css';

type Told = Pick<WorldBirth, 'name' | 'parentName' | 'formation'>;

/** Long enough to read a stage. The opening explains more, so its stages last longer. */
const stageMs = (at: number) => STAGE_SECONDS * 1000 / (at < COSMIC_STAGES.length ? COSMOS_PACE : 1);

/** The world's formation as a list, for reading. */
export function FormationSection(world: Told) {
  const { language } = useLanguage();
  const stages = tellFormation(world, language);
  return (
    <Panel title={translateIn(language, 'formation', 'title', { name: world.name })}>
      <ol className="he-formation-list">
        {stages.map((stage) => (
          <li key={stage.kind}>
            <FormationPicture kind={stage.kind} />
            <div>
              <div className="he-label">
                {stage.when}
                {stage.lasting && ` · ${stage.lasting}`}
              </div>
              <h3>{stage.title}</h3>
              <p>{stage.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-[var(--ink-faint)]">{translateIn(language, 'formation', 'about')}</p>
    </Panel>
  );
}

/** How many stages a formation usually has, for the bar until its own are known. */
const USUAL_STAGES = 12;
/** The world's own stages come after these. */
const BEFORE = COSMIC_STAGES.length;

/** From the Big Bang to the world, a stage at a time, over a planet whose plates are still being laid out, or told again. */
export function FormationStory({ seed, world: whole, ready = false, onDone }: {
  seed: number;
  /** Unknown while the engine is being asked. The story starts without it and waits at the first stars. */
  world?: WorldBirth;
  /** Whether there are plates to show yet. */
  ready?: boolean;
  /** Goes on to the plates. When absent the story stays at its end. */
  onDone?: () => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'formation', key);
  const world = useMemo(() => whole && beforePlates(whole), [whole]);
  const stages = useMemo(
    () => [...tellCosmos(world, language), ...(world ? tellFormation(world, language) : [])],
    [world, language],
  );
  const [at, setAt] = useState(0);
  const [told, setTold] = useState(false);
  const stage = stages[at], last = at === stages.length - 1;
  const slot = useRef<HTMLDivElement>(null);
  /** Whether the scenes can be drawn. If not, each stage has a picture. */
  const [drawn, setDrawn] = useState(true);
  const system = useMemo(() => world && dustSystem(world), [world]);
  const minute = FIRST_MINUTES.indexOf(stage.kind as CosmicStageKind);

  /** A stage keeps its time when the world becomes known in the middle of it. */
  const turned = useRef(0);
  useEffect(() => { turned.current = performance.now(); }, [at]);
  useEffect(() => {
    if (last && !world) return;
    const timer = window.setTimeout(() => {
      if (last) setTold(true);
      else setAt(at + 1);
    }, Math.max(0, stageMs(at) - (performance.now() - turned.current)));
    return () => clearTimeout(timer);
  }, [at, last, world]);
  useEffect(() => { if (told && ready) onDone?.(); }, [told, ready]);

  function turn(to: number) {
    // Someone looking back is not taken to the plates before the end comes round again.
    setTold(false);
    setAt(to);
  }

  return (
    <div className="he-evolution-status he-formation-story">
      {drawn && (
        <div className="he-formation-dust">
          {/* It loads behind the last of the universe and shows the same star, so the change is not seen. */}
          {system && at >= BEFORE - 1 && (
            <div hidden={at < BEFORE} className="he-scene">
              <DustCanvas seed={seed} system={system} stage={at - BEFORE} slot={slot} onFail={() => setDrawn(false)} />
            </div>
          )}
          {at <= BEFORE && (
            <div className="he-scene" data-leaving={at === BEFORE || undefined}>
              <CosmosCanvas cosmic={world} stage={Math.min(at, BEFORE - 1)} slot={slot} onFail={() => setDrawn(false)} />
            </div>
          )}
        </div>
      )}
      <div ref={slot} className="he-formation-slot">
        {!drawn && <FormationPicture key={stage.kind} kind={stage.kind} />}
      </div>
      <div className="he-formation-words" aria-live="polite">
        {minute >= 0 && <Minutes at={minute} label={tr('minutes')} />}
        <div className="he-label">{stage.when}</div>
        <h2>{stage.title}</h2>
        <p>{stage.text}</p>
        {'clue' in stage && <p className="he-formation-clue">{stage.clue}</p>}
      </div>
      <progress
        max={world ? stages.length : BEFORE + USUAL_STAGES}
        value={at + 1}
        aria-label={world ? translateIn(language, 'formation', 'title', { name: world.name }) : tr('opening')}
      />
      <div className="he-formation-steps">
        <button type="button" disabled={at === 0} onClick={() => turn(at - 1)}>{tr('previous')}</button>
        {!last || !world
          ? <button type="button" disabled={last} onClick={() => turn(at + 1)}>{tr('next')}</button>
          : <button type="button" onClick={() => turn(0)}>{tr('again')}</button>}
        {onDone && <button type="button" disabled={!ready} onClick={onDone}>{tr('skip')}</button>}
      </div>
      {onDone && <p className="he-formation-note">{tr(ready ? 'behind' : 'waiting')}</p>}
    </div>
  );
}

/** A spinner for each step of the first three minutes: done, under way, or to come. */
function Minutes({ at, label }: { at: number; label: string }) {
  return (
    <div className="he-minutes">
      <span>{label}</span>
      {FIRST_MINUTES.map((kind, i) => (
        <svg key={kind} viewBox="0 0 24 24" aria-hidden="true" data-step={i < at ? 'done' : i === at ? 'now' : 'next'}>
          <circle cx="12" cy="12" r="9" />
          {i < at && <path d="M8 12.4l2.8 2.8 5.2-6" />}
          {i === at && <path d="M12 3a9 9 0 0 1 9 9" />}
        </svg>
      ))}
    </div>
  );
}

/** Light side, dark side, and what is on or around the body. */
const LOOKS: Record<CosmicStageKind | FormationStageKind, { body: [string, string]; r?: number; ring?: boolean; land?: number; rocks?: boolean; moon?: boolean; veil?: boolean }> = {
  BigBang: { body: ['#ffffff', '#9db8ff'], r: 9 },
  Inflation: { body: ['#ffffff', '#ffe9b8'], r: 28 },
  Quarks: { body: ['#fff3cf', '#f0a04a'], r: 28, rocks: true },
  Nucleons: { body: ['#ffe2a0', '#d9803a'], r: 28, rocks: true },
  Neutrinos: { body: ['#ffd08a', '#c4662c'], r: 28, veil: true },
  Nuclei: { body: ['#ffb870', '#a84a20'], r: 28, rocks: true },
  FirstLight: { body: ['#e8703a', '#5a1d12'], r: 28, veil: true },
  FirstStars: { body: ['#e6f0ff', '#5a78b8'], r: 5, rocks: true },
  GalaxyForms: { body: ['#ffe2b0', '#8a6a80'], r: 10, rocks: true },
  GalaxyEvolves: { body: ['#ffe2b0', '#b08050'], r: 8, ring: true },
  Homeward: { body: ['#fff3cf', '#f0b45a'], r: 6, veil: true },
  Disk: { body: ['#fff3cf', '#f0b45a'], r: 7, ring: true },
  Planetesimals: { body: ['#fff3cf', '#f0b45a'], r: 7, ring: true, rocks: true },
  Embryos: { body: ['#b59a86', '#4d3f39'], r: 13, rocks: true },
  HostGiant: { body: ['#e9cfa4', '#7c5a3c'], r: 25 },
  MoonCloud: { body: ['#e9cfa4', '#7c5a3c'], r: 17, ring: true, moon: true },
  GiantImpact: { body: ['#fff0b8', '#d2401a'], r: 24, rocks: true },
  HomeMoons: { body: ['#ffb45e', '#8c2412'], r: 21, ring: true, moon: true },
  MagmaOcean: { body: ['#ff9340', '#5e1710'], r: 24 },
  FirstRain: { body: ['#c9d3da', '#46535e'], r: 24, veil: true },
  Bombardment: { body: ['#5f8099', '#1b2c3a'], r: 24, rocks: true },
  Continents: { body: ['#5b9bc4', '#153a5a'], r: 24, land: 1 },
  Life: { body: ['#5cabb0', '#164650'], r: 24, land: 1 },
  Oxygen: { body: ['#7ab8e6', '#1b4a78'], r: 24, land: 2, veil: true },
  Supercontinent: { body: ['#6aaee0', '#174470'], r: 24, land: 3 },
  ComplexLife: { body: ['#6aaee0', '#174470'], r: 24, land: 2 },
};
const LAND = ['', 'M24 30q5-4 8 0t-3 6q-6 1-5-6z', 'M22 27q6-5 11 0t-3 8q-9 2-8-8zM38 40q5-2 6 2t-5 4z', 'M20 24q9-8 19-3 8 6 4 15-5 10-14 9-11-3-12-12 0-6 3-9z'];
const ROCKS = [[10, 17, 1.7], [51, 13, 2.3], [56, 41, 1.5], [14, 49, 2.5], [38, 57, 1.4], [30, 6, 1.2]];

function FormationPicture({ kind }: { kind: CosmicStageKind | FormationStageKind }) {
  const { body, r = 24, ring, land, rocks, moon, veil } = LOOKS[kind];
  const id = `he-formation-${kind}`;
  const half = (sweep: 0 | 1) => <path d={`M4 32A28 9 0 0 ${sweep} 60 32`} />;
  return (
    <svg className="he-formation-picture" viewBox="0 0 64 64" aria-hidden="true">
      <radialGradient id={id} cx="35%" cy="30%" r="75%">
        <stop offset="0" stopColor={body[0]} />
        <stop offset="1" stopColor={body[1]} />
      </radialGradient>
      <g transform="rotate(-14 32 32)">
        {ring && <g className="he-formation-ring">{half(1)}</g>}
        <circle cx="32" cy="32" r={r} fill={`url(#${id})`} />
        {ring && <g className="he-formation-ring">{half(0)}</g>}
      </g>
      {land && <path d={LAND[land]} fill="#a08a5c" />}
      {veil && <path className="he-formation-veil" d="M13 25q10-5 19 0t18-1M10 35q12 5 22 0t21 1M17 45q8-4 15 0t13-1" />}
      <g className="he-formation-orbit">
        {rocks && ROCKS.map(([x, y, size]) => <circle key={x} cx={x} cy={y} r={size} fill="#a3917f" />)}
        {moon && <circle cx="57" cy="22" r="3.4" fill="#cfc8bd" />}
      </g>
    </svg>
  );
}
