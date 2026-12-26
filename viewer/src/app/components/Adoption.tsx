import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  adoptedFile, adoptedFileName, choose, chosenIn, clearChosen, pieceOf, subscribe, type Piece,
} from '../adoption';
import { useLanguage } from '../i18n/LanguageProvider';
import { getNarrationTemplates } from '../i18n/narration.ts';
import { usePageText } from '../i18n/pageText';
import { narrateText } from '../narrate';
import { saveText } from '../saveText';
import { figureOf, type World } from '../store';
import type { HistoryEvent } from '../types';
import { NarratedEvent } from './EventList';
import { Panel } from './common';

export function useTell(world: World): (event: HistoryEvent) => string {
  const { language } = useLanguage();
  return useCallback(
    (event) => narrateText(
      event, getNarrationTemplates(world.export.narration, language), world.nameOf, undefined,
      (id) => figureOf(world, id)?.sex,
    ),
    [world, language],
  );
}

function usePieceOf(world: World): (event: HistoryEvent) => Piece | undefined {
  const t = usePageText();
  const tell = useTell(world);
  return useCallback((event) => pieceOf(world, event, tell, (name) => t('Reign of {name}.', { name })), [world, tell, t]);
}

function useChosen(world: World): readonly number[] {
  return useSyncExternalStore(subscribe, () => chosenIn(world), () => chosenIn(world));
}

/** The tick beside an event. Greyed when it is the author's already, or no written people is in it. */
export function AdoptBox({ world, event }: { world: World; event: HistoryEvent }) {
  const t = usePageText();
  const toPiece = usePieceOf(world);
  const possible = useMemo(() => toPiece(event) !== undefined, [toPiece, event]);
  const on = useChosen(world).includes(event.id);
  const label = t(possible ? 'Adopt this event' : 'Nothing to adopt: already yours, or none of your peoples is in it');
  return (
    <input
      type="checkbox"
      checked={on}
      disabled={!possible}
      title={label}
      aria-label={label}
      onChange={(change) => choose(world, event.id, change.target.checked)}
      className="mr-1.5 align-middle accent-[var(--primary)] disabled:opacity-30"
    />
  );
}

/** What was ticked, what each piece comes back as, and the file for the pack. */
export function AdoptionPanel({ world }: { world: World }) {
  const t = usePageText();
  const toPiece = usePieceOf(world);
  const ids = useChosen(world);
  const taken = useMemo(() => {
    const wanted = new Set(ids);
    return world.export.events
      .filter((event) => wanted.has(event.id))
      .map((event) => ({ event, piece: toPiece(event) }));
  }, [world, ids, toPiece]);

  const save = () => {
    const file = adoptedFile(world, taken.flatMap(({ piece }) => piece ?? []));
    const text = `${JSON.stringify(file, null, 2)}\n`;
    saveText(adoptedFileName(world, text), text, 'application/json');
  };

  return (
    <Panel title="Adoption">
      <p className="text-sm leading-relaxed text-[var(--ink-faint)]">
        {t('Choose Adopt above any chronicle and tick what you want to keep. Save the file into the folder “adopted” of your pack: the next worlds will hold it true. Delete the file to take it back.')}
      </p>
      {taken.length === 0 ? (
        <p className="mt-3 text-sm">{t('Nothing is ticked yet.')}</p>
      ) : (
        <>
          <ul className="mt-3 space-y-2 text-sm">
            {taken.map(({ event, piece }) => (
              <li key={event.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="he-data text-[var(--ink-faint)]">{event.year}</span>
                <span className="min-w-0 flex-1"><NarratedEvent world={world} event={event} /></span>
                <span className="text-xs text-[var(--ink-faint)]">{comesBackAs(piece, t)}</span>
                <button
                  type="button"
                  onClick={() => choose(world, event.id, false)}
                  className="text-xs text-[var(--ink-faint)] underline hover:text-[var(--primary)]"
                >
                  {t('Remove')}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={save} className="he-btn-secondary px-3 py-1.5 text-sm">{t('Save the file')}</button>
            <button type="button" onClick={() => clearChosen(world)} className="he-btn-secondary px-3 py-1.5 text-sm">{t('Untick everything')}</button>
          </div>
        </>
      )}
    </Panel>
  );
}

function comesBackAs(piece: Piece | undefined, t: ReturnType<typeof usePageText>): string {
  if (!piece) return t('Cannot be adopted');
  const kinds = [...piece.facts.map((fact) => t(`fact:${fact.kind}`)), ...piece.schedule.map((one) => t(`do:${one.do}`))];
  return kinds.length === 1 && piece.facts[0]?.kind === 'Text'
    ? t('told only')
    : t('comes back as: {kinds}', { kinds: kinds.join(', ') });
}
