import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { href, yearHref } from '../router';
import type { World } from '../store';
import type { HistoryEvent } from '../types';
import { NarratedEvent } from './EventList';

export function DisasterEpisode({
  world,
  event,
  view,
  currentYear,
  backToMap,
}: {
  world: World;
  event: HistoryEvent;
  view: 'record' | 'figure' | 'map' | 'timeline';
  currentYear?: number;
  backToMap?: string;
}) {
  const { language } = useLanguage();
  const tr = (key: string) => translateIn(language, 'episode', key);
  const record = href(`/disaster/${event.id}`);
  const map = yearHref('map', event.year, event.id);
  const chronicle = yearHref('timeline', event.year, event.id);
  const linkClass = 'text-sm text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';

  return (
    <div className="space-y-2">
      <p className="text-sm"><span className="he-data">{event.year}</span> · <NarratedEvent world={world} event={event} /></p>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        {view !== 'record' && <a className={linkClass} href={record}>{tr('returnToEpisode')}</a>}
        {(view !== 'map' || currentYear !== event.year) && (
          <a className={linkClass} href={map}>{tr('eventOnMap')}</a>
        )}
        {view !== 'timeline' && (
          <a
            className={linkClass}
            href={chronicle}
            onClick={backToMap ? (click) => {
              if (click.ctrlKey || click.metaKey || click.shiftKey || click.altKey) return;
              window.history.replaceState(window.history.state, '', backToMap);
            } : undefined}
          >
            {tr('eventYearInChronicle')}
          </a>
        )}
      </div>
    </div>
  );
}
