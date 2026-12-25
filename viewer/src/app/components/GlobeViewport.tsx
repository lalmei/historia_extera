import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import { contains, labelFont, layoutNames } from '../mapLabels';
import { mapScale, type Point } from '../mapView';
import type { Projection } from '../planetMap';
import type { CloudCover } from '../evolution/terrain.ts';
import { useSharedView, type SteeredGlobe } from './globeSession';
import { MapControls, MapLabels, type ViewportProps } from './MapViewport';

interface Camera {
  width: number;
  height: number;
  zoom: number;
  /** In pixels. */
  project: Projection['project'];
}

interface Globe extends SteeredGlobe {
  draw(base: HTMLCanvasElement, lines: HTMLImageElement | null, sea?: HTMLCanvasElement): void;
  clouds(cover?: CloudCover): void;
  point(x: number, y: number): Point | null;
  render(): Camera | null;
}

type GlobeProps = ViewportProps & { initialFocus: Point; active?: boolean; onFailure: () => void };

export function GlobeViewport({
  base, ground, names, target, onHover, onSelect, yearControls, children, initialFocus, active = true, onFailure,
}: GlobeProps) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'worldMap', key);
  const [globe, setGlobe] = useState<Globe>();
  const [camera, setCamera] = useState<Camera>();
  const [home] = useState(initialFocus);
  const paths = useRef<SVGSVGElement>(null);
  const year = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  // Overlays count in hundredths of the shorter side from the top left corner, so that symbols
  // keep the size they have on the square flat map while the globe has the whole stage.
  const side = camera ? Math.min(camera.width, camera.height) : 0;
  const unit = side / 100;
  const flatScale = mapScale(1, side);
  const scale = {
    ...flatScale,
    symbols: Math.max(flatScale.symbols, 450 / Math.max(1, side)),
    hit: 750 / Math.max(1, side),
    projection: camera && globe ? {
      project: (point: Point) => {
        const seen = camera.project(point);
        return seen && { x: seen.x / unit, y: seen.y / unit };
      },
      ground: (x: number, y: number) => globe.point(x * unit, y * unit),
    } : undefined,
  };

  const lines = useMemo(() => ground(0.37), [ground]);

  // Paint the same 0–100 paths as the flat map. The globe wraps and clips this
  // texture itself. Camera motion never needs to rebuild the roads or borders.
  useEffect(() => {
    const svg = paths.current;
    if (!globe || !svg) return;
    let pending: HTMLImageElement | undefined;
    const paint = () => {
      const image = new Image();
      pending = image;
      image.onload = () => {
        if (pending === image) globe.draw(base.surface, image, base.sea);
      };
      image.onerror = () => { if (pending === image) onFailure(); };
      image.src = 'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
    };
    const observer = new MutationObserver(paint);
    observer.observe(svg, { attributes: true, childList: true, subtree: true });
    paint();
    return () => { pending = undefined; observer.disconnect(); };
  }, [base, globe, onFailure]);

  useEffect(() => { globe?.clouds(base.clouds); }, [globe, base.clouds]);

  const labels = useMemo(() => {
    if (!names || !camera || !scale.projection || !side) return [];
    const ctx = document.createElement('canvas').getContext('2d')!;
    const controls = [buttons.current!, year.current!].map((el) => ({
      x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight,
    }));
    return layoutNames(names, { zoom: Math.max(1.3, camera.zoom), pan: { x: 0, y: 0 } }, side, false,
      scale.symbols, controls, (name, size, weight) => {
        ctx.font = `${weight} ${size}px ${labelFont}`;
        return ctx.measureText(name).width;
      }, scale.projection.project, camera);
  }, [camera, names, side, scale.symbols]);

  const probe = useEffectEvent((event: PointerEvent | null, select = false) => {
    if (!event || !scale.projection || !side) return onHover(null, scale);
    const pixel = { x: event.clientX, y: event.clientY };
    const label = labels.find(box => contains(box, pixel));
    const point = label ? scale.projection.project(label.town) : { x: pixel.x / unit, y: pixel.y / unit };
    if (point && select) onSelect(point, scale);
    else onHover(point, scale);
  });

  useEffect(() => {
    if (!globe) return;
    const { canvas } = globe;
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    let down: Point | undefined;
    canvas.addEventListener('pointerdown', e => {
      probe(null);
      down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined;
    }, opts);
    canvas.addEventListener('pointermove', e => {
      if (!e.buttons) probe(e);
      else if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down = undefined;
    }, opts);
    canvas.addEventListener('pointerup', e => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 5) probe(e, true);
      down = undefined;
    }, opts);
    canvas.addEventListener('pointercancel', () => { down = undefined; }, opts);
    canvas.addEventListener('pointerleave', () => probe(null), opts);
    canvas.addEventListener('wheel', () => probe(null), opts);
    canvas.addEventListener('webglcontextlost', onFailure, opts);

    let frame: number;
    const render = () => {
      const next = globe.render();
      if (next) setCamera(next);
      frame = requestAnimationFrame(render);
    };
    render();
    return () => { controller.abort(); cancelAnimationFrame(frame); };
  }, [globe, onFailure]);

  useEffect(() => {
    if (!globe) return;
    globe.home = home;
    globe.show({ ...globe.view(), ...home });
  }, [globe, home]);
  // After home, so that a view handed over by another era wins.
  useSharedView(globe, active);
  useEffect(() => {
    if (target) globe?.centre(target.x, target.y);
  }, [globe, target]);

  return (
    <>
      <iframe
        className="absolute inset-0 h-full w-full border-0"
        title={tr('planet')}
        src={import.meta.env.BASE_URL + 'orogen/historia-map.html'}
        onLoad={event => {
          const child = event.currentTarget.contentWindow as (Window & { historiaMap?: Globe }) | null;
          if (!child?.historiaMap) return onFailure();
          child.historiaMap.canvas.setAttribute('aria-label', tr('planet'));
          setGlobe(child.historiaMap);
        }}
      />
      <div hidden>
        <svg ref={paths} width="2048" height="1024" viewBox="0 0 100 100" preserveAspectRatio="none">
          {lines}
        </svg>
      </div>
      {camera && (
        <svg viewBox={`0 0 ${camera.width / unit} ${camera.height / unit}`}
          className="pointer-events-none absolute inset-0 h-full w-full">
          {children(scale)}
        </svg>
      )}
      <MapLabels labels={labels} />
      <MapControls
        zoomRef={buttons} yearRef={year} yearControls={yearControls}
        zoomBy={factor => globe?.zoom(factor)} reset={() => globe?.reset()}
      />
    </>
  );
}
