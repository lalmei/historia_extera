import type { ReactNode } from 'react';
import { climateWords } from '../features/climate';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { HistoryEvent } from '../types';
import { yearBySeason } from '../yearBySeason';

/** A year of the chronicle opened into its quarters, with what is known by its year alone at the end. */
export function YearBySeason({ world, events, line }: {
  world: World;
  events: HistoryEvent[];
  /** How the chronicle writes one event, with a note after it. */
  line: (event: HistoryEvent, note?: ReactNode) => ReactNode;
}) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'yearBySeason', key, data);
  const { quarters, undated } = yearBySeason(world, events);
  const climate = world.export.features?.climate;
  const weather = climate ? climateWords(climate, events[0].year).map((word) => translateIn(language, 'climate', word)) : [];

  return (
    <div className="space-y-3">
      {weather.length > 0 && <p className="text-[var(--ink-soft)]">{tr('weather', { words: weather.join(', ') })}</p>}
      {quarters.map(({ names, from, to, events: placed }, index) => (
        <section key={from}>
          <h3 className="text-xs text-[var(--ink-faint)]">
            <span className="uppercase tracking-wide">{tr(names.length > 1 ? `quarter.both.${index + 1}` : names.length === 1 ? `quarter.${names[0]}` : `number.${index + 1}`)}</span>
            {' · '}{tr('days', { from, to })}
          </h3>
          {placed.length === 0 ? <p className="text-[var(--ink-faint)]">{tr('nothing')}</p> : placed.map(({ event, likely, season }) => {
            const note = [
              ...(season && event.data?.season === undefined ? [tr(`here.${season}`)] : []),
              ...(likely ? [tr('estimate')] : []),
            ];
            return line(event, note.length > 0 && <span className="text-xs text-[var(--ink-faint)]"> ({note.join(', ')})</span>);
          })}
        </section>
      ))}
      {undated.length > 0 && (
        <section>
          <h3 className="text-xs uppercase tracking-wide text-[var(--ink-faint)]">{tr('undated')}</h3>
          {undated.map((event) => line(event))}
        </section>
      )}
      <p className="text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </div>
  );
}
