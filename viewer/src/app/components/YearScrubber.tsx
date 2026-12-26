import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { IconChevronLeft, IconChevronRight } from './icons';

/** Years advanced per tick while playing. */
const PLAY_INTERVAL_MS = 110;

/** The year a view stands at, and the clock that moves it while the history plays. */
export function useYearPlayback(initialYear: number, endYear: number, active = true) {
  const [year, setYear] = useState(initialYear);
  const [playing, setPlaying] = useState(false);

  // Playback stops itself at the end of the run rather than looping: a chronicle has an end,
  // and a map that silently restarts reads as one that never moved.
  useEffect(() => {
    if (!playing || !active) return;

    const timer = setInterval(() => {
      setYear((current) => {
        if (current >= endYear) {
          setPlaying(false);
          return current;
        }

        return current + 1;
      });
    }, PLAY_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [playing, active, endYear]);

  return { year, setYear, playing, setPlaying };
}

/** Previous, play, next and a slider: the one way the viewer moves through the years of a world. */
export function YearScrubber({
  year,
  startYear,
  endYear,
  playing,
  onYear,
  onPlay,
}: {
  year: number;
  startYear: number;
  endYear: number;
  playing: boolean;
  onYear: (year: number) => void;
  onPlay: () => void;
}) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'worldMap', key);

  return (
    <div className="he-map-scrubber space-y-1.5">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title={tr('previousYear')}
          aria-label={tr('previousYear')}
          disabled={year <= startYear}
          onClick={() => onYear(year - 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--ink-soft)] hover:text-[var(--primary)] disabled:opacity-40"
        >
          <IconChevronLeft />
        </button>
        <button
          type="button"
          onClick={onPlay}
          title={tr(playing ? 'pause' : 'play')}
          aria-label={tr(playing ? 'pause' : 'play')}
          className="inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs text-[var(--ink-soft)] hover:text-[var(--primary)]"
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <button
          type="button"
          title={tr('nextYear')}
          aria-label={tr('nextYear')}
          disabled={year >= endYear}
          onClick={() => onYear(year + 1)}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--ink-soft)] hover:text-[var(--primary)] disabled:opacity-40"
        >
          <IconChevronRight />
        </button>
        <div className="ml-1.5 min-w-0">
          <div className="he-label">{tr('year')}</div>
          <div className="he-data text-lg leading-none">{year}</div>
        </div>
      </div>
      <input
        type="range"
        min={startYear}
        max={endYear}
        value={year}
        onChange={(event) => onYear(Number(event.target.value))}
        className="w-full accent-[var(--accent)]"
        aria-label={tr('year')}
      />
    </div>
  );
}
