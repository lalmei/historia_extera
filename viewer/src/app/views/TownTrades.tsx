import { lazy, Suspense, useState } from 'react';
import { NotInThisExport, Panel } from '../components/common';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import { peopleOf } from '../town/facts.ts';
import { TOWN_YEAR_SINCE, townYear } from '../townYear.ts';
import { BY_THE_HEAD, byFamily, othersAt, TRADES_SINCE, tradeName, tradesAt, type TradeNow } from '../trades.ts';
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
      {year !== null && <YearHere world={world} settlement={settlement} year={year} />}
    </>
  );
}

/** What the people of the town do in each season, from its climate and the trades it has in that year. */
function YearHere({ world, settlement, year }: { world: World; settlement: Settlement; year: number }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'townYear', key, data);
  if (world.schema.version === null || world.schema.version < TOWN_YEAR_SINCE) {
    return (
      <Panel title={tr('title')}>
        <NotInThisExport what={tr('missing')} since={TOWN_YEAR_SINCE} version={world.schema.version} />
      </Panel>
    );
  }

  const found = townYear(settlement, tradesAt(settlement, year).here);
  if (!found) return null;
  const names = (trades: readonly string[]) => new Intl.ListFormat(language, { type: 'conjunction' })
    .format(trades.map((trade) => tradeName(trade, language, world.export.authored?.tradeNames).toLocaleLowerCase(language)));
  const degrees = new Intl.NumberFormat(language, { style: 'unit', unit: 'celsius', maximumFractionDigits: 0, signDisplay: 'negative' }).format;

  return (
    <Panel title={tr('title')}>
      <p className="mb-3 text-sm text-[var(--ink-soft)]">{tr(`kind.${found.kind}`)}</p>
      <div className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        {found.seasons.map(({ name, days, warmth, works }, index) => (
          <section key={index} className={name ? undefined : 'sm:col-span-2'}>
            <h3 className="flex justify-between gap-3 text-xs uppercase tracking-wide text-[var(--ink-faint)]">
              <span>{tr(`season.${name ?? 'All'}`)}{days !== undefined && <span className="normal-case"> · {tr('days', { days })}</span>}</span>
              <span className="tabular-nums normal-case">{tr('warmth', { degrees: degrees(warmth) })}</span>
            </h3>
            {works.length === 0 ? <p className="mt-1 text-[var(--ink-faint)]">{tr('quiet')}</p> : (
              <ul className="mt-1 space-y-1">
                {works.map(({ id, trades }) => (
                  <li key={id}>{tr(`work.${id}`)} <span className="text-[var(--ink-faint)]">({names(trades)})</span></li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {found.crafts.length > 0 && <p className="mt-3 text-sm">{tr('crafts', { trades: names(found.crafts) })}</p>}
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}

function Trades({ world, settlement, year }: { world: World; settlement: Settlement; year: number }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'trades', key, data);
  const number = new Intl.NumberFormat(language).format;
  const known = world.schema.version !== null && world.schema.version >= TRADES_SINCE;
  const { here, gone } = tradesAt(settlement, year);
  // Without the series the town has one number of people for every year, and what is left of it means nothing.
  const yearly = world.seriesFor(settlement.id).some((one) => one.metric === 'population');
  const others = yearly ? othersAt(here, peopleOf(world, settlement)(year)) : 0;
  const homes = ({ count, onTheLand }: TradeNow) => tr(`${onTheLand ? 'households' : 'workshops'}.${count === 1 ? 'one' : 'other'}`, { count: number(count) });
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
                {trades.map((one) => (
                  <dd key={one.trade} className="flex justify-between gap-3" title={tr('since', { year: one.since })}>
                    <span>{nameOf(one.trade)}</span>
                    <span className="text-right tabular-nums text-[var(--ink-soft)]">
                      {BY_THE_HEAD.has(one.trade) ? tr('heads', { people: number(one.people) }) : tr('living', { homes: homes(one), people: number(one.people) })}
                    </span>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          {others > 0 && <p className="mt-3 text-sm">{tr('others', { count: number(others) })}</p>}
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
