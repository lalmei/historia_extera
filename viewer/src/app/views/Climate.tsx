import { EntityLink, Panel, yearRange } from '../components/common';
import { YearStrips } from '../components/YearStrips';
import { climateWords, periodAt, perRun } from '../features/climate.ts';
import { frenchName } from '../i18n/french.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';

function useClimateText() {
  const { language } = useLanguage();
  return {
    language,
    tr: (key: string, data?: Record<string, string | number>) => translateIn(language, 'climate', key, data),
    nameOf: (name: string) => (language === 'fr' ? frenchName(name) : name),
  };
}

/** Warmth and rain year by year, with the wars and the famines under them. */
export function ClimatePanel({ world }: { world: World }) {
  const { language, tr, nameOf } = useClimateText();
  const climate = world.export.features?.climate;
  if (!climate) return null;

  const { startYear, endYear } = world.export.meta;
  const step = Math.max(1, Math.round((endYear - startYear) / 100));
  const count = (years: number[]) => {
    const values = perRun(years, startYear, endYear, step);
    return { from: startYear, step, values, reach: Math.max(1, ...values), bars: true, read: String };
  };
  const reach = (values: number[]) => values.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const signed = (value: number, digits: number) => new Intl.NumberFormat(numberLocale(language), {
    signDisplay: 'exceptZero', minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
  const periods = climate.periods ?? [];

  return (
    <Panel title={tr('title')}>
      <YearStrips
        from={startYear}
        to={endYear}
        bands={periods.map((one) => ({ from: one.startYear, to: one.endYear ?? endYear, title: nameOf(one.name) }))}
        yearLabel={(year) => {
          const period = periodAt(climate, year);
          return period && ` · ${nameOf(period.name)}`;
        }}
        strips={[
          {
            label: tr('warmth'), from: climate.from, step: 1, values: climate.warmth, reach: Math.max(1, reach(climate.warmth)),
            color: 'var(--tone-war)', below: 'var(--primary)', read: (value) => `${signed(value, 1)} °C`,
          },
          {
            label: tr('rain'), from: climate.from, step: 1, values: climate.rain, reach: Math.max(10, reach(climate.rain)),
            color: 'var(--tone-learning)', below: 'var(--tertiary)', read: (value) => `${signed(value, 0)} %`,
          },
          { ...count(world.export.wars.map((war) => war.startYear)), label: tr('wars', { count: step }), color: 'var(--ink-faint)' },
          {
            ...count(world.export.events.filter((event) => event.kind === 'SettlementFamine').map((event) => event.year)),
            label: tr('famines', { count: step }), color: 'var(--ink-faint)',
          },
        ]}
      />
      {(periods.length > 0 || climate.ash) && (
        <ul className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {periods.map((one) => (
            <li key={one.startYear} className="flex items-baseline justify-between gap-3">
              <span>{nameOf(one.name)} <span className="text-[var(--ink-faint)]">· {tr(`kind.${one.kind}`)}</span></span>
              <span className="tabular-nums text-[var(--ink-faint)]">{yearRange(one.startYear, one.endYear)}</span>
            </li>
          ))}
          {climate.ash?.map((one) => (
            <li key={`ash${one.year}`} className="flex items-baseline justify-between gap-3">
              <span>{tr('ash')} <EntityLink world={world} id={one.settlementId} /></span>
              <span className="tabular-nums text-[var(--ink-faint)]">{one.year}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}

/** What the year on the map was like, in a few words. Nothing in an ordinary year. */
export function ClimateOfYear({ world, year }: { world: World; year: number }) {
  const { tr, nameOf } = useClimateText();
  const climate = world.export.features?.climate;
  if (!climate) return null;
  const period = periodAt(climate, year);
  const words = climateWords(climate, year).map((word) => tr(word));
  if (period) words.unshift(nameOf(period.name));
  return <div className="mt-1 text-xs text-[var(--ink-soft)]">{words.length > 0 ? words.join(' · ') : tr('ordinary')}</div>;
}
