import { lazy, Suspense, useState } from 'react';
import { NotInThisExport, Panel } from '../components/common';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import { byFamily, TRADES_SINCE, tradeName, tradesAt } from '../trades.ts';
import type { Settlement } from '../types';

const TownPlan = lazy(() => import('../components/TownPlan'));

/** A town's plan and its trades, which follow the plan's year. */
export function TownThroughTheYears({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language } = useLanguage();
  const [year, setYear] = useState<number | null>(null);
  const big = settlement.tier === 'Town' || settlement.tier === 'City';

  return (
    <>
      <Panel title={translateIn(language, 'townPlan', big ? 'Town plan' : 'Village plan')}>
        <Suspense fallback={<div className="aspect-square w-full" />}>
          <TownPlan world={world} settlement={settlement} onYear={setYear} />
        </Suspense>
      </Panel>
      {year !== null && <Trades world={world} settlement={settlement} year={year} />}
    </>
  );
}

function Trades({ world, settlement, year }: { world: World; settlement: Settlement; year: number }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'trades', key, data);
  const number = new Intl.NumberFormat(language).format;
  const known = world.schema.version !== null && world.schema.version >= TRADES_SINCE;
  const { here, gone } = tradesAt(settlement, year);
  const nameOf = (trade: string) => tradeName(trade, language, world.export.authored?.tradeNames);

  return (
    <Panel title={tr('title', { year })}>
      {!known ? (
        <NotInThisExport what="Trades of the town" since={TRADES_SINCE} version={world.schema.version} />
      ) : here.length === 0 ? (
        <p className="text-sm text-[var(--ink-faint)]">{tr('none')}</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--ink-soft)]">{tr(here.length === 1 ? 'count.one' : 'count.other', { count: here.length })}</p>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {byFamily(here).map(({ family, trades }) => (
              <div key={family}>
                <dt className="text-xs uppercase tracking-wide text-[var(--ink-faint)]">{tr(`family.${family}`)}</dt>
                {trades.map(({ trade, count, since }) => (
                  <dd key={trade} className="flex justify-between gap-3" title={tr('since', { year: since })}>
                    <span>{nameOf(trade)}</span>
                    <span className="tabular-nums text-[var(--ink-soft)]">{count === 1 ? 1 : tr('about', { count: number(count) })}</span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          {gone.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-[var(--accent)]">{tr('gone', { count: gone.length })}</summary>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[var(--ink-soft)]">
                {gone.map(({ trade, from, to }) => <li key={trade}>{nameOf(trade)}, {from}–{to}</li>)}
              </ul>
            </details>
          )}
          <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
        </>
      )}
    </Panel>
  );
}
