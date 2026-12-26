import { endingOf, tollOf } from '../ending';
import { usePageText } from '../i18n/pageText';
import type { World } from '../store';
import { FATE_LABELS } from '../types';
import { Badge, EntityLink, Panel } from './common';

/** The day the author ends the world: their words, what it took, and who came out of it. */
export function LastDay({ world }: { world: World }) {
  const t = usePageText();
  const ending = endingOf(world);
  const toll = tollOf(world);
  if (!ending || !toll) return null;

  const counts: [string, number][] = [
    ['Towns destroyed', toll.towns], ['Died that day', toll.died], ['Reached a boat', toll.atSea],
    ['Fate unknown', toll.unknown], ['Survived', toll.survived],
  ];
  const known = world.export.figures.filter((figure) => figure.fate !== undefined);

  return (
    <Panel>
      <h2 className="text-xl">
        {ending.name} <span className="text-[var(--ink-faint)] tabular-nums">· {ending.year}</span>
      </h2>
      <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">{ending.text}</p>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {counts.map(([label, count]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dt className="text-[var(--ink-faint)]">{t(label)}</dt>
            <dd className="tabular-nums">{t.num(count)}</dd>
          </div>
        ))}
      </dl>
      {known.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer">{t('Who did not die that day')}</summary>
          <ul className="mt-2 space-y-1">
            {known.map((figure) => (
              <li key={figure.id} className="flex flex-wrap items-baseline gap-2">
                <EntityLink world={world} id={figure.id} />
                <EntityLink world={world} id={figure.civilizationId} />
                <Badge tone="muted">{t(FATE_LABELS[figure.fate!])}</Badge>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
