import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { journeyOutcomeAt, type RecordedItinerary } from '../journey';
import { holySiteOf, religionOf, type World } from '../store';
import { JOURNEY_KIND_LABELS, type Journey } from '../types';
import { JourneyMap } from './JourneyMap';

export function JourneyDialog({
  world, figureName, journey, itinerary, throughYear, onClose,
}: {
  world: World;
  figureName: string;
  journey: Journey;
  itinerary: RecordedItinerary;
  throughYear: number;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [step, setStep] = useState(0);
  const { stops, modes } = itinerary;
  const start = stops[0];
  const last = stops.length - 1;
  const destination = stops[last];
  const outcome = journeyOutcomeAt(journey, throughYear);
  const ending = step > last ? outcome : undefined;
  const stop = stops[Math.min(step, last)];
  const site = holySiteOf(world, journey.viaId);
  const shrine = site?.settlementId === destination.id && site.foundedYear <= journey.year ? site : undefined;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const tr = (key: string, values?: Record<string, string | number>) =>
    translateIn(language, 'journey', key, values);
  const kind = translateIn(language, 'figureDetailLabels', JOURNEY_KIND_LABELS[journey.kind]);
  const mode = modes[step - 1];
  const faith = religionOf(world, shrine?.religionId);

  let phase = tr('stop', { number: step + 1, total: stops.length });
  let place = stop.name;
  let description = tr(mode ? 'leg' : 'connection', {
    mode: mode ? tr(mode) : '', place: stops[Math.max(0, step - 1)].name,
  });
  if (step === 0) {
    phase = tr('departed', { year: journey.year });
    description = shrine && journey.kind === 'Pilgrimage'
      ? tr('pilgrimageDeparture', { name: figureName, from: start.name, shrine: shrine.name, to: destination.name })
      : tr('departure', { name: figureName, from: start.name, to: destination.name });
  } else if (step === last) {
    phase = tr('destination');
    place = shrine?.name ?? destination.name;
    description = faith
      ? tr('holySiteFaith', { place: destination.name, faith: faith.name })
      : tr('destinationDescription', { place: destination.name });
  }

  let selected = step;
  if (ending) {
    phase = tr(ending.kind === 'Returned' ? 'returnRecorded' : 'outcome');
    if ('place' in ending) {
      place = world.nameOf(ending.place);
      selected = stops.findIndex(stop => stop.id === ending.place);
      const date = ending.day === undefined
        ? tr('dateYear', { year: ending.year })
        : tr('dateDay', { year: ending.year, day: ending.day });
      description = tr(ending.kind === 'Returned' ? 'returned' : 'stayed', { name: figureName, place, date });
    } else {
      place = tr(ending.kind === 'Waylaid' ? 'waylaid' : 'lost');
      description = tr(ending.kind === 'Waylaid' ? 'waylaidDescription' : 'lostDescription', { name: figureName });
      selected = -1;
    }
  }

  const lastStep = last + (outcome ? 1 : 0);
  const nextLabel = step < last ? tr('next')
    : ending ? tr('complete')
    : outcome ? tr(outcome.kind === 'Returned' ? 'showReturn' : 'showOutcome') : tr('endOfRoute');

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto overscroll-contain rounded-lg border border-[var(--outline-variant)] bg-[var(--page)] text-[var(--ink)] backdrop:bg-black/70"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="he-label">{tr('follow')}</p>
          <h2 id={title} className="he-headline-md break-words">{tr('title', { name: figureName, kind })}</h2>
        </div>
        <button type="button" onClick={() => dialog.current?.close()} className="he-btn-secondary px-3 py-2 text-sm">
          {tr('backToBiography')}
        </button>
      </header>
      <div className="grid min-w-0 border-y border-[var(--rule)] sm:grid-cols-[minmax(0,1fr)_minmax(15rem,0.54fr)]">
        <JourneyMap world={world} itinerary={itinerary} selected={selected} traversed={step} year={ending?.year ?? journey.year} />
        <section aria-label={tr('itinerary')} className="min-w-0 border-t border-[var(--rule)] bg-[var(--surface-container-low)] sm:border-t-0 sm:border-l">
          <div aria-live="polite" aria-atomic="true" className="border-b border-[var(--rule)] px-3 py-3">
            <div className="he-label">{phase}</div>
            <h3 className="my-1 font-medium">{place}</h3>
            <p className="text-sm text-[var(--ink-soft)]">{description}</p>
          </div>
          <ol aria-label={tr('stops')} className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain p-2 sm:max-h-72">
            {stops.map((stop, index) => (
              <li key={`${stop.id}:${index}`}>
                <button
                  type="button"
                  aria-current={step === index ? 'step' : undefined}
                  onClick={() => setStep(index)}
                  className={`flex min-h-10 w-full items-center gap-2 rounded border px-2 py-1 text-left hover:border-[var(--primary)] ${step === index ? 'border-[var(--outline)] bg-[var(--surface-container-high)]' : 'border-transparent'}`}
                >
                  <span aria-hidden="true" className="he-data grid size-6 shrink-0 place-items-center rounded-full border border-[var(--outline-variant)] text-xs text-[var(--tone-faith)]">{index + 1}</span>
                  <span className="min-w-0 break-words text-sm">
                    {stop.name}
                    <span className="block text-xs text-[var(--ink-faint)]">
                      {index === 0 ? tr('origin') : index === last ? shrine?.name ?? tr('destination') : tr(modes[index - 1] ?? 'recordedStop')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap justify-between gap-2 px-3 pb-3">
            <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="he-btn-secondary px-3 py-2 text-xs disabled:opacity-40">
              {tr('previous')}
            </button>
            <button type="button" disabled={step === lastStep} onClick={() => setStep(step + 1)} className="he-btn-primary px-3 py-2 text-xs disabled:opacity-50">
              {nextLabel}
            </button>
          </div>
        </section>
      </div>
      <p className="px-3 py-2 text-xs text-[var(--ink-faint)]">{tr('mapNote')}</p>
    </dialog>
  );
}
