import { useEffect, useState } from 'react';
import { useGlobeSession, useSharedView, type SteeredGlobe } from '../components/globeSession';
import { ZoomControls } from '../components/MapViewport';
import { bridgeFor, type PlanetBridge } from './planet';
import { LifeTracker } from './LifeTracker';
import type { SystemSky } from './systemSky';

/** The Planet era: the layers and export page, with the same globe and buttons as the other eras. */
export function PlanetFrame({ title, src, seed, sky, show, covered = false, onOpen, onFailure }: {
  title: string;
  src: string;
  /** The world's, which its living things are invented from. */
  seed: number;
  /** Dark until it is known. */
  sky?: SystemSky;
  /** Kept open but out of sight otherwise, since its layers are needed for export. */
  show: boolean;
  /** Under something else for now, but drawing. */
  covered?: boolean;
  onOpen: (bridge: PlanetBridge) => void;
  onFailure: (cause: unknown) => void;
}) {
  const { round, setRound } = useGlobeSession();
  const [bridge, setBridge] = useState<PlanetBridge>();
  const globe: SteeredGlobe | undefined = bridge?.globe;

  useSharedView(globe, show);
  useEffect(() => { if (sky) bridge?.sky(sky); }, [bridge, sky]);
  // The page has its own globe and flat map switch, so take the choice in and hand it back.
  useEffect(() => {
    if (!bridge || !show) return;
    bridge.flat = !round;
    return () => setRound(!bridge.flat);
  }, [bridge, show]);

  return (
    <>
      <iframe
        title={title}
        src={src}
        aria-hidden={!show}
        inert={!show || covered}
        style={{ visibility: show ? 'visible' : 'hidden' }}
        onLoad={event => {
          try {
            const opened = bridgeFor(event.currentTarget);
            if (opened === bridge) return;
            setBridge(opened);
            onOpen(opened);
          } catch (cause) {
            onFailure(cause);
          }
        }}
      />
      {show && !covered && globe && (
        <div className="he-globe he-planet-zoom">
          <ZoomControls zoomBy={factor => globe.zoom(factor)} reset={() => globe.reset()} />
        </div>
      )}
      {bridge && <LifeTracker bridge={bridge} seed={seed} show={show && !covered} />}
    </>
  );
}
