import { useEffect, useRef, useState } from 'react';
import { RunActions, RunProgress } from '../components/RunProgress';
import { cancelRun, finishRun, readRun, POLL_MS, type Run, type RunParams } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { loadWorld, type World } from '../store';
import { AnnualHistory } from './AnnualHistory';
import { evolutionText } from './labels';
import {
  bridgeFor,
  evolutionURL,
  openPlanet,
  planetBody,
  planetURL,
  startPlanetRun,
  type PlanetBridge,
} from './planet';
import { Prehistory } from './Prehistory.tsx';
import type { StoneInheritance } from './stoneInheritance';
import type { PlanetTerrain } from './terrain';
import './evolution.css';

type Props = { onClose: () => void } & (
  { params: RunParams; archive?: never } | { archive: string; params?: never }
);

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One Orogen session stays mounted while the user switches between its maps
 * and Historia. Hiding the iframe keeps its actual layers available for export. */
export function Evolution({ params, archive, onClose }: Props) {
  const { language } = useLanguage(),
    tr = evolutionText(language);
  const dialog = useRef<HTMLDialogElement>(null);
  const bridge = useRef<PlanetBridge | null>(null);
  const [terrain, setTerrain] = useState<PlanetTerrain>();
  const [visited, setVisited] = useState(false);
  const [layers, setLayers] = useState(true);
  const [world, setWorld] = useState<World>();
  const [file, setFile] = useState<string>();
  const [run, setRun] = useState<Run>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const lifetime = useRef(new AbortController());
  const pending = useRef<string | undefined>(undefined);
  const [reload, setReload] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const frameURL = evolutionURL(params?.seed);
  const active = saving || run?.status === 'running';

  useEffect(() => {
    const modal = dialog.current!;
    const ctl = (lifetime.current = new AbortController());
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    return () => {
      ctl.abort();
      if (pending.current) void cancelRun(pending.current).catch(() => {});
      modal.close();
      document.body.style.overflow = previous;
    };
  }, []);

  async function connect(frame: HTMLIFrameElement) {
    const { signal } = lifetime.current;
    try {
      const session = bridgeFor(frame);
      if (bridge.current === session) return;
      bridge.current = session;
      setLoaded(!archive);
      const surface = archive ? await openPlanet(session, archive, signal) : await session.ready;
      if (signal.aborted || bridge.current !== session) return;
      setTerrain(surface);
      setLoaded(true);
      if (params) setLayers(false);
    } catch (cause) {
      if (!signal.aborted) setError(reason(cause));
    }
  }

  async function simulate(snapshot: StoneInheritance) {
    if (!recipe || !terrain || !bridge.current || active || file) return;
    const { signal } = lifetime.current;
    setSaving(true);
    setError('');
    setRun(undefined);
    try {
      let blob: Blob;
      if (archive) {
        const response = await fetch(planetURL(archive), { signal });
        if (!response.ok) throw new Error('World Orogen · HTTP ' + response.status);
        blob = await response.blob();
      } else blob = await bridge.current.save();
      if (signal.aborted) return;
      const body = planetBody(terrain, blob);
      const result = await startPlanetRun(recipe, body, signal, () => window.confirm(tr('replace')), snapshot);
      if (!result) return;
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

  useEffect(() => {
    if (!file) return;
    let live = true;
    loadWorld('/' + file)
      .then((data) => {
        if (live) setWorld(data);
      })
      .catch((err) => {
        if (live) setError(reason(err));
      });
    return () => {
      live = false;
    };
  }, [file, reload]);

  function close() {
    if ((params || active) && !file && !error && !window.confirm(tr(active ? 'stop' : 'discard'))) return;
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
    if (file) setReload((n) => n + 1);
    else if (run?.status === 'running') setRun({ ...run });
    else if (!terrain) {
      setLoaded(false);
      bridge.current = null;
      setAttempt((n) => n + 1);
    } else setRun(undefined);
  }

  // Saved planets carry the original seed and map seam in the paired filename.
  // Replay prehistory without mutating or replacing the saved chronicle.
  const saved = archive?.match(/^world-s(\d+)-y(\d+)-c(\d+)-z(\d+)(-ewp)?(?:-p\d+)?-orogen\.json\.gz$/);
  const recipe =
    params ?? (saved && {
      seed: Number(saved[1]), years: Number(saved[2]), civs: Number(saved[3]),
      size: Number(saved[4]), eastWestPeriodic: Boolean(saved[5]),
    });
  const showFrame = layers || !terrain;
  const showHistory = Boolean(world || file);
  return (
    <dialog
      className="he-evolution"
      ref={dialog}
      aria-label="World Orogen · Historia Extera"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <span className="he-label">
          {params ? tr('seed', { seed: params.seed }) : 'World Orogen'}
        </span>
        {terrain && recipe && (
          <>
            <button aria-pressed={layers} onClick={() => setLayers(true)}>
              {tr('layers')}
            </button>
            <button
              aria-pressed={!layers}
              onClick={() => {
                setVisited(true);
                setLayers(false);
              }}
            >
              {tr(showHistory ? 'annual' : 'people')}
            </button>
            {archive && !showHistory && !active && (
              <button onClick={() => {
                setFile('worlds/' + archive);
                setLayers(false);
              }}>
                {tr('annual')}
              </button>
            )}
          </>
        )}
        {archive && (
          <a href={planetURL(archive)} download>
            {tr('file')}
          </a>
        )}
        {file && (
          <a
            className="he-btn-primary"
            href={import.meta.env.BASE_URL + '?world=' + encodeURIComponent(file)}
          >
            {tr('read')} →
          </a>
        )}
        <button className="ml-auto" onClick={close}>
          {tr(archive || file || error ? 'close' : 'cancel')}
        </button>
      </header>
      <div className="he-evolution-stage">
        <iframe
          title="World Orogen Evolution"
          key={attempt}
          src={frameURL}
          aria-hidden={!showFrame}
          inert={!showFrame}
          style={{ visibility: showFrame ? 'visible' : 'hidden' }}
          onLoad={(e) => void connect(e.currentTarget)}
        />
        {terrain && recipe && !showHistory && (!archive || !showFrame || visited) && (
          <div
            className="he-evolution-content"
            hidden={showFrame}
            inert={Boolean(active || error || file)}
          >
            <Prehistory
              visible={!showFrame && !active && !error && !file}
              terrain={terrain}
              seed={recipe.seed}
              eastWestPeriodic={recipe.eastWestPeriodic}
              onStartHistory={simulate}
            />
          </div>
        )}
        {terrain && world && (
          <div className="he-evolution-content" hidden={showFrame}>
            <AnnualHistory terrain={terrain} world={world} visible={!showFrame} />
          </div>
        )}
        {error ? (
          <div className="he-evolution-status" role="alert">
            <p>{error}</p>
            <button onClick={retry}>
              {tr(terrain && !showHistory && !active ? 'resume' : 'retry')}
            </button>
          </div>
        ) : (
          (!loaded || (!showFrame && (active || (file && !world)))) && (
            <div className="he-evolution-status">
              {run && !saving && loaded ? (
                <div className="w-full max-w-6xl space-y-5">
                  <RunProgress run={run} opening={Boolean(file)} terrain={terrain} />
                  <RunActions run={run} onFinish={finish} onDiscard={close} />
                </div>
              ) : (
                <>
                  <p role="status">
                    {tr(!loaded ? (archive ? 'reading' : 'start') : saving ? 'compress' : 'ready')}
                  </p>
                  <progress aria-label="World Orogen" />
                </>
              )}
            </div>
          )
        )}
      </div>
      {terrain && recipe && !showFrame && !showHistory && <footer>{tr('handoff')}</footer>}
    </dialog>
  );
}
