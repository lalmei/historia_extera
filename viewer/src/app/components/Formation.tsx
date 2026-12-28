import { useEffect, useMemo, useRef, useState } from 'react';
import { beforePlates, tellFormation } from '../formation';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { FormationStageKind, WorldBirth } from '../types';
import { Panel } from './common';
import { DustCanvas } from './DustCanvas';
import { dustSystem, STAGE_SECONDS } from './dustScene';
import './formation.css';

type Told = Pick<WorldBirth, 'name' | 'parentName' | 'formation'>;

/** Long enough to read a stage twice. */
const STAGE_MS = STAGE_SECONDS * 1000;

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

/** The same account a stage at a time, over a planet whose plates are still being laid out, or told again. */
export function FormationStory({ seed, world: whole, ready = false, onDone }: {
  seed: number;
  world: WorldBirth;
  /** Whether there are plates to show yet. */
  ready?: boolean;
  /** Goes on to the plates. When absent the story stays at its end. */
  onDone?: () => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'formation', key);
  const world = useMemo(() => beforePlates(whole), [whole]);
  const stages = useMemo(() => tellFormation(world, language), [world, language]);
  const [at, setAt] = useState(0);
  const [told, setTold] = useState(false);
  const stage = stages[at];
  const slot = useRef<HTMLDivElement>(null);
  /** Whether the scene can be drawn. If not, each stage has a picture. */
  const [drawn, setDrawn] = useState(true);
  const system = useMemo(
    () => dustSystem(world),
    [world],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (at < stages.length - 1) setAt(at + 1);
      else setTold(true);
    }, STAGE_MS);
    return () => clearTimeout(timer);
  }, [at, stages.length]);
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
          <DustCanvas seed={seed} system={system} stage={at} slot={slot} onFail={() => setDrawn(false)} />
        </div>
      )}
      <div ref={slot} className="he-formation-slot">
        {!drawn && <FormationPicture key={stage.kind} kind={stage.kind} />}
      </div>
      <div className="he-formation-words" aria-live="polite">
        <div className="he-label">{stage.when}</div>
        <h2>{stage.title}</h2>
        <p>{stage.text}</p>
      </div>
      <progress max={stages.length} value={at + 1} aria-label={translateIn(language, 'formation', 'title', { name: world.name })} />
      <div className="he-formation-steps">
        <button type="button" disabled={at === 0} onClick={() => turn(at - 1)}>{tr('previous')}</button>
        {at < stages.length - 1
          ? <button type="button" onClick={() => turn(at + 1)}>{tr('next')}</button>
          : <button type="button" onClick={() => turn(0)}>{tr('again')}</button>}
        {onDone && <button type="button" disabled={!ready} onClick={onDone}>{tr('skip')}</button>}
      </div>
      {onDone && <p className="he-formation-note">{tr(ready ? 'behind' : 'waiting')}</p>}
    </div>
  );
}

/** Light side, dark side, and what is on or around the body. */
const LOOKS: Record<FormationStageKind, { body: [string, string]; r?: number; ring?: boolean; land?: number; rocks?: boolean; moon?: boolean; veil?: boolean }> = {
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

function FormationPicture({ kind }: { kind: FormationStageKind }) {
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
