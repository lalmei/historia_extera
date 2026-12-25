import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useGlobeSession } from '../components/globeSession';
import { GlobeViewport } from '../components/GlobeViewport';
import { MapStage } from '../components/MapStage';
import { usePlanetSurface } from '../components/useMapSurface';
import { MapLayer, MapViewport, type OverlayScale } from '../components/MapViewport';
import { markerDistanceSquared, type Point } from '../mapView';
import { pathRuns, type Surface } from '../planetMap';
import type { PlanetTerrain } from './terrain.ts';
import './planet-globe.css';

/** Equirectangular fractions, measured from the northwest corner. */
export interface PlanetMarker extends Point {
  color: string;
  /** In pixels. */
  radius?: number;
  ring?: boolean;
  label?: string;
}

export type PlanetPath = {
  points: [number, number][];
  color: string;
  dashed?: boolean;
};

interface GlobeProps {
  paths?: PlanetPath[];
  terrain: PlanetTerrain;
  markers: PlanetMarker[];
  onPick?: (index: number) => void;
  initialFocus?: Point;
  focus?: Point;
  overlay?: ImageData;
  /** Shown in place of the planet's usual colors. */
  surface?: Surface;
  /** Playback, in the corner where the history has its years. */
  timeControls?: ReactNode;
  /** False while another era is shown in its place. */
  active?: boolean;
}

const PICK_PIXELS = 18;
const percent = ({ x, y }: Point) => ({ x: x * 100, y: y * 100 });
const nobody = () => {};

/** A planet with places marked on it, on the globe or flat map every era uses. */
export function PlanetGlobe({
  terrain, markers, onPick, initialFocus, focus, overlay, surface, paths, timeControls, active = true,
}: GlobeProps) {
  const { round, setRound } = useGlobeSession();
  const usual = usePlanetSurface(terrain, overlay);
  const base = surface ?? usual;
  const [home] = useState(() => percent(initialFocus ?? markers[0] ?? { x: 0.5, y: 0.5 }));
  const target = useMemo(() => focus && percent(focus), [focus]);
  const flatten = useCallback(() => setRound(false), [setRound]);

  const ground = useCallback((lines: number) => paths?.map((path, i) => (
    <path
      key={i}
      d={pathRuns(path.points)}
      fill="none"
      stroke={path.color}
      strokeWidth={lines * 0.55}
      strokeLinejoin="round"
      strokeDasharray={path.dashed ? `${lines * 1.8} ${lines * 0.9}` : undefined}
    />
  )), [paths]);

  // `hit` is seven and a half pixels in the overlay's own units, on either map.
  const pixel = (scale: OverlayScale) => scale.hit / 7.5;
  const place = (marker: Point, scale: OverlayScale) =>
    scale.projection ? scale.projection.project(percent(marker)) : percent(marker);

  function pick(point: Point, scale: OverlayScale) {
    if (!onPick) return;
    let best = (PICK_PIXELS * pixel(scale)) ** 2, index = -1;
    markers.forEach((marker, i) => {
      const at = place(marker, scale);
      const distance = at ? markerDistanceSquared(at, point, !scale.projection) : Infinity;
      if (distance < best) [best, index] = [distance, i];
    });
    if (index >= 0) onPick(index);
  }

  const marks = (scale: OverlayScale) => (
    <MapLayer periodic={!scale.projection}>
      {markers.map((marker, i) => {
        const at = marker.radius === 0 ? null : place(marker, scale);
        if (!at) return null;
        const px = pixel(scale), radius = (marker.radius ?? 4) * px;
        return (
          <g key={i}>
            <circle cx={at.x} cy={at.y} r={radius} fill={marker.color} stroke="#111827" strokeWidth={1.3 * px} />
            {marker.ring && (
              <circle cx={at.x} cy={at.y} r={radius + 4 * px} fill="none" stroke={marker.color} strokeWidth={1.3 * px} />
            )}
          </g>
        );
      })}
    </MapLayer>
  );

  const Viewport = round ? GlobeViewport : MapViewport;
  return (
    <MapStage round={round}>
      <Viewport
        base={base}
        ground={ground}
        target={target}
        initialFocus={home}
        active={active}
        onFailure={flatten}
        periodic
        onHover={nobody}
        onSelect={pick}
        yearControls={timeControls}
      >
        {marks}
      </Viewport>
    </MapStage>
  );
}
