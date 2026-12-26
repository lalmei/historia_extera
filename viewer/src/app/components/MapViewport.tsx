import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import {
  initialView, mapPoint, mapScale, type MapScale, panView, wheelZoomFactor, zoomToward,
  ZOOM_MAX, ZOOM_MIN, type Point,
} from '../mapView';
import {
  contains, labelFill, labelFont, layoutNames, textMeasure, type Box, type Label, type MapNames,
} from '../mapLabels';
import type { Projection, Surface } from '../planetMap';
import {
  layoutRealmNames, realmNamesOpacity, realmWeight, type RealmLabel, type RealmName,
} from '../realmLabels';
import { flatPlaces, paintGround } from '../flatGround';
import type { TownView } from './TownsOnMap';
import { useLeftView } from './globeSession';
import { IconMinus, IconPlus, IconRefresh } from './icons';

const ZOOM_STEP = 1.35;
const centre = { x: 0.5, y: 0.5 };

function position(event: { clientX: number; clientY: number }, surface: HTMLElement): Point {
  const box = surface.getBoundingClientRect();
  return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
}

export type OverlayScale = MapScale & { projection?: Projection };

export interface ViewportProps {
  base: Surface;
  target?: Point;
  ground: (lines: number) => ReactNode;
  periodic: boolean;
  names?: MapNames;
  realmNames?: RealmName[];
  onHover: (point: Point | null, scale: OverlayScale) => void;
  onSelect: (point: Point, scale: OverlayScale) => void;
  onSelectRealm?: (id: string) => void;
  yearControls?: ReactNode;
  /** Drawn under the marks, again for every move of the map. */
  towns?: (view: TownView) => ReactNode;
  children: (scale: OverlayScale) => ReactNode;
}

/** Keep the map layers stable while a drag moves the terrain and overlay together. */
export function MapViewport({
  base, target: destination, ground, periodic, names, realmNames, onHover, onSelect, onSelectRealm,
  yearControls, towns, children,
}: ViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const yearRef = useRef<HTMLDivElement>(null);
  const [{ side, controls }, setBounds] = useState<{ side: number; controls: Box[] }>({ side: 0, controls: [] });
  useEffect(() => {
    const surface = surfaceRef.current;
    const zoom = zoomRef.current;
    const year = yearRef.current;
    if (!surface || !zoom || !year) return;

    const observer = new ResizeObserver(() => setBounds({
      side: surface.clientWidth,
      controls: [zoom, year].map((element) => ({
        x: element.offsetLeft, y: element.offsetTop,
        width: element.offsetWidth, height: element.offsetHeight,
      })),
    }));
    for (const element of [surface, zoom, year]) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [view, setView] = useState(initialView);
  const { zoom, pan } = view;
  useLeftView(view, periodic);
  useEffect(() => {
    if (!destination) return;
    setView(current => panView({
      x: 0.5 - destination.x / 100 * current.zoom,
      y: 0.5 - destination.y / 100 * current.zoom,
    }, current.zoom, periodic));
  }, [destination, periodic]);
  const scale = useMemo(() => mapScale(zoom, side), [zoom, side]);
  const overlay = useMemo(() => children(scale), [children, scale]);
  const townView: TownView = {
    lay: (point, width) => {
      const margin = width / 2;
      // Every town once, in the copy of the world that is on the screen.
      const left = -pan.x * 100 / zoom;
      const x = periodic ? point.x - 100 * Math.round((point.x - left - 50 / zoom) / 100) : point.x;
      const top = -pan.y * 100 / zoom;
      const isIn = (at: number, from: number) => at > from - margin && at < from + 100 / zoom + margin;
      return isIn(x, left) && isIn(point.y, top) ? { matrix: [1, 0, 0, 1, x, point.y], pixels: zoom * side / 100 } : null;
    },
  };
  const measure = useMemo(textMeasure, []);
  const realmLabels = useMemo(
    () => realmNames && measure ? layoutRealmNames(realmNames, view, side, periodic, controls, measure) : [],
    [realmNames, view, side, periodic, controls, measure],
  );
  const labels = useMemo(
    () => names && measure
      ? layoutNames(names, view, side, periodic, scale.symbols, controls, measure, undefined, realmLabels)
      : [],
    [names, view, side, periodic, scale, controls, measure, realmLabels],
  );

  // A label is another way to select its dot. The surface still owns the drag gesture.
  const target = (event: { clientX: number; clientY: number; currentTarget: HTMLDivElement }) => {
    const point = position(event, event.currentTarget);
    const pixel = { x: point.x * side, y: point.y * side };
    return {
      realm: realmLabels.find((box) => contains(box, pixel))?.realm,
      point: labels.find((box) => contains(box, pixel))?.town ?? mapPoint(view, point, periodic),
    };
  };

  const canDrag = periodic || zoom > ZOOM_MIN;
  const pannedRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    start: Point;
    pan: Point;
  } | null>(null);

  // Only what the viewport shows is drawn, at the screen's own resolution.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const paint = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (canvas && side) paintGround(canvas, base, view, periodic);
  });
  useLayoutEffect(() => { paint(); }, [base, periodic, view, side, dpr]);
  useEffect(() => {
    const { fine } = base;
    if (!fine) return;
    let frame = 0;
    fine.tiles.onTile = () => { frame ||= requestAnimationFrame(() => { frame = 0; paint(); }); };
    return () => { cancelAnimationFrame(frame); fine.rest(); };
  }, [base]);
  useEffect(() => {
    if (!base.fine || !side) return;
    base.fine.want(flatPlaces(view, periodic), side * dpr);
    paint();
  }, [base, periodic, view, side, dpr]);

  // A point can fall outside a town's hit radius even while zooming about that point.
  const clearHover = useEffectEvent(() => onHover(null, scale));
  useEffect(() => { clearHover(); }, [zoom]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const onWheel = (event: WheelEvent) => {
      const factor = wheelZoomFactor(event.deltaMode, event.deltaY);
      if (factor === 1) return;
      event.preventDefault();
      const origin = position(event, surface);
      setView((current) => zoomToward(current, factor, origin, periodic));
    };
    surface.addEventListener('wheel', onWheel, { passive: false });
    return () => surface.removeEventListener('wheel', onWheel);
  }, [periodic]);

  const zoomBy = (factor: number) =>
    setView((current) => zoomToward(current, factor, centre, periodic));
  const reset = () => {
    onHover(null, scale);
    setView(initialView);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.focus({ preventScroll: true });
    pannedRef.current = false;
    if (!canDrag) return;
    dragRef.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      pan,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    const drag = dragRef.current;
    if (!drag) {
      // The card names what a click opens, and a realm name opens nothing: it sets the focus.
      const { realm, point } = target(event);
      onHover(realm ? null : point, scale);
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.start.x;
    const dy = event.clientY - drag.start.y;
    if (!pannedRef.current && dx * dx + dy * dy < 16) return;
    if (!pannedRef.current) onHover(null, scale);
    pannedRef.current = true;
    const size = event.currentTarget.clientWidth;
    setView(panView({ x: drag.pan.x + dx / size, y: drag.pan.y + dy / size }, zoom, periodic));
  };

  return (
    <div
      className="absolute inset-0"
      onKeyDown={(event) => {
        if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP);
        else if (event.key === '-' || event.key === '_') zoomBy(1 / ZOOM_STEP);
        else if (event.key === '0' || event.key === 'Escape') reset();
        else return;
        event.preventDefault();
      }}
    >
      <div
        ref={surfaceRef}
        tabIndex={0}
        className={`absolute inset-0 outline-none ${canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerLeave={() => onHover(null, scale)}
        onLostPointerCapture={(event) => {
          if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
        }}
        onClick={(event) => {
          if (pannedRef.current) return;
          const { realm, point } = target(event);
          if (realm) onSelectRealm?.(realm.id);
          else onSelect(point, scale);
        }}
      >
        <canvas
          ref={canvasRef}
          width={Math.round(side * dpr)}
          height={Math.round(side * dpr)}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <div
          className="pointer-events-none absolute inset-0 will-change-transform"
          style={{ transform: `translate(${pan.x * 100}%, ${pan.y * 100}%)` }}
        >
          {/* Zoom the SVG in its own coordinates so the browser draws crisp vectors at every scale. */}
          <svg
            viewBox={`0 0 ${100 / zoom} ${100 / zoom}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <MapLayer periodic={periodic}>{ground(scale.lines)}</MapLayer>
            {side > 0 && towns?.(townView)}
            {overlay}
          </svg>
        </div>
        <RealmLabels labels={realmLabels} opacity={realmNamesOpacity(zoom)} />
        <MapLabels labels={labels} />
      </div>
      <MapControls
        zoomRef={zoomRef} yearRef={yearRef} yearControls={yearControls} zoomBy={zoomBy} reset={reset}
        atMax={zoom >= ZOOM_MAX} atMin={zoom <= ZOOM_MIN} atHome={zoom === ZOOM_MIN && pan.x === 0}
      />
    </div>
  );
}

export function MapLabels({ labels }: { labels: Label[] }) {
  if (!labels.length) return null;
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      fontFamily={labelFont}
      fill={labelFill}
      stroke="rgba(16,22,26,0.9)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {labels.map(({ town, size, weight, x, y, height }) => (
        <text
          key={town.id}
          x={x + 4}
          y={y + height / 2 + size * 0.35}
          fontSize={size}
          fontWeight={weight}
          opacity={town.faded ? 0.45 : 1}
        >
          {town.name}
        </text>
      ))}
    </svg>
  );
}

/** Spaced small capitals keep realms apart from the plain names of towns. */
export function RealmLabels({ labels, opacity }: { labels: RealmLabel[]; opacity: number }) {
  if (!labels.length) return null;
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      fontFamily={labelFont}
      fontVariant="small-caps"
      fontWeight={realmWeight}
      stroke="rgba(16,22,26,0.9)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
      opacity={opacity}
    >
      {labels.map(({ realm, size, spacing, x, y, height }) => (
        <text
          key={realm.id}
          x={x + 4 + spacing / 2}
          y={y + height / 2 + size * 0.35}
          fontSize={size}
          letterSpacing={spacing}
          fill={realm.colour}
          opacity={realm.faded ? 0.45 : 1}
        >
          {realm.name}
        </text>
      ))}
    </svg>
  );
}

interface ZoomProps {
  zoomBy: (factor: number) => void;
  reset: () => void;
  atMax?: boolean;
  atMin?: boolean;
  atHome?: boolean;
}

export function ZoomControls({
  zoomRef, className = 'right-2', zoomBy, reset, atMax, atMin, atHome,
}: ZoomProps & { zoomRef?: React.Ref<HTMLDivElement>; className?: string }) {
  const { language } = useLanguage();
  const label = (key: string) => translateIn(language, 'worldMap', key);
  return (
    <div ref={zoomRef} className={`he-map-chrome absolute bottom-2 z-10 flex flex-col overflow-hidden ${className}`}>
      <button
        type="button"
        title={label('zoomIn')}
        aria-label={label('zoomIn')}
        disabled={atMax}
        onClick={() => zoomBy(ZOOM_STEP)}
        className="he-map-zoom-btn"
      >
        <IconPlus />
      </button>
      <button
        type="button"
        title={label('resetView')}
        aria-label={label('resetView')}
        disabled={atHome}
        onClick={reset}
        className="he-map-zoom-btn"
      >
        <IconRefresh />
      </button>
      <button
        type="button"
        title={label('zoomOut')}
        aria-label={label('zoomOut')}
        disabled={atMin}
        onClick={() => zoomBy(1 / ZOOM_STEP)}
        className="he-map-zoom-btn"
      >
        <IconMinus />
      </button>
    </div>
  );
}

export function MapControls({
  zoomRef, yearRef, yearControls, ...zoom
}: ZoomProps & {
  zoomRef: React.Ref<HTMLDivElement>;
  yearRef: React.Ref<HTMLDivElement>;
  yearControls?: ReactNode;
}) {
  return (
    <>
      <ZoomControls zoomRef={zoomRef} {...zoom} />
      <div
        ref={yearRef}
        hidden={!yearControls}
        className="he-map-chrome absolute bottom-2 left-2 z-10 w-[min(38rem,calc(100%-4.5rem))] px-2 py-1.5"
      >
        {yearControls}
      </div>
    </>
  );
}

/** Repeat each layer separately so paths across the seam stay beneath towns on both sides. */
export function MapLayer({ periodic, children }: { periodic: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <g id={id}>{children}</g>
      {periodic && (
        <>
          <use href={`#${id}`} x={-100} aria-hidden="true" />
          <use href={`#${id}`} x={100} aria-hidden="true" />
        </>
      )}
    </>
  );
}
