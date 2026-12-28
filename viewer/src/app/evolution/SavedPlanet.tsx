import { useEffect, useRef, useState } from 'react';
import type { RunParams } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { evolutionText } from './labels';
import { CAN_GENERATE } from '../generate';
import { evolutionURL, openPlanet, type PlanetBridge } from './planet';
import { PlanetFrame } from './PlanetFrame';
import type { Homes } from './cradles';
import { Prehistory } from './Prehistory';
import type { SystemSky } from './systemSky';
import type { StoneInheritance } from './stoneInheritance';
import type { PlanetTerrain } from './terrain';
import './evolution.css';

/** A finished world's planet, and the prehistory simulated on it. Both read the same open
 * planet file, so changing between them never loads it again. */
export function SavedPlanet({ archive, recipe, sky, show, note, homes, share, paused, onStartHistory }: {
  archive: string;
  recipe: RunParams;
  sky?: SystemSky;
  /** Nothing is shown, and nothing runs, when absent. */
  show?: 'planet' | 'prehistory';
  note: string;
  /** Where the world's own record puts its first people. */
  homes?: Homes;
  share?: number;
  paused: boolean;
  onStartHistory: (snapshot: StoneInheritance, terrain: PlanetTerrain) => void;
}) {
  const { language } = useLanguage(), tr = evolutionText(language);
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

  async function connect(session: PlanetBridge) {
    const { signal } = lifetime.current;
    try {
      const surface = await openPlanet(session, archive, signal);
      if (!signal.aborted) setTerrain(surface);
    } catch (cause) {
      fail(cause);
    }
  }
  function fail(cause: unknown) {
    if (!lifetime.current.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
  }

  const planet = show === 'planet';
  return (
    <div className={show ? 'he-evolution-stage' : 'hidden'}>
      <PlanetFrame
        key={attempt}
        title={tr('planet')}
        src={evolutionURL()}
        seed={recipe.seed}
        sky={sky}
        show={planet}
        onOpen={session => void connect(session)}
        onFailure={fail}
      />
      {terrain && (visited || show === 'prehistory') && (
        <div className="he-evolution-content" hidden={show !== 'prehistory'}>
          <Prehistory
            visible={show === 'prehistory' && !paused}
            settled
            terrain={terrain}
            seed={recipe.seed}
            eastWestPeriodic={recipe.eastWestPeriodic}
            note={note}
            homes={homes}
            share={share}
            onStartHistory={CAN_GENERATE ? snapshot => onStartHistory(snapshot, terrain) : undefined}
          />
        </div>
      )}
      {error ? (
        <div className="he-evolution-status" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => {
            setError('');
            setAttempt(n => n + 1);
          }}>
            {tr('retry')}
          </button>
        </div>
      ) : !terrain && (
        <div className="he-evolution-status">
          <p role="status">{tr('reading')}</p>
          <progress aria-label={tr('planet')} />
        </div>
      )}
    </div>
  );
}
