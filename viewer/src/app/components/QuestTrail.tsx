import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import { dataText } from '../narrate';
import type { World } from '../store';
import type { UndertakingStep } from '../types';
import { EntityLink } from './common';

/**
 * Every step of one search, in order: who was asked, what was read, and where each one pointed.
 *
 * All of them, where other goals show their last three. A trail is only a trail whole, and the next
 * seeker starts from it.
 */
export function QuestTrail({ world, steps }: { world: World; steps: UndertakingStep[] }) {
  const { language } = useLanguage();
  if (steps.length === 0) return null;
  return (
    <ol
      aria-label={translateIn(language, 'inline', 'The trail')}
      className="mt-2 space-y-1 text-xs text-[var(--ink-faint)]"
    >
      {steps.map((step, index) => (
        <li key={index}>
          {step.year} · {dataText(language, 'outcome', step.outcome)}
          {step.subjectId && (
            <>
              {' · '}
              <EntityLink world={world} id={step.subjectId} />
            </>
          )}
          {step.placeId && step.leg !== 'Start' && (
            <>
              {translateIn(
                language,
                'inline',
                // The road ended before the place did.
                step.outcome === 'Waylaid' || step.outcome === 'Lost' ? ' on the way to ' : ' at ',
              )}
              <EntityLink world={world} id={step.placeId} />
            </>
          )}
          {step.leadId && (
            <>
              {translateIn(language, 'inline', ' — pointing to ')}
              <EntityLink world={world} id={step.leadId} />
            </>
          )}
        </li>
      ))}
    </ol>
  );
}
