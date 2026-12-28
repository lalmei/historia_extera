import { useState } from 'react';
import { earlyOf } from '../early.ts';
import { chiefIn, fatesOf, lifeIn, raidsOn, tiesOf, type Fates } from '../firstPeoples.ts';
import { usePageText } from '../i18n/pageText';
import type { World } from '../store';
import type { EarlyAnswer, EarlyTribe, EntityId, WayOfLife } from '../types';
import { OriginBadge } from './OriginBadge';
import { EntityLink, Panel } from './common';

const FATES: readonly (readonly [Exclude<keyof Fates, 'all'>, string])[] = [
  ['joined', 'Became part of a realm'], ['tribe', 'In a tribe at the end'], ['learned', 'Learned another way of life'], ['merged', 'Went to live with neighbours'],
  ['settled', 'Moved into a town'],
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
  const raids = (tribe: number) => early.raids?.filter((one) => one.tribe === tribe).length ?? 0;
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
                {raids(tribe.id) > 0 && <>{' · '}{t('Raids on towns: {n}', { n: t.num(raids(tribe.id)) })}</>}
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

const LIVES: Readonly<Record<WayOfLife, string>> = { Gathering: 'A group of gatherers', Herding: 'A group of herders', Farming: 'A group of farmers' };

/** On a town's page: the groups outside the realms that it traded with. */
export function TownNeighbours({ world, town }: { world: World; town: EntityId }) {
  const t = usePageText();
  const early = earlyOf(world);
  const { endYear } = world.export.meta;
  const ties = early ? tiesOf(early, town, endYear) : [];
  if (!early || ties.length === 0) return null;

  const came = ties.reduce((sum, one) => sum + one.intoTown, 0), went = ties.reduce((sum, one) => sum + one.intoGroup, 0);
  return (
    <Panel title="Its neighbours outside the realms">
      <ul className="space-y-1 text-sm">
        {ties.slice(0, SHOWN).map((tie) => {
          const group = early.groups[tie.group];
          return (
            <li key={`${tie.group}/${tie.fromYear}`}>
              {t(LIVES[lifeIn(group, tie.fromYear)])}{' '}
              <span className="he-data text-[var(--ink-faint)]">{tie.fromYear}–{tie.toYear ?? endYear}</span>
              {group.home === town && group.toYear === tie.toYear && <> · {t('then moved into the town')}</>}
            </li>
          );
        })}
      </ul>
      {ties.length > SHOWN && <p className="mt-1 text-sm">{t('…and {n} more.', { n: t.num(ties.length - SHOWN) })}</p>}
      {came + went > 0 && (
        <p className="mt-2 text-sm text-[var(--ink-faint)]">
          {t('Married into the town: {came}. Married out of it: {went}.', { came: t.num(came), went: t.num(went) })}
        </p>
      )}
    </Panel>
  );
}

const REPLIES: Readonly<Record<EarlyAnswer['reply'], string>> = {
  Walls: 'walls went up around the town', Hunt: 'soldiers went after the tribe', Tribute: 'the realm paid to be left alone', Peace: 'both sides made peace',
};

/** On a town's page: the raids of the tribes, and what its realm did about them. */
export function TownRaids({ world, town }: { world: World; town: EntityId }) {
  const t = usePageText();
  const early = earlyOf(world);
  const raids = early ? raidsOn(early, town) : [];
  if (!early || raids.length === 0) return null;

  return (
    <Panel title="Raids from outside the realms">
      <ul className="space-y-1 text-sm">
        {raids.slice(0, SHOWN).map(({ raid, answer }, i) => (
          <li key={i}>
            <span className="he-data text-[var(--ink-faint)]">{raid.year}</span>{' '}
            <span className="font-medium">{early.tribes?.[raid.tribe]?.name}</span>{' · '}
            {t(raid.took ? 'robbed the town' : raid.walled ? 'stopped by the walls' : 'driven off')}
            <span className="text-[var(--ink-faint)]">
              {raid.townLost > 0 && <> · {t('dead in the town: {n}', { n: t.num(raid.townLost) })}</>}
              {answer && <> · {t(REPLIES[answer.reply])}</>}
              {raid.givenUp && <> · {t('its people left for good')}</>}
            </span>
          </li>
        ))}
      </ul>
      {raids.length > SHOWN && <p className="mt-1 text-sm">{t('…and {n} more.', { n: t.num(raids.length - SHOWN) })}</p>}
    </Panel>
  );
}
