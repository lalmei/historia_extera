import { useEffect, useMemo, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { drawnAt } from '../ashore.ts';
import { journeyLegs, journeyMapPoints, type DrawnItinerary } from '../journey';
import type { World } from '../store';
import { terrainCanvas } from '../terrainCanvas';
import type { TradeRouteMode } from '../types';

const DASHES: Record<TradeRouteMode, number[]> = { Overland: [], Coastal: [7, 5], River: [2, 5] };

export function JourneyMap({
  world, itinerary, selected, traversed, year,
}: {
  world: World;
  itinerary: DrawnItinerary;
  selected: number;
  traversed: number;
  year: number;
}) {
  const { language } = useLanguage();
  const canvas = useRef<HTMLCanvasElement>(null);
  const { stops, modes, roads } = itinerary;
  const map = world.export.world;
  const period = map.eastWestPeriodic ? map.width : undefined;
  const points = useMemo(() => journeyMapPoints(stops.map((stop) => drawnAt(world, stop)), period), [world, stops, period]);
  const legs = useMemo(() => journeyLegs(world, stops, points, year, roads), [world, stops, points, year, roads]);
  const terrain = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    terrain.current = terrainCanvas(world.raster);
  }, [world.raster]);

  useEffect(() => {
    const element = canvas.current;
    const image = terrain.current;
    const context = element?.getContext('2d');
    if (!element || !image || !context) return;

    const draw = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      context.scale(dpr, dpr);
      const all = legs.flat();
      const xs = all.map(point => point.x);
      const zs = all.map(point => point.z);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);
      const scale = Math.min(
        Math.max(1, width - 84) / Math.max(map.width / 10, maxX - minX),
        Math.max(1, height - 100) / Math.max(map.height / 10, maxZ - minZ),
      );
      const x = (value: number) => width / 2 + (value - (minX + maxX) / 2) * scale;
      const y = (value: number) => height / 2 + (value - (minZ + maxZ) / 2) * scale;
      context.fillStyle = '#1a2635';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingQuality = 'high';
      const tileWidth = map.width * scale;
      const tileHeight = map.height * scale;
      const tileLeft = x(map.minX);
      const top = y(map.minZ);
      if (period) {
        const first = tileLeft - Math.ceil(tileLeft / tileWidth) * tileWidth;
        for (let left = first; left < width; left += tileWidth) {
          context.drawImage(image, left, top, tileWidth, tileHeight);
        }
      } else {
        context.drawImage(image, tileLeft, top, tileWidth, tileHeight);
      }
      context.fillStyle = '#131a2829';
      context.fillRect(0, 0, width, height);

      const plotted = points.map(point => ({ x: x(point.x), y: y(point.z) }));
      context.lineCap = 'round';
      for (const [leg, mode] of modes.entries()) {
        const highlighted = leg < traversed;
        context.beginPath();
        context.lineJoin = 'round';
        for (const point of legs[leg]) context.lineTo(x(point.x), y(point.z));
        context.setLineDash(mode ? DASHES[mode] : [1, 5]);
        context.lineWidth = highlighted ? 6 : 4;
        context.strokeStyle = '#141d29';
        context.stroke();
        context.lineWidth = highlighted ? 3 : 2;
        context.strokeStyle = highlighted ? '#ddc6f8' : '#a5a3bc';
        context.stroke();
      }
      context.setLineDash([]);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      for (const [index, point] of plotted.entries()) {
        const active = index === selected;
        context.beginPath();
        context.arc(point.x, point.y, active ? 11 : 8, 0, Math.PI * 2);
        context.fillStyle = active ? '#a6c9f8' : '#1c2634';
        context.fill();
        context.lineWidth = 1.5;
        context.strokeStyle = active ? '#0d1623' : '#ddc6f8';
        context.stroke();
        context.font = '600 10px ui-monospace, monospace';
        context.fillStyle = active ? '#122944' : '#efe7fc';
        context.fillText(String(index + 1), point.x, point.y + 0.5);
      }
      if (selected < 0) return;
      const point = plotted[selected];
      const label = stops[selected].name;
      context.font = '600 13px system-ui, sans-serif';
      const labelWidth = Math.min(context.measureText(label).width + 14, width - 12);
      const left = Math.max(6, Math.min(width - labelWidth - 6, point.x - labelWidth / 2));
      context.fillStyle = '#111820';
      context.fillRect(left, point.y - 35, labelWidth, 21);
      context.fillStyle = '#e2e2e6';
      context.fillText(label, left + labelWidth / 2, point.y - 24, labelWidth - 12);
    };

    draw();
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    return () => resize.disconnect();
  }, [map, modes, period, points, legs, selected, stops, traversed, world.raster]);

  const tr = (key: string, values?: Record<string, string | number>) =>
    translateIn(language, 'journey', key, values);
  const from = stops[0].name;
  const to = stops[stops.length - 1].name;
  return (
    <div className="relative min-h-60 overflow-hidden bg-[var(--canvas)] sm:min-h-92">
      <canvas
        ref={canvas}
        role="img"
        aria-label={selected < 0 ? tr('map', { from, to }) : tr('mapSelected', { from, to, place: stops[selected].name })}
        className="absolute inset-0 h-full w-full"
      />
      <div className="absolute top-3 left-3 rounded border border-[var(--outline-variant)] bg-[var(--canvas)] px-2 py-1 text-xs">
        {tr('mapYear', { year })}
      </div>
      <div className="absolute right-3 bottom-3 left-3 flex w-fit flex-wrap gap-x-3 gap-y-1 rounded border border-[var(--outline-variant)] bg-[var(--canvas)] px-2 py-1 text-xs">
        {(['Coastal', 'River', 'Overland'] as const).filter(mode => modes.includes(mode)).map(mode => (
          <span key={mode} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`w-4 border-t-2 border-[var(--tone-faith)] ${mode === 'Overland' ? 'border-solid' : mode === 'Coastal' ? 'border-dashed' : 'border-dotted'}`} />
            {tr(mode)}
          </span>
        ))}
      </div>
    </div>
  );
}
