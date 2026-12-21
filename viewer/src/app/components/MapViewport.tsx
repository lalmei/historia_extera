import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import {
  initialView, mapPoint, mapScale, type MapScale, panView, wheelZoomFactor, zoomToward,
  ZOOM_MAX, ZOOM_MIN, type Point,
} from '../mapView';
import type { DecodedRaster } from '../store';
import { terrainCanvas, type TerrainLayer } from '../terrainCanvas';
import { IconMinus, IconPlus, IconRefresh } from './icons';

const ZOOM_STEP = 1.35;
const centre = { x: 0.5, y: 0.5 };
const tileSize = 1024;

function position(event: { clientX: number; clientY: number }, surface: HTMLElement): Point {
  const box = surface.getBoundingClientRect();
  return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
}

/** Keep the map layers stable while a drag moves the terrain and overlay together. */
export function MapViewport({
  raster, layer, periodic, side, onHover, onSelect, yearControls, children,
}: {
  raster: DecodedRaster;
  layer: TerrainLayer;
  periodic: boolean;
  side: number;
  onHover: (point: Point | null, scale: MapScale) => void;
  onSelect: (point: Point, scale: MapScale) => void;
  yearControls: ReactNode;
  children: (scale: MapScale) => ReactNode;
}) {
  const { language } = useLanguage();
  const label = (key: string) => translateIn(language, 'worldMap', key);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(initialView);
  const { zoom, pan } = view;
  const scale = useMemo(() => mapScale(zoom, side), [zoom, side]);
  const overlay = useMemo(() => children(scale), [children, scale]);
  const canDrag = periodic || zoom > ZOOM_MIN;
  const pannedRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    start: Point;
    pan: Point;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const terrain = terrainCanvas(raster, layer);
    context.imageSmoothingEnabled = false;
    for (let x = 0; x < canvas.width; x += tileSize) {
      context.drawImage(terrain, x, 0, tileSize, tileSize);
    }
  }, [raster, layer, periodic]);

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
      onHover(mapPoint(view, position(event, event.currentTarget), periodic), scale);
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
          if (!pannedRef.current) onSelect(mapPoint(view, position(event, event.currentTarget), periodic), scale);
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 will-change-transform"
          style={{ transform: `translate(${pan.x * 100}%, ${pan.y * 100}%)` }}
        >
          {/* Pan stays within half a world of the origin. One copy on each side also
              lets a marker straddle the seam without being clipped by its own tile. */}
          <canvas
            ref={canvasRef}
            width={tileSize * (periodic ? 3 : 1)}
            height={tileSize}
            className="absolute top-0"
            style={{
              left: periodic ? `-${zoom * 100}%` : 0,
              width: `${zoom * (periodic ? 300 : 100)}%`,
              height: `${zoom * 100}%`,
            }}
          />
          {/* Zoom the SVG in its own coordinates so the browser draws crisp vectors at every scale. */}
          <svg
            viewBox={`0 0 ${100 / zoom} ${100 / zoom}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            {overlay}
          </svg>
        </div>
      </div>

      <div className="he-map-chrome absolute right-2 bottom-2 z-10 flex flex-col overflow-hidden">
        <button
          type="button"
          title={label('zoomIn')}
          aria-label={label('zoomIn')}
          disabled={zoom >= ZOOM_MAX}
          onClick={() => zoomBy(ZOOM_STEP)}
          className="he-map-zoom-btn"
        >
          <IconPlus />
        </button>
        <button
          type="button"
          title={label('resetView')}
          aria-label={label('resetView')}
          disabled={zoom === ZOOM_MIN && pan.x === 0}
          onClick={reset}
          className="he-map-zoom-btn"
        >
          <IconRefresh />
        </button>
        <button
          type="button"
          title={label('zoomOut')}
          aria-label={label('zoomOut')}
          disabled={zoom <= ZOOM_MIN}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          className="he-map-zoom-btn"
        >
          <IconMinus />
        </button>
      </div>
      <div className="he-map-chrome absolute bottom-2 left-2 z-10 w-[min(22rem,calc(100%-4.5rem))] px-2 py-1.5">
        {yearControls}
      </div>
    </div>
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
