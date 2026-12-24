import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';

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
