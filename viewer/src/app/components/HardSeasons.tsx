import { worstOf } from '../features/hardSeasons.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { EntityId, Settlement } from '../types';
import { Field, Panel } from './common';

function useSeasonText() {
  const { language } = useLanguage();
  return {
    tr: (key: string, data?: Record<string, string | number>) => translateIn(language, 'hardSeasons', key, data),
    number: new Intl.NumberFormat(numberLocale(language)).format,
  };
}

/** When a town harvests and goes hungry, what it has put by, and what its bad seasons cost. */
export function TownStoresPanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { tr, number } = useSeasonText();
  const town = world.export.features?.hardSeasons?.towns?.find((one) => one.townId === settlement.id);
  if (!town) return null;
  const quarter = (index: number) => tr('days', { from: index * 90 + 1, to: (index + 1) * 90 });
  return (
    <Panel title={tr('town')}>
      <dl>
        <Field label={tr('harvest')}>{quarter(town.harvest)}</Field>
        <Field label={tr('hungry')}>{quarter(town.hungry)}</Field>
        <Field label={tr('winter')}>{town.winter === undefined ? tr('noWinter') : quarter(town.winter)}</Field>
        {town.stores !== undefined && (
          <Field label={tr('stores')}>
            {tr('months', { n: number(Math.round(town.stores * 12)) })}
            <span className="text-[var(--ink-faint)]"> · {tr('room', { n: number(Math.round((town.room ?? 0) * 12)) })}</span>
          </Field>
        )}
        {town.hungerDead && <Field label={tr('hungerDead')}>{number(town.hungerDead)}</Field>}
        {town.winterDead && <Field label={tr('winterDead')}>{number(town.winterDead)}</Field>}
        {town.saved && <Field label={tr('saved')}>{number(town.saved)}</Field>}
      </dl>
    </Panel>
  );
}

/** What a realm has learned about bad seasons, and the worst it lived through. */
export function RealmSeasons({ world, realm }: { world: World; realm: EntityId }) {
  const { tr, number } = useSeasonText();
  const seasons = world.export.features?.hardSeasons;
  const known = seasons?.realms?.find((one) => one.realmId === realm);
  if (!seasons || !known) return null;
  const worst = worstOf(seasons, realm);
  return (
    <Panel title={tr('realm')}>
      <dl>
        <Field label={tr('readiness')}>{tr('percent', { n: Math.round(known.readiness * 100) })}</Field>
        <Field label={tr('hardYears')}>{number(known.hardYears)}</Field>
        {known.reached?.map((year, i) => <Field key={i} label={tr(`reached.${i}`)}>{year}</Field>)}
      </dl>
      {worst.length > 0 && (
        <>
          <div className="he-label mt-4 mb-1">{tr('worst')}</div>
          <ul className="space-y-1 text-sm">
            {worst.map((one, i) => (
              <li key={i}>
                <span className="he-data text-[var(--ink-faint)]">{one.year}</span>{' '}
                {tr(`cause.${one.cause ?? 'Winter'}`)} · {tr(one.dead === 1 ? 'deadOne' : 'dead', { n: number(one.dead) })}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </Panel>
  );
}
