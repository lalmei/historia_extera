import { useMemo } from 'react';
import { Field, Panel } from '../components/common';
import { landAt, soilWord, woodsWord, type ExportCountry } from '../features/land.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { EntityId } from '../types';

/** The state of the fields and woods of one region, and how they got there. Nothing without the feature. */
export function LandPanel({ world, regionId }: { world: World; regionId: EntityId }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'land', key, data);
  const country = useMemo(
    () => world.export.features?.land?.countries.find(one => one.regionId === regionId), [world, regionId]);
  if (!country) return null;

  const now = landAt(country, world.export.meta.endYear)!;
  const percent = (value: number) => (value / 100).toLocaleString(numberLocale(language), { style: 'percent' });
  const years = (list: number[]) => new Intl.ListFormat(language).format(list.map(String));

  return (
    <Panel title={tr('title')}>
      <dl>
        <Field label={tr('soil')}>
          {tr(`soilState.${soilWord(now.soil)}`)}
          <span className="ml-2 text-[var(--ink-faint)]">{tr('soilLeft', { share: percent(now.soil) })}</span>
        </Field>
        <Field label={tr('woods')}>
          {now.woods === undefined ? <span className="text-[var(--ink-faint)]">{tr('woodState.never')}</span> : (
            <>
              {tr(`woodState.${woodsWord(now.woods)}`)}
              <span className="ml-2 text-[var(--ink-faint)]">{tr('woodsLeft', { share: percent(now.woods) })}</span>
            </>
          )}
        </Field>
        {country.wornYears && <Field label={tr('wornIn')}>{years(country.wornYears)}</Field>}
        {country.felledYears && <Field label={tr('felledIn')}>{years(country.felledYears)}</Field>}
        {country.leftYear !== undefined && <Field label={tr('leftIn')}>{country.leftYear}</Field>}
      </dl>
      <LandChart country={country} endYear={world.export.meta.endYear} label={tr('chart', { year: country.sinceYear })} />
      <p className="mt-2 flex flex-wrap gap-x-4 text-xs text-[var(--ink-soft)]">
        <span><Swatch colour={SOIL} />{tr('soil')}</span>
        {country.woodlands && <span><Swatch colour={WOODS} />{tr('woods')}</span>}
      </p>
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}

export const SOIL = 'rgb(176 98 52)';
export const WOODS = 'rgb(74 132 82)';

const Swatch = ({ colour }: { colour: string }) => (
  <span className="mr-1.5 inline-block h-2 w-3 rounded-sm" style={{ background: colour }} />
);

function LandChart({ country, endYear, label }: { country: ExportCountry; endYear: number; label: string }) {
  const width = 300, height = 60;
  const span = Math.max(1, endYear - country.sinceYear);
  const line = (values: number[]) => {
    const points = values.map((value, i) =>
      `${(((country.years[i] - country.sinceYear) / span) * width).toFixed(1)} ${(height - 2 - value * (height - 4) / 100).toFixed(1)}`);
    return `M${points.join('L')}L${width} ${points[points.length - 1].split(' ')[1]}`;
  };
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-16 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
        {[2, height / 2, height - 2].map(y => (
          <line key={y} x1={0} x2={width} y1={y} y2={y} stroke="var(--rule)" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={line(country.soils)} fill="none" stroke={SOIL} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        {country.woodlands && (
          <path d={line(country.woodlands)} fill="none" stroke={WOODS} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <figcaption className="flex justify-between text-xs tabular-nums text-[var(--ink-faint)]">
        <span>{country.sinceYear}</span><span>{endYear}</span>
      </figcaption>
    </figure>
  );
}
