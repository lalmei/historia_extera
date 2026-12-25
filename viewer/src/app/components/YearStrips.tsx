import { useState, type ReactNode } from 'react';

export interface Strip {
  label: string;
  /** The year of the first value, and the years from one to the next. */
  from: number;
  step: number;
  values: number[];
  /** The largest value the strip has room for, either way when `below` is given. */
  reach: number;
  color: string;
  /** The colour under the line. Without it the strip stands on its base. */
  below?: string;
  /** Bars for counts, an area for what is measured. */
  bars?: boolean;
  read: (value: number) => string;
}

export interface Band {
  from: number;
  to: number;
  title: string;
}

const WIDTH = 600;

/** Measures on one line of years, one strip each, read together at the year under the pointer. */
export function YearStrips({ strips, from, to, bands = [], yearLabel }: {
  strips: Strip[];
  from: number;
  to: number;
  bands?: Band[];
  /** What to say of the year under the pointer, beside the values. */
  yearLabel?: (year: number) => ReactNode;
}) {
  const [year, setYear] = useState<number>();
  const span = Math.max(1, to - from);
  const x = (at: number) => ((at - from) / span) * WIDTH;

  return (
    <div
      className="touch-pan-y"
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setYear(Math.round(from + Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(1, box.width))) * span));
      }}
      onPointerLeave={() => setYear(undefined)}
    >
      {strips.map((strip) => {
        const at = year === undefined ? undefined : strip.values[Math.floor((year - strip.from) / strip.step)];
        return (
          <figure key={strip.label} className="mb-2">
            <figcaption className="flex items-baseline justify-between gap-3 text-xs">
              <span className="text-[var(--ink-soft)]">{strip.label}</span>
              <span className="tabular-nums text-[var(--ink-faint)]">{at === undefined ? ' ' : strip.read(at)}</span>
            </figcaption>
            <Drawing strip={strip} x={x} bands={bands} year={year} />
          </figure>
        );
      })}
      <div className="flex justify-between gap-3 text-xs tabular-nums text-[var(--ink-faint)]">
        <span>{from}</span>
        <span className="text-[var(--ink-soft)]">{year !== undefined && <>{year}{yearLabel?.(year)}</>}</span>
        <span>{to}</span>
      </div>
    </div>
  );
}

function Drawing({ strip, x, bands, year }: {
  strip: Strip; x: (year: number) => number; bands: Band[]; year?: number;
}) {
  const { values, step, color, below } = strip;
  const height = below ? 44 : 28;
  const base = below ? height / 2 : height;
  const reach = Math.max(strip.reach, 1e-9);
  const y = (value: number) => base - Math.max(-1, Math.min(1, value / reach)) * (base - 1);
  const years = values.map((_, index) => strip.from + index * step);
  const area = (side: (value: number) => number) =>
    `M${x(years[0])} ${base}${values.map((value, i) => `L${x(years[i])} ${y(side(value))}`).join('')}L${x(years[years.length - 1])} ${base}z`;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} preserveAspectRatio="none" className={below ? 'h-11 w-full' : 'h-7 w-full'} role="img" aria-label={strip.label}>
      {bands.map((band) => (
        <rect key={band.from} x={x(band.from)} width={Math.max(1, x(band.to) - x(band.from))} y={0} height={height} fill="var(--ink-faint)" fillOpacity={0.14}>
          <title>{band.title}</title>
        </rect>
      ))}
      {values.length > 0 && (strip.bars
        ? values.map((value, i) => value > 0 && (
            <rect key={years[i]} x={x(years[i])} width={Math.max(0.8, x(years[i] + step) - x(years[i]) - 1)} y={y(value)} height={base - y(value)} fill={color} />
          ))
        : <>
            <path d={area((value) => Math.max(0, value))} fill={color} fillOpacity={0.75} />
            {below && <path d={area((value) => Math.min(0, value))} fill={below} fillOpacity={0.75} />}
          </>)}
      <line x1={0} x2={WIDTH} y1={base} y2={base} stroke="var(--rule)" vectorEffect="non-scaling-stroke" />
      {year !== undefined && <line x1={x(year)} x2={x(year)} y1={0} y2={height} stroke="var(--ink-soft)" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
