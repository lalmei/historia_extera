import { EntityLink, Field, Panel, yearRange } from '../components/common';
import { YearStrips } from '../components/YearStrips';
import { livingOf, waterWord } from '../features/herds.ts';
import { frenchName } from '../i18n/french.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { Settlement } from '../types';

function useHerdText() {
  const { language } = useLanguage();
  return {
    tr: (key: string, data?: Record<string, string | number>) => translateIn(language, 'herds', key, data),
    nameOf: (name: string) => (language === 'fr' ? frenchName(name) : name),
  };
}

/** What a town keeps on its land and takes from its water, and how both fared. */
export function TownHerds({ world, settlement }: { world: World; settlement: Settlement }) {
  const { tr, nameOf } = useHerdText();
  const herds = world.export.features?.herds;
  const living = herds && livingOf(herds, settlement.id);
  if (!living) return null;

  const { herd, water, sharedWith, sickness } = living;
  const percent = (value: number) => `${value} %`;
  const last = settlement.abandonedYear ?? world.export.meta.endYear;
  // The water goes on being fished by others after a town is left.
  const stocks = (water?.stocks ?? []).filter((_, i) => water!.from + i * herds.sampleYears <= last);

  return (
    <Panel title={tr('title')}>
      <dl>
        <Field label={tr('keeps')}>{tr(`beast.${herd.beast}`)}</Field>
        {water && (
          <Field label={tr('fishes')}>
            {tr(water.lake ? 'lake' : 'sea')}
            {stocks.length > 0 && <span className="text-[var(--ink-faint)]"> · {tr(`water.${waterWord(stocks[stocks.length - 1])}`)}</span>}
            {sharedWith.length > 0 && (
              <div className="text-xs text-[var(--ink-faint)]">
                {tr('shared')} {sharedWith.map((id, i) => <span key={id}>{i > 0 && ', '}<EntityLink world={world} id={id} /></span>)}
              </div>
            )}
          </Field>
        )}
      </dl>
      <div className="mt-3">
        <YearStrips
          from={Math.min(herd.from, last)}
          to={last}
          bands={sickness.map(({ murrain, visit }) => ({ from: visit.year, to: visit.year + 1, title: nameOf(murrain.name) }))}
          strips={[
            {
              label: tr('herd'), from: herd.from, step: herds.sampleYears, values: herd.levels ?? [], reach: 130,
              color: 'var(--tone-craft)', read: percent,
            },
            ...(water ? [{
              label: tr('fish'), from: water.from, step: herds.sampleYears, values: stocks, reach: 100,
              color: 'var(--tone-learning)', read: percent,
            }].map((strip) => {
              // A ground is older than the towns that came to it later.
              const skip = Math.max(0, Math.ceil((herd.from - strip.from) / strip.step));
              return { ...strip, from: strip.from + skip * strip.step, values: strip.values.slice(skip) };
            }) : []),
          ]}
        />
      </div>
      {sickness.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {sickness.map(({ murrain, visit }) => (
            <li key={murrain.startYear} className="flex items-baseline justify-between gap-3">
              <span>
                {nameOf(murrain.name)}
                {visit.fromId && <span className="text-[var(--ink-faint)]"> · {tr('cameFrom')} <EntityLink world={world} id={visit.fromId} /></span>}
              </span>
              <span className="shrink-0 tabular-nums text-[var(--ink-faint)]">{visit.year} · {tr('lost', { share: visit.lost })}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}

/** The sicknesses of beasts, on the page of the plagues. */
export function Murrains({ world }: { world: World }) {
  const { tr, nameOf } = useHerdText();
  const murrains = world.export.features?.herds?.murrains;
  if (!murrains) return null;

  return (
    <Panel title={tr('murrains')}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--ink-faint)]">
              {['name', 'beasts', 'beganIn', 'years'].map((key) => <th key={key} className="py-1 pr-4 font-normal">{tr(key)}</th>)}
              <th className="py-1 text-right font-normal">{tr('reached')}</th>
            </tr>
          </thead>
          <tbody>
            {murrains.map((one) => (
              <tr key={one.startYear} className="border-t border-[var(--rule)]">
                <td className="py-1 pr-4">{nameOf(one.name)}</td>
                <td className="py-1 pr-4">{tr(`beast.${one.beast}`)}</td>
                <td className="py-1 pr-4"><EntityLink world={world} id={one.originId} /></td>
                <td className="py-1 pr-4 tabular-nums">{yearRange(one.startYear, one.endYear)}</td>
                <td className="py-1 text-right tabular-nums">{one.towns.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
