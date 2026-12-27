import { useState } from 'react';
import { earlyOf } from '../early.ts';
import { chiefIn, fatesOf, type Fates } from '../firstPeoples.ts';
import { usePageText } from '../i18n/pageText';
import type { World } from '../store';
import type { EarlyTribe } from '../types';
import { OriginBadge } from './OriginBadge';
import { EntityLink, Panel } from './common';

const FATES: readonly (readonly [Exclude<keyof Fates, 'all'>, string])[] = [
  ['joined', 'Became part of a realm'], ['tribe', 'In a tribe at the end'], ['learned', 'Learned another way of life'], ['merged', 'Went to live with neighbours'],
  ['split', 'Parted in two'], ['left', 'Left for good'], ['died', 'Groups that died out'], ['same', 'Lived as at the beginning'],
];
const ENDS: Readonly<Record<NonNullable<EarlyTribe['end']>, string>> = {
  Joined: 'taken in by realms', Parted: 'broke up', Died: 'died out', Left: 'left for good',
};
const SHOWN = 12;

/** What became of those outside the realms, and the tribes they formed. */
export function FirstPeoples({ world }: { world: World }) {
  const t = usePageText();
  const [all, setAll] = useState(false);
  const early = earlyOf(world);
  // Only a world made with `first-peoples` says how its groups stand to others.
  if (!early?.groups.some(({ temper }) => temper)) return null;

  const { endYear } = world.export.meta;
  const fates = fatesOf(early);
  const lasted = ({ fromYear, toYear }: EarlyTribe) => (toYear ?? endYear) - fromYear;
  const tribes = [...(early.tribes ?? [])].sort((a, b) => lasted(b) - lasted(a) || a.id - b.id);
  return (
    <Panel title="Those outside the realms">
      <p className="text-sm text-[var(--ink-faint)]">
        <OriginBadge origin="generated" />{' '}
        {t('What became of the {n} groups that lived beside the realms.', { n: t.num(fates.all) })}
      </p>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {FATES.filter(([key]) => fates[key] > 0).map(([key, label]) => (
          <div key={key} className="flex justify-between gap-3 border-b border-[var(--rule)] pb-1">
            <dt>{t(label)}</dt>
            <dd className="he-data">{t.num(fates[key])}</dd>
          </div>
        ))}
      </dl>
      <h3 className="he-label mt-5">{t('Tribes')} ({t.num(tribes.length)})</h3>
      {tribes.length === 0 ? <p className="mt-2 text-sm">{t('No groups joined together.')}</p> : (
        <ul className="mt-2 space-y-2 text-sm">
          {(all ? tribes : tribes.slice(0, SHOWN)).map((tribe) => (
            <li key={tribe.id}>
              <span className="font-medium">{tribe.name}</span>{' '}
              <span className="he-data text-[var(--ink-faint)]">
                {tribe.fromYear}–{tribe.toYear ?? endYear}
                {' · '}{tribe.end ? t(ENDS[tribe.end]) : t('still standing')}
              </span>
              <div className="text-[var(--ink-faint)]">
                {t('First chief: {name}', { name: tribe.chiefs[0].name })}
                {tribe.toYear === undefined && tribe.chiefs.length > 1 && <> · {t('Last chief: {name}', { name: chiefIn(tribe, endYear) })}</>}
                {' · '}{t('Groups over the years: {n}', { n: t.num(new Set(tribe.members.map(({ group }) => group)).size) })}
                {' · '}{t('Joined together as this realm drew near:')} <EntityLink world={world} id={tribe.realm} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {!all && tribes.length > SHOWN && (
        <button type="button" className="mt-3 text-sm text-[var(--primary)]" onClick={() => setAll(true)}>
          {t('Show all {n}', { n: t.num(tribes.length) })}
        </button>
      )}
    </Panel>
  );
}
