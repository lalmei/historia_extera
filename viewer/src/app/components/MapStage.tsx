import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import type { Relief } from './GlobeViewport';

/** The space a map is drawn in: all of it for a globe, the largest square for a flat map. */
export function MapStage({ round, children }: { round: boolean; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [side, setSide] = useState(0);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const box = frame.getBoundingClientRect();
      setSide(Math.floor(Math.max(0, Math.min(box.width, box.height))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={frameRef}
      className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-[var(--canvas)]"
    >
      <div
        style={round ? { width: '100%', height: '100%' } : side > 0 ? { width: side, height: side } : undefined}
        className={`he-map-viewport relative overflow-hidden bg-[var(--canvas)] ${round ? 'he-globe' : 'border border-[var(--rule)]'}`}
      >
        {children}
      </div>
    </div>
  );
}

export function ShapeSwitch({ round, onChange }: { round: boolean; onChange: (round: boolean) => void }) {
  const { language } = useLanguage();
  return (
    <div className="he-planet-switch">
      {[true, false].map(shape => (
        <button key={String(shape)} type="button" aria-pressed={round === shape} className="flex-1"
          onClick={() => onChange(shape)}>
          {translateIn(language, 'worldMap', shape ? 'globe' : 'flat')}
        </button>
      ))}
    </div>
  );
}

/** An hour from 0 to 24 as a clock shows it. */
const clock = (hour: number) => `${Math.floor(hour) % 24}:${String(Math.round(hour % 1 * 60)).padStart(2, '0')}`;

/** The way into the relief, and once there how tall it is drawn, its light, and how to fly over it. */
export function ReliefControls({ on, relief, cloudy, onChange, onRelief }: {
  on: boolean; relief: Relief; onChange: (on: boolean) => void; onRelief: (relief: Relief) => void;
  /** Whether what is shown has clouds to hide. */
  cloudy: boolean;
}) {
  const { height, hour, clouds } = relief;
  const { language } = useLanguage();
  const tr = (key: string, values?: Record<string, number | string>) => translateIn(language, 'worldMap', key, values);
  return (
    <div className="he-map-chrome absolute top-2 right-2 z-10 max-w-60 text-xs">
      <button type="button" aria-pressed={on} title={tr(on ? 'reliefLeave' : 'reliefOpen')} onClick={() => onChange(!on)}
        className={`w-full px-3 py-1.5 text-sm font-medium ${on ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'text-[var(--ink)]'}`}>
        3D
      </button>
      {on && (
        <div className="space-y-1 px-3 py-2">
          <label className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap">{tr('reliefHeight', { times: height })}</span>
            <input type="range" min={1} max={20} step={1} value={height} className="min-w-0 flex-1"
              onChange={event => onRelief({ ...relief, height: Number(event.target.value) })} />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap tabular-nums">{tr('reliefHour', { hour: clock(hour) })}</span>
            <input type="range" min={0} max={24} step={0.25} value={hour} aria-valuetext={clock(hour)} className="min-w-0 flex-1"
              onChange={event => onRelief({ ...relief, hour: Number(event.target.value) })} />
          </label>
          {cloudy && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={clouds} onChange={event => onRelief({ ...relief, clouds: event.target.checked })} />
              {tr('reliefClouds')}
            </label>
          )}
          <p className="text-[var(--ink-soft)]">{tr('reliefHelp')}</p>
        </div>
      )}
    </div>
  );
}
