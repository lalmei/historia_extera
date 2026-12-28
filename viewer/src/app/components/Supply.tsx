import { GOODS, loadsOf, type Shipment } from '../features/supply.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { Settlement } from '../types';
import { EntityLink, Field, Panel } from './common';

const MOST = 6;

/** Where the food of a town comes from and goes, and what it does with everything else. */
export function TownSupplyPanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'supply', key, data);
  const number = new Intl.NumberFormat(numberLocale(language)).format;
  const supply = world.export.features?.supply;
  const town = supply?.towns?.find((one) => one.townId === settlement.id);
  if (!supply || !town) return null;

  const food = loadsOf(supply, settlement.id, 'Grain');
  const sum = (loads: Shipment[], of: 'sent' | 'arrived') => loads.reduce((all, one) => all + one[of], 0);
  const list = (loads: Shipment[], of: 'sent' | 'arrived', other: 'fromId' | 'toId') => (
    <ul className="space-y-0.5">
      {loads.slice(0, MOST).map((one, i) => (
        <li key={i}>
          <EntityLink world={world} id={one[other]} />{' '}
          <span className="text-[var(--ink-faint)]">{number(one[of])}{one.levied && ` · ${tr('levied')}`}</span>
        </li>
      ))}
      {loads.length > MOST && <li className="text-[var(--ink-faint)]">{tr('more', { n: loads.length - MOST })}</li>}
    </ul>
  );

  return (
    <Panel title={tr('title')}>
      <dl>
        {town.made && town.need && (
          <>
            <Field label={tr('grown')}>{tr('feeds', { n: number(town.made[0]) })}</Field>
            <Field label={tr('eaten')}>{tr('feeds', { n: number(town.need[0]) })}</Field>
          </>
        )}
        {food.from.length > 0 && <Field label={tr('from', { n: number(sum(food.from, 'arrived')) })}>{list(food.from, 'arrived', 'fromId')}</Field>}
        {food.to.length > 0 && <Field label={tr('to', { n: number(sum(food.to, 'sent')) })}>{list(food.to, 'sent', 'toId')}</Field>}
        {town.effort !== undefined && <Field label={tr('effort')}>{tr('percent', { n: Math.round(town.effort * 100) })}</Field>}
        {town.fedByRoads !== undefined && <Field label={tr('fedByRoads')}>{town.fedByRoads}</Field>}
      </dl>
      {town.made && town.need && (
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--ink-faint)]">
              {['good', 'made', 'used', 'in', 'out'].map((key, i) => (
                <th key={key} scope="col" className={`py-1 font-normal ${i ? 'text-right' : ''}`}>{tr(`column.${key}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GOODS.slice(1).map((good, i) => {
              const loads = loadsOf(supply, settlement.id, good);
              return (
                <tr key={good} className="border-t border-[var(--rule)]">
                  <th scope="row" className="py-1 text-left font-normal">{tr(`goods.${good}`)}</th>
                  {[town.made![i + 1], town.need![i + 1], sum(loads.from, 'arrived'), sum(loads.to, 'sent')].map((amount, at) => (
                    <td key={at} className="py-1 text-right tabular-nums">{number(amount)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}
