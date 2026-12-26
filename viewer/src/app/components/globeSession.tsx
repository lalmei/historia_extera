import { createContext, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { mapPoint, type MapView, type Point } from '../mapView';

export interface GlobeView extends Point {
  distance: number;
}

/** What `public/orogen/historia-globe.js` gives every globe. */
export interface SteeredGlobe {
  canvas: HTMLCanvasElement;
  home: Point;
  view(): GlobeView;
  show(view: GlobeView): void;
  centre(x: number, y: number): void;
  zoom(factor: number): void;
  reset(): void;
}

interface GlobeSession {
  view: { current?: GlobeView };
  /** False for the flat map. */
  round: boolean;
  setRound: (round: boolean) => void;
}

const Session = createContext<GlobeSession | undefined>(undefined);

function useNewSession(): GlobeSession {
  const view = useRef<GlobeView | undefined>(undefined);
  const [round, setRound] = useState(true);
  return useMemo(() => ({ view, round, setRound }), [round]);
}

/** Globes inside are the same planet: turning one, or flattening it, does the same to the others. */
export function SharedGlobe({ children }: { children: ReactNode }) {
  return <Session.Provider value={useNewSession()}>{children}</Session.Provider>;
}

/** The planet's session, or one of its own for a globe that shares with nobody. */
export function useGlobeSession(): GlobeSession {
  const own = useNewSession();
  return useContext(Session) ?? own;
}

/** Leave the part of a flat map that was looked at for the next globe, unless it was the whole. */
export function useLeftView({ zoom, pan }: MapView, periodic: boolean) {
  const { view } = useGlobeSession();
  const leave = useEffectEvent(() => {
    if (zoom <= 1) return;
    const { x, y } = mapPoint({ zoom, pan }, { x: 0.5, y: 0.5 }, periodic);
    view.current = { x, y, distance: Math.min(3.9, 1 + 4.5 / zoom) };
  });
  useEffect(() => () => leave(), []);
}

/** Take up the view the last globe was left at, and leave this one's behind for the next. */
export function useSharedView(globe: SteeredGlobe | undefined, active: boolean) {
  const { view } = useGlobeSession();
  useEffect(() => {
    if (!globe || !active) return;
    if (view.current) globe.show(view.current);
    return () => { view.current = globe.view(); };
  }, [globe, active, view]);
}
