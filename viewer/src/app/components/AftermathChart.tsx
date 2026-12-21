import { useEffect, useRef } from 'react';
import type { PopulationSample } from '../disasterAftermath';

export function AftermathChart({ samples, eventYear, before, regained, year, label, locale }: {
  samples: PopulationSample[];
  eventYear: number;
  before?: PopulationSample;
  regained?: PopulationSample;
  year: number;
  label: string;
  locale: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colorProbe = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    const probe = colorProbe.current;
    if (!surface || !probe || !samples.length) return;
    const ctx = surface.getContext('2d');
    if (!ctx) return;
    const number = new Intl.NumberFormat(locale);

    const color = (token: string) => {
      probe.style.color = `var(${token})`;
      return getComputedStyle(probe).color;
    };

    const draw = () => {
      const width = surface.clientWidth;
      const height = surface.clientHeight;
      if (!width || !height) return;
      const scale = window.devicePixelRatio || 1;
      surface.width = Math.round(width * scale);
      surface.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      const grid = color('--rule');
      const ink = color('--ink-faint');
      const trend = color('--primary');
      const fire = color('--tone-war');
      const first = samples[0].year;
      const last = samples[samples.length - 1].year;
      const counts = samples.map((sample) => sample.count);
      const min = Math.min(...counts);
      const max = Math.max(...counts);
      const rough = Math.max(1, (max - min) / 4);
      const magnitude = 10 ** Math.floor(Math.log10(rough));
      const factor = rough / magnitude;
      const step = magnitude * (factor <= 1.5 ? 1 : factor <= 3.5 ? 2 : factor <= 7.5 ? 5 : 10);
      const low = Math.max(0, min - step / 2);
      const high = max + step / 2;
      ctx.font = '11px system-ui, sans-serif';
      const left = Math.max(30, ctx.measureText(number.format(high)).width + 9);
      const right = width - 17;
      if (right <= left) return;
      const top = 10;
      const bottom = height - 25;
      const x = (at: number) => first === last
        ? (left + right) / 2
        : left + (at - first) / (last - first) * (right - left);
      const y = (count: number) => bottom - (count - low) / (high - low) * (bottom - top);

      const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, dash: number[] = []) => {
        ctx.beginPath();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.setLineDash(dash);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink;
      for (let tick = Math.ceil(low / step) * step; tick <= high; tick += step) {
        line(left, y(tick), right, y(tick), grid);
        ctx.fillText(number.format(tick), left - 6, y(tick));
      }
      if (before) line(left, y(before.count), right, y(before.count), ink, [4, 4]);
      if (eventYear >= first && eventYear <= last) line(x(eventYear), top, x(eventYear), bottom, fire);
      if (year !== eventYear) line(x(year), top, x(year), bottom, ink, [2, 3]);

      ctx.beginPath();
      ctx.strokeStyle = trend;
      ctx.lineWidth = 2.3;
      ctx.lineJoin = 'round';
      let precedingYear: number | undefined;
      for (const point of samples) {
        if (precedingYear === point.year - 1) ctx.lineTo(x(point.year), y(point.count));
        else ctx.moveTo(x(point.year), y(point.count));
        precedingYear = point.year;
      }
      ctx.stroke();
      for (const [index, point] of samples.entries()) {
        const isolated = samples[index - 1]?.year !== point.year - 1 && samples[index + 1]?.year !== point.year + 1;
        if (!isolated && ![year, eventYear, before?.year, regained?.year].includes(point.year)) continue;
        ctx.beginPath();
        ctx.fillStyle = point.year === eventYear ? fire : trend;
        ctx.arc(x(point.year), y(point.count), point.year === year ? 4.6 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const dates: number[] = [];
      for (const tick of [eventYear, regained?.year, first, last, eventYear + 5, eventYear + 10, eventYear + 15]) {
        if (tick === undefined || tick < first || tick > last) continue;
        if (dates.some((date) => Math.abs(x(tick) - x(date)) < 28)) continue;
        dates.push(tick);
        ctx.fillStyle = tick === eventYear ? fire : ink;
        ctx.fillText(String(tick), x(tick), bottom + 8);
      }
    };

    draw();
    const resize = new ResizeObserver(draw);
    resize.observe(surface);
    return () => resize.disconnect();
  }, [samples, eventYear, before, regained, year, locale]);

  return (
    <>
      <canvas ref={canvas} className="block h-40 w-full sm:h-48" role="img" aria-label={label} />
      <span ref={colorProbe} hidden aria-hidden="true" />
    </>
  );
}
