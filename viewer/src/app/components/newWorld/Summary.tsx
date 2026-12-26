import type { RunParams } from '../../generate.ts';
import { CATEGORIES, changesHistory, countIn, isChosen, type Chosen } from '../../newWorld/options.ts';
import { estimate, readPace, type Pace } from '../../newWorld/estimate.ts';
import type { OwnChoice } from '../../newWorld/ownData.ts';
import { useEffect, useState } from 'react';
import { useCreationText } from './text';

const EVERY: readonly string[] = CATEGORIES.flatMap(([, names]) => [...names]);

/** What is about to be made, and roughly what it will take. */
export function Summary({ params, chosen, data, evolve }: {
  params: RunParams;
  chosen: Chosen;
  data: OwnChoice;
  evolve: boolean;
}) {
  const { tr, count } = useCreationText();
  const [past, setPast] = useState<Pace[]>([]);
  useEffect(() => setPast(readPace()), []);

  const whole = [params.years, params.civs, params.size].every((value) => Number.isFinite(value) && value > 0);
  const own = [data.peoples && tr('sum.ownPeoples'), data.terrain && tr('sum.ownTerrain'), data.planet && tr('sum.ownPlanet')].filter(Boolean);
  const guess = whole ? estimate(params, past) : undefined;
  return (
    <section className="text-sm" aria-label={tr('sum.title')}>
      <div className="he-label">{tr('sum.title')}</div>
      <ul className="mt-2 space-y-1">
        {whole && (
          <>
            <li>{tr('sum.years', { n: count(params.years) })}</li>
            {!evolve && <li>{tr('sum.peoples', { n: count(params.civs) })}</li>}
            <li>{tr('sum.size', { n: count(params.size) })}</li>
          </>
        )}
        {own.length > 0 && <li>{tr('sum.own', { what: own.join(', ') })}</li>}
        <li>{tr('sum.options', { n: countIn(chosen, EVERY), total: EVERY.length })}</li>
      </ul>
      {EVERY.some((name) => changesHistory(name) && isChosen(chosen, name)) && (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">{tr('sum.changes')}</p>
      )}
      {guess && (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--rule)] pt-3">
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">{tr('sum.time')}</dt>
              <dd className="mt-0.5 font-medium">{tr('sum.about', { n: length(guess.seconds) })}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">{tr('sum.file')}</dt>
              <dd className="mt-0.5 font-medium">{tr('sum.about', { n: tr('sum.megabytes', { n: count(guess.megabytes, guess.megabytes < 3 ? 1 : 0) }) })}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-faint)]">
            {tr(`sum.heavy.${guess.heaviest}`)} {tr('sum.light')}{' '}
            {data.peoples && data.tries > 1 && <>{tr('sum.tries', { n: data.tries })} </>}
            {evolve && <>{tr('sum.planetTime')} </>}
            {guess.worlds === 0 ? tr('sum.first') : guess.worlds === 1 ? tr('sum.learnedOne') : tr('sum.learned', { n: guess.worlds })}
          </p>
        </>
      )}
    </section>
  );

  /** Rounded to what a guess is worth. */
  function length(seconds: number): string {
    if (seconds < 55) return tr('sum.seconds', { n: Math.max(5, Math.round(seconds / 5) * 5) });
    if (seconds < 55 * 60) return tr('sum.minutes', { n: Math.max(1, Math.round(seconds / 60)) });
    return tr('sum.hours', { n: count(seconds / 3600, 1) });
  }
}
