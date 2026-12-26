import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import { groundLines, windowOf } from '../mapDetail.ts';
import { contains, layoutNames, textMeasure } from '../mapLabels';
import { mapScale, type Point } from '../mapView';
import type { CloudCover } from '../evolution/terrain.ts';
import type { Projection, Surface } from '../planetMap';
import { layoutRealmNames, realmNamesOpacity } from '../realmLabels';
import type { Drawing, Quality } from '../quality.ts';
import { onGlobe } from '../town/onMap.ts';
import { useFollowedCamera } from './followCamera';
import type { LevelPlace, StandingTown } from './TownsInRelief';
import type { StandingCamp } from './CampsInRelief';
import { useSharedView, type SteeredGlobe } from './globeSession';
import { MapControls, MapLabels, RealmLabels, type ViewportProps } from './MapViewport';

interface Camera {
  width: number;
  height: number;
  zoom: number;
  /** In pixels. */
  project: Projection['project'];
  /** Only the relief has it: how many pixels something so many kilometres wide has at a place, if it is in sight. */
  across?(point: Point, km: number): number | null;
}

interface Globe extends SteeredGlobe {
  draw(picture: { base: Surface; lines: HTMLImageElement | null; windowOf: typeof windowOf }): void;
  /** Only the globe has it. The relief makes its own. */
  clouds?(cover?: CloudCover): void;
  point(x: number, y: number): Point | null;
  render(): Camera | null;
  quality(level: Quality): void;
  drawing(): Drawing;
  /** Only the relief has it. */
  raise?(times: number): void;
  light?(hour: number, clouds: boolean): void;
  level?(places: LevelPlace[]): void;
  towns?(towns: StandingTown[]): void;
  camps?(camps: StandingCamp[]): void;
}

export interface Relief {
  /** How many times taller it is drawn than it is. */
  height: number;
  /** The hour where the reader looks, from 0 to 24. */
  hour: number;
  clouds: boolean;
}

type GlobeProps = ViewportProps & { initialFocus: Point; active?: boolean; onFailure: () => void;
  /** The ground in three dimensions instead of a globe. */
  relief?: Relief;
  quality?: Quality;
  /** Told once the globe is there, and again whenever the page lowers its own quality. */
  onDrawing?: (drawing: Drawing) => void;
};

export function GlobeViewport({
  base, ground, names, realmNames, target, onHover, onSelect, onSelectRealm, yearControls, towns, children,
  initialFocus, active = true, onFailure, relief, quality = 'auto', onDrawing,
}: GlobeProps) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'worldMap', key);
  const [globe, setGlobe] = useState<Globe>();
  const { camera, sheet, follow } = useFollowedCamera<Camera>(globe?.point);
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

  const solid = relief !== undefined;
  const width = solid ? 0.45 * groundLines(camera?.zoom ?? 1, 0.5) : groundLines(camera?.zoom ?? 1);
  const lines = useMemo(() => ground(width), [ground, width]);

  // Paint the same 0–100 paths as the flat map. The globe wraps and clips them itself, and
  // draws them again from this image, still sharp, for whatever is seen from near.
  useEffect(() => {
    const svg = paths.current;
    if (!globe || !svg) return;
    let pending: HTMLImageElement | undefined;
    const paint = () => {
      const image = new Image();
      pending = image;
      image.onload = () => {
        if (pending === image) globe.draw({ base, lines: image, windowOf });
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

  useEffect(() => { globe?.clouds?.(base.clouds); }, [globe, base.clouds]);

  const measure = useMemo(textMeasure, []);
  const [realmLabels, labels] = useMemo(() => {
    const project = scale.projection?.project;
    if (!camera || !project || !side || !measure) return [[], []];
    const controls = [buttons.current!, year.current!].map((el) => ({
      x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight,
    }));
    const pan = { x: 0, y: 0 };
    const realms = realmNames
      ? layoutRealmNames(realmNames, { zoom: camera.zoom, pan }, side, false, controls, measure, project, camera)
      : [];
    const towns = names
      ? layoutNames(names, { zoom: Math.max(1.3, camera.zoom), pan }, side, false,
        scale.symbols, controls, measure, project, realms, camera)
      : [];
    return [realms, towns];
  }, [camera, names, realmNames, side, scale.symbols, measure]);

  const probe = useEffectEvent((event: PointerEvent | null, select = false) => {
    if (!event || !scale.projection || !side) return onHover(null, scale);
    const pixel = { x: event.clientX, y: event.clientY };
    const realm = realmLabels.find(box => contains(box, pixel))?.realm;
    if (realm) return select ? onSelectRealm?.(realm.id) : onHover(null, scale);
    const label = labels.find(box => contains(box, pixel));
    const point = label ? scale.projection.project(label.town) : { x: pixel.x / unit, y: pixel.y / unit };
    if (point && select) onSelect(point, scale);
    else onHover(point, scale);
  });

  const followed = useEffectEvent(follow);
  const told = useEffectEvent((drawing: Drawing) => onDrawing?.(drawing));
  useEffect(() => { globe?.quality(quality); }, [globe, quality]);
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

    let frame: number, level = '';
    const render = () => {
      followed(globe.render());
      const drawing = globe.drawing();
      if (drawing.level !== level) { level = drawing.level; told(drawing); }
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
  const { height, hour, clouds } = relief ?? {};
  useEffect(() => { if (height !== undefined) globe?.raise?.(height); }, [globe, height]);
  useEffect(() => { if (hour !== undefined) globe?.light?.(hour, Boolean(clouds)); }, [globe, hour, clouds]);
  // After home, so that a view handed over by another era wins.
  useSharedView(globe, active);
  useEffect(() => {
    if (target) globe?.centre(target.x, target.y);
  }, [globe, target]);

  return (
    <>
      <iframe
        className="absolute inset-0 h-full w-full border-0"
        title={tr(solid ? 'relief' : 'planet')}
        src={import.meta.env.BASE_URL + (solid ? 'orogen/historia-land.html' : 'orogen/historia-map.html')}
        onLoad={event => {
          const child = event.currentTarget.contentWindow as (Window & { historiaMap?: Globe }) | null;
          if (!child?.historiaMap) return onFailure();
          child.historiaMap.canvas.setAttribute('aria-label', tr(solid ? 'relief' : 'planet'));
          setGlobe(child.historiaMap);
        }}
      />
      <div hidden>
        <svg ref={paths} width="2048" height="1024" viewBox="0 0 100 100" preserveAspectRatio="none">
          {lines}
        </svg>
      </div>
      <div ref={sheet} className="pointer-events-none absolute inset-0 origin-top-left will-change-transform">
      {camera && (
        <svg viewBox={`0 0 ${camera.width / unit} ${camera.height / unit}`}
          className="pointer-events-none absolute inset-0 h-full w-full">
          {towns?.({
            relief: camera.across && {
              across: (point, km) => {
                const pixels = camera.across!(point, km);
                return pixels === null ? null : { pixels, units: pixels / unit };
              },
              level: places => globe!.level!(places),
              show: list => globe!.towns!(list),
              camp: list => globe!.camps!(list),
              land: base.land,
              few: globe!.drawing().level === 'low',
            },
            // Painted on the ball itself, a road seen from near is a blur as wide as a town.
            globe: { project: scale.projection!.project, lines: Math.min(1.2, 0.4 * Math.max(1, camera.zoom) ** 0.45) },
            lay: (point, width) => {
              const laid = onGlobe(point, scale.projection!.project);
              if (!laid) return null;
              const [, , , , x, y] = laid.matrix;
              const reach = width * laid.pixels / 2;
              if (x < -reach || y < -reach || x > camera.width / unit + reach || y > camera.height / unit + reach) return null;
              return { matrix: laid.matrix, pixels: laid.pixels * side / 100, wide: laid.wide };
            },
          })}
          {children(scale)}
        </svg>
      )}
      <RealmLabels labels={realmLabels} opacity={camera ? realmNamesOpacity(camera.zoom) : 0} />
      <MapLabels labels={labels} />
      </div>
      <MapControls
        zoomRef={buttons} yearRef={year} yearControls={yearControls}
        zoomBy={factor => globe?.zoom(factor)} reset={() => globe?.reset()}
      />
    </>
  );
}
