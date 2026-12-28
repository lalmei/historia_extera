import { AGES, centuriesOf, changeOf } from '../features/demography.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { Settlement } from '../types';
import { Field, Panel } from './common';

/** The ages of a town, and why it grew or shrank in each century. */
export function TownPeoplePanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'demography', key, data);
  const town = world.export.features?.demography?.towns?.find((one) => one.townId === settlement.id);
  if (!town) return null;

  const number = new Intl.NumberFormat(numberLocale(language)).format;
  const signed = new Intl.NumberFormat(numberLocale(language), { signDisplay: 'exceptZero' }).format;
  return (
    <Panel title={tr('title')}>
      <dl>
        {town.ages && AGES.map((age, i) => (
          <Field key={age} label={tr(`ages.${age}`)}>{tr('percent', { n: number(Math.round(town.ages![i] * 100)) })}</Field>
        ))}
        <Field label={tr('born')}>{number(town.born)}</Field>
        <Field label={tr('came')}>{number(town.came)}</Field>
      </dl>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--ink-faint)]">
              {['from', 'births', 'deaths', 'arrivals', 'departures', 'other', 'change'].map((key, i) => (
                <th key={key} scope="col" className={`py-1 pl-2 font-normal ${i ? 'text-right' : ''}`}>{tr(`column.${key}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {centuriesOf(town).map((row) => (
              <tr key={row[0]} className="border-t border-[var(--rule)]">
                <th scope="row" className="py-1 pl-2 text-left font-normal">{Math.max(row[0], settlement.foundedYear)}</th>
                {row.slice(1, 5).map((count, i) => <td key={i} className="py-1 pl-2 text-right tabular-nums">{number(count)}</td>)}
                <td className="py-1 pl-2 text-right tabular-nums">{signed(row[5])}</td>
                <td className="py-1 pl-2 text-right tabular-nums">{signed(changeOf(row))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}
