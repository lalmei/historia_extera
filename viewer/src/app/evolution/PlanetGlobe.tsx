import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import type { PlanetTerrain } from './terrain.ts';
import './planet-globe.css';

type Point = { x: number; y: number };
/** Equirectangular fractions, measured from the northwest corner. */
export interface PlanetMarker extends Point {
  color: string;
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
  hint?: string;
  children?: ReactNode;
  overlay?: ImageData;
}

const PI = Math.PI;
const ramp = [
  [-11000, 7, 18, 40],
  [-6700, 12, 40, 75],
  [-5400, 16, 58, 98],
  [-3900, 24, 83, 124],
  [-2000, 37, 118, 153],
  [-500, 72, 159, 168],
  [-1, 133, 209, 203],
  [0, 215, 212, 156],
  [75, 116, 161, 116],
  [200, 89, 145, 97],
  [450, 154, 173, 101],
  [800, 188, 169, 104],
  [1400, 179, 135, 84],
  [2400, 141, 101, 73],
  [3500, 175, 158, 140],
  [4750, 233, 231, 218],
  [8000, 255, 255, 255],
];
function relief(terrain: PlanetTerrain) {
  const { width, height, heightM, ocean, lake } = terrain;
  const image = new ImageData(width, height);
  for (let i = 0; i < heightM.length; i++) {
    const x = i % width,
      h = ocean[i] ? Math.min(-1, heightM[i]) : Math.max(0, heightM[i]);
    const left = i + (x ? -1 : width - 1),
      right = i + (x === width - 1 ? 1 - width : 1);
    const up = i < width ? i : i - width,
      down = i >= heightM.length - width ? i : i + width;
    const shade =
      1 +
      0.45 * Math.tanh((heightM[right] - heightM[left] + heightM[down] - heightM[up]) / (h < 0 ? 3200 : 820));
    let k = 1;
    while (k < ramp.length - 1 && h > ramp[k][0]) k++;
    const a = ramp[k - 1],
      b = ramp[k],
      f = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
    for (let c = 0; c < 3; c++)
      image.data[i * 4 + c] = lake[i] ? ramp[4][c + 1] : (a[c + 1] * (1 - f) + b[c + 1] * f) * shade;
    image.data[i * 4 + 3] = 255;
  }
  return image;
}

function paint(base: ImageData, terrain: PlanetTerrain, overlay?: ImageData) {
  const surface = document.createElement('canvas');
  surface.width = base.width;
  surface.height = base.height;
  const ctx = surface.getContext('2d', { willReadFrequently: true })!;
  if (!overlay) {
    ctx.putImageData(base, 0, 0);
    return { surface, pixels: base.data };
  }
  // Upsample the distribution while retaining Orogen's finer shoreline.
  const mesh = document.createElement('canvas');
  mesh.width = overlay.width;
  mesh.height = overlay.height;
  mesh.getContext('2d')!.putImageData(overlay, 0, 0);
  ctx.drawImage(mesh, 0, 0, base.width, base.height);
  const out = ctx.getImageData(0, 0, base.width, base.height);
  for (let i = 0; i < out.data.length; i += 4) {
    const wet = terrain.ocean[i / 4] || terrain.lake[i / 4];
    const alpha = wet ? 0 : out.data[i + 3] / 255;
    for (let k = 0; k < 3; k++)
      out.data[i + k] = alpha * out.data[i + k] + (1 - alpha) * base.data[i + k] * (wet ? 0.84 : 0.62);
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return { surface, pixels: out.data };
}

function cameraAt({ x, y }: Point) {
  return { lon: (x - 0.5) * 2 * PI, lat: (0.5 - y) * PI, zoom: 1 };
}
type Camera = ReturnType<typeof cameraAt>;

// Reuse the projection for every frame until the camera or canvas changes.
function project(width: number, height: number, camera: Camera, map: boolean, terrain: PlanetTerrain) {
  const { lat, lon, zoom } = camera;
  const cx = width / 2,
    cy = height / 2,
    cos = Math.cos(lat),
    sin = Math.sin(lat);
  if (map) {
    const w = Math.min(width, height * 2),
      h = w / 2;
    return {
      place: ({ x, y }: Point) => ({ x: cx + (x - 0.5) * w, y: cy + (y - 0.5) * h }),
      render(ctx: CanvasRenderingContext2D, layer: ReturnType<typeof paint>) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(layer.surface, cx - w / 2, cy - h / 2, w, h);
      },
    };
  }
  const r = 0.93 * Math.min(cx, cy) * zoom;
  const frame = new ImageData(width, height);
  const source = new Int32Array(width * height).fill(-1);
  const light = new Float32Array(source.length),
    rim = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const v = (cy - y - 0.5) / r;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - cx) / r,
        d = 1 - u * u - v * v;
      if (d < 0) continue;
      const z = Math.sqrt(d),
        i = y * width + x;
      const py = Math.floor(
        (0.5 - Math.asin(Math.max(-1, Math.min(1, v * cos + z * sin))) / PI) * terrain.height,
      );
      const px = Math.floor((0.5 + (Math.atan2(u, z * cos - v * sin) + lon) / (2 * PI)) * terrain.width);
      source[i] =
        4 *
        (Math.min(terrain.height - 1, py) * terrain.width +
          (((px % terrain.width) + terrain.width) % terrain.width));
      light[i] = 0.48 + 0.58 * Math.max(0, -0.44 * u + 0.48 * v + 0.82 * z) + 0.12 * z;
      rim[i] = (1 - z) ** 3;
      frame.data[4 * i + 3] = 255;
    }
  }
  return {
    place({ x, y }: Point) {
      const theta = (x - 0.5) * 2 * PI - lon,
        phi = (0.5 - y) * PI;
      const a = Math.cos(phi),
        b = Math.sin(phi),
        z = Math.cos(theta) * a;
      if (z * cos + b * sin <= 0) return null;
      return { x: cx + r * Math.sin(theta) * a, y: cy - r * (b * cos - z * sin) };
    },
    render(ctx: CanvasRenderingContext2D, { pixels }: ReturnType<typeof paint>) {
      for (let i = 0; i < source.length; i++) {
        const j = source[i];
        if (j < 0) continue;
        frame.data[4 * i] = pixels[j] * light[i] + 74 * rim[i];
        frame.data[4 * i + 1] = pixels[j + 1] * light[i] + 134 * rim[i];
        frame.data[4 * i + 2] = pixels[j + 2] * light[i] + 185 * rim[i];
      }
      ctx.putImageData(frame, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * PI);
      ctx.shadowColor = '#5cbbff';
      ctx.shadowBlur = 17;
      ctx.strokeStyle = '#87cfff88';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    },
  };
}

export function PlanetGlobe({
  terrain,
  markers,
  onPick,
  initialFocus,
  focus,
  hint,
  children,
  overlay,
  paths,
}: GlobeProps) {
  const fr = useLanguage().language === 'fr';
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, scale: 1 });
  const [map, setMap] = useState(false);
  const [camera, setCamera] = useState(() => cameraAt(initialFocus ?? markers[0] ?? { x: 0.5, y: 0.5 }));
  useEffect(() => {
    if (focus) setCamera(cameraAt(focus));
  }, [focus]);
  const drag = useRef<{ x: number; y: number; camera: Camera } | null>(null);
  const base = useMemo(() => (typeof ImageData === 'undefined' ? null : relief(terrain)), [terrain]);
  const layer = useMemo(() => base && paint(base, terrain, overlay), [base, terrain, overlay]);
  const projection = useMemo(
    () => (size.width && size.height ? project(size.width, size.height, camera, map, terrain) : null),
    [size, camera, map, terrain],
  );

  useEffect(() => {
    const node = canvas.current!;
    const observer = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5, 1100 / Math.max(1, node.clientHeight, node.clientWidth));
      setSize({
        width: Math.round(node.clientWidth * scale),
        height: Math.round(node.clientHeight * scale),
        scale,
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!projection || !layer) return;
    const ctx = canvas.current!.getContext('2d')!;
    projection.render(ctx, layer);
    // Clip the hidden hemisphere and split map seams before stroking a
    // path. Joining the two visible ends would invent a shortcut.
    if (paths?.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      for (const path of paths) {
        ctx.beginPath();
        let last: number | undefined;
        for (const [x, y] of path.points) {
          const p = projection.place({ x, y });
          if (!p) {
            last = undefined;
            continue;
          }
          if (last === undefined || (map && Math.abs(x - last) > 0.5)) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
          last = x;
        }
        ctx.setLineDash(path.dashed ? [4 * size.scale, 2 * size.scale] : []);
        ctx.strokeStyle = path.color;
        ctx.lineWidth = 1.6 * size.scale;
        ctx.stroke();
      }
      ctx.restore();
    }
    markers.forEach((marker) => {
      const p = projection.place(marker);
      if (!p || marker.radius === 0) return;
      const r = (marker.radius ?? 4) * size.scale;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 2 * PI);
      ctx.fillStyle = marker.color;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.3 * size.scale;
      ctx.fill();
      ctx.stroke();
      if (marker.ring) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 4 * size.scale, 0, 2 * PI);
        ctx.strokeStyle = marker.color;
        ctx.stroke();
      }
    });
  }, [projection, layer, markers, size, paths, map]);

  function pick(x: number, y: number) {
    if (!onPick || !projection) return;
    let best = 18 * size.scale,
      index = -1;
    markers.forEach((marker, i) => {
      const p = projection.place(marker);
      if (!p) return;
      const d = Math.hypot(p.x - x * size.scale, p.y - y * size.scale);
      if (d < best) {
        best = d;
        index = i;
      }
    });
    if (index >= 0) onPick(index);
  }
  function shift(cam: Camera, dx: number, dy: number, zoom = 1) {
    setCamera({
      lon: cam.lon + dx,
      lat: Math.max(-PI / 2, Math.min(PI / 2, cam.lat + dy)),
      zoom: Math.max(0.8, Math.min(3, cam.zoom * zoom)),
    });
  }
  return (
    <section className="he-planet">
      <div className="he-planet-tools">
        <div className="he-planet-switch">
          <button type="button" aria-pressed={!map} onClick={() => setMap(false)}>
            Globe
          </button>
          <button type="button" aria-pressed={map} onClick={() => setMap(true)}>
            {fr ? 'Carte' : 'Map'}
          </button>
        </div>
        {children}
      </div>
      <div className="he-planet-space">
        <canvas
          ref={canvas}
          width={size.width}
          height={size.height}
          tabIndex={0}
          aria-label={
            fr
              ? 'Carte interactive. Flèches pour tourner, + et − pour zoomer.'
              : 'Interactive map. Arrow keys rotate, + and − zoom.'
          }
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, camera };
          }}
          onPointerMove={(e) => {
            if (!drag.current || map) return;
            const { x, y, camera: cam } = drag.current;
            const r = Math.max(1, (0.465 * Math.min(size.width, size.height) * cam.zoom) / size.scale);
            shift(cam, (x - e.clientX) / r, (e.clientY - y) / r);
          }}
          onPointerCancel={() => (drag.current = null)}
          onPointerUp={(e) => {
            if (!drag.current) return;
            const { x, y } = drag.current;
            if (Math.hypot(e.clientX - x, e.clientY - y) < 6)
              pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
            drag.current = null;
          }}
          onWheel={(e) => {
            if (!map) shift(camera, 0, 0, Math.exp(-e.deltaY * 0.001));
          }}
          onKeyDown={(e) => {
            if (map) return;
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
            const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
            const zoom = e.key === '+' || e.key === '=' ? 1.2 : e.key === '-' ? 0.833 : 1;
            if (dx || dy || zoom !== 1) {
              e.preventDefault();
              shift(camera, dx * 0.12, dy * 0.12, zoom);
            }
          }}
        />
        {onPick && markers.length > 0 && (
          <select
            className="he-planet-target"
            value={-1}
            aria-label={fr ? 'Examiner un lieu' : 'Inspect location'}
            onChange={(e) => {
              const i = Number(e.target.value);
              if (i < 0) return;
              setCamera(cameraAt(markers[i]));
              onPick(i);
            }}
          >
            <option value="-1">{fr ? 'Examiner un lieu' : 'Inspect location'}</option>
            {markers.map((m, i) => (
              <option key={i} value={i}>
                {m.label || '#' + (i + 1)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="he-planet-hint">
        {hint ?? (fr ? 'Faites glisser le globe pour le tourner.' : 'Drag the globe to rotate.')}
      </div>
    </section>
  );
}
