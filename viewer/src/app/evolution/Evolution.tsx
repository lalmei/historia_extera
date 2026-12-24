import { useEffect, useRef, useState } from 'react';
import { RunActions, RunProgress } from '../components/RunProgress';
import { cancelRun, finishRun, readRun, POLL_MS, type Run, type RunParams } from '../generate';
import { useLanguage } from '../i18n/LanguageProvider';
import { evolutionText } from './labels';
import {
  bridgeFor,
  evolutionURL,
  planetBody,
  planetURL,
  startPlanetRun,
  type PlanetBridge,
} from './planet';
import { Prehistory } from './Prehistory.tsx';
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

/** Making a world, full screen: the planet, then its prehistory, then its recorded history,
 * which opens in Reading. One Orogen session stays mounted while the user switches between its
 * maps and prehistory. Hiding the iframe keeps its actual layers available for export. */
export function Evolution({ params, archive, terrain: saved, snapshot, onClose }: Props) {
  const { language } = useLanguage(),
    tr = evolutionText(language);
  const dialog = useRef<HTMLDialogElement>(null);
  const bridge = useRef<PlanetBridge | null>(null);
  const [terrain, setTerrain] = useState<PlanetTerrain | undefined>(saved);
  const [layers, setLayers] = useState(!archive);
  const [file, setFile] = useState<string>();
  const [run, setRun] = useState<Run>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(Boolean(archive));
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
      setLoaded(true);
      const surface = await session.ready;
      if (signal.aborted || bridge.current !== session) return;
      setTerrain(surface);
      setLayers(false);
    } catch (cause) {
      if (!signal.aborted) setError(reason(cause));
    }
  }

  async function simulate(snapshot: StoneInheritance) {
    if (!terrain || active || file) return;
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
      } else blob = await bridge.current!.save();
      if (signal.aborted) return;
      const body = planetBody(terrain, blob);
      const result = await startPlanetRun(params, body, signal, () => window.confirm(tr('replace')), snapshot);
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
      bridge.current = null;
      setAttempt((n) => n + 1);
    } else if (archive) onClose();
    else setRun(undefined);
  }

  const showFrame = !archive && (layers || !terrain);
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
          {tr('seed', { seed: params.seed })}
        </span>
        {terrain && !archive && !run && (
          <>
            <button aria-pressed={layers} onClick={() => setLayers(true)}>
              {tr('planet')}
            </button>
            <button aria-pressed={!layers} onClick={() => setLayers(false)}>
              {tr('prehistory')}
            </button>
          </>
        )}
        <button className="ml-auto" onClick={close}>
          {tr(error ? 'close' : 'cancel')}
        </button>
      </header>
      <div className="he-evolution-stage">
        {!archive && <iframe
          title="World Orogen Evolution"
          key={attempt}
          src={frameURL}
          aria-hidden={!showFrame}
          inert={!showFrame}
          style={{ visibility: showFrame ? 'visible' : 'hidden' }}
          onLoad={(e) => void connect(e.currentTarget)}
        />}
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
            <p>{error}</p>
            <button onClick={retry}>
              {tr(terrain && !active ? 'resume' : 'retry')}
            </button>
          </div>
        ) : (
          (!loaded || (!showFrame && (active || file))) && (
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
                  <progress aria-label="World Orogen" />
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
