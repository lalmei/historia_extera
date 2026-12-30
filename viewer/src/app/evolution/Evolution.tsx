import { useEffect, useMemo, useRef, useState } from 'react';
import { RunActions, RunProgress } from '../components/RunProgress';
import { cancelRun, finishRun, readRun, POLL_MS, type Run, type RunParams } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { errorMessage } from '../i18n/french.ts';
import { evolutionText } from './labels';
import {
  evolutionURL,
  planetBody,
  planetLayers,
  readBirth,
  planetFile,
  startPlanetRun,
  type PlanetBridge,
} from './planet';
import { PlanetFrame } from './PlanetFrame';
import { Prehistory } from './Prehistory.tsx';
import { systemSky } from './systemSky';
import { FormationStory } from '../components/Formation';
import { SharedGlobe } from '../components/globeSession';
import type { Era } from '../router';
import type { WorldBirth } from '../types';
import type { StoneInheritance } from './stoneInheritance';
import type { PlanetTerrain } from './terrain';
import './evolution.css';

type Props = {
  params: RunParams;
  onClose: () => void;
} & (
  | { archive?: never; terrain?: never; snapshot?: never }
  /** A new history on a planet that is already saved, from a population chosen in Reading. */
  | { archive: string; terrain: PlanetTerrain; snapshot: StoneInheritance }
);

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Longer than this and the CLI is being built, which the plates need not wait for. */
const BIRTH_HEAD_START_MS = 3000;

/** Making a world, full screen: the planet, then its prehistory, then its recorded history,
 * which opens in Reading. One planet session stays mounted while the user switches between its
 * maps and prehistory. Hiding the iframe keeps its actual layers available for export. */
export function Evolution(props: Props) {
  return <SharedGlobe><Making {...props} /></SharedGlobe>;
}

function Making({ params, archive, terrain: saved, snapshot, onClose }: Props) {
  const { language } = useLanguage(),
    tr = evolutionText(language);
  const dialog = useRef<HTMLDialogElement>(null);
  const bridge = useRef<PlanetBridge | null>(null);
  const [terrain, setTerrain] = useState<PlanetTerrain | undefined>(saved);
  const [view, setView] = useState<Exclude<Era, 'history'>>(archive ? 'prehistory' : 'planet');
  const [file, setFile] = useState<string>();
  const [run, setRun] = useState<Run>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(Boolean(archive));
  /** The universe and then the planet forming, told until its first plates are on screen. It opens before `birth` is known. */
  const [forming, setForming] = useState(!archive);
  const [birth, setBirth] = useState<WorldBirth>();
  const sky = useMemo(() => birth && systemSky(birth.galaxy, params.seed, birth.star, birth.home.semiMajorAxisAu), [birth, params.seed]);
  /** The plates take every core, so the story, which is quick alone, is asked for first. */
  const [clear, setClear] = useState(Boolean(archive));
  /** Whether the reader has picked an era, which nothing should then undo. */
  const chosen = useRef(false);
  const [drawn, setDrawn] = useState(false);
  const [watched, setWatched] = useState(false);
  /** Looking back at the birth holds the plates too, until they have been seen once. */
  const held = forming || (view === 'birth' && !watched);
  const lifetime = useRef(new AbortController());
  const pending = useRef<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const frameURL = evolutionURL(params.seed);
  const active = saving || run?.status === 'running';

  useEffect(() => {
    const modal = dialog.current!;
    const ctl = (lifetime.current = new AbortController());
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    if (snapshot) void simulate(snapshot);
    // Only a story. Without it the planet simply starts.
    if (!archive) readBirth(params.seed, ctl.signal).catch(() => undefined).then(world => {
      if (ctl.signal.aborted) return;
      if (world) setBirth(world);
      else setForming(false);
      setClear(true);
    });
    const waited = window.setTimeout(() => setClear(true), BIRTH_HEAD_START_MS);
    return () => {
      clearTimeout(waited);
      ctl.abort();
      if (pending.current) void cancelRun(pending.current).catch(() => {});
      modal.close();
      document.body.style.overflow = previous;
    };
  }, []);

  async function connect(session: PlanetBridge) {
    const { signal } = lifetime.current;
    bridge.current = session;
    setLoaded(true);
    session.hold(held);
    void session.drawn.then(() => {
      if (!signal.aborted && bridge.current === session) setDrawn(true);
    });
    try {
      const surface = await session.ready;
      if (signal.aborted || bridge.current !== session) return;
      setTerrain(surface);
      // The planet stays up until its plates have been watched, unless the reader goes on first.
      await session.played;
      if (signal.aborted || bridge.current !== session) return;
      setWatched(true);
      if (!chosen.current) setView('prehistory');
    } catch (cause) {
      if (!signal.aborted) setError(reason(cause));
    }
  }

  useEffect(() => { bridge.current?.hold(held); }, [held]);

  async function simulate(snapshot: StoneInheritance) {
    if (!terrain || active || file) return;
    const { signal } = lifetime.current;
    setSaving(true);
    setError('');
    setRun(undefined);
    try {
      let blob: Blob;
      if (archive) {
        blob = (await planetFile(archive, signal)).file;
      } else blob = await bridge.current!.save();
      if (signal.aborted) return;
      const body = planetBody(terrain, blob);
      const result = await startPlanetRun(params, body, signal, () => window.confirm(tr('replace')), snapshot,
        planetLayers(terrain));
      if (!result) return archive && onClose();
      if (signal.aborted) {
        await cancelRun(result.id);
        return;
      }
      pending.current = result.id;
      setRun(result);
    } catch (cause) {
      if (!signal.aborted) setError(reason(cause));
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!run) return;
    let live = true;
    if (run.status === 'running') {
      const timer = window.setTimeout(() => {
        readRun(run.id)
          .then((next) => {
            if (live) setRun(next);
          })
          .catch((err) => {
            if (live) setError(reason(err));
          });
      }, POLL_MS);
      return () => {
        live = false;
        clearTimeout(timer);
      };
    }
    pending.current = undefined;
    if (run.status === 'done' && run.world) setFile(run.world);
    else setError(run.error || run.log.at(-1) || tr('failed'));
  }, [run]);

  // The world just written may have replaced the one being read, so load it even at the same address.
  useEffect(() => {
    if (!file) return;
    window.history.pushState(null, '', import.meta.env.BASE_URL + '?world=' + encodeURIComponent(file));
    window.location.reload();
  }, [file]);

  function pick(era: typeof view) {
    chosen.current = true;
    setView(era);
  }
  function close() {
    if ((!archive || active) && !file && !error && !window.confirm(tr(active ? 'stop' : 'discard'))) return;
    onClose();
  }
  async function finish() {
    if (!run) return;
    try {
      setRun(await finishRun(run.id));
    } catch (cause) {
      setError(reason(cause));
    }
  }
  function retry() {
    setError('');
    if (run?.status === 'running') setRun({ ...run });
    else if (!terrain) {
      setLoaded(false);
      setDrawn(false);
      bridge.current = null;
      setAttempt((n) => n + 1);
    } else if (archive) onClose();
    else setRun(undefined);
  }

  const showFrame = !archive && (view !== 'prehistory' || !terrain);
  const story = forming && !error;
  const retold = view === 'birth' && !error;
  return (
    <dialog
      className="he-evolution"
      ref={dialog}
      aria-label={tr('making')}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <span className="he-label">
          {tr('seed', { seed: params.seed })}
        </span>
        {(terrain || (birth && !error)) && !archive && !saving && !run && !story && (
          <>
            {birth && <button aria-pressed={view === 'birth'} onClick={() => pick('birth')}>
              {tr('birth')}
            </button>}
            <button aria-pressed={view === 'planet'} onClick={() => pick('planet')}>
              {tr('planet')}
            </button>
            {terrain && <button aria-pressed={view === 'prehistory'} onClick={() => pick('prehistory')}>
              {tr('prehistory')}
            </button>}
          </>
        )}
        <button className="ml-auto" onClick={close}>
          {tr(error ? 'close' : 'cancel')}
        </button>
      </header>
      <div className="he-evolution-stage">
        {!archive && clear && <PlanetFrame
          key={attempt}
          title={tr('planet')}
          src={frameURL}
          seed={params.seed}
          sky={sky}
          show={showFrame}
          covered={story || retold}
          onOpen={session => void connect(session)}
          onFailure={cause => setError(reason(cause))}
        />}
        {(story || (retold && birth)) && (
          <FormationStory seed={params.seed} world={birth} ready={drawn} onDone={story ? () => setForming(false) : undefined} />
        )}
        {terrain && !archive && (
          <div
            className="he-evolution-content"
            hidden={showFrame}
            inert={Boolean(active || error || file)}
          >
            <Prehistory
              visible={!showFrame && !active && !error && !file}
              terrain={terrain}
              seed={params.seed}
              eastWestPeriodic={params.eastWestPeriodic}
              onStartHistory={simulate}
            />
          </div>
        )}
        {error ? (
          <div className="he-evolution-status" role="alert">
            <p>{errorMessage(language, error)}</p>
            <button onClick={retry}>
              {tr(terrain && !active ? 'resume' : 'retry')}
            </button>
          </div>
        ) : (
          ((!story && !loaded) || (!showFrame && (active || file))) && (
            <div className="he-evolution-status">
              {run && !saving && loaded ? (
                <div className="w-full max-w-6xl space-y-5">
                  <RunProgress run={run} opening={Boolean(file)} terrain={terrain} />
                  <RunActions run={run} onFinish={finish} onDiscard={close} />
                </div>
              ) : (
                <>
                  <p role="status">
                    {tr(!loaded ? 'start' : saving ? 'compress' : 'ready')}
                  </p>
                  <progress aria-label={tr('planet')} />
                </>
              )}
            </div>
          )
        )}
      </div>
      {terrain && !archive && !showFrame && <footer>{tr('handoff')}</footer>}
    </dialog>
  );
}
