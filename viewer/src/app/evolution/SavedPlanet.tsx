import { useEffect, useRef, useState } from 'react';
import type { RunParams } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { evolutionText } from './labels';
import { bridgeFor, evolutionURL, openPlanet, type PlanetBridge } from './planet';
import { Prehistory } from './Prehistory';
import type { StoneInheritance } from './stoneInheritance';
import type { PlanetTerrain } from './terrain';
import './evolution.css';

/** A finished world's planet, and the prehistory simulated on it. Both read the same open
 * Orogen file, so changing between them never loads it again. */
export function SavedPlanet({ archive, recipe, show, note, paused, onStartHistory }: {
  archive: string;
  recipe: RunParams;
  /** Nothing is shown, and nothing runs, when absent. */
  show?: 'planet' | 'prehistory';
  note: string;
  paused: boolean;
  onStartHistory: (snapshot: StoneInheritance, terrain: PlanetTerrain) => void;
}) {
  const { language } = useLanguage(), tr = evolutionText(language);
  const bridge = useRef<PlanetBridge | null>(null);
  const lifetime = useRef(new AbortController());
  const [terrain, setTerrain] = useState<PlanetTerrain>();
  const [visited, setVisited] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = (lifetime.current = new AbortController());
    return () => controller.abort();
  }, []);
  useEffect(() => { if (show === 'prehistory') setVisited(true); }, [show]);

  async function connect(frame: HTMLIFrameElement) {
    const { signal } = lifetime.current;
    try {
      const session = bridgeFor(frame);
      if (bridge.current === session) return;
      bridge.current = session;
      const surface = await openPlanet(session, archive, signal);
      if (!signal.aborted && bridge.current === session) setTerrain(surface);
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const planet = show === 'planet';
  return (
    <div className={show ? 'he-evolution-stage' : 'hidden'}>
      <iframe
        title="World Orogen"
        key={attempt}
        src={evolutionURL()}
        aria-hidden={!planet}
        inert={!planet}
        style={{ visibility: planet ? 'visible' : 'hidden' }}
        onLoad={event => void connect(event.currentTarget)}
      />
      {terrain && (visited || show === 'prehistory') && (
        <div className="he-evolution-content" hidden={show !== 'prehistory'}>
          <Prehistory
            visible={show === 'prehistory' && !paused}
            terrain={terrain}
            seed={recipe.seed}
            eastWestPeriodic={recipe.eastWestPeriodic}
            note={note}
            onStartHistory={snapshot => onStartHistory(snapshot, terrain)}
          />
        </div>
      )}
      {error ? (
        <div className="he-evolution-status" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => {
            setError('');
            bridge.current = null;
            setAttempt(n => n + 1);
          }}>
            {tr('retry')}
          </button>
        </div>
      ) : !terrain && (
        <div className="he-evolution-status">
          <p role="status">{tr('reading')}</p>
          <progress aria-label="World Orogen" />
        </div>
      )}
    </div>
  );
}
